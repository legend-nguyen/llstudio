// Canvas helpers from legacy/src/core/util.js.
export type Ctx2D = CanvasRenderingContext2D;
// iOS 15 / Chrome < 99 have WebGL2 but no roundRect: every page would throw. Radii used here: a number or [tl, tr, br, bl].
if (typeof CanvasRenderingContext2D !== 'undefined' && !('roundRect' in CanvasRenderingContext2D.prototype)) {
  (CanvasRenderingContext2D as { prototype: Ctx2D }).prototype.roundRect = function (this: Ctx2D, x, y, w, h, r = 0) {
    const m = Math.min(Math.abs(w), Math.abs(h)) / 2, s = Math.sign(w), [a, b, c, d] = (Array.isArray(r) ? r : [r, r, r, r]).map(v => Math.min(v as number, m)) as [number, number, number, number];
    this.moveTo(x + a * s, y); this.arcTo(x + w, y, x + w, y + h, b); this.arcTo(x + w, y + h, x, y + h, c); this.arcTo(x, y + h, x, y, d); this.arcTo(x, y, x + w, y, a); this.closePath();
  };
}
export const mkCanvas = (w: number, h: number): [HTMLCanvasElement, Ctx2D] => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); if (!x) throw new Error('Canvas 2D không khả dụng');
  return [c, x];
};
export const rrect = (c: Ctx2D, x: number, y: number, w: number, h: number, r?: number) => { w = Math.max(0, w); h = Math.max(0, h); c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r || 0, w / 2, h / 2))); };
