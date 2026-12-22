// The 3D picture book: hard cover + N paper leaves with a page-curl deformation.
// Every page surface is a CanvasTexture painted from document data by render.ts.
import * as THREE from 'three';
import { clamp, lerp, ease, PX, PY, PW, PH, SEG, E, CT, CW, CH, COVER_H, type Doc, type Surface } from '@bs/shared';
import { mkCanvas, type Ctx2D } from './canvas';
import { renderPage, isAnimated, type RenderCtx } from './render';
import { disposeTree } from './dispose';
import type { Theme } from '../themes/types';

/** k = canvas pixels per page unit: SHARP on the open spread (2× on every page lagged), 1 on the NEAR spreads around it, FAR on the rest (a long book kept every page at full size). */
export interface PageSurface { id: string; cv: HTMLCanvasElement; ctx: Ctx2D; tex: THREE.CanvasTexture; t: number; k: number }
const SHARP = 2, NEAR = 2, FAR = .5;
interface Tween { from: number; to: number; start: number; dur: number }
export interface Turn { theta: number; dirty: boolean; tw: Tween | null; update(): void }
export type Side = 'cover' | 'left' | 'right';
export interface PickResult { hit: THREE.Intersection; surfId: string | null; x: number; y: number; u: number; right: boolean; back: boolean; cover: boolean }
interface MeshData { surfId?: string; back?: boolean; cover?: boolean; book?: boolean }

class Leaf implements Turn {
  theta = 0; dirty = true; tw: Tween | null = null;
  ry: number; ly: number; geo: THREE.BufferGeometry; front: THREE.Mesh; back: THREE.Mesh;
  constructor(book: Book, public k: number, public frontId: string, public backId: string) {
    this.ry = book.pageTop0 + (book.NL - k) * E; this.ly = book.coverP + k * E;
    const g = new THREE.BufferGeometry(), n = (SEG + 1) * 2;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx: number[] = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i <= SEG; i++) { const v = j * (SEG + 1) + i; uv[v * 2] = i / SEG; uv[v * 2 + 1] = j === 0 ? 1 : 0; }
    for (let i = 0; i < SEG; i++) { const a = i, b = i + 1, c = SEG + 1 + i, d = SEG + 2 + i; idx.push(a, c, b, b, c, d); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.geo = g;
    const mk = (id: string, side: THREE.Side) => {
      const s = book.surface(id); book.setMirror(s, side === THREE.BackSide);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: s.tex, side, roughness: .88, color: '#e6e1d9' }));
      m.castShadow = m.receiveShadow = true; m.userData = { surfId: id, back: side === THREE.BackSide } satisfies MeshData;
      book.group.add(m); book.pickables.push(m); return m;
    };
    this.front = mk(frontId, THREE.FrontSide); this.back = mk(backId, THREE.BackSide);
    this.update();
  }
  update() {
    const th = this.theta, bend = .75 * Math.sin(2 * th), y0 = lerp(this.ry, this.ly, th / Math.PI) + Math.sin(th) * .01;
    const p = this.geo.getAttribute('position') as THREE.BufferAttribute, ds = PW / SEG; let x = 0, y = 0;
    for (let i = 0; i <= SEG; i++) {
      if (i > 0) { const u = (i - .5) / SEG, phi = clamp(th + bend * Math.pow(u, 1.3), 0, Math.PI); x += Math.cos(phi) * ds; y += Math.sin(phi) * ds; }
      p.setXYZ(i, x, y0 + y, -PH / 2); p.setXYZ(SEG + 1 + i, x, y0 + y, PH / 2);
    }
    p.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere();
  }
}

export class Book {
  aniso: number; group = new THREE.Group();
  surfaces = new Map<string, PageSurface>(); dirty = new Set<string>(); turns: Turn[] = []; pickables: THREE.Object3D[] = [];
  spread = 0; tilt = .12; private moved = true;
  opts: { hint: boolean; skipId: string | null; liftId: string | null } = { hint: true, skipId: null, liftId: null };
  hovered: string | null = null; playAll = false; playing = new Set<string>(); private want = new Set<string>(); frameAcc = 0;
  /** After a surface is repainted (the video player re-takes its base layer). */
  onPaint: (id: string) => void = () => {};
  /** The surface a clip plays on: kept 1× like animated pages (its texture is re-uploaded at 24 fps). */
  videoSurf: string | null = null;
  /** The voice note playing and the surface it is on; its page repaints only when another waveform bar fills (stays sharp). */
  private voice: { id: string; p: number; surf: string } | null = null; private voiceKey = '';
  doc!: Doc; theme!: Theme;
  NL = 1; MAXS = 1; pageTop0 = 0; coverP = 0;
  leaves: Leaf[] = []; spine!: THREE.Mesh; coverPivot!: THREE.Group;

  constructor(public scene: THREE.Scene, renderer: THREE.WebGLRenderer, private assetUrl: RenderCtx['assetUrl']) {
    this.aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), matchMedia('(pointer: coarse)').matches ? 2 : 4);
    scene.add(this.group);
  }
  surface(id: string, w = PX, h = PY): PageSurface {
    let s = this.surfaces.get(id);
    if (!s) {
      const [cv, ctx] = mkCanvas(w, h), t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso;
      s = { id, cv, ctx, tex: t, t: 1.4, k: 1 }; this.surfaces.set(id, s);
    }
    return s;
  }
  setMirror(s: PageSurface, m: boolean) {
    const t = s.tex; t.wrapS = m ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.repeat.x = m ? -1 : 1; t.offset.x = m ? 1 : 0; t.needsUpdate = true;
  }
  data(id: string): Surface | undefined { return id === 'cover' ? this.doc.cover : this.doc.pages.find(p => p.id === id); }
  pageIndex(id: string) { return this.doc.pages.findIndex(p => p.id === id); }
  spreadOfPage(i: number) { return i < 0 ? 0 : i % 2 === 0 ? i / 2 + 1 : (i + 1) / 2 + 1; }

  build(doc: Doc, theme: Theme) {
    this.doc = doc; this.theme = theme; this.moved = true;
    disposeTree(this.group, false); // surface textures are kept across builds
    this.group.clear(); this.pickables = [];
    const keep = new Set(['cover', 'endpaper', 'endpaperM', ...doc.pages.map(p => p.id)]);
    for (const [id, s] of this.surfaces) if (!keep.has(id)) { s.tex.dispose(); this.surfaces.delete(id); }

    const n = doc.pages.length;
    this.NL = Math.max(1, Math.ceil(n / 2));
    this.MAXS = n % 2 === 0 ? this.NL + 1 : this.NL;
    this.pageTop0 = CT + 0.001; this.coverP = this.pageTop0 + this.NL * E + 0.0015;

    const bk = doc.book;
    const cloth = new THREE.MeshStandardMaterial({ color: bk.cloth || '#2569c2', roughness: .8 });
    for (const id of ['endpaper', 'endpaperM']) { const s = this.surface(id); this.setMirror(s, id === 'endpaperM'); theme.backgrounds.endpaper!.draw(s.ctx, PX, PY, 0); s.tex.needsUpdate = true; }
    const endTex = this.surface('endpaper').tex;
    const endMat = () => new THREE.MeshStandardMaterial({ map: endTex, roughness: .9 });

    const board = new THREE.Mesh(new THREE.BoxGeometry(CW, CT, CH), [cloth, cloth, endMat(), cloth, cloth, cloth]);
    board.position.set(CW / 2 - .01, CT / 2, 0); board.castShadow = board.receiveShadow = true; board.userData = { book: true } satisfies MeshData;
    const pageBlock = new THREE.Mesh(new THREE.BoxGeometry(PW - .004, .0015, PH - .004),
      [0, 1, 2, 3, 4, 5].map(i => i === 2 ? endMat() : new THREE.MeshStandardMaterial({ color: '#f3e6c8', roughness: 1 })));
    pageBlock.position.set(PW / 2, CT - .0005, 0);
    this.spine = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1, CH), new THREE.MeshStandardMaterial({ color: bk.spine || '#E2452C', roughness: .7 }));
    this.spine.position.x = -0.012; this.spine.castShadow = true;
    this.group.add(board, pageBlock, this.spine);

    this.coverPivot = new THREE.Group(); this.coverPivot.position.set(0, this.coverP, 0); this.group.add(this.coverPivot);
    const cs = this.surface('cover', PX, COVER_H);
    const coverBox = new THREE.Mesh(new THREE.BoxGeometry(CW, CT, CH),
      [cloth, cloth, new THREE.MeshStandardMaterial({ map: cs.tex, roughness: .7 }), endMat(), cloth, cloth]);
    coverBox.position.set(CW / 2 - .01, CT / 2, 0); coverBox.castShadow = coverBox.receiveShadow = true;
    coverBox.userData = { surfId: 'cover', cover: true } satisfies MeshData; this.coverPivot.add(coverBox);
    const pivot = this.coverPivot;
    const coverTurn: Turn = { theta: 0, dirty: true, tw: null, update() { pivot.rotation.z = this.theta; } };
    this.pickables.push(coverBox, board);

    const leaves: Leaf[] = [];
    for (let k = 1; k <= this.NL; k++) {
      const f = doc.pages[2 * k - 2]!, b = doc.pages[2 * k - 1];
      leaves.push(new Leaf(this, k, f.id, b ? b.id : 'endpaperM'));
    }
    this.leaves = leaves;
    this.turns = [coverTurn, ...leaves];
    this.spread = clamp(this.spread, 0, this.MAXS);
    this.turns.forEach((t, i) => { t.theta = i < this.spread ? Math.PI : 0; t.tw = null; t.dirty = true; });
    doc.pages.forEach((p, i) => this.resize(this.surface(p.id), this.scaleFor(p.id, i)));
    this.paintAll();
  }
  dispose() {
    disposeTree(this.group, false);
    for (const s of this.surfaces.values()) s.tex.dispose();
    this.surfaces.clear(); this.group.clear(); this.scene.remove(this.group);
  }

  /* ---- painting ---- */
  markDirty(id: string | null | undefined) { if (id) this.dirty.add(id); }
  markAll() { this.dirty.add('cover'); this.doc.pages.forEach(p => this.dirty.add(p.id)); }
  paint(id: string, playing = false) {
    const data = this.data(id); if (!data) return;
    const s = this.surface(id, PX, id === 'cover' ? COVER_H : PY);
    renderPage(s.ctx, data, { theme: this.theme, doc: this.doc, assetUrl: this.assetUrl, t: s.t, playing, hint: this.opts.hint && id !== 'cover', surfId: id, skipId: this.opts.skipId, liftId: this.opts.liftId, scale: s.k, voice: this.voice });
    s.tex.needsUpdate = true; this.onPaint(id);
  }
  setVoice(v: { id: string; p: number; surf: string } | null) {
    const key = v ? `${v.id}:${Math.floor(v.p * 64)}` : '';
    if (key === this.voiceKey) return;
    this.markDirty(this.voice?.surf); this.voice = v; this.voiceKey = key; this.markDirty(v?.surf);
  }
  /** The scale page `i` (−1 = cover) should have on the current spread. Animating pages (and the page a clip plays on) stay 1×:
   *  avoids reallocating/uploading 4× the pixels on hover or at 30 fps. */
  private scaleFor(id: string, i: number) {
    const d = Math.abs(this.spreadOfPage(i) - this.spread);
    return d === 0 && !isAnimated(this.data(id)) && id !== this.videoSurf ? SHARP : d <= NEAR || i < 0 ? 1 : FAR;
  }
  /** Resizing blanks the canvas: the caller repaints it. The GPU texture is reallocated at the new size. */
  private resize(s: PageSurface, k: number): boolean {
    if (s.k === k) return false;
    const w = s.cv.width / s.k, h = s.cv.height / s.k;
    s.cv.width = w * k; s.cv.height = h * k; s.k = k; s.tex.dispose(); return true;
  }
  private setScale(s: PageSurface, k: number): boolean {
    if (!this.resize(s, k)) return false;
    this.paint(s.id, this.playing.has(s.id)); this.dirty.delete(s.id); return true;
  }
  paintAll() { this.markAll(); this.flush(true); }
  /** Repaints the dirty pages: those on the open spread now, the others one per call (a long book froze for half a second). */
  flush(all = false): boolean {
    if (!this.dirty.size) return false;
    const vis = this.visibleSurfaces(); let hidden = 1;
    for (const id of this.dirty) {
      const playing = this.playing.has(id);
      if (!all && !playing && !vis.some(v => v.id === id) && hidden-- <= 0) continue;
      this.paint(id, playing); this.dirty.delete(id);
    }
    return true;
  }

  // hovered / previewed pages play their animations at 30 fps
  tick(dt: number, paused: boolean): boolean {
    const want = this.want, vis = this.visibleSurfaces(); want.clear();
    if (!paused) {
      if (this.playAll) { for (const v of vis) if (isAnimated(this.data(v.id))) want.add(v.id); }
      else if (this.hovered && isAnimated(this.data(this.hovered))) want.add(this.hovered);
    }
    for (const id of this.playing) if (!want.has(id)) { this.playing.delete(id); this.dirty.add(id); }
    for (const id of want) { this.playing.add(id); this.surface(id).t += dt; }
    this.frameAcc += dt;
    if (this.frameAcc > 1 / 30) { this.frameAcc = 0; for (const id of this.playing) this.dirty.add(id); }
    // one resize per frame: each one costs a repaint and an upload, together they made the turn stutter. While a page turns only FAR pages
    // about to show (a jump over many spreads) grow to 1×; shortcut: the pages flying past in such a jump stay FAR, include them if it shows
    let resized = false; const turning = this.isTurning(), pages = this.doc.pages;
    for (let i = -1; i < pages.length && !resized; i++) {
      const id = i < 0 ? 'cover' : pages[i]!.id, s = this.surfaces.get(id); if (!s) continue;
      const k = this.scaleFor(id, i); if (!turning || (s.k < 1 && k >= 1)) resized = this.setScale(s, turning ? 1 : k);
    }
    return this.flush() || resized;
  }

  /* ---- turning ---- */
  goTo(s: number) {
    s = clamp(s, 0, this.MAXS); if (s === this.spread) return false;
    const now = performance.now() / 1000, dir = s > this.spread ? 1 : -1, list: number[] = [];
    if (dir > 0) for (let i = this.spread; i < s; i++) list.push(i); else for (let i = this.spread - 1; i >= s; i--) list.push(i);
    list.forEach((idx, k) => { const t = this.turns[idx]!; t.tw = { from: t.theta, to: dir > 0 ? Math.PI : 0, start: now + k * .13, dur: idx === 0 ? 1.1 : .9 }; });
    this.spread = s; return true;
  }
  isTurning() { return this.turns.some(t => t.tw || (t.theta > 1e-3 && t.theta < Math.PI - 1e-3)); }
  /** Returns true when the book moved this frame (turn / open / tilt / rebuild): shadows need re-rendering. */
  update(dt: number, flat: boolean) {
    const now = performance.now() / 1000; let moved = this.moved; this.moved = false;
    for (const t of this.turns) {
      if (t.tw) { const p = clamp((now - t.tw.start) / t.tw.dur, 0, 1); if (p > 0) { t.theta = lerp(t.tw.from, t.tw.to, ease(p)); t.dirty = true; } if (p >= 1) t.tw = null; }
      if (t.dirty) { t.update(); t.dirty = false; moved = true; }
    }
    const open = this.turns[0]!.theta / Math.PI, tilt0 = this.tilt;
    this.tilt += ((flat ? 0 : .12) - this.tilt) * (1 - Math.exp(-dt * 5)); if (Math.abs(this.tilt - tilt0) > 1e-5) moved = true;
    this.group.position.x = -CW / 2 * (1 - open) * .98; this.group.rotation.y = this.tilt * (1 - open);
    // closed: spine top sits just under the cover's top face — coplanar faces z-fight (edge flicker)
    this.spine.scale.y = lerp(this.coverP + CT - .002, this.pageTop0, open); this.spine.position.y = this.spine.scale.y / 2;
    if (moved) this.group.updateMatrixWorld(true); // unchanged otherwise (open/tilt/spine only move when `moved`)
    return moved;
  }

  /* ---- geometry queries ---- */
  visibleSurfaces(): { id: string; side: Side }[] {
    const s = this.spread, pages = this.doc.pages, out: { id: string; side: Side }[] = [];
    if (s === 0) return [{ id: 'cover', side: 'cover' }];
    const L = pages[2 * s - 3], Rp = pages[2 * s - 2];
    if (L) out.push({ id: L.id, side: 'left' });
    if (Rp) out.push({ id: Rp.id, side: 'right' });
    return out;
  }
  // world-space corners TL, TR, BR, BL of a visible surface (canvas orientation)
  corners(side: Side) {
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    let pts: THREE.Vector3[], m = this.group.matrixWorld;
    if (side === 'cover') { m = this.coverPivot.matrixWorld; pts = [V(-.01, CT, -CH / 2), V(CW - .01, CT, -CH / 2), V(CW - .01, CT, CH / 2), V(-.01, CT, CH / 2)]; }
    else if (side === 'right') { const lf = this.leaves[this.spread - 1]; const yy = lf ? lf.ry : this.pageTop0; pts = [V(0, yy, -PH / 2), V(PW, yy, -PH / 2), V(PW, yy, PH / 2), V(0, yy, PH / 2)]; }
    else { const lf = this.leaves[this.spread - 2]; const yy = lf ? lf.ly : this.coverP; pts = [V(-PW, yy, -PH / 2), V(0, yy, -PH / 2), V(0, yy, PH / 2), V(-PW, yy, PH / 2)]; }
    return pts.map(p => p.applyMatrix4(m));
  }
  pick(ray: THREE.Raycaster): PickResult | null {
    const h = ray.intersectObjects(this.pickables, false)[0]; if (!h) return null;
    const ud = h.object.userData as MeshData;
    let surfId = ud.surfId || null;
    if (ud.cover && h.face?.materialIndex !== 2) surfId = null;
    if (surfId === 'endpaperM') surfId = null;
    const s = surfId ? this.surface(surfId) : null;
    const u = h.uv ? (ud.back ? 1 - h.uv.x : h.uv.x) : 0, v = h.uv ? 1 - h.uv.y : 0;
    return { hit: h, surfId, x: s ? u * s.cv.width / s.k : 0, y: s ? v * s.cv.height / s.k : 0, u, right: this.group.worldToLocal(h.point.clone()).x > 0, back: !!ud.back, cover: !!ud.cover || !!ud.book };
  }
}
