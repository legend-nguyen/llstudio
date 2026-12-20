// Phase 24: whole-book templates ("Sách mới từ mẫu"). build(theme, values) is pure: the theme's own backgrounds, arts,
// stickers and page templates, empty photo frames ('art:photoPlaceholder' or '' = "＋ Kéo ảnh vào đây"), no uploads.
// Copy uses {name1} {name2} {date} {title} {place}, filled at build time; `{ngày:{date}}` becomes a live day counter.
import { daysBetween, uid, type Doc, type Element, type FontKey, type Page, type SiteInfo } from '@bs/shared';
import { newElement, newPage, type ElementKind, type ElementOverrides } from '../templates';
import type { Theme } from '../../themes/types';

export type TemplateField = 'name1' | 'name2' | 'date' | 'title' | 'place';
export type TemplateValues = Partial<Record<TemplateField, string>>;
export interface BookTemplate {
  key: string; name: string; description: string; themeKey: string; variant?: string; tags: string[]; fields: TemplateField[];
  /** Form labels where the generic FIELD_LABEL reads wrong (baby album: "Tên bé"). */
  labels?: Partial<Record<TemplateField, string>>;
  /** Used for empty fields (shown as the input's placeholder); `date` is yyyy-MM-dd. */
  defaults: Record<TemplateField, string>;
  build(theme: Theme, values: TemplateValues): Doc;
}
export const FIELD_LABEL: Record<TemplateField, string> = { name1: 'Tên người thứ nhất', name2: 'Tên người thứ hai', date: 'Ngày quan trọng', title: 'Tiêu đề sách', place: 'Địa điểm' };
export const PLACEHOLDER = /\{(name1|name2|date|title|place)\}/g;

/** The user's values over the defaults: trimmed, ≤ 60 chars, a date that does not exist falls back. */
export function resolveValues(t: Pick<BookTemplate, 'defaults'>, v: TemplateValues): Record<TemplateField, string> {
  const r = { ...t.defaults };
  for (const k of Object.keys(r) as TemplateField[]) { const s = v[k]?.trim().slice(0, 60); if (s) r[k] = s; }
  const [y, m, d] = r.date.split('-').map(Number);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || daysBetween(y!, m!, d!, new Date()) == null) r.date = t.defaults.date;
  return r;
}

/** Fills every placeholder in every string of the doc (single pass: a value that itself reads "{date}" stays as typed). */
export function fill<T>(doc: T, v: Record<TemplateField, string>): T {
  const [y, m, d] = v.date.split('-'), vals = { ...v, date: `${d}.${m}.${y}` }, esc = (s: string) => JSON.stringify(s).slice(1, -1);
  return JSON.parse(JSON.stringify(doc).replaceAll('{ngày:{date}}', `{ngày:${v.date}}`).replace(PLACEHOLDER, (_, k: TemplateField) => esc(vals[k]))) as T;
}

/* ---------- building blocks (theme-agnostic, colours from the palette) ---------- */
interface Style { head: FontKey; note: FontKey; accent: string; ink: string; soft: string }
type E = (k: ElementKind, o: ElementOverrides) => Element;
const kit = (th: Theme, s: Partial<Style> = {}) => {
  const p = th.palette, st: Style = { head: 'serif', note: 'hand', accent: p.red, ink: p.ink, soft: p.inkSoft, ...s };
  const E: E = (k, o) => newElement(k, p, o, th.alias);
  const photo = (x: number, y: number, w: number, h: number, rot = 0) => E('image', { src: th.arts.photoPlaceholder ? 'art:photoPlaceholder' : '', x, y, w, h, rot, radius: 6, borderW: 10, borderC: '#ffffff' });
  const text = (text: string, font: FontKey, size: number, color: string, o: ElementOverrides) => E('text', { text, font, size, weight: font === 'display' ? 800 : 400, color, lh: 1.3, italic: false, ...o });
  const page = (title: string, bg: string, elements: Element[]): Page => ({ id: uid('p'), title, inToc: true, bg: { type: 'preset', name: bg }, elements });
  const sticker = (shape: string, x: number, y: number, s: number, o: ElementOverrides = {}) => E('sticker', { shape, x, y, w: s, h: s, anim: 'none', color: p.dots[0] ?? st.accent, color2: p.yellow, ...o });
  return { E, p, st, photo, text, page, sticker };
};
type Kit = ReturnType<typeof kit>;
const light = '#FFFDF7';

/** Heading + paragraph on the left, two photos (or an art + a photo) on the right. */
const story = (k: Kit, o: { title: string; heading?: string; body: string; bg: string; stickers?: string[]; art?: string; dark?: boolean }) => {
  const c = o.dark ? light : k.st.ink, c2 = o.dark ? light : k.st.soft;
  return k.page(o.title, o.bg, [
    k.text(o.heading ?? o.title, k.st.head, 58, c, { x: 60, y: 60, w: 470, h: 150, lh: 1.1 }),
    k.text(o.body, k.st.note, 28, c2, { x: 64, y: 230, w: 450, h: 300, lh: 1.45 }),
    o.art ? k.E('image', { src: 'art:' + o.art, x: 560, y: 52, w: 410, h: 270, rot: 2, radius: 10, borderW: 0 }) : k.photo(560, 52, 410, 270, 2),
    k.photo(600, 344, 320, 240, -3),
    ...(o.stickers ?? []).map((s, i) => k.sticker(s, [470, 60][i] ?? 60, [470, 540][i] ?? 540, 90, { rot: i ? -8 : 10 })),
  ]);
};
/** Three framed photos with captions. */
const gallery = (k: Kit, o: { title: string; captions: string[]; bg: string; sticker?: string; dark?: boolean }) => k.page(o.title, o.bg, [
  k.text(o.title, k.st.head, 52, o.dark ? light : k.st.ink, { x: 60, y: 40, w: 700, h: 70 }),
  ...o.captions.slice(0, 3).flatMap((cap, i) => { const x = 64 + i * 312, r = [-3, 2, -1.5][i]!; return [
    k.photo(x, 150, 270, 330, r),
    k.text(cap, k.st.note, 26, o.dark ? light : k.st.soft, { align: 'center', x, y: 506, w: 270, h: 40 }),
  ]; }),
  ...(o.sticker ? [k.sticker(o.sticker, 890, 30, 90, { anim: 'wiggle' })] : []),
]);
/** 12 small frames with labels (months, milestones). */
const grid = (k: Kit, o: { title: string; labels: string[]; bg: string; sticker?: string }) => k.page(o.title, o.bg, [
  k.text(o.title, k.st.head, 46, k.st.ink, { x: 60, y: 28, w: 760, h: 64 }),
  ...o.labels.slice(0, 12).flatMap((l, i) => { const x = 60 + (i % 4) * 232, y = 110 + Math.floor(i / 4) * 172; return [
    k.photo(x, y, 210, 118, 0),
    k.text(l, k.st.note, 22, k.st.accent, { align: 'center', x, y: y + 126, w: 210, h: 30 }),
  ]; }),
  ...(o.sticker ? [k.sticker(o.sticker, 900, 20, 80)] : []),
]);
/** A sheet of paper with a heading, a letter and a signature. */
const letter = (k: Kit, o: { title: string; body: string; sign: string; bg: string; sticker?: string }) => k.page(o.title, o.bg, [
  k.E('shape', { kind: 'rect', fill: '#FBF8F2', radius: 6, stroke: 'rgba(0,0,0,.08)', strokeW: 1, x: 150, y: 40, w: 724, h: 560, rot: -1 }),
  k.text(o.title, k.st.head, 50, k.st.ink, { x: 200, y: 80, w: 620, h: 70, rot: -1 }),
  k.text(o.body, k.st.note, 28, k.st.soft, { x: 200, y: 170, w: 620, h: 300, lh: 1.55, rot: -1 }),
  k.text(o.sign, k.st.note, 32, k.st.accent, { align: 'right', x: 380, y: 500, w: 440, h: 44, rot: -1 }),
  ...(o.sticker ? [k.sticker(o.sticker, 120, 14, 100, { rot: -14 })] : []),
]);
/** "{kicker} / N / {unit}" with the live day counter and a photo. */
const counter = (k: Kit, o: { title: string; kicker: string; unit: string; note: string; bg: string; sticker?: string }) => k.page(o.title, o.bg, [
  k.text(o.kicker, k.st.note, 40, k.st.soft, { x: 64, y: 110, w: 470, h: 56 }),
  k.text('{ngày:{date}}', 'display', 150, k.st.accent, { x: 56, y: 170, w: 480, h: 160, lh: 1 }),
  k.text(o.unit, k.st.note, 40, k.st.soft, { x: 64, y: 334, w: 470, h: 56 }),
  k.text(o.note, k.st.note, 26, k.p.wood, { x: 64, y: 420, w: 450, h: 90 }),
  k.photo(570, 80, 390, 470, 2),
  ...(o.sticker ? [k.sticker(o.sticker, 480, 500, 90)] : []),
]);
/** Closing page: big line, small line, a "send a message" button. */
const ending = (k: Kit, o: { title: string; line: string; bg: string; button?: string; sticker?: string; dark?: boolean }) => k.page(o.title, o.bg, [
  k.text(o.title, k.st.head, 72, o.dark ? light : k.st.ink, { align: 'center', x: 112, y: 130, w: 800, h: 100, lh: 1.1 }),
  k.text(o.line, k.st.note, 30, o.dark ? light : k.st.soft, { align: 'center', x: 162, y: 250, w: 700, h: 90 }),
  k.E('button', { label: o.button ?? 'Gửi lời nhắn', font: 'body', size: 20, weight: 600, bg: k.st.accent, fg: '#ffffff', href: '#chat', x: 402, y: 380, w: 220, h: 56 }),
  ...(o.sticker ? [k.sticker(o.sticker, 462, 470, 100, { anim: 'float' })] : []),
]);
/** Cover: kicker, big title, sub line, art (or photo) below. */
const cover = (k: Kit, o: { kicker: string; title: string; sub: string; art?: string; dark?: boolean; stickers?: [string, string] }): Element[] => [
  k.text(o.kicker, k.st.note, 34, o.dark ? light : k.p.wood, { align: 'center', x: 262, y: 60, w: 500, h: 44 }),
  k.text(o.title, k.st.head, 84, o.dark ? light : k.st.ink, { align: 'center', x: 72, y: 110, w: 880, h: 136, lh: 1.1 }),
  k.text(o.sub, k.st.note, 34, o.dark ? light : k.st.accent, { align: 'center', x: 212, y: 256, w: 600, h: 48 }),
  o.art ? k.E('image', { src: 'art:' + o.art, x: 262, y: 330, w: 500, h: 260, radius: 12, borderW: 0 }) : k.photo(312, 330, 400, 260, 0),
  ...(o.stickers ?? []).map((s, i) => k.sticker(s, i ? 820 : 110, 440, 110, { rot: i ? 12 : -12 })),
];
/** Swaps a theme page template's copy (exact string) and title, like the themes' defaultDoc. */
const from = (th: Theme, key: string, title: string, m: Record<string, string> = {}) => {
  const pg = newPage(th, key); pg.title = title;
  for (const e of pg.elements) if ((e.type === 'text' || e.type === 'bubble') && m[e.text]) e.text = m[e.text]!;
  return pg;
};
const toc = (th: Theme, sub: string) => { const pg = from(th, 'toc', 'Mục lục', { 'Những câu chuyện đã kể, 2019 – 2026': sub }); pg.inToc = false; return pg; };

/** Wraps cover + pages into the theme's default doc (room, toys, music, scene) with neutral chat copy. */
function book(th: Theme, o: { coverBg: string; cover: Element[]; pages: Page[]; site: Pick<SiteInfo, 'accent' | 'sub'>; variant?: string | undefined; values: Record<TemplateField, string> }): Doc {
  const d = th.defaultDoc(th);
  d.cover = { id: 'cover', title: '{title}', bg: { type: 'preset', name: o.coverBg }, elements: o.cover };
  d.pages = o.pages;
  d.site = { ...d.site, title: '{title}', ...o.site };
  d.chat = { ...d.chat, greeting: 'Chào bạn, cảm ơn đã ghé đọc cuốn sách này!', autoReply: 'Lời nhắn của bạn đã được gửi, cảm ơn nhiều!' };
  if (o.variant) d.scene.variant = o.variant;
  return fill(d, o.values);
}
const MONTHS = Array.from({ length: 12 }, (_, i) => `Tháng ${i + 1}`);
const def = (t: Omit<BookTemplate, 'build'> & { make(th: Theme): Omit<Parameters<typeof book>[1], 'values' | 'variant'> }): BookTemplate =>
  ({ ...t, build: (th, v) => book(th, { ...t.make(th), variant: t.variant, values: resolveValues(t, v) }) });

export const BOOK_TEMPLATES: BookTemplate[] = [
  def({ key: 'anniversary1y', name: 'Kỷ niệm 1 năm', description: 'Một năm bên nhau: bộ đếm ngày, lần đầu gặp, những chuyến đi và một lá thư.', themeKey: 'love', tags: ['Tình yêu', 'Kỷ niệm'],
    fields: ['name1', 'name2', 'date', 'title'], defaults: { name1: 'Minh', name2: 'An', date: '2025-02-14', title: 'Một năm của chúng mình', place: '' },
    make: th => { const k = kit(th, { head: 'serif', accent: '#C56B4A' }); return {
      coverBg: 'linen', site: { accent: '', sub: '{name1} & {name2} · từ {date}' },
      cover: cover(k, { kicker: 'Kỷ niệm 1 năm', title: '{name1} & {name2}', sub: '{ngày:{date}} ngày bên nhau', art: 'handsLine' }),
      pages: [
        toc(th, '{name1} & {name2}, từ {date}'),
        story(k, { title: 'Chúng mình', heading: '{name1} & {name2}', body: 'Hai người, một góc nhà và rất nhiều buổi chiều kể nhau nghe chuyện vụn vặt. Cuốn sổ này giữ lại năm đầu tiên ấy.', bg: 'paper', stickers: ['doodleStar', 'washiTape'] }),
        from(th, 'daysTogether', '365 ngày', { '{ngày:2023-02-14}': '{ngày:{date}}', 'và vẫn đang đếm tiếp, mỗi sáng một số mới.': 'kể từ {date}, và vẫn đang đếm tiếp.' }),
        from(th, 'twoVoices', 'Lần đầu', { 'Cùng một ngày, hai trí nhớ': 'Lần đầu gặp nhau', 'Tên 1 viết': '{name1} viết', 'Tên 2 viết': '{name2} viết',
          'Kể lại ngày ấy theo trí nhớ của Tên 1.': 'Hôm ấy ở đâu, ai mở lời trước, trời nắng hay mưa? {name1} kể lại ở đây.',
          'Kể lại ngày ấy theo trí nhớ của Tên 2.': 'Còn {name2} thì nhớ khác một chút. Cứ viết hết ra, chỗ nào lệch nhau mới là chỗ vui nhất.' }),
        from(th, 'filmStrip', 'Những chuyến đi'),
        from(th, 'letter', 'Điều muốn nói', { '— Tên 1 & Tên 2': '— {name1} & {name2}' }),
        from(th, 'thanks', 'Cảm ơn'),
      ] }; } }),
  def({ key: 'babyAlbum', name: 'Album em bé', description: 'Năm đầu đời của bé: lời chào, 12 tháng lớn lên, những lần đầu tiên và lời chúc.', themeKey: 'playroom', tags: ['Gia đình', 'Em bé'],
    fields: ['name1', 'date', 'title'], labels: { name1: 'Tên bé', date: 'Ngày sinh' }, defaults: { name1: 'Bé Na', date: '2025-06-01', title: 'Những ngày đầu đời', name2: '', place: '' },
    make: th => { const k = kit(th, { head: 'fun', note: 'fun', accent: th.palette.red }); return {
      coverBg: 'confetti', site: { accent: '', sub: '{name1} · chào đời ngày {date}' },
      cover: cover(k, { kicker: 'Album em bé', title: '{name1}', sub: 'Chào đời ngày {date}', stickers: ['balloon', 'star'] }),
      pages: [
        toc(th, 'Album của {name1}'),
        story(k, { title: 'Chào con', heading: 'Chào con, {name1}!', body: 'Con đến vào ngày {date}. Từ hôm ấy nhà mình có thêm một tiếng khóc, một tiếng cười và rất nhiều đêm thức khuya.', bg: 'sky', stickers: ['sun', 'cloud'] }),
        counter(k, { title: 'Từng ngày', kicker: '{name1} đã ở bên nhà mình', unit: 'ngày', note: 'Mỗi sáng một số mới, mỗi ngày một điều mới.', bg: 'paper', sticker: 'heart' }),
        grid(k, { title: 'Mười hai tháng đầu tiên', labels: MONTHS, bg: 'notebook', sticker: 'rainbow' }),
        gallery(k, { title: 'Lần đầu tiên', captions: ['Lần đầu biết lật', 'Lần đầu ăn dặm', 'Bước chân đầu tiên'], bg: 'meadow', sticker: 'sparkle' }),
        letter(k, { title: 'Lời chúc cho {name1}', body: 'Mong con lớn lên khoẻ mạnh, tò mò với mọi thứ, biết thương người và luôn nhớ rằng nhà là nơi con có thể quay về.', sign: '— Cả nhà thương con', bg: 'paper', sticker: 'pinwheel' }),
        ending(k, { title: 'Gửi lời chúc cho bé', line: 'Mỗi lời chúc là một món quà nhỏ cho {name1} sau này đọc lại.', bg: 'sunny-hills', button: 'Gửi lời chúc', sticker: 'kite' }),
      ] }; } }),
  def({ key: 'beachTrip', name: 'Chuyến đi biển', description: 'Nhật ký một chuyến đi biển: lên đường, bãi cát, món ngon và tấm bưu thiếp.', themeKey: 'sea', tags: ['Du lịch', 'Biển'],
    fields: ['name1', 'place', 'date', 'title'], labels: { name1: 'Ai đi' }, defaults: { name1: 'Cả nhà', place: 'Quy Nhơn', date: '2025-07-10', title: 'Chuyến đi biển', name2: '' },
    make: th => { const k = kit(th, { head: 'fun', note: 'hand', accent: '#0f6f8f' }); return {
      coverBg: 'horizon', site: { accent: '', sub: '{place} · {date}' },
      cover: cover(k, { kicker: 'Chuyến đi biển', title: '{place}', sub: '{name1} · {date}', art: 'sunset', stickers: ['shell', 'starfish'] }),
      pages: [
        toc(th, '{name1} ở {place}'),
        story(k, { title: 'Lên đường', body: '{name1} khởi hành ngày {date}. Hành lý gọn nhẹ: kem chống nắng, một chiếc mũ rộng vành và cả bụng háo hức.', bg: 'route', stickers: ['ticket', 'compass'] }),
        gallery(k, { title: 'Ngày trên bãi biển', captions: ['Sáng sớm trên bãi', 'Xây lâu đài cát', 'Chiều lộng gió'], bg: 'sand', sticker: 'sun' }),
        story(k, { title: 'Hải đăng', heading: 'Đi xa hơn một chút', body: 'Có những buổi chiều chỉ để ngồi nhìn thuyền ra khơi, đếm từng con sóng và không nghĩ gì cả.', bg: 'paper', art: 'lighthouse', stickers: ['gull', 'anchor'] }),
        gallery(k, { title: 'Món ngon ven biển', captions: ['Hải sản nướng', 'Bánh xèo tôm', 'Dừa tươi'], bg: 'sand', sticker: 'fish' }),
        letter(k, { title: 'Gửi từ {place}', body: 'Nắng ở đây vàng như mật, gió mặn và sóng không lúc nào ngừng. Ước gì bạn cũng ở đây để cùng ngồi nghe biển hát.', sign: '— {name1}', bg: 'postcard', sticker: 'shell' }),
        ending(k, { title: 'Hẹn biển lần sau', line: 'Cát còn trong giày, nắng còn trên vai. Chắc chắn sẽ quay lại.', bg: 'sunset', sticker: 'wave', dark: true }),
      ] }; } }),
  def({ key: 'greenJourney', name: 'Hành trình xanh', description: 'Một chuyến đi rừng, leo núi hay cắm trại: đường mòn, lửa trại và những điều mang về.', themeKey: 'nature', tags: ['Du lịch', 'Thiên nhiên'],
    fields: ['name1', 'place', 'date', 'title'], labels: { name1: 'Ai đi' }, defaults: { name1: 'Nhóm mình', place: 'Cao nguyên', date: '2025-10-12', title: 'Hành trình xanh', name2: '' },
    make: th => { const k = kit(th, { head: 'serif', note: 'hand', accent: '#3f6b3a' }); return {
      coverBg: 'paper', site: { accent: '', sub: '{place} · {date}' },
      cover: cover(k, { kicker: 'Hành trình xanh', title: '{place}', sub: '{name1} · {date}', art: 'sunrise', stickers: ['leaf', 'pine'] }),
      pages: [
        toc(th, '{name1} · {place}'),
        story(k, { title: 'Khởi hành', body: 'Ngày {date}, {name1} xỏ giày, đeo ba lô và để điện thoại ở chế độ im lặng. Phía trước là {place}.', bg: 'topo', stickers: ['compass', 'footprint'] }),
        gallery(k, { title: 'Đường mòn', captions: ['Con dốc đầu tiên', 'Suối trong', 'Nghỉ chân'], bg: 'paper', sticker: 'mushroom' }),
        story(k, { title: 'Đêm lửa trại', body: 'Lửa tí tách, trời đầy sao, ai cũng có một câu chuyện để kể. Không ai muốn đi ngủ trước.', bg: 'night', art: 'campfire', dark: true }),
        gallery(k, { title: 'Sổ quan sát', captions: ['Một chiếc lá lạ', 'Đàn chim sáng sớm', 'Đỉnh núi trong mây'], bg: 'paper', sticker: 'feather' }),
        letter(k, { title: 'Điều mang về', body: 'Không để lại gì ngoài dấu chân, không mang về gì ngoài ảnh và kỷ niệm. Và một lời hẹn: năm sau đi tiếp.', sign: '— {name1}', bg: 'paper', sticker: 'acorn' }),
        ending(k, { title: 'Hẹn núi rừng lần sau', line: 'Đường còn dài, chân còn khoẻ.', bg: 'ridge', sticker: 'mountain' }),
      ] }; } }),
  def({ key: 'weddingAlbum', name: 'Album cưới', description: 'Ngày chung đôi: save the date, chuyện tình, album ảnh, lời chúc và lời cảm ơn.', themeKey: 'wedding', tags: ['Tình yêu', 'Cưới'],
    fields: ['name1', 'name2', 'date', 'place', 'title'], defaults: { name1: 'Minh', name2: 'An', date: '2026-11-22', place: 'Vườn Ngọc Lan', title: 'Ngày chung đôi' },
    make: th => { const k = kit(th, { head: 'script', note: 'serif', accent: '#C98A8A' }); return {
      coverBg: 'goldFrame', site: { accent: '', sub: 'Album cưới · {date}' },
      cover: cover(k, { kicker: 'Album cưới', title: '{name1} & {name2}', sub: '{date} · {place}', art: 'rings' }),
      pages: [
        toc(th, '{name1} & {name2} · {date}'),
        from(th, 'saveTheDate', 'Save the date', { 'Minh & Thư': '{name1} & {name2}', '20 · 12 · 2026': '{date}', 'Vườn Ngọc Lan · 17 giờ 30': '{place}' }),
        from(th, 'timeline', 'Chuyện của chúng mình', { 'Ngày 20 tháng 12, cả hai cùng nói “Đồng ý”.': 'Ngày {date}, cả hai cùng nói “Đồng ý”.' }),
        from(th, 'fullPhoto', 'Khoảnh khắc', { 'Một dòng ngắn kể lại khoảnh khắc này.': '{place}, ngày {date}.' }),
        from(th, 'polaroids', 'Album ảnh'),
        from(th, 'wishes', 'Lời chúc'),
        from(th, 'thanks', 'Cảm ơn', { 'vì đã là một phần trong câu chuyện của chúng mình': 'vì đã là một phần trong ngày vui của {name1} & {name2}' }),
      ] }; } }),
  def({ key: 'yearJournal', name: 'Nhật ký một năm', description: 'Mười hai trang cho mười hai tháng: tâm trạng, một tấm ảnh và vài dòng ghi chú.', themeKey: 'love', tags: ['Tình yêu', 'Nhật ký'],
    fields: ['name1', 'date', 'title'], labels: { name1: 'Của ai', date: 'Ngày bắt đầu' }, defaults: { name1: 'Chúng mình', date: '2026-01-01', title: 'Nhật ký một năm', name2: '', place: '' },
    make: th => { const k = kit(th, { head: 'serif', accent: '#C56B4A' }); return {
      coverBg: 'linen', site: { accent: '', sub: '{name1} · bắt đầu {date}' },
      cover: cover(k, { kicker: '{name1}', title: '{title}', sub: 'bắt đầu {date}', art: 'coffeeSteam' }),
      pages: [
        toc(th, '{name1} · bắt đầu {date}'),
        ...MONTHS.map((m, i) => { const left = i % 2 === 0, px = left ? 60 : 560; return k.page(m, i % 3 === 2 ? 'grid' : 'paper', [
          k.text(m, k.st.head, 64, k.st.ink, { x: left ? 540 : 60, y: 50, w: 420, h: 80 }),
          k.text('Tâm trạng:  ☀  ⛅  ☁  ☂  ♥', k.st.note, 30, k.st.accent, { x: left ? 540 : 60, y: 140, w: 420, h: 44 }),
          k.text('Điều nhớ nhất tháng này…', k.st.note, 28, k.st.soft, { x: left ? 540 : 60, y: 210, w: 420, h: 300, lh: 1.55 }),
          k.photo(px, 70, 400, 480, left ? -2 : 2),
        ]); }),
        letter(k, { title: 'Nhìn lại một năm', body: 'Mười hai tháng, có tháng nắng có tháng mưa. Điều đáng giữ nhất năm nay là gì? Viết ra đây để năm sau đọc lại.', sign: '— {name1}', bg: 'kraft', sticker: 'washiTape' }),
      ] }; } }),
  def({ key: 'letterToFuture', name: 'Thư gửi tương lai', description: 'Một bộ đếm ngày tới ngày mở thư, vài lá thư cho chính mình và trang “Mở vào ngày …”.', themeKey: 'love', tags: ['Thư', 'Đếm ngày'],
    fields: ['name1', 'date', 'title'], labels: { name1: 'Người viết', date: 'Ngày mở thư' }, defaults: { name1: 'Mình của hôm nay', date: '2030-01-01', title: 'Thư gửi tương lai', name2: '', place: '' },
    make: th => { const k = kit(th, { head: 'serif', accent: '#C56B4A' }); return {
      coverBg: 'kraft', site: { accent: '', sub: 'Mở vào ngày {date}' },
      cover: cover(k, { kicker: 'Từ {name1}', title: '{title}', sub: 'Mở vào ngày {date}', art: 'rainWindow' }),
      pages: [
        counter(k, { title: 'Đếm ngày', kicker: 'Khoảng cách tới ngày mở thư', unit: 'ngày', note: 'Hẹn gặp lại vào ngày {date}.', bg: 'paper', sticker: 'paperPlane' }),
        letter(k, { title: 'Gửi mình của ngày ấy', body: 'Lúc đọc những dòng này, chắc nhiều thứ đã khác. Mong là bạn vẫn giữ được thói quen tốt, vẫn còn những người bạn thân, và vẫn biết dừng lại nghỉ khi mệt.', sign: '— {name1}', bg: 'kraft', sticker: 'washiTape' }),
        story(k, { title: 'Bây giờ', heading: 'Mình của bây giờ', body: 'Đang sống ở… Đang thích… Đang lo lắng về… Bài hát nghe nhiều nhất… Một điều nhỏ làm mình vui mỗi ngày…', bg: 'grid', stickers: ['handArrow', 'coffeeCup'] }),
        letter(k, { title: 'Mong rằng', body: 'Mong rằng những điều hôm nay còn dang dở, đến ngày ấy đã thành hình. Còn nếu chưa, cũng không sao: cứ đi tiếp.', sign: '— {name1}', bg: 'paper', sticker: 'doodleStar' }),
        ending(k, { title: 'Mở vào ngày {date}', line: 'Đến hẹn rồi. Đọc chậm thôi, và nhớ trả lời bức thư này.', bg: 'nightWindow', button: 'Viết thư trả lời', sticker: 'houseKey', dark: true }),
      ] }; } }),
  def({ key: 'christmasThisYear', name: 'Giáng sinh năm nay', description: 'Thiệp Giáng sinh, danh sách điều ước, ảnh polaroid, thẻ quà và một năm nhìn lại.', themeKey: 'winter', variant: 'christmas', tags: ['Lễ hội', 'Giáng sinh'],
    fields: ['name1', 'date', 'title'], labels: { name1: 'Gửi từ' }, defaults: { name1: 'Nhà mình', date: '2026-12-24', title: 'Giáng sinh năm nay', name2: '', place: '' },
    make: th => { const k = kit(th, { head: 'script', accent: '#B3263A' }); return {
      coverBg: 'snowNight', site: { accent: '', sub: '{name1} · {date}' },
      cover: cover(k, { kicker: '{name1}', title: '{title}', sub: '{date}', art: 'treeLights', dark: true }),
      pages: [
        from(th, 'christmasCard', 'Lời chúc', { '— Từ chúng mình': '— {name1}' }),
        from(th, 'wishList', 'Danh sách điều ước'),
        from(th, 'polaroids', 'Khoảnh khắc'),
        from(th, 'giftTags', 'Thẻ quà tặng', { 'Từ: …': 'Từ: {name1}' }),
        from(th, 'yearInReview', 'Một năm nhìn lại'),
        from(th, 'seeYou', 'Hẹn mùa sau'),
      ] }; } }),
  def({ key: 'christmasParty', name: 'Tiệc Giáng sinh', description: 'Tiệc cuối năm của công ty, văn phòng: thiệp mời, chương trình, bốc thăm quà, giải thưởng, ảnh tiệc và lời chúc.', themeKey: 'winter', variant: 'christmas', tags: ['Lễ hội', 'Giáng sinh', 'Công ty'],
    fields: ['name1', 'date', 'place', 'title'], labels: { name1: 'Công ty / nhóm', date: 'Ngày tiệc', place: 'Địa điểm' },
    defaults: { name1: 'Cả đội', date: '2026-12-24', place: 'Sảnh tầng 5', title: 'Tiệc Giáng sinh', name2: '' },
    make: th => { const k = kit(th, { head: 'script', accent: '#B3263A' }), gold = { color: '#B3263A', color2: '#E0B44C' };
      const PROGRAM = [['18:00', 'Đón khách, chụp ảnh cây thông'], ['18:30', 'Khai tiệc, nhìn lại một năm'], ['19:00', 'Tiệc tối'], ['19:45', 'Trò chơi và bốc thăm quà'], ['20:30', 'Trao giải cuối năm'], ['21:00', 'Ảnh tập thể, chia tay']] as const;
      return {
        coverBg: 'snowNight', site: { accent: '', sub: '{name1} · {date} · {place}' },
        cover: cover(k, { kicker: '{name1} trân trọng mời', title: '{title}', sub: '{date} · {place}', art: 'giftUnwrap', dark: true }),
        pages: [
          letter(k, { title: 'Thư mời', sign: '— {name1}', bg: 'velvet', sticker: 'holly',
            body: 'Một năm làm việc cùng nhau sắp khép lại. Mời bạn đến chung vui tiệc cuối năm: ăn tối, trò chơi, bốc thăm quà và thật nhiều tiếng cười.\nThời gian: {date}\nĐịa điểm: {place}\nMang theo: một món quà nhỏ để bốc thăm' }),
          k.page('Chương trình', 'paper', [
            k.text('Chương trình tiệc', k.st.head, 64, k.st.ink, { x: 60, y: 36, w: 680, h: 84 }),
            k.text('{date} · {place}', k.st.note, 28, k.st.accent, { x: 64, y: 120, w: 680, h: 40 }),
            ...PROGRAM.flatMap(([t, s], i) => [
              k.text(t, 'display', 28, k.st.accent, { x: 70, y: 190 + i * 66, w: 110, h: 44 }),
              k.text(s, k.st.note, 30, k.st.soft, { x: 190, y: 186 + i * 66, w: 560, h: 44 }),
            ]),
            k.sticker('bell', 820, 70, 120, { ...gold, anim: 'wiggle' }),
            k.sticker('gift', 790, 380, 160, { ...gold, rot: 6 }),
          ]),
          from(th, 'giftTags', 'Bốc thăm tặng quà', { 'Thẻ quà tặng': 'Bốc thăm tặng quà' }),
          gallery(k, { title: 'Giải thưởng cuối năm', captions: ['Chăm chỉ nhất năm', 'Cây hài của đội', 'Đồng đội tận tâm'], bg: 'paper', sticker: 'star' }),
          from(th, 'polaroids', 'Khoảnh khắc buổi tiệc', { 'Khoảnh khắc đáng nhớ': 'Khoảnh khắc buổi tiệc', 'Bữa tối đầu mùa': 'Khai tiệc', 'Đêm tuyết đầu tiên': 'Trò chơi tập thể', 'Cả nhà bên lò sưởi': 'Ảnh cả đội' }),
          from(th, 'yearInReview', 'Một năm cùng nhau', { 'Một năm nhìn lại': 'Một năm cùng nhau' }),
          from(th, 'seeYou', 'Hẹn tiệc năm sau', { 'Hẹn mùa sau': 'Hẹn năm sau',
            'Tuyết sẽ tan, đèn sẽ cất vào hộp, nhưng chỗ ngồi cạnh lò sưởi vẫn luôn để dành cho bạn.': 'Cảm ơn mọi người vì một năm đã cùng nhau cố gắng. Chúc cả đội một mùa lễ ấm áp và một năm mới thật nhiều niềm vui.' }),
        ] }; } }),
  def({ key: 'tetFamily', name: 'Tết nhà mình', description: 'Thiệp chúc Tết, ảnh cả nhà, lời chúc, khoảnh khắc ngày Tết và mục tiêu năm mới.', themeKey: 'tet', variant: 'mai', tags: ['Lễ hội', 'Tết', 'Gia đình'],
    fields: ['name1', 'date', 'title'], labels: { name1: 'Gia đình', date: 'Mùng Một' }, defaults: { name1: 'Nhà mình', date: '2026-02-17', title: 'Tết nhà mình', name2: '', place: '' },
    make: th => { const k = kit(th, { head: 'brush', accent: '#C62828' }); return {
      coverBg: 'redGold', site: { accent: '', sub: '{name1} · Tết {date}' },
      cover: cover(k, { kicker: '{name1}', title: '{title}', sub: 'Mùng Một · {date}', art: 'lanternsSway', dark: true }),
      pages: [
        from(th, 'tetCard', 'Thiệp chúc Tết', { '— Từ cả nhà': '— {name1}' }),
        from(th, 'familyPhoto', 'Ảnh gia đình', { 'Cả nhà mình, Tết này': '{name1}, Tết này' }),
        from(th, 'newYearWishes', 'Lời chúc từ mọi người'),
        from(th, 'tetMoments', 'Khoảnh khắc ngày Tết'),
        from(th, 'newYearGoals', 'Mục tiêu năm mới'),
        from(th, 'yearInReview', 'Một năm nhìn lại'),
        from(th, 'seeYouTet', 'Hẹn Tết sau'),
      ] }; } }),
];

/** First visit (nothing saved): a random theme, then a random template of it, with its defaults. Theme switch: `themeKey` given. */
export function randomTemplate(themeKey?: string, rnd = Math.random): BookTemplate {
  const keys = [...new Set(BOOK_TEMPLATES.map(t => t.themeKey))], k = themeKey ?? keys[Math.floor(rnd() * keys.length)];
  const list = BOOK_TEMPLATES.filter(t => t.themeKey === k);
  if (!list.length) throw new Error(`no book template for theme ${k}`);
  return list[Math.floor(rnd() * list.length)]!;
}
