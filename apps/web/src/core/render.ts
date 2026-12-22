// Draws a page (cover or inner page) of the document into a 2D canvas. Port of legacy/src/core/render.js —
// same numbers, same drawing order. Hit testing moved to @bs/shared (geometry.ts).
import { expandTokens, type Anim, type ImageSize, type Background, type Doc, type Element, type FontKey, type ImageElement, type Surface, type TocElement, type VideoElement, type VoiceElement } from '@bs/shared';
import type { Theme } from '../themes/types';
import { rrect, type Ctx2D } from './canvas';
import { imageVariant, placeEl, placement } from './images/crop';
import { hasFilter } from './images/filters';
import { clearPhotos, filteredPhoto } from './images/photo';

export const FONTS: Record<FontKey, string> = { display: '"Inter Tight"', body: 'Inter', serif: '"Playfair Display"', mono: '"JetBrains Mono"', fun: '"Baloo 2"', script: '"Dancing Script"', hand: '"Patrick Hand"', brush: '"Water Brush"' };
export const FONT_OPTIONS: [FontKey, string][] = [['display', 'Inter Tight · đậm'], ['body', 'Inter · thường'], ['serif', 'Playfair · nghiêng'], ['mono', 'JetBrains Mono'], ['fun', 'Baloo 2 · vui nhộn'], ['script', 'Dancing Script · viết tay'], ['hand', 'Patrick Hand · ghi chú'], ['brush', 'Water Brush · thư pháp']];
export const ANIMS: [Anim, string][] = [['none', 'Không'], ['float', 'Lơ lửng'], ['wiggle', 'Lắc lư'], ['spin', 'Xoay tròn'], ['pulse', 'Nhịp đập'], ['bounce', 'Nảy']];
interface FontSpec { italic?: boolean | undefined; weight?: number | undefined; size: number; font?: FontKey | undefined }
export const fontCss = (o: FontSpec, scale = 1) => `${o.italic ? 'italic ' : ''}${o.weight || 400} ${o.size * scale}px ${(o.font && FONTS[o.font]) || FONTS.body}`;

export interface RenderCtx {
  theme: Theme; doc: Doc;
  /** DocStore.assetUrl — resolves `asset:<id>` (full or thumb), passes other refs through. */
  assetUrl: (ref: string, size?: ImageSize) => string;
  t?: number; playing?: boolean; hint?: boolean; surfId?: string; skipId?: string | null;
  /** View-mode hover: this photo is drawn lifted (raised, with a shadow) as a click target. */
  liftId?: string | null;
  /** Canvas pixels per page unit; default 1. */
  scale?: number;
  /** The voice note playing (phase 20a): its waveform shows progress p (0–1). */
  voice?: { id: string; p: number } | null;
}

/** Resolves when the eager page fonts (index.html) are loaded, or after 2.5 s at most. */
const FONT_PROBES = ['800 40px "Inter Tight"', '400 20px Inter', 'italic 400 30px "Playfair Display"', '500 14px "JetBrains Mono"', '700 30px "Baloo 2"'];
const sheetReady = () => new Promise<unknown>(r => { const l = document.getElementById('fonts') as HTMLLinkElement | null; if (!l || l.media === 'all') r(0); else { l.addEventListener('load', r); l.addEventListener('error', r); } });
export const fontsReady = () => Promise.race([
  sheetReady().then(() => Promise.all(FONT_PROBES.map(f => document.fonts.load(f, 'Aă')))),
  new Promise(r => setTimeout(r, 2500)),
]).catch(() => {});
let early: Promise<unknown> | undefined;
/** First thing on page load: the downloads start while the account and the book load, and their 2.5 s start counting. */
export const startFonts = () => { void fontsReady(); early = new Promise(r => setTimeout(r, 2500)); };
/** That running wait, once: it caps the font wait of the page's first book (late fonts repaint it). Later books wait in full. */
export const earlyFontWait = () => { const p = early; early = undefined; return p ?? new Promise<never>(() => {}); };

// Decorative page / 3D-scene fonts left out of index.html's render-blocking stylesheet: fetched once a book or theme needs them.
const LAZY_FONTS: Partial<Record<FontKey, [query: string, probe: string]>> = {
  script: ['Dancing+Script:wght@400;500;600;700', '600 30px "Dancing Script"'],
  hand: ['Patrick+Hand', '400 30px "Patrick Hand"'],
  brush: ['Water+Brush', '400 30px "Water Brush"'],
};
const fontSheets = new Map<FontKey, Promise<void>>(), loadedFonts = new Set<FontKey>();
export const hasFont = (k: FontKey | undefined) => !k || !LAZY_FONTS[k] || loadedFonts.has(k);
/** Font keys a doc draws with ('hand' for any voice element: the cassette label). */
export function usedFonts(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach(x => usedFonts(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    if (k === 'font' && typeof x === 'string') out.add(x); else if (k === 'type' && x === 'voice') out.add('hand'); else usedFonts(x, out);
  }
  return out;
}
function ensureFont(k: FontKey): Promise<void> {
  const spec = LAZY_FONTS[k];
  if (!spec || typeof document === 'undefined' || !document.head) return Promise.resolve();
  let p = fontSheets.get(k);
  if (!p) {
    p = new Promise<void>(res => {
      document.head.append(Object.assign(document.createElement('link'), {
        rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${spec[0]}&display=swap`,
        onload: () => void document.fonts.load(spec[1], 'Aă').then(() => { loadedFonts.add(k); res(); }, () => res()),
        onerror: () => { fontSheets.delete(k); res(); },
      }));
    });
    fontSheets.set(k, p);
  }
  return p;
}
/** Ensures any decorative font `doc` or `theme` (mailbox, couplets, porch plaque) uses is fetched and ready (waits ≤ `ms`). */
export const loadFonts = (doc: unknown, theme?: Pick<Theme, 'ui'>, ms = 2500) => {
  const used = usedFonts(doc), m = theme?.ui.mailbox;
  if (m) used.add(m.nameFont).add(m.bodyFont);
  return Promise.race([Promise.all([...used].map(k => ensureFont(k as FontKey))), new Promise(r => setTimeout(r, ms))]).then(() => {});
};

/* ---------- images ---------- */
/** Frames up to this many canvas px on both sides draw the 320 px thumb. */
export const THUMB_PX = 320;
// keyed by ref, not URL: a re-signed bucket URL never reloads an image already drawn
const cache = new Map<string, HTMLImageElement>();
let onLoad: (src: string) => void = () => {};
export const onImageLoaded = (f: (src: string) => void) => { onLoad = f; };
export const clearImages = () => { cache.clear(); tocLayout.clear(); clearPhotos(); };
// an image is drawn only once decoded off the main thread: the first drawImage of a merely loaded one decodes synchronously (jank on a page repaint)
const settled = new WeakMap<HTMLImageElement, Promise<void>>(), decoded = new WeakSet<HTMLImageElement>();
const ready = (im: HTMLImageElement | undefined) => (im && decoded.has(im) && im.naturalWidth ? im : null);
export function getImage(src: string, assetUrl: RenderCtx['assetUrl'], size: ImageSize = 'full'): HTMLImageElement | null {
  if (!src || src.startsWith('art:')) return null;
  const key = size === 'thumb' ? src + '|thumb' : src;
  let im = cache.get(key);
  if (!im) {
    const real = assetUrl(src, size); if (!real) return null;
    // remote (bucket) images need CORS so the page canvas stays untainted for the WebGL texture upload
    // a failed image retries after 30 s (fresh signed URL), not on every 30 fps repaint of an animated page
    const img = new Image(); img.crossOrigin = 'anonymous';
    settled.set(img, new Promise<void>(r => {
      img.onload = () => void img.decode().catch(() => {}).then(() => { decoded.add(img); onLoad(src); r(); }); // decode() can reject (huge image): drawImage decodes it then
      img.onerror = () => { setTimeout(() => cache.delete(key), 30_000); r(); };
    }));
    img.src = real; cache.set(key, img); im = img;
  }
  // while the full image of a frame that grew past the thumb loads, the thumb stands in
  return ready(im) ?? (size === 'full' ? ready(cache.get(src + '|thumb')) : null);
}

/** Resolves once every image requested so far has loaded or failed (draw once, await, draw again). */
export const imagesSettled = () => Promise.all([...cache.values()].map(im => settled.get(im)));

/* ---------- animation ---------- */
/** Page units → element-local units (what drawEl sets up before drawing an element at rest). */
export function elTransform(c: Ctx2D, el: Element) { c.translate(el.x + el.w / 2, el.y + el.h / 2); c.rotate((el.rot || 0) * Math.PI / 180); c.translate(-el.w / 2, -el.h / 2); }
export function animTransform(el: Element, t: number | null | undefined) {
  const o = { dx: 0, dy: 0, rot: 0, sc: 1 };
  if (t == null) return o;
  const ph = (el.x + el.y) * .01;
  switch (el.anim) {
    case 'float': o.dy = Math.sin(t * 2 + ph) * 8; break;
    case 'wiggle': o.rot = Math.sin(t * 6 + ph) * .09; break;
    case 'spin': o.rot = t * 1.6; break;
    case 'pulse': o.sc = 1 + Math.sin(t * 4 + ph) * .06; break;
    case 'bounce': o.dy = -Math.abs(Math.sin(t * 3 + ph)) * 18; break;
  }
  return o;
}
export const isAnimated = (data: Surface | null | undefined) => !!data?.elements?.some(e => (e.anim && e.anim !== 'none') || (e.type === 'image' && e.src?.startsWith('art:')));

/* ---------- text ---------- */
export function wrapLines(c: Pick<Ctx2D, 'measureText'>, text: string | null | undefined, maxW: number) {
  const out: string[] = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const test = line ? line + ' ' + w : w;
      if (line && c.measureText(test).width > maxW) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}
interface TextSpec extends FontSpec { text: string; color?: string; align?: 'left' | 'center' | 'right'; lh?: number | undefined }
function drawText(c: Ctx2D, el: TextSpec, x: number, y: number, w: number, color?: string) {
  c.font = fontCss(el); c.fillStyle = color ?? el.color ?? ''; c.textBaseline = 'middle';
  c.textAlign = el.align || 'left';
  const lh = el.size * (el.lh || 1.15), ax = el.align === 'center' ? x + w / 2 : el.align === 'right' ? x + w : x;
  wrapLines(c, expandTokens(el.text, new Date()), w).forEach((l, i) => c.fillText(l, ax, y + i * lh + lh / 2));
  c.textAlign = 'left';
}

/* ---------- backgrounds ---------- */
export function drawBackground(c: Ctx2D, bg: Background | undefined, w: number, h: number, ctx: RenderCtx) {
  bg = bg || { type: 'color', color: '#FFF5E0' };
  if (bg.type === 'preset') {
    const f = ctx.theme.backgrounds[bg.name] || ctx.theme.backgrounds.paper!;
    f.draw(c, w, h, ctx.t ?? 0);
  } else if (bg.type === 'gradient') {
    const a = (bg.angle ?? 90) * Math.PI / 180, cx = w / 2, cy = h / 2, r = Math.hypot(w, h) / 2;
    const g = c.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.addColorStop(0, bg.from); g.addColorStop(1, bg.to); c.fillStyle = g; c.fillRect(0, 0, w, h);
  } else if (bg.type === 'image') {
    c.fillStyle = '#FFF5E0'; c.fillRect(0, 0, w, h);
    const im = getImage(bg.src, ctx.assetUrl);
    if (im) fitImage(c, im, 0, 0, w, h, 'cover', bg.posX, bg.posY);
    if (bg.dim) { c.fillStyle = `rgba(0,0,0,${bg.dim})`; c.fillRect(0, 0, w, h); }
  } else { c.fillStyle = bg.color || '#FFF5E0'; c.fillRect(0, 0, w, h); }
}
/** cover: px/py pick which part of the overflow shows (0 = left/top, 1 = right/bottom); contain stays centred. */
export function fitImage(c: Ctx2D, im: HTMLImageElement, x: number, y: number, w: number, h: number, fit: 'cover' | 'contain', px = .5, py = .5) {
  const r = placement(im.naturalWidth || im.width, im.naturalHeight || im.height, w, h, fit, undefined, px, py);
  c.drawImage(im, r.sx, r.sy, r.sw, r.sh, x + r.dx, y + r.dy, r.dw, r.dh);
}
/** A photo element: its framing (fit + crop) and filter; the filtered picture comes from the cache, the plain one stands in meanwhile. */
function drawPhoto(c: Ctx2D, im: HTMLImageElement, el: ImageElement, ctx: RenderCtx) {
  const r = placeEl(el, im.naturalWidth || im.width, im.naturalHeight || im.height);
  const out = hasFilter(el.filter) ? filteredPhoto(im, el.src, el.id, r, ctx.scale ?? 1, el.filter, () => onLoad(el.src)) : null;
  if (out) c.drawImage(out, r.dx, r.dy, r.dw, r.dh); else c.drawImage(im, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
}

/* ---------- elements ---------- */
export interface TocRow { y0: number; y1: number; pageIndex: number }
/** element id -> rows in element-local px (filled while painting, read by link picking). */
export const tocLayout = new Map<string, TocRow[]>();

function drawEl(c: Ctx2D, el: Element, ctx: RenderCtx) {
  const a = animTransform(el, ctx.playing ? ctx.t : null);
  c.save();
  c.globalAlpha = el.opacity ?? 1;
  c.translate(el.x + el.w / 2 + a.dx, el.y + el.h / 2 + a.dy);
  c.rotate((el.rot || 0) * Math.PI / 180 + a.rot); c.scale(a.sc, a.sc);
  c.translate(-el.w / 2, -el.h / 2);
  const { w, h } = el;
  switch (el.type) {
    case 'text': drawText(c, el, 0, 0, w); break;
    case 'button': {
      c.fillStyle = el.bg; rrect(c, 0, 0, w, h, el.radius ?? 999); c.fill();
      if (el.borderW) { c.strokeStyle = el.borderC || el.fg; c.lineWidth = el.borderW; c.stroke(); }
      c.font = fontCss(el); c.fillStyle = el.fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(expandTokens(el.label, new Date()), w / 2, h / 2 + 1); c.textAlign = 'left'; break;
    }
    case 'image': {
      if (el.id === ctx.liftId) { // flat offset shadow + subtle lift: avoids expensive Canvas 2D shadowBlur on hover repaints
        c.translate(0, -6);
        if (el.fit !== 'contain') { c.fillStyle = 'rgba(40,20,5,.24)'; rrect(c, 0, 8, w, h, el.radius || 0); c.fill(); }
      }
      c.save(); rrect(c, 0, 0, w, h, el.radius || 0); c.clip();
      if (el.src?.startsWith('art:')) {
        const art = ctx.theme.arts[el.src.slice(4)];
        if (art) { const k = Math.max(w / 980, h / 596); c.translate((w - 980 * k) / 2, (h - 596 * k) / 2); c.scale(k, k); art.draw(c, 980, 596, ctx.t ?? 1.4); }
      } else {
        const im = getImage(el.src, ctx.assetUrl, imageVariant(w, h, ctx.scale ?? 1, el.fit === 'contain' ? 1 : el.crop?.zoom, THUMB_PX));
        if (im) drawPhoto(c, im, el, ctx);
        else {
          c.fillStyle = 'rgba(110,63,24,.08)'; c.fillRect(0, 0, w, h);
          c.setLineDash([10, 8]); c.strokeStyle = 'rgba(110,63,24,.45)'; c.lineWidth = 3; rrect(c, 6, 6, w - 12, h - 12, Math.max(0, (el.radius || 0) - 4)); c.stroke(); c.setLineDash([]);
          c.fillStyle = 'rgba(110,63,24,.75)'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.font = `600 ${Math.max(14, Math.min(w, h) * .09)}px Inter`; c.fillText(el.src ? 'Đang tải ảnh…' : '＋ Kéo ảnh vào đây', w / 2, h / 2); c.textAlign = 'left';
        }
      }
      c.restore();
      if (el.borderW) { c.strokeStyle = el.borderC || '#fff'; c.lineWidth = el.borderW; rrect(c, el.borderW / 2, el.borderW / 2, w - el.borderW, h - el.borderW, Math.max(0, (el.radius || 0) - el.borderW / 2)); c.stroke(); }
      break;
    }
    case 'sticker': { const s = ctx.theme.stickers[el.shape]; if (s) s.draw(c, w, h, el.color, el.color2, ctx.t ?? 0); break; }
    case 'shape': {
      c.fillStyle = el.fill || 'transparent'; c.beginPath();
      if (el.kind === 'circle') c.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (el.kind === 'blob') {
        const n = 9; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, r = .42 + .08 * Math.sin(a * 3 + 1) + .04 * Math.cos(a * 5); const px = w / 2 + Math.cos(a) * w * r, py = h / 2 + Math.sin(a) * h * r; if (i) c.lineTo(px, py); else c.moveTo(px, py); }
        c.closePath();
      } else rrect(c, 0, 0, w, h, el.radius || 0);
      if (el.fill && el.fill !== 'transparent') c.fill();
      if (el.strokeW) { c.strokeStyle = el.stroke || '#000'; c.lineWidth = el.strokeW; c.stroke(); }
      break;
    }
    case 'bubble': {
      const r = Math.min(28, h / 2), tail = el.tail || 'left';
      c.fillStyle = el.bg;
      if (!ctx.playing) { c.shadowColor = 'rgba(60,25,5,.18)'; c.shadowBlur = 14; c.shadowOffsetY = 4; }
      rrect(c, 0, 0, w, h, r); c.fill();
      if (tail !== 'none') { c.beginPath(); const tx = tail === 'left' ? 34 : w - 34, d = tail === 'left' ? -1 : 1; c.moveTo(tx - 14, h - 2); c.lineTo(tx + d * 22, h + 22); c.lineTo(tx + 14, h - 2); c.fill(); }
      c.shadowColor = 'transparent';
      const pad = Math.max(16, el.size * .7);
      drawText(c, { ...el, lh: el.lh || 1.25 }, pad, pad * .7, w - pad * 2, el.fg); break;
    }
    case 'toc': drawToc(c, el, ctx); break;
    case 'voice': drawVoice(c, el, ctx); break;
    case 'video': { // the poster with ▶ and the length; while the clip plays, core/video/player.ts draws its frames with drawVideoBox
      const im = el.poster ? getImage(el.poster, ctx.assetUrl, imageVariant(w, h, ctx.scale ?? 1, el.fit === 'contain' ? 1 : el.crop?.zoom, THUMB_PX)) : null;
      drawVideoBox(c, el, im, im?.naturalWidth ?? 0, im?.naturalHeight ?? 0, true); break;
    }
  }
  c.restore();
}

/** A video frame (element-local 0..w × 0..h): dark box, picture framed like a photo, border; `badge` = poster mode (▶, m:ss, empty hint). */
export function drawVideoBox(c: Ctx2D, el: VideoElement, src: CanvasImageSource | null, iw: number, ih: number, badge: boolean) {
  const { w, h } = el;
  c.save(); rrect(c, 0, 0, w, h, el.radius || 0); c.clip();
  c.fillStyle = '#1d1712'; c.fillRect(0, 0, w, h);
  if (src && iw && ih) { const r = placeEl(el, iw, ih); c.drawImage(src, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh); }
  if (badge) {
    const r = Math.max(14, Math.min(w, h) * .14);
    c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.arc(w / 2, h / 2, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(w / 2 - r * .35, h / 2 - r * .5); c.lineTo(w / 2 + r * .55, h / 2); c.lineTo(w / 2 - r * .35, h / 2 + r * .5); c.closePath(); c.fill();
    c.textAlign = 'center';
    if (!el.src) { c.font = `600 ${Math.max(12, Math.min(w, h) * .08)}px Inter`; c.textBaseline = 'top'; c.fillText('🎬 Chọn video ở hộp công cụ', w / 2, h / 2 + r + 8, w - 16); }
    else if (el.durationMs) {
      const fs = Math.max(11, Math.min(w, h) * .07), t = fmtMs(el.durationMs); c.font = `700 ${fs}px Inter`; const tw = c.measureText(t).width + fs;
      c.fillStyle = 'rgba(0,0,0,.6)'; rrect(c, w - tw - fs * .6, h - fs * 2.2, tw, fs * 1.6, fs * .8); c.fill();
      c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(t, w - tw / 2 - fs * .6, h - fs * 1.4);
    }
    c.textAlign = 'left';
  }
  c.restore();
  if (el.borderW) { c.strokeStyle = el.borderC || '#fff'; c.lineWidth = el.borderW; rrect(c, el.borderW / 2, el.borderW / 2, w - el.borderW, h - el.borderW, Math.max(0, (el.radius || 0) - el.borderW / 2)); c.stroke(); }
}

export const fmtMs = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** A flat line until the clip is recorded (or a clip without peaks). */
const FLAT = Array<number>(64).fill(80);
/** Voice note card, local coordinates 0..w × 0..h: play / pause button, waveform (played part solid), m:ss, label. */
export function drawVoice(c: Ctx2D, el: VoiceElement, ctx: Pick<RenderCtx, 'theme' | 'voice' | 'playing'>) {
  const { w, h } = el, pal = ctx.theme.palette, v = ctx.voice?.id === el.id ? ctx.voice : null, minimal = el.style === 'minimal', soft = !ctx.playing && !v;
  const ink = minimal ? el.color : pal.ink, peaks = el.peaks?.length ? el.peaks : FLAT;
  let bx: number, by: number, bw: number, bh: number; // waveform box, set per style
  if (el.style === 'cassette') {
    c.fillStyle = pal.cream;
    if (soft) { c.shadowColor = 'rgba(60,25,5,.22)'; c.shadowBlur = 12; c.shadowOffsetY = 4; }
    rrect(c, 0, 0, w, h, 12); c.fill(); c.shadowColor = 'transparent';
    c.strokeStyle = pal.ink; c.lineWidth = 3; c.stroke();
    c.fillStyle = el.color; rrect(c, 10, 10, w - 20, h * .32, 6); c.fill(); // label strip
    const r = Math.min(h * .2, w * .1), cy = h * .66;
    for (const cx of [w * .2, w * .8]) { c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = pal.ink; c.fill(); c.beginPath(); c.arc(cx, cy, r * .45, 0, Math.PI * 2); c.fillStyle = pal.cream; c.fill(); }
    bx = w * .2 + r + 10; bw = w * .6 - 2 * r - 20; by = cy - r; bh = 2 * r;
  } else {
    if (!minimal) {
      c.fillStyle = el.color;
      if (soft) { c.shadowColor = 'rgba(60,25,5,.18)'; c.shadowBlur = 14; c.shadowOffsetY = 4; }
      rrect(c, 0, 0, w, h, h / 2); c.fill(); c.shadowColor = 'transparent';
    }
    const d = h * .62; bx = h * .19 + d + h * .2; by = h * .22; bh = h * .56; bw = w - bx - h * .2 - Math.min(70, w * .18);
    // play / pause button
    c.beginPath(); c.arc(h * .19 + d / 2, h / 2, d / 2, 0, Math.PI * 2); c.fillStyle = ink; c.fill();
    c.fillStyle = minimal ? pal.cream : el.color; const k = d * .2, cx = h * .19 + d / 2, cy = h / 2;
    if (v) { c.fillRect(cx - k, cy - k, k * .7, 2 * k); c.fillRect(cx + k * .3, cy - k, k * .7, 2 * k); }
    else { c.beginPath(); c.moveTo(cx - k * .7, cy - k * 1.1); c.lineTo(cx + k * 1.2, cy); c.lineTo(cx - k * .7, cy + k * 1.1); c.closePath(); c.fill(); }
    c.font = `700 ${Math.max(12, h * .2)}px Inter`; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillStyle = ink;
    c.fillText(el.durationMs ? fmtMs(el.durationMs) : '0:00', w - h * .2, el.label ? h * .36 : h / 2);
    if (el.label) { c.font = `600 ${Math.max(10, h * .14)}px Inter`; c.globalAlpha *= .8; c.fillText(el.label, w - h * .2, h * .64, Math.min(70, w * .18) + h * .1); c.globalAlpha /= .8; }
    c.textAlign = 'left';
  }
  if (el.style === 'cassette' && el.label) {
    c.font = `600 ${Math.max(12, h * .16)}px "Patrick Hand"`; c.fillStyle = pal.ink; c.textBaseline = 'middle'; c.fillText(el.label, 20, 10 + h * .16, w - 40 - 50);
  }
  if (el.style === 'cassette') { c.font = `700 ${Math.max(11, h * .13)}px Inter`; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillStyle = pal.ink; c.fillText(el.durationMs ? fmtMs(el.durationMs) : '0:00', w - 20, 10 + h * .16); c.textAlign = 'left'; }
  // waveform: one bar per peak, the played part solid, the rest faded
  if (bw > 8) {
    const n = peaks.length, step = bw / n, bar = Math.max(1, step * .6), played = v ? v.p * n : 0, a0 = c.globalAlpha;
    c.fillStyle = ink;
    for (let i = 0; i < n; i++) {
      const ph = Math.max(2, (peaks[i]! / 1000) * bh);
      c.globalAlpha = a0 * (i < played ? 1 : .4); c.fillRect(bx + i * step + (step - bar) / 2, by + (bh - ph) / 2, bar, ph);
    }
    c.globalAlpha = a0;
  }
}

export function drawToc(c: Ctx2D, el: TocElement, ctx: Pick<RenderCtx, 'doc' | 'theme' | 'surfId'>) {
  const pages = ctx.doc.pages, rows: TocRow[] = [];
  const accents = ctx.theme.palette.dots;
  const rh = el.size * 2.05;
  let i = 0;
  pages.forEach((p, idx) => {
    if (!p.inToc || p.id === ctx.surfId) return;
    const y = i * rh; if (y + rh > el.h + 1) return;
    const mid = y + rh / 2;
    c.fillStyle = accents[i % accents.length]!; c.beginPath(); c.arc(8, mid, el.size * .22, 0, 7); c.fill();
    c.textBaseline = 'middle';
    c.fillStyle = el.accent; c.font = `500 ${el.size * .58}px ${FONTS.mono}`; c.fillText(String(i + 1).padStart(2, '0'), 26, mid + 1);
    c.fillStyle = el.color; c.font = `700 ${el.size}px ${FONTS[el.font] || FONTS.display}`;
    const tx = 26 + el.size * 1.5; c.fillText(p.title, tx, mid);
    const nw = c.measureText(p.title).width;
    c.font = `500 ${el.size * .58}px ${FONTS.mono}`; const label = `tr.${String(idx + 1).padStart(2, '0')}`, lw = c.measureText(label).width;
    c.fillStyle = el.accent; c.globalAlpha *= .45;
    for (let x = tx + nw + 14; x < el.w - lw - 14; x += 10) c.fillRect(x, mid - 1, 3, 3);
    c.globalAlpha /= .45; c.fillStyle = el.color; c.fillText(label, el.w - lw, mid + 1);
    rows.push({ y0: y, y1: y + rh, pageIndex: idx });
    i++;
  });
  if (!rows.length) { c.fillStyle = el.accent; c.font = `italic 400 ${el.size * .8}px ${FONTS.serif}`; c.textBaseline = 'top'; c.fillText('(chưa có trang nào được đưa vào mục lục)', 0, 0); }
  tocLayout.set(el.id, rows);
}

/* ---------- page ---------- */
export function renderPage(c: Ctx2D, data: Surface, ctx: RenderCtx) {
  const k = ctx.scale ?? 1, w = c.canvas.width / k, h = c.canvas.height / k;
  c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h);
  drawBackground(c, data.bg, w, h, ctx);
  for (const el of data.elements) if (el.id !== ctx.skipId && !el.hidden) drawEl(c, el, ctx);
  if (ctx.hint && !ctx.playing && isAnimated(data)) {
    c.font = `500 13px ${FONTS.mono}`; const label = '▶ di chuột để xem', tw = c.measureText(label).width + 28;
    c.fillStyle = 'rgba(20,12,6,.55)'; rrect(c, w - tw - 40, 40, tw, 30, 15); c.fill();
    c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(label, w - tw - 26, 56);
  }
  c.restore();
}
