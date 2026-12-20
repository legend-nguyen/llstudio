// Default document for the playroom theme.
import type { Doc } from '@bs/shared';
import { newElement, newPage, type ElementKind, type ElementOverrides } from '../../core/templates';
import type { Theme } from '../types';
import { P } from './palette';
import { defaultToys } from './toys';

export function defaultDoc(theme: Theme): Doc {
  const p = P, X = (k: ElementKind, o: ElementOverrides) => newElement(k, p, o);
  const pages = [
    newPage(theme, 'toc'), newPage(theme, 'intro'),
    newPage(theme, 'project'),
    newPage(theme, 'project', { art: 'orbit', brand: 'Orbit', title: 'Orbit Bank', cat: 'Fintech · 2025', h1: 'Tiền bạc nhẹ tênh,', h2: 'bay cùng bạn', body: 'Mở tài khoản mà cứ như phóng tàu vũ trụ.', fg: '#eef3ff', accent: p.blue, accFg: '#fff' }),
    newPage(theme, 'gallery'), newPage(theme, 'story'), newPage(theme, 'contact'),
  ];
  pages[0]!.inToc = false;
  // the intro button jumps to the contents page
  pages[1]!.elements.find(e => e.type === 'button')!.href = '#page:' + pages[0]!.id;
  return {
    version: 1, theme: 'playroom',
    site: { brand: 'LLStudio', title: 'Mỗi dự án là', accent: 'một chuyện cổ tích', sub: 'Nhấn vào sách để mở · di chuột lên trang để xem', cta: 'Liên hệ', ctaHref: 'mailto:hello@llstudio.example' },
    chat: { enabled: true, icon: 'bubble', iconImage: '', color: p.yellow, title: 'Trò chuyện với LLStudio', greeting: 'Xin chào! 👋 Bạn muốn làm một cuốn sách-website cho thương hiệu của mình?', replies: ['Báo giá', 'Xem dự án', 'Gặp nhóm thiết kế'], autoReply: 'Cảm ơn bạn! Nhóm LLStudio sẽ trả lời trong vòng 24 giờ ✨', side: 'right' },
    scene: { sunAzimuth: 240, sunElevation: 44, sunIntensity: 1, motes: true },
    book: { cloth: '#2569c2', spine: p.red },
    cover: { id: 'cover', title: 'Bìa sách', bg: { type: 'preset', name: 'sunny-hills' }, elements: [
      X('shape', { kind: 'rect', fill: p.wood, radius: 4, x: 530, y: 300, w: 9, h: 230, rot: -5, strokeW: 0 }),
      X('sticker', { shape: 'pinwheel', color: p.red, color2: p.yellow, x: 440, y: 216, w: 180, h: 180, anim: 'spin' }),
      X('shape', { kind: 'rect', fill: p.cream, radius: 16, x: 70, y: 448, w: 340, h: 128, strokeW: 0 }),
      X('shape', { kind: 'rect', fill: 'transparent', radius: 10, stroke: p.red, strokeW: 4, x: 82, y: 460, w: 316, h: 104 }),
      X('text', { text: 'LLStudio', font: 'display', size: 50, weight: 800, color: p.ink, x: 108, y: 470, w: 280, h: 58 }),
      X('text', { text: 'tuyển tập dự án', font: 'serif', italic: true, size: 26, weight: 400, color: p.wood, x: 110, y: 524, w: 280, h: 32 }),
    ] },
    pages, toys: defaultToys(), assets: {},
  };
}

