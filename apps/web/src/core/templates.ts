// Element factories + page templates. Theme-agnostic: colours come from theme.palette.
import { uid, PX, PY } from '@bs/shared';
import type { BubbleElement, ButtonElement, Element, ImageElement, Page, ShapeElement, StickerElement, TextElement, TocElement, VideoElement, VoiceElement } from '@bs/shared';
import type { Palette, Theme } from '../themes/types';

export const ELEMENT_TYPES = {
  heading: { label: 'Tiêu đề', icon: 'H' },
  text: { label: 'Đoạn văn', icon: '¶' },
  button: { label: 'Nút bấm', icon: '◉' },
  image: { label: 'Ảnh', icon: '🖼' },
  art: { label: 'Tranh động', icon: '✺' },
  sticker: { label: 'Hình dán', icon: '★' },
  bubble: { label: 'Bong bóng chat', icon: '💬' },
  shape: { label: 'Khối hình', icon: '▢' },
  toc: { label: 'Mục lục', icon: '☰' },
  voice: { label: 'Giọng nói', icon: '🎤' },
  video: { label: 'Video', icon: '🎬' },
};
export type ElementKind = keyof typeof ELEMENT_TYPES;
/** Any field of any element type (templates override freely). */
type NoType<T> = Omit<T, 'type'>;
export type ElementOverrides = Partial<NoType<TextElement> & NoType<ButtonElement> & NoType<ImageElement> & NoType<StickerElement> & NoType<BubbleElement> & NoType<ShapeElement> & NoType<TocElement> & NoType<VoiceElement> & NoType<VideoElement>>;

/** Renames playroom art/sticker names the theme lacks (Theme.alias) — templates and element defaults use playroom names. */
function aliasEl(el: Element, a: Theme['alias']): Element {
  if (el.type === 'sticker' && a?.sticker?.[el.shape]) el.shape = a.sticker[el.shape]!;
  const art = el.type === 'image' && el.src.startsWith('art:') ? a?.art?.[el.src.slice(4)] : undefined;
  if (art && el.type === 'image') el.src = 'art:' + art;
  return el;
}

export function newElement(kind: ElementKind, pal: Palette, o: ElementOverrides = {}, alias?: Theme['alias']): Element {
  const base = { id: uid('e'), x: 100, y: 100, w: 300, h: 80, rot: 0, opacity: 1, anim: 'none' };
  const d = {
    heading: { type: 'text', text: 'Tiêu đề mới', font: 'display', size: 56, weight: 800, color: pal.ink, align: 'left', italic: false, lh: 1.05, w: 520, h: 70 },
    text: { type: 'text', text: 'Viết vài dòng kể về dự án của bạn ở đây.', font: 'body', size: 20, weight: 400, color: pal.inkSoft, align: 'left', italic: false, lh: 1.4, w: 420, h: 60 },
    button: { type: 'button', label: 'Bấm vào đây →', font: 'body', size: 18, weight: 600, bg: pal.yellow, fg: pal.ink, radius: 999, borderW: 0, href: '#next', w: 220, h: 54 },
    image: { type: 'image', src: '', fit: 'cover', radius: 16, borderW: 8, borderC: '#ffffff', w: 320, h: 240 },
    art: { type: 'image', src: 'art:meadow', fit: 'cover', radius: 16, borderW: 0, borderC: '#ffffff', w: 400, h: 250 },
    sticker: { type: 'sticker', shape: 'star', color: pal.yellow, color2: pal.red, w: 120, h: 120, anim: 'wiggle' },
    bubble: { type: 'bubble', text: 'Xin chào! 👋', font: 'fun', size: 26, weight: 600, bg: '#ffffff', fg: pal.ink, tail: 'left', w: 300, h: 76 },
    shape: { type: 'shape', kind: 'rect', fill: pal.cream, radius: 18, stroke: pal.red, strokeW: 0, w: 260, h: 160 },
    toc: { type: 'toc', font: 'display', size: 26, color: pal.ink, accent: pal.wood, w: 860, h: 380 },
    voice: { type: 'voice', src: '', style: 'bubble', color: pal.yellow, w: 340, h: 96 },
    video: { type: 'video', src: '', poster: '', fit: 'cover', radius: 16, borderW: 0, borderC: '#ffffff', autoplay: 'visible', loop: true, w: 400, h: 225 },
  }[kind];
  // the per-kind table is the complete default for its `type`; overrides keep that type
  return aliasEl({ ...base, ...d, ...o } as Element, alias);
}

const T = (pal: Palette, kind: ElementKind, o: ElementOverrides) => newElement(kind, pal, o);

export type PageDraft = Omit<Page, 'id' | 'inToc'> & { inToc?: boolean };
export interface ProjectInfo { art?: string; brand?: string; title?: string; cat?: string; h1?: string; h2?: string; body?: string; fg?: string; accent?: string; accFg?: string }
export interface Template { key: string; label: string; make(theme: Theme, info?: ProjectInfo): PageDraft }

// Templates return { title, bg, elements } for a fresh page.
export const TEMPLATES: Template[] = [
  { key: 'blank', label: 'Trang trắng', make: () => ({ title: 'Trang mới', bg: { type: 'preset', name: 'paper' }, elements: [] }) },
  { key: 'toc', label: 'Mục lục', make: ({ palette: p }) => ({
    title: 'Mục lục', inToc: false, bg: { type: 'preset', name: 'paper' }, elements: [
      T(p, 'heading', { text: 'Mục lục', x: 70, y: 52, w: 560, h: 78, size: 66 }),
      T(p, 'text', { text: 'Những câu chuyện đã kể, 2019 – 2026', font: 'serif', italic: true, size: 32, color: p.wood, x: 72, y: 128, w: 700, h: 44, lh: 1.2 }),
      T(p, 'toc', { x: 70, y: 196, w: 884, h: 400 }),
      T(p, 'sticker', { shape: 'star', x: 860, y: 46, w: 100, h: 100, rot: 12 }),
    ] }) },
  { key: 'intro', label: 'Giới thiệu', make: ({ palette: p }) => ({
    title: 'Xin chào', bg: { type: 'preset', name: 'notebook' }, elements: [
      T(p, 'heading', { text: 'Xin chào!', font: 'fun', weight: 800, size: 104, color: p.red, x: 92, y: 70, w: 520, h: 120, lh: 1 }),
      T(p, 'text', { text: 'Chúng tôi là LLStudio — một xưởng thiết kế nhỏ, vẽ website như vẽ tranh cho thiếu nhi: nhiều màu, nhiều nắng và thật dễ dùng.', size: 22, x: 96, y: 206, w: 460, h: 130 }),
      T(p, 'button', { label: 'Xem mục lục', href: '#page:0', x: 96, y: 360, w: 200, h: 56 }),
      T(p, 'image', { src: 'art:meadow', x: 600, y: 96, w: 340, h: 420, rot: 4, radius: 18, borderW: 12 }),
      T(p, 'sticker', { shape: 'sun', x: 520, y: 440, w: 130, h: 130, anim: 'pulse' }),
      T(p, 'sticker', { shape: 'sparkle', color: p.blue, x: 880, y: 470, w: 80, h: 80, anim: 'wiggle' }),
    ] }) },
  { key: 'project', label: 'Dự án (toàn trang)', make: ({ palette: p }, info = {}) => {
    const i = { art: 'coffee', brand: 'Lumen', title: 'Lumen Coffee', cat: 'Website thương hiệu · 2026', h1: 'Sáng chậm rãi,', h2: 'pha mỗi ngày', body: 'Một tiệm rang xay thơm mùi bảy giờ sáng.', fg: '#FFF5E0', accent: p.yellow, accFg: p.ink, ...info };
    return { title: i.title, bg: { type: 'color', color: p.cream }, elements: [
      T(p, 'image', { src: 'art:' + i.art, x: 22, y: 22, w: PX - 44, h: PY - 44, radius: 14, borderW: 0 }),
      T(p, 'shape', { kind: 'circle', fill: i.fg, x: 58, y: 56, w: 18, h: 18, strokeW: 0 }),
      T(p, 'text', { text: i.brand, font: 'display', size: 20, weight: 700, color: i.fg, x: 84, y: 51, w: 260, h: 28 }),
      T(p, 'text', { text: i.h1, font: 'display', size: 64, weight: 700, color: i.fg, x: 66, y: 318, w: 760, h: 74, lh: 1.05 }),
      T(p, 'text', { text: i.h2, font: 'serif', size: 72, weight: 400, italic: true, color: i.fg, x: 66, y: 390, w: 760, h: 90, lh: 1.1 }),
      T(p, 'text', { text: i.body, size: 17, color: i.fg, opacity: .85, x: 68, y: 486, w: 520, h: 28 }),
      T(p, 'button', { label: 'Khám phá dự án', size: 16, bg: i.accent, fg: i.accFg, href: '#next', x: 66, y: 528, w: 200, h: 46 }),
      T(p, 'text', { text: ('Dự án · ' + i.cat).toUpperCase(), font: 'mono', size: 12, weight: 500, color: i.fg, opacity: .75, align: 'right', x: 640, y: 580, w: 340, h: 20 }),
    ] };
  } },
  { key: 'gallery', label: 'Góc ảnh', make: ({ palette: p }) => ({
    title: 'Góc ảnh', bg: { type: 'preset', name: 'paper' }, elements: [
      T(p, 'heading', { text: 'Góc ảnh', x: 60, y: 40, w: 420, h: 66, size: 56 }),
      T(p, 'text', { text: 'Kéo ảnh của bạn thả vào khung trống ✦', font: 'serif', italic: true, size: 26, color: p.wood, x: 62, y: 104, w: 640, h: 36 }),
      T(p, 'image', { src: 'art:kiln', x: 64, y: 168, w: 270, h: 330, rot: -3 }),
      T(p, 'image', { src: 'art:tide', x: 376, y: 184, w: 270, h: 330, rot: 2 }),
      T(p, 'image', { src: '', x: 688, y: 168, w: 270, h: 330, rot: -1.5 }),
      T(p, 'text', { text: 'Gốm thủ công', font: 'fun', size: 24, weight: 600, align: 'center', color: p.ink, x: 64, y: 520, w: 270, h: 34 }),
      T(p, 'text', { text: 'Ứng dụng biển lặng', font: 'fun', size: 24, weight: 600, align: 'center', color: p.ink, x: 376, y: 536, w: 270, h: 34 }),
      T(p, 'text', { text: 'Ảnh của bạn', font: 'fun', size: 24, weight: 600, align: 'center', color: p.ink, x: 688, y: 520, w: 270, h: 34 }),
      T(p, 'sticker', { shape: 'heart', color: p.red, x: 900, y: 40, w: 84, h: 84, anim: 'pulse' }),
    ] }) },
  { key: 'story', label: 'Lời khen (chat)', make: ({ palette: p }) => ({
    title: 'Khách hàng nói gì', bg: { type: 'preset', name: 'sky' }, elements: [
      T(p, 'heading', { text: 'Khách hàng nói gì', font: 'fun', size: 62, color: '#ffffff', x: 64, y: 44, w: 700, h: 76 }),
      T(p, 'bubble', { text: 'Cuốn sách website này dễ thương quá, khách nào vào cũng lật thử! 😍', x: 70, y: 160, w: 470, h: 104, size: 24 }),
      T(p, 'bubble', { text: 'Đội ngũ làm việc nhanh và vui như đi chơi.', bg: p.yellow, tail: 'right', x: 430, y: 300, w: 470, h: 76, size: 24 }),
      T(p, 'bubble', { text: '— Mai, chủ tiệm Lumen ☕', font: 'serif', italic: true, weight: 400, bg: '#FFF5E0', x: 90, y: 420, w: 380, h: 70, size: 24 }),
      T(p, 'sticker', { shape: 'balloon', color: p.red, x: 820, y: 410, w: 110, h: 190, anim: 'float' }),
      T(p, 'sticker', { shape: 'cloud', color: '#ffffff', x: 770, y: 60, w: 190, h: 110, anim: 'float' }),
    ] }) },
  { key: 'contact', label: 'Liên hệ (kết)', make: ({ palette: p }) => ({
    title: 'Liên hệ', bg: { type: 'preset', name: 'paper' }, elements: [
      T(p, 'text', { text: 'Hết rồi.', font: 'serif', italic: true, weight: 400, size: 140, color: p.blue, x: 66, y: 60, w: 820, h: 170, lh: 1.1 }),
      T(p, 'text', { text: '…hay là trang đầu của bạn?', font: 'display', weight: 700, size: 40, color: p.ink, x: 74, y: 246, w: 860, h: 52 }),
      T(p, 'text', { text: 'Kể cho chúng tôi câu chuyện bạn muốn kể. Chúng tôi sẽ vẽ tranh.', size: 19, color: p.wood, x: 76, y: 312, w: 760, h: 30 }),
      T(p, 'button', { label: 'Liên hệ ngay  →', size: 20, href: 'mailto:hello@llstudio.example', x: 74, y: 384, w: 240, h: 62 }),
      T(p, 'text', { text: 'hello@llstudio.example', font: 'mono', size: 15, weight: 500, color: p.wood, x: 76, y: 490, w: 400, h: 24 }),
      T(p, 'sticker', { shape: 'kite', color: p.blue, color2: p.yellow, x: 760, y: 340, w: 170, h: 250, anim: 'float', rot: -10 }),
    ] }) },
];
/** Shared templates followed by the theme's own (Theme.templates). */
export const themeTemplates = (theme: Theme) => [...TEMPLATES, ...(theme.templates ?? [])];
export const getTemplate = (k: string, theme: Theme) => themeTemplates(theme).find(t => t.key === k) ?? TEMPLATES[0]!;

export function newPage(theme: Theme, key = 'blank', info?: ProjectInfo): Page {
  const t = getTemplate(key, theme).make(theme, info), a = theme.alias;
  if (a) { t.elements.forEach(el => aliasEl(el, a)); if (t.bg.type === 'preset') t.bg.name = a.bg?.[t.bg.name] ?? t.bg.name; }
  return { id: uid('p'), inToc: true, ...t };
}

/** Top-left of the first spot (20 px grid, row by row) where a w×h box overlaps no element (12 px apart, rotation ignored);
 *  with no such spot, stacked down-right from the top-left corner. */
export function freeSpot(els: readonly { x: number; y: number; w: number; h: number }[], w: number, h: number, H = PY): [number, number] {
  const M = 24, G = 12, hit = (x: number, y: number) => els.some(e => x < e.x + e.w + G && e.x < x + w + G && y < e.y + e.h + G && e.y < y + h + G);
  for (let y = M; y + h <= H - M; y += 20) for (let x = M; x + w <= PX - M; x += 20) if (!hit(x, y)) return [x, y];
  const k = els.length % 8;
  return [M + k * 24, M + k * 24];
}
