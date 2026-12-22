// Book, camera and renderer constants. PX/PY are document coordinates: changing them breaks every saved doc.
/** Page canvas size in page units (document coordinates). */
export const PX = 1024, PY = 640;
/** Book geometry (world units): page width/height, curl segments, leaf gap, cover thickness, cover board size. */
export const PW = 1.6, PH = 1.0, SEG = 40, E = 0.0035, CT = 0.035, CW = PW + 0.05, CH = PH + 0.08;
/** Cover canvas height — keeps the board's aspect. */
export const COVER_H = Math.round(PX * CH / CW);
/** Camera (legacy main.js): fov, near, far; up = (0,0,−1) in every view. */
export const CAMERA_FOV = 35, CAMERA_NEAR = 0.05, CAMERA_FAR = 60;
export const CAMERA_UP = [0, 0, -1] as const;
/** Renderer (legacy main.js): ACES filmic exposure; PCF soft shadows on. */
export const TONE_MAPPING_EXPOSURE = 1.05;
/** Adaptive quality, stepped down by the render loop while frames are slow (< ~45 fps): `dpr` caps the renderer pixel ratio,
 *  `shadow` = shadow map size (applied at once), `tex` = room floor canvas size and `fx` = particle count factor (both read
 *  when a theme environment is built). (A split pass — scenery low-res, book full-res — measured no faster: the open book
 *  fills ~half the screen and was drawn twice.) */
export const QUALITY_LEVELS = [
  { dpr: 2, shadow: 2048, tex: 2048, fx: 1, label: 'Nét nhất' }, { dpr: 1.5, shadow: 2048, tex: 1024, fx: .75, label: 'Cân bằng' },
  { dpr: 1, shadow: 2048, tex: 1024, fx: .5, label: 'Mượt' }, { dpr: .75, shadow: 1024, tex: 1024, fx: .35, label: 'Mượt nhất' },
] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];
/** The visitor's choice, kept per device in localStorage: 'auto' or a QUALITY_LEVELS index; anything else → 'auto'. */
export type Quality = 'auto' | number;
export const parseQuality = (s: string | null): Quality => s !== null && /^\d$/.test(s) && +s < QUALITY_LEVELS.length ? +s : 'auto';
/** A step down still being judged: the level it left and that level's median frame time. */
export type QualityProbe = { from: number; med: number } | null;
/** Auto-quality verdict for one window of frames (`med` = median frame time in s, so page-turn hitches don't count).
 *  Steps down while < ~45 fps, then keeps the step only if it made frames ≥ 15 % faster; otherwise goes back and `stop`s
 *  (fewer pixels didn't help: Energy Saver's 30 fps cap or a CPU-bound frame, so stay sharp). Skips levels that change neither
 *  pixels nor shadow size at this `dpr`, and goes below AUTO_MIN_DPR (or the screen's own DPR) only when still under ~24 fps: page text blurs there, but the book moves
 *  (a 30 fps cap never gets that far). */
export const AUTO_MIN_DPR = 1.5;
export function judgeQuality(q: number, med: number, probe: QualityProbe, dpr: number): { q: number; probe: QualityProbe; stop?: true } {
  if (probe) return med > probe.med * .85 ? { q: probe.from, probe: null, stop: true } : { q, probe: null };
  if (med <= 1 / 45) return { q, probe: null };
  const pr = (i: number) => Math.min(dpr, QUALITY_LEVELS[i]!.dpr), sh = (i: number) => QUALITY_LEVELS[i]!.shadow;
  let to = q + 1;
  while (to < QUALITY_LEVELS.length && pr(to) >= pr(q) && sh(to) >= sh(q)) to++;
  return to < QUALITY_LEVELS.length && (med > 1 / 24 || pr(to) >= Math.min(dpr, AUTO_MIN_DPR)) ? { q: to, probe: { from: q, med } } : { q, probe: null };
}
/** The website's own brand (nav logo, tab title). Fixed in code: doc.site.brand is ignored so no edit, import,
 *  template or theme switch can change it. */
export const SITE_BRAND = 'LLStudio';
/** Default doc.chat.placeholder (the visitor's empty letter box). */
export const CHAT_PLACEHOLDER = 'Viết lời nhắn…';
