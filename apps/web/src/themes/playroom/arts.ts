// "Tranh động": animated illustrations, drawn at design size 980×596 (renderer scales them to the box).
import { seeded } from '@bs/shared';
import { rrect } from '../../core/canvas';
import type { ArtDef } from '../types';
import { cloud, stars } from './backgrounds';
import { P } from './palette';

type N3 = [number, number, number];
const R = seeded(23);
const bubbles = Array.from({ length: 26 }, (): N3 => [R(), R(), 3 + R() * 7]);
const blades = Array.from({ length: 170 }, (): [number, number, number, number] => [R(), 40 + R() * 110, R() * .8 - .4, R() * 6]);

const arts: Record<string, ArtDef> = {
  coffee: { label: 'Cà phê bốc khói', draw(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#3b1f0e'); g.addColorStop(1, '#8f4d1d'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    const r = c.createRadialGradient(w * .72, h * .45, 10, w * .72, h * .45, 330); r.addColorStop(0, 'rgba(255,200,120,.55)'); r.addColorStop(1, 'rgba(255,200,120,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h);
    const cx = w * .73, cy = h * .6;
    c.fillStyle = 'rgba(255,245,224,.95)'; c.beginPath(); c.ellipse(cx, cy + 100, 170, 26, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(cx - 110, cy - 60); c.lineTo(cx + 110, cy - 60); c.quadraticCurveTo(cx + 104, cy + 92, cx, cy + 96); c.quadraticCurveTo(cx - 104, cy + 92, cx - 110, cy - 60); c.fill();
    c.lineWidth = 18; c.strokeStyle = P.cream; c.beginPath(); c.arc(cx + 112, cy, 40, -1.2, 1.2); c.stroke();
    c.fillStyle = '#4a2410'; c.beginPath(); c.ellipse(cx, cy - 60, 108, 17, 0, 0, 7); c.fill(); c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { const sg = c.createLinearGradient(0, cy - 300, 0, cy - 80); sg.addColorStop(0, 'rgba(255,240,220,0)'); sg.addColorStop(1, 'rgba(255,240,220,.55)');
      c.strokeStyle = sg; c.lineWidth = 12; c.beginPath(); for (let s = 0; s <= 1; s += .02) c.lineTo(cx - 40 + k * 40 + Math.sin(s * 7 - t * 2.6 + k * 2) * 20 * s, cy - 80 - s * 220); c.stroke(); }
  } },
  orbit: { label: 'Hành tinh quay', draw(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#070d24'); g.addColorStop(1, '#1d3887'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    stars.forEach(([x, y, s], i) => { c.globalAlpha = .4 + .6 * Math.abs(Math.sin(t * 1.5 + i)); c.fillStyle = '#fff'; c.fillRect(x * w, y * h, s, s); }); c.globalAlpha = 1;
    const cx = w * .7, cy = h * .45, tilt = -.35 + Math.sin(t * .5) * .06;
    const ring = (front: boolean) => { c.save(); c.translate(cx, cy); c.rotate(tilt); c.strokeStyle = 'rgba(246,189,34,.8)'; c.lineWidth = 10; c.beginPath(); c.ellipse(0, 0, 230, 52, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); c.stroke(); c.restore(); };
    ring(false);
    const pg = c.createRadialGradient(cx - 50, cy - 50, 10, cx, cy, 140); pg.addColorStop(0, '#9fc6ff'); pg.addColorStop(.6, P.blue); pg.addColorStop(1, '#0f2a66');
    c.fillStyle = pg; c.beginPath(); c.arc(cx, cy, 130, 0, 7); c.fill(); ring(true);
    for (let k = 0; k < 3; k++) { const a = t * (.7 + k * .3) + k * 2; c.fillStyle = [P.red, '#fff', P.yellow][k]!; c.beginPath(); c.arc(cx + Math.cos(a) * (190 + k * 30), cy + Math.sin(a) * (70 + k * 12), 9 - k * 2, 0, 7); c.fill(); }
  } },
  meadow: { label: 'Cỏ đung đưa', draw(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#bfe0f4'); g.addColorStop(.7, '#fdf0d6'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff2b8'; c.beginPath(); c.arc(w * .78, h * .26, 56, 0, 7); c.fill();
    c.fillStyle = '#8cc48a'; c.beginPath(); c.moveTo(0, h * .72); c.quadraticCurveTo(w * .35, h * .52, w * .7, h * .66); c.quadraticCurveTo(w * .9, h * .72, w, h * .6); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    blades.forEach(([x, len, lean, ph]) => { const bx = x * w, sway = Math.sin(t * 2 + bx * .02 + ph) * 14 + lean * 30;
      c.strokeStyle = `hsl(${105 + lean * 40},45%,${30 + ph * 4}%)`; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, h); c.quadraticCurveTo(bx + sway * .4, h - len * .6, bx + sway, h - len); c.stroke(); });
  } },
  kiln: { label: 'Bình gốm xoay', draw(c, w, h, t) {
    c.fillStyle = '#c4532f'; c.fillRect(0, 0, w, h); c.fillStyle = '#d8724c'; rrect(c, w * .56, 70, 330, h, 165); c.fill();
    const cx = w * .725, top = 140, bot = h - 60, Rr = (y: number) => 60 + 70 * Math.sin(Math.PI * (y - top) / (bot - top) * .95 + .15) - (y < top + 50 ? 30 * (1 - (y - top) / 50) : 0);
    for (let y = top; y < bot; y += 2) { const r = Rr(y), g = c.createLinearGradient(cx - r, 0, cx + r, 0); g.addColorStop(0, '#b8825c'); g.addColorStop(.35, '#f6dcc0'); g.addColorStop(1, '#9b6644'); c.fillStyle = g; c.fillRect(cx - r, y, r * 2, 2.5); }
    for (let ring = 0; ring < 5; ring++) { const y = top + 80 + ring * 60, r = Rr(y);
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + t * 1.1 + ring * .4, z = Math.cos(a); if (z < 0) continue;
        c.fillStyle = ring % 2 ? P.blue : '#7a2a12'; c.beginPath(); c.ellipse(cx + Math.sin(a) * r, y, 7 * z + 1, 7, 0, 0, 7); c.fill(); } }
  } },
  tide: { label: 'Sóng & bong bóng', draw(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#11697a'); g.addColorStop(1, '#04161c'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let L = 0; L < 5; L++) { c.fillStyle = `rgba(${120 + L * 20},${220 - L * 10},230,${.12 + L * .03})`; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) c.lineTo(x, h * (.3 + L * .12) + Math.sin(x * .012 + t * (1 + L * .3) + L) * (18 + L * 4)); c.lineTo(w, h); c.fill(); }
    bubbles.forEach(([x, o, r]) => { const y = h - ((t * 50 + o * h * 3) % (h + 40)); c.strokeStyle = 'rgba(230,251,255,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(x * w * .5 + w * .45 + Math.sin(t + o * 9) * 8, y, r, 0, 7); c.stroke(); });
  } },
  glyph: { label: 'Chữ nhảy múa', draw(c, w, h, t) {
    c.fillStyle = P.cream; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(110,63,24,.12)'; c.lineWidth = 1; for (let x = 0; x < w; x += 40) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y < h; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    const gl = ['A', 'ă', '&', 'Đ', '?', 'ơ'], i = Math.floor(t / 1.6) % gl.length, p = (t % 1.6) / 1.6, s = 1 + Math.sin(p * Math.PI) * .08;
    c.save(); c.translate(w * .72, h * .55); c.rotate(Math.sin(t) * .05); c.scale(s, s); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = P.red; c.font = i % 2 ? 'italic 400 380px "Playfair Display"' : '800 380px "Inter Tight"'; c.fillText(gl[i]!, 0, 0); c.restore();
  } },
  sky: { label: 'Máy bay & mây', draw(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, P.blue); g.addColorStop(1, '#a9d6ff'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 6; k++) { const x = ((k * 230 + t * (20 + k * 6)) % (w + 360)) - 180, y = 90 + (k * 97) % (h - 200); cloud(c, x, y, .7 + (k % 2) * .3, `rgba(255,255,255,${.65 + (k % 3) * .1})`); }
    const px = w * .55 + Math.cos(t * .6) * 180, py = h * .32 + Math.sin(t * 1.2) * 40;
    c.setLineDash([8, 10]); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 3; c.beginPath(); for (let s = 0; s < 1.4; s += .05) c.lineTo(w * .55 + Math.cos((t - s) * .6) * 180, h * .32 + Math.sin((t - s) * 1.2) * 40); c.stroke(); c.setLineDash([]);
    c.save(); c.translate(px, py); c.rotate(Math.atan2(Math.cos(t * 1.2) * 48, -Math.sin(t * .6) * 108)); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(22, 0); c.lineTo(-16, -14); c.lineTo(-8, 0); c.lineTo(-16, 14); c.fill(); c.restore();
  } },
};
export default arts;

