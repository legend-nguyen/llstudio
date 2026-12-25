// Canvas-px geometry for elements: hit testing and move snapping.
import type { Element, ElementBase } from './types';

type Box = Pick<ElementBase, 'x' | 'y' | 'w' | 'h' | 'rot'>;

/** Point in element-local px (0..w, 0..h), undoing the rotation around the centre. */
export function toLocal(el: Box, x: number, y: number): [number, number] {
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2, a = -(el.rot || 0) * Math.PI / 180;
  const dx = x - cx, dy = y - cy;
  return [dx * Math.cos(a) - dy * Math.sin(a) + el.w / 2, dx * Math.sin(a) + dy * Math.cos(a) + el.h / 2];
}
/** Topmost visible element under (x, y); in edit mode locked elements are skipped. */
export function hitTest<E extends Element>(data: { elements: E[] }, x: number, y: number, edit = false): { el: E; lx: number; ly: number } | null {
  for (let i = data.elements.length - 1; i >= 0; i--) {
    const el = data.elements[i]!; if (el.hidden || (edit && el.locked)) continue;
    const [lx, ly] = toLocal(el, x, y);
    if (lx >= 0 && ly >= 0 && lx <= el.w && ly <= el.h) return { el, lx, ly };
  }
  return null;
}
/** Snap lines while moving: surface edges/centre + edges/centres of the other visible elements (unrotated boxes). */
export function snapCandidates(elements: Element[], excludeId: string, W: number, H: number) {
  const others = elements.filter(q => q.id !== excludeId && !q.hidden);
  return {
    xs: [0, W / 2, W, ...others.flatMap(q => [q.x, q.x + q.w / 2, q.x + q.w])],
    ys: [0, H / 2, H, ...others.flatMap(q => [q.y, q.y + q.h / 2, q.y + q.h])],
  };
}
/** Snaps start/centre/end of [v, v+size] to the nearest target within thr; `guide` = the target line hit. */
export function snapAxis(v: number, size: number, targets: number[], thr: number): { v: number; guide: number | null } {
  let best: { df: number; t: number } | null = null;
  for (const off of [0, size / 2, size]) for (const t of targets) { const df = t - (v + off); if (Math.abs(df) < thr && (!best || Math.abs(df) < Math.abs(best.df))) best = { df, t }; }
  return best ? { v: v + best.df, guide: best.t } : { v, guide: null };
}
