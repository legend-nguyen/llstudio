// Pure maths of the stage gestures, all in canvas px. No DOM.
import { snapAxis, snapCandidates, toLocal, type Element, type ElementBase } from '@bs/shared';

type Box = Pick<ElementBase, 'x' | 'y' | 'w' | 'h' | 'rot'>;
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: (Handle | 'rot')[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot'];
/** Snap lines hit by a move: `v` vertical line at x, `h` horizontal line at y. */
export interface Guides { v: number | null; h: number | null }

/** Move `o` (the element at drag start) to (nx, ny); snaps to surface + other elements within `thr` (null = Alt, no snap). */
export function moveBox(o: Element, nx: number, ny: number, elements: Element[], W: number, H: number, thr: number | null) {
  if (thr == null) return { x: Math.round(nx), y: Math.round(ny), guides: { v: null, h: null } as Guides };
  const c = snapCandidates(elements, o.id, W, H), sx = snapAxis(nx, o.w, c.xs, thr), sy = snapAxis(ny, o.h, c.ys, thr);
  return { x: Math.round(sx.v), y: Math.round(sy.v), guides: { v: sx.guide, h: sy.guide } as Guides };
}

/** Rotation (deg, −180..180) that points the top handle at (x, y); Shift = 15° steps, else soft snap to 0/±90/180 within 4°. */
export function rotateTo(o: Box, x: number, y: number, shift: boolean) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  let ang = Math.atan2(y - cy, x - cx) * 180 / Math.PI + 90; ang = ((ang + 540) % 360) - 180;
  if (shift) ang = Math.round(ang / 15) * 15; else for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(ang - s) < 4) ang = s;
  return Math.round(ang * 10) / 10;
}

/** Drag handle `h` of `o` (box at drag start) to canvas point (x, y), in the rotated local frame: the opposite
 *  edge / corner stays fixed on the page. Min 16 px; `keepRatio` applies to corner handles. */
export function resizeBox(o: Box, h: Handle, x: number, y: number, keepRatio: boolean) {
  const [lx, ly] = toLocal(o, x, y), min = 16;
  let x0 = 0, y0 = 0, x1 = o.w, y1 = o.h;
  if (h.includes('w')) x0 = Math.min(lx, x1 - min); if (h.includes('e')) x1 = Math.max(lx, x0 + min);
  if (h.includes('n')) y0 = Math.min(ly, y1 - min); if (h.includes('s')) y1 = Math.max(ly, y0 + min);
  if (keepRatio && h.length === 2) {
    const k = Math.max((x1 - x0) / o.w, (y1 - y0) / o.h), nw = o.w * k, nh = o.h * k;
    if (h.includes('w')) x0 = x1 - nw; else x1 = x0 + nw; if (h.includes('n')) y0 = y1 - nh; else y1 = y0 + nh;
  }
  const nw = x1 - x0, nh = y1 - y0, dx = (x0 + x1) / 2 - o.w / 2, dy = (y0 + y1) / 2 - o.h / 2, a = (o.rot || 0) * Math.PI / 180;
  const cx = o.x + o.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), cy = o.y + o.h / 2 + dx * Math.sin(a) + dy * Math.cos(a);
  return { w: Math.round(nw), h: Math.round(nh), x: Math.round(cx - nw / 2), y: Math.round(cy - nh / 2) };
}
