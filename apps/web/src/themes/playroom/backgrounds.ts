// Playroom page backgrounds ('paper' and 'endpaper' are required by the contract). Drawn at the page size (w×h).
import { seeded } from '@bs/shared';
import type { Ctx2D } from '../../core/canvas';
import type { BackgroundDef } from '../types';
import { P } from './palette';

type N3 = [number, number, number];
const R = seeded(23);
export const stars = Array.from({ length: 90 }, (): N3 => [R(), R(), .5 + R() * 1.3]);
const CLOUD: readonly N3[] = [[0, 0, 34], [32, -12, 42], [70, 0, 32], [36, 10, 36]];
export const cloud = (c: Ctx2D, x: number, y: number, s: number, col = '#fff') => { c.fillStyle = col; CLOUD.forEach(([dx, dy, r]) => { c.beginPath(); c.arc(x + dx * s, y + dy * s, r * s, 0, 7); c.fill(); }); };

const backgrounds: Record<string, BackgroundDef> = {
  paper: { label: 'Giấy kem', draw(c, w, h) { c.fillStyle = P.cream; c.fillRect(0, 0, w, h); const r = seeded(3); c.fillStyle = 'rgba(110,63,24,.05)'; for (let i = 0; i < 600; i++) c.fillRect(r() * w, r() * h, 2, 2); } },
  notebook: { label: 'Vở ô li', draw(c, w, h) {
    c.fillStyle = '#fffaf0'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(43,124,220,.22)'; c.lineWidth = 2;
    for (let y = 60; y < h; y += 34) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    c.strokeStyle = 'rgba(226,69,44,.45)'; c.beginPath(); c.moveTo(60, 0); c.lineTo(60, h); c.stroke();
    c.fillStyle = 'rgba(110,63,24,.12)'; for (let y = 90; y < h; y += 150) { c.beginPath(); c.arc(28, y, 10, 0, 7); c.fill(); } } },
  'sunny-hills': { label: 'Đồi nắng', draw(c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, P.blue); g.addColorStop(1, '#8fc8ff'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.save(); c.translate(w * .74, h * .26); c.strokeStyle = P.yellow; c.lineWidth = 10; c.lineCap = 'round';
    for (let k = 0; k < 14; k++) { c.rotate(Math.PI / 7); c.beginPath(); c.moveTo(95, 0); c.lineTo(135 + (k % 2) * 18, 0); c.stroke(); }
    c.fillStyle = P.yellow; c.beginPath(); c.arc(0, 0, 80, 0, 7); c.fill(); c.restore();
    cloud(c, w * .16, h * .23, 1); cloud(c, w * .42, h * .17, 1);
    c.fillStyle = '#5fbf63'; c.beginPath(); c.moveTo(0, h * .66); c.quadraticCurveTo(w * .3, h * .52, w * .6, h * .67); c.quadraticCurveTo(w * .82, h * .75, w, h * .62); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    c.fillStyle = '#3e9d47'; c.beginPath(); c.moveTo(0, h * .81); c.quadraticCurveTo(w * .41, h * .67, w, h * .84); c.lineTo(w, h); c.lineTo(0, h); c.fill(); } },
  sky: { label: 'Bầu trời', draw(c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#3d8ee6'); g.addColorStop(1, '#b8e0ff'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    cloud(c, w * .08, h * .82, 1.3, 'rgba(255,255,255,.9)'); cloud(c, w * .55, h * .9, 1.6, 'rgba(255,255,255,.85)'); cloud(c, w * .4, h * .12, .7, 'rgba(255,255,255,.6)'); } },
  night: { label: 'Đêm sao', draw(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b1438'); g.addColorStop(1, '#2a3f8f'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    stars.forEach(([x, y, s], i) => { c.globalAlpha = .5 + .5 * Math.abs(Math.sin(t * 1.2 + i)); c.fillStyle = '#fff'; c.fillRect(x * w, y * h, s * 1.4, s * 1.4); }); c.globalAlpha = 1;
    c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(w * .82, h * .22, 54, 0, 7); c.fill(); c.fillStyle = '#0f1a45'; c.beginPath(); c.arc(w * .82 + 24, h * .22 - 12, 50, 0, 7); c.fill(); } },
  meadow: { label: 'Đồng cỏ', draw(c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#bfe0f4'); g.addColorStop(.7, '#fdf0d6'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#8cc48a'; c.beginPath(); c.moveTo(0, h * .72); c.quadraticCurveTo(w * .35, h * .55, w * .7, h * .68); c.quadraticCurveTo(w * .9, h * .72, w, h * .62); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    const r = seeded(9); for (let i = 0; i < 40; i++) { const x = r() * w, y = h * .78 + r() * h * .2; c.fillStyle = [P.red, P.yellow, '#fff', P.purple][i % 4]!; c.beginPath(); c.arc(x, y, 4 + r() * 4, 0, 7); c.fill(); } } },
  confetti: { label: 'Hoa giấy', draw(c, w, h) {
    c.fillStyle = P.cream; c.fillRect(0, 0, w, h); const r = seeded(4);
    for (let i = 0; i < 140; i++) { c.save(); c.translate(r() * w, r() * h); c.rotate(r() * 6); c.fillStyle = P.dots[i % 4]!; c.globalAlpha = .55; c.fillRect(-7, -3, 14, 6); c.restore(); } } },
  endpaper: { label: 'Giấy lót chong chóng', draw(c, w, h) {
    c.fillStyle = '#f7c948'; c.fillRect(0, 0, w, h);
    for (let y = 20; y < h; y += 54) for (let x = (y / 54 % 2) * 32 + 16; x < w; x += 64) {
      c.save(); c.translate(x, y); c.rotate((x + y) * .01); c.fillStyle = 'rgba(226,69,44,.55)';
      for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -10); c.lineTo(8, -4); c.fill(); } c.restore();
    } } },
};
export default backgrounds;

