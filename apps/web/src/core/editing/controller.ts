// Stage interaction + element / page operations of the editor.
// Selection, inline editing and toasts are engine state (typed events → zustand → React re-render).
// Per-pointer-move work (hover box, drag preview of the selection box, snap guides, inspector numbers) is
// written straight into the stage DOM registered by <Stage>; React catches up on pointerup with engine.commit().
import * as THREE from 'three';
import { z } from 'zod';
import { COVER_H, PX, PY, SITE_BRAND, clamp, debounce, deepClone, hitTest, isUpload, parseDoc, trackRefs, uid, type Element, type ImageCrop, type ImageElement, type Surface, type Toy } from '@bs/shared';
import type { Engine, Tab, UploadJob } from '../engine';
import { fmtBytes, ImageError, normalizeImage } from '../images/normalize';
import { ApiError } from '../../store/api';
import { downloadJSON } from '../../store/IndexedDbDocStore';
import { ask } from '../../ui/ask';
import { useUi } from '../../ui/store';
import { ELEMENT_TYPES, newElement, newPage, type ElementKind, type ElementOverrides } from '../templates';
import { moveBox, resizeBox, rotateTo, type Guides, type Handle } from './math';

export interface AddSpec { kind: ElementKind; o?: ElementOverrides }
export interface Upload { ref: string; width: number; height: number }
/** DOM nodes of one stage the controller writes to: the stage root, the hover outline and the guides layer. */
export interface StageRefs { el: HTMLElement; hov: HTMLElement; guides: HTMLElement }
interface Drag { surf: string; mode: 'move' | 'rot' | 'size'; h: Handle | null; x0: number; y0: number; el0: Element; moved: boolean }

export const TEXTY = new Set<Element['type']>(['text', 'button', 'bubble']);
/** A real photo (uploaded / linked), the only image that can be reframed and filtered. */
export const isPhoto = (el: Element): el is ImageElement => el.type === 'image' && !!el.src && !el.src.startsWith('art:');
export const surfH = (id: string) => id === 'cover' ? COVER_H : PY;
export const boxStyle = (el: Pick<Element, 'x' | 'y' | 'w' | 'h' | 'rot'>) => ({ left: el.x + 'px', top: el.y + 'px', width: el.w + 'px', height: el.h + 'px', transform: `rotate(${el.rot || 0}deg)` });

/** Floating chip above the rotated box, clamped to the page. */
export function chipStyle(el: Element) {
  const a = (el.rot || 0) * Math.PI / 180, cx = el.x + el.w / 2, cy = el.y + el.h / 2, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const ys = c.map(([sx, sy]) => cy + sx * el.w / 2 * Math.sin(a) + sy * el.h / 2 * Math.cos(a)), xs = c.map(([sx, sy]) => cx + sx * el.w / 2 * Math.cos(a) - sy * el.h / 2 * Math.sin(a));
  return { left: clamp(Math.min(...xs), 0, PX - 200) + 'px', top: Math.min(...ys) + 'px', transform: `translateY(calc(-100% - ${el.locked ? 10 : 44}px / var(--s)))` };
}

// toolbox payload ('application/x-pb'): it may come from another window, so it is validated
const SpecSchema = z.object({
  kind: z.enum(Object.keys(ELEMENT_TYPES) as [ElementKind, ...ElementKind[]]),
  o: z.object({ src: z.string(), shape: z.string(), color: z.string(), color2: z.string(), poster: z.string(), durationMs: z.number().int().min(0).max(60_000), w: z.number().int().min(20).max(2000), h: z.number().int().min(20).max(2000) }).partial().optional(),
});
export const parseSpec = (raw: string): AddSpec | null => { try { return SpecSchema.parse(JSON.parse(raw)); } catch { return null; } };

export class EditorController {
  private stages = new Map<string, StageRefs>();
  private hover: { surf: string; id: string } | null = null;
  private drag: Drag | null = null;
  private live = new Set<() => void>();
  private lastSpread = 0;
  private jobs: UploadJob[] = [];
  private commitSoon = debounce(() => this.engine.commit(), 400);
  /** Book cloth / spine colour: rebuilding the book is heavy, so it trails the colour picker. */
  rebuildBookSoon = debounce(() => this.engine.rebuildBook(), 140);
  /** Scene-tab drag direction: free on the floor, one floor axis, or height. */
  dragAxis: 'free' | 'x' | 'z' | 'y' = 'free';
  /** A method, not a field write: React's lint forbids mutating the hook-returned controller from a component. */
  setDragAxis(v: this['dragAxis']) { this.dragAxis = v; }
  private tdrag: { t: Toy; plane: THREE.Plane; off: THREE.Vector3; moved: boolean } | null = null;
  private floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(readonly engine: Engine) {}

  /** Subscribes to the engine; returns the detach (effect cleanup). */
  attach() {
    const e = this.engine, c = e.canvas; this.lastSpread = e.book.spread; this.refresh();
    const offs = [
      e.on('spread', s => { if (s !== this.lastSpread) { this.lastSpread = s; this.onSpread(); } }),
      e.on('docVersion', () => this.refresh()),
    ];
    c.addEventListener('pointerdown', this.canvasDown); c.addEventListener('pointermove', this.canvasMove);
    c.addEventListener('pointerup', this.canvasUp); c.addEventListener('pointercancel', this.canvasUp); c.addEventListener('wheel', this.canvasWheel, { passive: false });
    return () => {
      offs.forEach(f => f()); this.drag = null; this.hover = null; this.tdrag = null;
      c.removeEventListener('pointerdown', this.canvasDown); c.removeEventListener('pointermove', this.canvasMove);
      c.removeEventListener('pointerup', this.canvasUp); c.removeEventListener('pointercancel', this.canvasUp); c.removeEventListener('wheel', this.canvasWheel);
    };
  }
  registerStage(id: string, refs: StageRefs) { this.stages.set(id, refs); return () => { if (this.stages.get(id) === refs) this.stages.delete(id); }; }
  /** Inspector fields re-read their values when the element changes outside React (drag, nudge, inline typing). */
  onLive(f: () => void) { this.live.add(f); return () => { this.live.delete(f); }; }
  emitLive() { this.live.forEach(f => f()); }

  /* ================= mode / tabs / history ================= */
  togglePlayAll() { const b = this.engine.book; b.playAll = !b.playAll; if (!b.playAll) b.markAll(); }
  get sel() { return this.engine.sel; }
  setTab(t: Tab) { this.finishInline(); this.engine.setTab(t); }
  exit() { this.finishInline(); this.drag = null; this.engine.setMode('view'); }
  undo() { this.finishInline(); const d = this.engine.history.undo(); if (d) { this.engine.applyDoc(d); this.engine.saveSoon(); this.engine.toast('↶ Đã hoàn tác'); } }
  redo() { this.finishInline(); const d = this.engine.history.redo(); if (d) { this.engine.applyDoc(d); this.engine.saveSoon(); } }
  private onSpread() { if (this.engine.mode !== 'edit') return; this.finishInline(); this.engine.setSelection(null, null); this.ensureSurf(); }
  private refresh() {
    if (this.sel.id && !this.selEl()) this.engine.setSelection(this.sel.surf, null);
    if (this.engine.toySel && !this.selToy()) this.engine.selectToy(null);
    this.ensureSurf();
  }
  private ensureSurf() {
    const vis = this.engine.book.visibleSurfaces();
    if (!vis.find(v => v.id === this.sel.surf)) this.engine.setSelection((vis.find(v => v.side === 'right') || vis[0])?.id ?? null, this.sel.id);
  }

  /* ================= data helpers ================= */
  data(id = this.sel.surf): Surface | null { return id ? this.engine.book.data(id) ?? null : null; }
  selEl(): Element | null { return this.data()?.elements.find(e => e.id === this.sel.id) ?? null; }
  changed(surf = this.sel.surf) { this.engine.markDirty(surf); }
  /** Crop mode ✓: one history step; the crop replaces the legacy posX/posY and needs 'cover'. */
  applyCrop(el: ImageElement, c: ImageCrop) { el.crop = c; el.fit = 'cover'; delete el.posX; delete el.posY; this.changed(); this.engine.commit(); this.engine.setCropping(null); }
  select(surf: string | null, id: string | null) { this.finishInline(); this.engine.setSelection(surf, id); }

  /* ================= per-move DOM: hover outline, selection box, guides ================= */
  private paintHover(id: string) {
    const st = this.stages.get(id); if (!st) return;
    const h = this.hover, el = h?.surf === id && h.id !== this.sel.id ? this.data(id)?.elements.find(e => e.id === h.id) : null;
    st.hov.style.display = el ? '' : 'none';
    if (el) Object.assign(st.hov.style, boxStyle(el));
  }
  /** Re-places the selected element's box and chip without a React render. */
  syncBox() {
    const st = this.sel.surf ? this.stages.get(this.sel.surf) : null, el = this.selEl(); if (!st || !el) return;
    const b = st.el.querySelector<HTMLElement>('.box.sel'), c = st.el.querySelector<HTMLElement>('.chip');
    if (b) Object.assign(b.style, boxStyle(el)); if (c) Object.assign(c.style, chipStyle(el));
  }
  private paintGuides(st: StageRefs, g: Guides | null) {
    st.guides.replaceChildren(...(g ? (['v', 'h'] as const).filter(k => g[k] != null).map(k => {
      const d = document.createElement('div'); d.className = 'guide ' + (k === 'v' ? 'v' : 'hz'); d.style[k === 'v' ? 'left' : 'top'] = g[k] + 'px'; return d;
    }) : []));
  }
  private setChipHidden(st: StageRefs, hidden: boolean) { const c = st.el.querySelector<HTMLElement>('.chip'); if (c) c.style.visibility = hidden ? 'hidden' : ''; }
  private toCanvas(e: { clientX: number; clientY: number }, st: StageRefs, id: string) {
    const r = st.el.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * PX, y: (e.clientY - r.top) / r.height * surfH(id), sx: r.width / PX };
  }

  /* ================= stage pointer interaction ================= */
  down(e: PointerEvent, id: string) {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || t.closest('.chip,.ed')) return;
    this.finishInline();
    const st = this.stages.get(id), data = this.data(id); if (!st || !data) return;
    const { x, y } = this.toCanvas(e, st, id), hnd = (t.dataset.h ?? null) as Handle | 'rot' | null;
    const el = hnd ? this.selEl() : hitTest(data, x, y, true)?.el ?? null;
    if (!el) { this.engine.setSelection(id, null); return; }
    this.engine.setSelection(id, el.id);
    this.drag = { surf: id, mode: hnd ? (hnd === 'rot' ? 'rot' : 'size') : 'move', h: hnd === 'rot' ? null : hnd, x0: x, y0: y, el0: { ...el }, moved: false };
    st.el.setPointerCapture(e.pointerId); this.paintHover(id);
  }
  move(e: PointerEvent, id: string) {
    const st = this.stages.get(id), data = this.data(id); if (!st || !data) return;
    const { x, y, sx } = this.toCanvas(e, st, id);
    if (!this.drag) {
      const hid = hitTest(data, x, y, true)?.el.id ?? null;
      if (hid !== this.hover?.id || this.hover?.surf !== id) { this.hover = hid ? { surf: id, id: hid } : null; this.paintHover(id); }
      st.el.style.cursor = (e.target as HTMLElement).dataset.h ? '' : hid ? 'move' : 'default';
      return;
    }
    const d = this.drag, el = this.selEl(); if (!el || el.locked) return;
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) * sx < 3) return;
    if (!d.moved) { d.moved = true; this.setChipHidden(st, true); }
    const o = d.el0; let guides: Guides | null = null;
    if (d.mode === 'move') {
      const r = moveBox(o, o.x + x - d.x0, o.y + y - d.y0, data.elements, PX, surfH(id), e.altKey ? null : 7 / sx);
      el.x = r.x; el.y = r.y; guides = r.guides;
    } else if (d.mode === 'rot') el.rot = rotateTo(o, x, y, e.shiftKey);
    else if (d.h) Object.assign(el, resizeBox(o, d.h, x, y, e.shiftKey || o.type === 'sticker'));
    this.changed(id); this.syncBox(); this.paintGuides(st, guides); this.emitLive();
  }
  up(id: string) {
    const d = this.drag; if (!d) return;
    this.drag = null;
    const st = this.stages.get(id); if (st) { this.paintGuides(st, null); this.setChipHidden(st, false); }
    if (d.moved) this.engine.commit();
  }
  leave(id: string) { if (!this.drag && this.hover) { this.hover = null; this.paintHover(id); } }
  dbl(e: MouseEvent, id: string) {
    const st = this.stages.get(id), data = this.data(id); if (!st || !data) return;
    const { x, y } = this.toCanvas(e, st, id), h = hitTest(data, x, y, true); if (!h) return;
    this.engine.setSelection(id, h.el.id);
    if (TEXTY.has(h.el.type)) this.startInline(h.el);
    else if (h.el.type === 'image') this.act(isPhoto(h.el) ? 'crop' : 'img'); // an empty frame / animated art has nothing to reframe
    else if (h.el.type === 'voice') this.act('rec');
  }
  async drop(e: DragEvent, id: string) {
    const st = this.stages.get(id), dt = e.dataTransfer; if (!st || !dt) return;
    const { x, y } = this.toCanvas(e, st, id);
    const files = [...dt.files].filter(f => f.type.startsWith('image/'));
    const replace = (src: string, kind: 'image' | 'video' = 'image', poster = '', durationMs?: number) => {
      const hit = hitTest(this.data(id) ?? { elements: [] }, x, y, true);
      if (hit?.el.type !== kind) return false;
      Object.assign(hit.el, kind === 'video' ? { src, poster, durationMs } : { src }); this.engine.setSelection(id, hit.el.id); this.changed(id); this.engine.commit(); return true;
    };
    // a toolbox tile first: dragging its <img> also makes the browser attach the image as a File (→ re-upload, duplicate asset)
    const spec = parseSpec(dt.getData('application/x-pb'));
    if (spec) {
      if ((spec.kind === 'image' || spec.kind === 'video') && spec.o?.src && !spec.o.src.startsWith('art:') && replace(spec.o.src, spec.kind, spec.o.poster, spec.o.durationMs)) return;
      this.addElement(spec, id, x, y); return;
    }
    if (files.length) {
      const ups = await this.upload(files);
      ups.forEach((u, i) => {
        if (i === 0 && replace(u.ref)) this.engine.toast('Đã thay ảnh 🖼');
        else this.addElement({ kind: 'image', o: this.imgSize(u, { src: u.ref }) }, id, x + i * 30, y + i * 30);
      });
    }
  }
  imgSize(u: Upload, o: ElementOverrides): ElementOverrides { const k = Math.min(360 / u.width, 300 / u.height, 1); return { ...o, w: Math.round(u.width * k) || 320, h: Math.round(u.height * k) || 240, borderW: 8 }; }

  /* ---- inline text editing: <InlineTextEditor> sits over the element, the canvas skips drawing it ---- */
  startInline(el: Element) {
    this.finishInline();
    this.engine.book.opts.skipId = el.id; this.changed(); this.engine.setInline(el.id);
  }
  /** Typing in the inline editor; a text box grows to `need` px. Returns the new height when it grew. */
  inlineInput(el: Element, v: string, need: number) {
    if (el.type === 'button') el.label = v; else if (el.type === 'text' || el.type === 'bubble') el.text = v;
    let grew = 0; if (el.type === 'text' && need > el.h) { grew = el.h = need; this.syncBox(); }
    this.emitLive(); return grew;
  }
  finishInline() {
    if (!this.engine.inline) return;
    this.engine.setInline(null); this.engine.book.opts.skipId = null; this.changed(); this.engine.commit();
  }

  /* ================= element & page operations ================= */
  addElement(spec: AddSpec, surfId = this.sel.surf, x?: number, y?: number) {
    const data = this.data(surfId);
    if (!surfId || !data) { this.engine.toast('Hãy mở sách tới một trang trước đã'); return null; }
    const H = surfH(surfId), el = newElement(spec.kind, this.engine.theme.palette, spec.o ?? {}, this.engine.theme.alias);
    if (spec.kind === 'toc' && data.elements.some(e => e.type === 'toc')) this.engine.toast('Trang này đã có mục lục — thêm cái nữa cũng được 😉');
    x ??= PX / 2; y ??= H / 2;
    el.x = Math.round(clamp(x - el.w / 2, -el.w / 2, PX - el.w / 2)); el.y = Math.round(clamp(y - el.h / 2, -el.h / 2, H - el.h / 2));
    data.elements.push(el); this.select(surfId, el.id);
    this.changed(surfId); this.engine.commit();
    if (el.type === 'voice' && !el.src) this.act('rec'); // a new voice note starts at the recorder
    return el;
  }
  /** Toolbox tile click: an uploaded image replaces the selected image, anything else is added at the page centre. */
  add(spec: AddSpec) {
    const el = this.selEl();
    if (spec.kind === 'image' && spec.o?.src && el?.type === 'image') { el.src = spec.o.src; this.changed(); this.engine.commit(); return; }
    if (spec.kind === 'video' && spec.o?.src && el?.type === 'video') { el.src = spec.o.src; el.poster = spec.o.poster ?? ''; el.durationMs = spec.o.durationMs; this.changed(); this.engine.commit(); return; }
    this.addElement(spec);
  }
  act(a: 'del' | 'dup' | 'up' | 'down' | 'lock' | 'edit' | 'img' | 'crop' | 'rec') {
    const data = this.data(), el = this.selEl(); if (!data || !el) return;
    const els = data.elements, i = els.indexOf(el);
    if (a === 'edit') { if (TEXTY.has(el.type)) this.startInline(el); return; }
    if (a === 'rec') { if (el.type === 'voice') useUi.setState({ recorder: el.id }); return; }
    if (a === 'crop') { if (isPhoto(el)) { this.finishInline(); this.engine.setCropping(el.id); } return; }
    if (a === 'img') { this.pickImages(ups => { if (!ups[0] || el.type !== 'image') return; el.src = ups[0].ref; this.changed(); this.engine.commit(); }, false); return; }
    if (a === 'del') { els.splice(i, 1); this.select(this.sel.surf, null); }
    if (a === 'dup') { const c = { ...deepClone(el), id: uid('e'), x: el.x + 24, y: el.y + 24, locked: false }; els.splice(i + 1, 0, c); this.select(this.sel.surf, c.id); }
    if (a === 'up' && i < els.length - 1) els.splice(i + 1, 0, ...els.splice(i, 1));
    if (a === 'down' && i > 0) els.splice(i - 1, 0, ...els.splice(i, 1));
    if (a === 'lock') el.locked = !el.locked;
    this.changed(); this.engine.commit();
  }
  /** Layer list 👁 / 🔒 toggles. */
  toggleLayer(id: string, k: 'hidden' | 'locked') {
    const el = this.data()?.elements.find(e => e.id === id); if (!el) return;
    el[k] = !el[k]; this.changed(); this.engine.commit();
  }
  private insertIndex() { const b = this.engine.book, vis = b.visibleSurfaces().filter(v => v.id !== 'cover'); return vis.length ? Math.max(...vis.map(v => b.pageIndex(v.id))) + 1 : 0; }
  addPage(key: string) {
    const d = this.engine.doc, idx = this.insertIndex(), p = newPage(this.engine.theme, key);
    d.pages.splice(idx, 0, p); this.afterPages(idx, p.id); this.engine.toast(`Đã thêm “${p.title}” — trang ${idx + 1}`);
  }
  private afterPages(idx: number, surfId?: string) {
    const e = this.engine, keep = this.sel.surf;
    e.rebuildBook(); e.commit();
    e.goTo(e.book.spreadOfPage(idx)); this.lastSpread = e.book.spread; this.onSpread();
    e.setSelection(surfId || keep, null);
  }
  async pageOp(op: 'dup' | 'del' | 'left' | 'right') {
    const d = this.engine.doc, id = this.sel.surf, i = id ? this.engine.book.pageIndex(id) : -1, pages = d.pages; if (i < 0) return;
    const p = pages[i]!;
    if (op === 'dup') { const c = deepClone(p); c.id = uid('p'); c.title += ' (bản sao)'; c.elements.forEach(e => { e.id = uid('e'); }); pages.splice(i + 1, 0, c); this.afterPages(i + 1, c.id); return; }
    if (op === 'del') {
      if (pages.length <= 1) { this.engine.toast('Sách cần ít nhất một trang'); return; }
      if (!await ask(`Xoá trang “${p.title}”? (Có thể hoàn tác bằng Ctrl+Z)`, 'Xoá')) return;
      if (this.engine.doc.pages[i] !== p) return; // doc changed while asking
      pages.splice(i, 1); this.engine.setSelection(null, null); this.afterPages(Math.max(0, i - 1)); return;
    }
    if (op === 'left' && i > 0) { [pages[i - 1], pages[i]] = [p, pages[i - 1]!]; this.afterPages(i - 1, id!); }
    if (op === 'right' && i < pages.length - 1) { [pages[i + 1], pages[i]] = [p, pages[i + 1]!]; this.afterPages(i + 1, id!); }
  }
  /** Page list click: -1 = cover. */
  gotoPage(i: number) { const e = this.engine; e.goTo(i < 0 ? 0 : e.book.spreadOfPage(i)); e.setSelection(i < 0 ? 'cover' : e.doc.pages[i]?.id ?? null, null); }
  bgImage() { this.pickImages(ups => { const data = this.data(); if (!ups[0] || !data) return; data.bg = { type: 'image', src: ups[0].ref, dim: 0 }; this.changed(); this.engine.commit(); }, false); }

  /* ================= uploads (through the DocStore) ================= */
  pickImages(cb: (ups: Upload[]) => void, multiple = true) {
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.multiple = multiple;
    f.onchange = async () => cb(await this.upload([...(f.files ?? [])])); f.click();
  }
  /** Each file → WebP (normalize) → the store, 3 at a time; results in the files' order, failed/cancelled ones left out. */
  async upload(files: File[]) {
    const eng = this.engine, out: (Upload | null)[] = files.map(() => null);
    const jobs = (f: (j: UploadJob[]) => UploadJob[]) => { this.jobs = f(this.jobs); eng.setUploads(this.jobs); };
    const one = async (f: File, i: number) => {
      const ctrl = new AbortController(), id = uid('u');
      jobs(j => [...j, { id, name: f.name, p: 0, cancel: () => ctrl.abort() }]);
      try {
        const n = await normalizeImage(f);
        if (ctrl.signal.aborted) return;
        eng.toast(`Đã tối ưu ảnh: ${fmtBytes(f.size)} → ${fmtBytes(n.full.size)}`);
        const ref = await eng.store.putAsset(n, { signal: ctrl.signal, progress: p => jobs(j => j.map(x => x.id === id ? { ...x, p } : x)) });
        if (!ctrl.signal.aborted) out[i] = { ref, width: n.width, height: n.height };
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (!(e instanceof ImageError || e instanceof ApiError)) console.error('[book-studio] upload', e);
        eng.toast(`“${f.name}”: ${e instanceof ImageError || e instanceof ApiError ? e.message : 'không tải lên được, thử lại nhé.'}`);
      } finally { jobs(j => j.filter(x => x.id !== id)); }
    };
    let next = 0;
    await Promise.all([0, 1, 2].map(async () => { while (next < files.length) { const i = next++; await one(files[i]!, i); } }));
    const ups = out.filter((u): u is Upload => !!u);
    if (ups.length) eng.saveSoon();
    return ups;
  }
  /** "Ảnh của bạn" ✕: only images the book no longer shows (doc.assets is keyed by bare id, so it never matches). */
  async removeAsset(ref: string) {
    const eng = this.engine;
    if (JSON.stringify(eng.doc).includes(JSON.stringify(ref))) { eng.toast('Ảnh đang được dùng trong sách — gỡ khỏi trang trước nhé'); return false; }
    if (!await ask('Xoá ảnh này khỏi “Ảnh của bạn”? (Không hoàn tác được)', 'Xoá')) return false;
    eng.store.removeAsset(ref); eng.saveSoon(); return true;
  }

  /* ================= keyboard (the shortcuts hook filters out typing targets) ================= */
  key(e: KeyboardEvent) {
    const eng = this.engine; if (eng.mode !== 'edit' || eng.cropping) return; // crop mode has its own keys (<CropOverlay>)
    const mod = e.ctrlKey || e.metaKey, k = e.key;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; }
    if (eng.tab === 'scene') {
      const t = this.selToy();
      if (t && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); this.toyOp('del'); }
      if (t && mod && k.toLowerCase() === 'd') { e.preventDefault(); this.toyOp('dup'); }
      if (t && k.startsWith('Arrow')) {
        e.preventDefault(); const s = e.shiftKey ? .25 : .05;
        if (k === 'ArrowLeft') t.x -= s; if (k === 'ArrowRight') t.x += s; if (k === 'ArrowUp') t.z -= s; if (k === 'ArrowDown') t.z += s;
        t.x = Math.round(t.x * 100) / 100; t.z = Math.round(t.z * 100) / 100; eng.toys.sync(t); this.emitLive(); this.commitSoon();
      }
      if (k === 'Escape') { if (t) eng.selectToy(null); else this.exit(); }
      return;
    }
    if (eng.tab === 'site' || eng.tab === 'sound') { if (k === 'Escape') this.exit(); return; }
    const el = this.selEl();
    if (el && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); this.act('del'); return; }
    if (el && mod && k.toLowerCase() === 'd') { e.preventDefault(); this.act('dup'); return; }
    if (el && k === 'Enter' && TEXTY.has(el.type)) { e.preventDefault(); this.act('edit'); return; }
    if (el && k.startsWith('Arrow') && !el.locked) {
      e.preventDefault(); const s = e.shiftKey ? 10 : 1;
      if (k === 'ArrowLeft') el.x -= s; if (k === 'ArrowRight') el.x += s; if (k === 'ArrowUp') el.y -= s; if (k === 'ArrowDown') el.y += s;
      this.changed(); this.syncBox(); this.emitLive(); this.commitSoon(); return;
    }
    if (!el && k === 'ArrowRight') eng.goTo(eng.book.spread + 1);
    if (!el && k === 'ArrowLeft') eng.goTo(eng.book.spread - 1);
    if (k === 'Escape') { if (el) this.select(this.sel.surf, null); else this.exit(); }
  }

  /* ================= 3D canvas (scene tab: move toys on the floor) ================= */
  selToy(): Toy | null { const id = this.engine.toySel; return id ? this.engine.doc.toys.find(t => t.id === id) ?? null : null; }
  private canvasDown = (e: PointerEvent) => {
    const a = this.engine; if (a.mode !== 'edit' || a.tab !== 'scene') return;
    const ray = a.setNdc(e), id = a.toys.pick(ray), t = id ? a.doc.toys.find(q => q.id === id) : null;
    if (!t) { a.selectToy(null); return; }
    const pos = new THREE.Vector3(t.x, t.y || 0, t.z);
    // height drags on the upright plane through the toy facing the camera; the rest on the floor
    const plane = this.dragAxis === 'y' ? new THREE.Plane().setFromNormalAndCoplanarPoint(a.camera.position.clone().sub(pos).setY(0).normalize(), pos) : this.floor;
    const hit = ray.ray.intersectPlane(plane, new THREE.Vector3()); // keep the grab offset so the toy stays under the cursor
    a.selectToy(t.id);
    this.tdrag = { t, plane, off: hit ? pos.sub(hit) : new THREE.Vector3(), moved: false };
    a.canvas.setPointerCapture(e.pointerId);
  };
  private canvasMove = (e: PointerEvent) => {
    const a = this.engine; if (a.mode !== 'edit' || a.tab !== 'scene') return;
    const ray = a.setNdc(e), d = this.tdrag;
    if (d) {
      const hit = ray.ray.intersectPlane(d.plane, new THREE.Vector3())?.add(d.off); if (!hit) return;
      const t = d.t, ax = this.dragAxis, r2 = (v: number) => Math.round(v * 100) / 100;
      if (ax === 'free' || ax === 'x') t.x = r2(clamp(hit.x, -7.5, 7.5));
      if (ax === 'free' || ax === 'z') t.z = r2(clamp(hit.z, -6, 6));
      if (ax === 'y') t.y = r2(clamp(hit.y, 0, 1.5));
      d.moved = true; a.toys.sync(t); this.emitLive(); return;
    }
    a.canvas.style.cursor = a.toys.pick(ray) ? 'grab' : 'default';
  };
  private canvasUp = () => { if (this.tdrag?.moved) this.engine.commit(); this.tdrag = null; };
  private canvasWheel = (e: WheelEvent) => {
    const a = this.engine, t = this.selToy(); if (a.mode !== 'edit' || a.tab !== 'scene' || !t || !e.shiftKey) return;
    e.preventDefault(); t.ry = ((t.ry || 0) + (e.deltaY || e.deltaX) * .004) % (Math.PI * 2); a.toys.sync(t); this.emitLive(); this.commitSoon();
  };
  addToy(type: string) {
    const a = this.engine, def = a.theme.toys[type]; if (!def) return;
    const [x, z] = a.theme.randomSpot();
    const t: Toy = { id: uid('t'), type, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, y: 0, ry: Math.round(Math.random() * 6 * 100) / 100, s: 1, props: deepClone(def.props) };
    a.doc.toys.push(t); a.toys.add(t); a.toys.hop(t.id); a.selectToy(t.id); a.commit();
  }
  /** Toy list click: select and hop. */
  pickToy(id: string) { this.engine.selectToy(id); this.engine.toys.hop(id); }
  toyOp(op: 'del' | 'dup' | 'hop') {
    const a = this.engine, t = this.selToy(); if (!t) return;
    if (op === 'hop') { a.toys.hop(t.id); return; }
    if (op === 'del') { a.doc.toys.splice(a.doc.toys.indexOf(t), 1); a.toys.remove(t.id); a.selectToy(null); }
    if (op === 'dup') { const c = { ...deepClone(t), id: uid('t'), x: t.x + .5, z: t.z + .3 }; a.doc.toys.push(c); a.toys.add(c); a.selectToy(c.id); }
    a.commit();
  }

  /* ================= website & theme tab ================= */
  chatIcon() { this.pickImages(ups => { const c = this.engine.doc.chat; if (!ups[0]) return; c.icon = 'image'; c.iconImage = ups[0].ref; this.engine.commit(); }, false); }
  exportJSON() { void exportJSON(this.engine); }
  importJSON() {
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'application/json,.json';
    f.onchange = async () => {
      const file = f.files?.[0]; if (!file) return;
      const a = this.engine;
      try { a.applyDoc(await a.store.importDoc(JSON.parse(await file.text()))); a.commit(); a.saveSoon(); a.toast('Đã nhập sách ✓'); }
      catch (e) { a.toast(e instanceof ApiError ? e.message : 'File JSON không hợp lệ'); }
    };
    f.click();
  }
  async resetTemplate() {
    if (!await ask('Khôi phục toàn bộ sách về mẫu ban đầu của chủ đề? Ảnh đã tải lên vẫn được giữ. (Có thể Ctrl+Z)', 'Khôi phục')) return;
    const a = this.engine; a.applyDoc(parseDoc(a.theme.defaultDoc(a.theme))); a.commit(); a.toast('Đã khôi phục mẫu');
  }
}

/** Downloads the open book as a self-contained JSON file (editor panel and account menu). */
export async function exportJSON(a: Engine) {
  try {
    const d = await a.store.exportDoc(a.doc); downloadJSON(d, `${SITE_BRAND}-book.json`);
    if ([...trackRefs(a.doc)].some(isUpload)) a.toast('Đã xuất sách. Lưu ý: bài nhạc và lời nhắn ghi âm bạn tải lên không nằm trong tệp JSON.');
  }
  catch { a.toast('Không xuất được sách (cần có mạng để tải ảnh)'); }
}
