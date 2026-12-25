// HTML overlay glued to each visible 3D page. React renders the stage DOM when the
// visible surfaces or the doc version change; the engine frame loop positions it (registerStage), the controller
// paints hover / drag previews / guides into it directly.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PX, type Element, type ImageCrop, type ImageElement } from '@bs/shared';
import { boxStyle, chipStyle, isPhoto, surfH, TEXTY } from '../../core/editing/controller';
import { clampCrop, cropOf, panCrop, placeEl, placement, toLocal, zoomCrop } from '../../core/images/crop';
import { HANDLES } from '../../core/editing/math';
import { fontCss } from '../../core/render';
import { useDoc, useEngine } from '../engineContext';
import { useUi } from '../store';
import { useCtl } from './fields';

export function StageLayer() {
  const { book } = useEngine();
  useDoc(); useUi(s => s.spread);
  return <div id="stages">{book.visibleSurfaces().map(v => <Stage key={v.id} id={v.id} />)}</div>;
}

function Stage({ id }: { id: string }) {
  const engine = useEngine(), ctl = useCtl(), { book } = engine;
  const sel = useUi(s => s.selection), inline = useUi(s => s.inline), cropping = useUi(s => s.cropping);
  const el = useRef<HTMLDivElement>(null), hov = useRef<HTMLDivElement>(null), guides = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const offE = engine.registerStage(id, el.current!), offC = ctl.registerStage(id, { el: el.current!, hov: hov.current!, guides: guides.current! });
    return () => { offE(); offC(); };
  }, [engine, ctl, id]);
  const data = book.data(id), idx = book.pageIndex(id);
  const selEl = sel.surf === id ? data?.elements.find(e => e.id === sel.id) : undefined;
  const ed = inline ? data?.elements.find(e => e.id === inline) : undefined;
  const crop = selEl && selEl.id === cropping && isPhoto(selEl) ? selEl : undefined;
  return (
    <div ref={el} className={'stage' + (sel.surf === id ? ' active' : '')} data-surf={id}
      onPointerDown={e => ctl.down(e.nativeEvent, id)} onPointerMove={e => ctl.move(e.nativeEvent, id)} onPointerUp={() => ctl.up(id)}
      onPointerLeave={() => ctl.leave(id)} onDoubleClick={e => ctl.dbl(e.nativeEvent, id)}
      onDragOver={e => { e.preventDefault(); e.stopPropagation(); el.current!.classList.add('drop'); e.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={() => el.current!.classList.remove('drop')}
      onDrop={e => { e.preventDefault(); e.stopPropagation(); el.current!.classList.remove('drop'); void ctl.drop(e.nativeEvent, id); }}>
      <div className="tag">{id === 'cover' ? '📕 Bìa sách' : `Trang ${idx + 1} · ${data?.title || ''}`}</div>
      <div className="surf" style={{ width: PX, height: surfH(id) }}>
        {/* class "layer" also picks up the layer-list styles, harmless for absolute children */}
        <div className="layer">
          <div ref={hov} className="box hov" style={{ display: 'none' }} />
          {selEl && !crop && <SelectionBox el={selEl} inline={!!inline} />}
          {selEl && !inline && !crop && <FloatingChip el={selEl} />}
          <SnapGuides ref={guides} />
        </div>
        {ed && <InlineTextEditor key={ed.id} el={ed} />}
        {crop && <CropOverlay key={crop.id + crop.src} el={crop} surf={id} />}
      </div>
    </div>
  );
}

export function SelectionBox({ el, inline }: { el: Element; inline: boolean }) {
  return (
    <div className={'box sel' + (el.locked ? ' locked' : '')} style={boxStyle(el)}>
      {!el.locked && !inline && HANDLES.map(h => <div key={h} className={'h ' + h} data-h={h} />)}
    </div>
  );
}

/** Filled by the controller while a move snaps (div.guide.v / .hz). */
export function SnapGuides({ ref }: { ref: React.Ref<HTMLDivElement> }) { return <div ref={ref} style={{ display: 'contents' }} />; }

export function FloatingChip({ el }: { el: Element }) {
  const ctl = useCtl();
  const b = (act: Parameters<typeof ctl.act>[0], title: string, ic: string) => <button data-act={act} title={title} aria-label={title} onClick={() => ctl.act(act)}>{ic}</button>;
  return (
    <div className="chip" style={chipStyle(el)}>
      {TEXTY.has(el.type) && b('edit', 'Sửa chữ (nhấp đúp)', '✎')}
      {isPhoto(el) && b('crop', 'Căn khung (nhấp đúp)', '✂')}
      {el.type === 'image' && b('img', 'Thay ảnh', '🖼')}
      {b('dup', 'Nhân bản (Ctrl+D)', '⧉')}{b('up', 'Đưa lên trên', '⬆')}{b('down', 'Đưa xuống dưới', '⬇')}
      {b('lock', 'Khoá / mở khoá', el.locked ? '🔒' : '🔓')}{b('del', 'Xoá (Delete)', '🗑')}
    </div>
  );
}

/** Textarea over a text / button / bubble; the canvas skips drawing that element meanwhile (opts.skipId). */
export function InlineTextEditor({ el }: { el: Element }) {
  const ctl = useCtl(), ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = setTimeout(() => { ref.current?.focus(); ref.current?.select(); }, 0); return () => clearTimeout(t); }, []);
  if (el.type !== 'text' && el.type !== 'button' && el.type !== 'bubble') return null;
  const bubble = el.type === 'bubble';
  const pad = bubble ? Math.max(16, el.size * .7) : 0, lh = el.size * ((el.type !== 'button' && el.lh) || (bubble ? 1.25 : 1.15));
  return (
    <textarea ref={ref} className="ed" defaultValue={el.type === 'button' ? el.label : el.text}
      style={{
        ...boxStyle(el), font: fontCss(el), lineHeight: (el.type === 'button' ? el.h : lh) + 'px',
        color: el.type === 'text' ? el.color : el.fg, textAlign: el.type === 'button' ? 'center' : el.type === 'text' ? el.align || 'left' : 'left',
        padding: `${pad * .7}px ${pad}px`, background: el.type === 'text' ? 'rgba(255,255,255,.18)' : el.bg,
        borderRadius: el.type === 'button' ? Math.min(el.radius ?? 999, el.h / 2) + 'px' : bubble ? '24px' : '0',
      }}
      onInput={e => { const ta = e.currentTarget, h = ctl.inlineInput(el, ta.value, Math.max(lh, Math.round(ta.scrollHeight))); if (h) ta.style.height = h + 'px'; }}
      onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || el.type === 'button'))) { e.preventDefault(); e.currentTarget.blur(); } e.stopPropagation(); }}
      onBlur={() => ctl.finishInline()} onPointerDown={e => e.stopPropagation()} />
  );
}

/**
 * Crop mode (phase 19): the selection box becomes the frame and the whole photo shows dimmed around it. Drag pans, wheel / pinch /
 * slider zoom around the pointer, arrows pan, + − zoom; Enter, ✓ or a click beside the photo applies (one undo step), Esc / ✕ cancels.
 * The draft lives in a ref and every move writes styles: nothing per move goes through React or the page canvas.
 */
export function CropOverlay({ el, surf }: { el: ImageElement; surf: string }) {
  const engine = useEngine(), ctl = useCtl(), src = engine.store.assetUrl(el.src, 'full');
  const root = useRef<HTMLDivElement>(null), dim = useRef<HTMLImageElement>(null), lit = useRef<HTMLImageElement>(null), zr = useRef<HTMLInputElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null), draft = useRef<ImageCrop | null>(null);
  const g = useRef({ pts: new Map<number, { x: number; y: number; fx: number; fy: number }>(), start: null as ImageCrop | null, x0: 0, y0: 0, d0: 0, z0: 1, moved: false });

  const place = () => {
    const c = draft.current; if (!c || !nat) return;
    const p = placement(nat.w, nat.h, el.w, el.h, 'cover', c), k = el.w / p.sw;
    const st = { left: -p.sx * k + 'px', top: -p.sy * k + 'px', width: nat.w * k + 'px', height: nat.h * k + 'px' };
    for (const im of [dim.current, lit.current]) if (im) Object.assign(im.style, st);
    if (zr.current && zr.current !== document.activeElement) zr.current.value = String(c.zoom);
  };
  useLayoutEffect(place);
  const set = (c: ImageCrop) => { if (nat) { draft.current = clampCrop(c, nat.w, nat.h, el.w, el.h); place(); } };
  const zoomAt = (z: number, fx = el.w / 2, fy = el.h / 2) => { const c = draft.current; if (c && nat) set(zoomCrop(c, z, fx, fy, nat.w, nat.h, el.w, el.h)); };
  const loaded = (im: HTMLImageElement) => {
    const n = { w: im.naturalWidth, h: im.naturalHeight }; if (!n.w || !n.h) return;
    // starts from what the frame shows now (a 'contain' photo switches to cover), so entering never moves the picture
    draft.current = cropOf(placeEl({ ...el, fit: 'cover' }, n.w, n.h), n.w, n.h, el.fit === 'contain' ? 1 : el.crop?.zoom ?? 1); setNat(n);
  };
  const apply = () => {
    const c = draft.current;
    if (c && nat) ctl.applyCrop(el, clampCrop(c, nat.w, nat.h, el.w, el.h)); else engine.setCropping(null);
  };
  const cancel = () => engine.setCropping(null);

  /** Pointer → page units and frame-local units (the frame may be rotated). */
  const at = (e: { clientX: number; clientY: number }) => {
    const r = root.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * PX, y = (e.clientY - r.top) / r.height * surfH(surf);
    const l = toLocal(x - el.x - el.w / 2, y - el.y - el.h / 2, el.rot || 0);
    return { x, y, fx: l.x + el.w / 2, fy: l.y + el.h / 2 };
  };
  const down = (e: React.PointerEvent) => {
    e.stopPropagation(); if ((e.target as HTMLElement).closest('.crop-bar')) return;
    const q = g.current, p = at(e); root.current!.setPointerCapture(e.pointerId); q.pts.set(e.pointerId, p);
    if (q.pts.size === 2) { const [a, b] = [...q.pts.values()]; q.d0 = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1; q.z0 = draft.current?.zoom ?? 1; }
    else { q.start = draft.current; q.x0 = p.x; q.y0 = p.y; q.moved = false; }
  };
  const move = (e: React.PointerEvent) => {
    e.stopPropagation(); const q = g.current; if (!q.pts.has(e.pointerId) || !nat) return;
    const p = at(e); q.pts.set(e.pointerId, p);
    if (q.pts.size === 2) {
      const [a, b] = [...q.pts.values()]; q.moved = true;
      zoomAt(q.z0 * (Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1) / q.d0, (a!.fx + b!.fx) / 2, (a!.fy + b!.fy) / 2); return;
    }
    if (!q.start) return;
    const d = toLocal(p.x - q.x0, p.y - q.y0, el.rot || 0); if (Math.hypot(d.x, d.y) > 2) q.moved = true;
    set(panCrop(q.start, d.x, d.y, nat.w, nat.h, el.w, el.h));
  };
  const up = (e: React.PointerEvent) => {
    e.stopPropagation(); const q = g.current; if (!q.pts.delete(e.pointerId)) return;
    if (q.pts.size) { q.start = null; return; } // lifting one finger of a pinch must not turn into a pan jump
    const c = draft.current; if (q.moved || !c || !nat) return;
    // a click beside the photo (outside its dimmed area) is done
    const p = placement(nat.w, nat.h, el.w, el.h, 'cover', c), k = el.w / p.sw, { fx, fy } = at(e);
    if (fx < -p.sx * k || fy < -p.sy * k || fx > (nat.w - p.sx) * k || fy > (nat.h - p.sy) * k) apply();
  };
  // wheel needs preventDefault (no page / browser zoom), which React's passive wheel listener can't do; keys are window-wide meanwhile
  useEffect(() => {
    const r = root.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const c = draft.current, p = at(e); if (c) zoomAt(c.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 33 : 1) * .002), p.fx, p.fy); };
    const key = (e: KeyboardEvent) => {
      const c = draft.current, typing = (e.target as HTMLElement | null)?.closest?.('input'), s = e.shiftKey ? 40 : 8;
      const pan: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] };
      if (e.key === 'Enter') apply(); else if (e.key === 'Escape') cancel();
      else if (typing || !c || !nat) return;
      else if (pan[e.key]) set(panCrop(c, pan[e.key]![0], pan[e.key]![1], nat.w, nat.h, el.w, el.h));
      else if (e.key === '+' || e.key === '=') zoomAt(c.zoom * 1.1);
      else if (e.key === '-') zoomAt(c.zoom / 1.1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    r.addEventListener('wheel', wheel, { passive: false }); addEventListener('keydown', key, true);
    return () => { r.removeEventListener('wheel', wheel); removeEventListener('keydown', key, true); };
  }); // re-bound every render: the handlers read `nat`

  const hidden = nat ? undefined : { visibility: 'hidden' as const };
  return (
    <div ref={root} className="crop-mode" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={e => e.stopPropagation()}>
      <div className="crop-box" style={boxStyle(el)}>
        <img ref={dim} src={src} crossOrigin="anonymous" alt="" draggable={false} style={hidden} onLoad={e => loaded(e.currentTarget)} />
        <div className="crop-frame" style={{ borderRadius: el.radius || 0 }}><img ref={lit} src={src} crossOrigin="anonymous" alt="" draggable={false} style={hidden} /></div>
      </div>
      <div className="chip crop-bar" style={chipStyle(el)} onPointerDown={e => e.stopPropagation()}>
        <button onClick={apply} title="Áp dụng (Enter)" aria-label="Áp dụng căn khung">✓</button>
        <input ref={zr} type="range" min={1} max={5} step={.01} defaultValue={1} aria-label="Phóng to ảnh trong khung" onInput={e => zoomAt(+e.currentTarget.value)} />
        <button onClick={() => set({ zoom: 1, cx: .5, cy: .5 })} title="Đặt lại" aria-label="Đặt lại khung">↺</button>
        <button onClick={cancel} title="Huỷ (Esc)" aria-label="Huỷ căn khung">✕</button>
      </div>
    </div>
  );
}
