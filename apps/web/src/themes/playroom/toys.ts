// Playroom 3D toys.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { uid } from '@bs/shared';
import type { Toy, ToyProps } from '@bs/shared';
import { mkCanvas, rrect } from '../../core/canvas';
import type { Spinner, ToyDef, ToyField } from '../types';
import { P, paint, tex } from './palette';

// Each toy: { label, icon, props (defaults), fields [[key,label,type]], build(props) -> THREE.Group }
// build() may set group.userData.spinners = [{obj, axis, speed}] for continuous motion.
const C = <K extends string>(k: K, l: string): ToyField<K> => [k, l, 'color'];
// field keys must name real props (checked here; ToyDef itself stays covariant in its props)
const toy = <Pr extends ToyProps>(d: ToyDef<Pr> & { fields: ToyField<keyof Pr & string>[] }): ToyDef<Pr> => d;
const toys: Record<string, ToyDef> = {
  block: toy({ label: 'Khối chữ cái', icon: '🔤', props: { letters: 'ABCDEF', c1: P.red, c2: P.blue, c3: P.yellow, c4: P.green }, fields: [['letters', 'Chữ (tối đa 6)', 'text'], C('c1', 'Màu 1'), C('c2', 'Màu 2'), C('c3', 'Màu 3'), C('c4', 'Màu 4')],
    build(p) {
      const cols = [p.c1, p.c2, p.c3, p.c4], chars = (p.letters || 'A').padEnd(6, (p.letters || 'A')[0]).slice(0, 6).split('');
      const mats = chars.map((ch, i) => {
        const [cv, c] = mkCanvas(256, 256); c.fillStyle = '#f2d7a0'; c.fillRect(0, 0, 256, 256); c.fillStyle = cols[i % 4]!; rrect(c, 20, 20, 216, 216, 22); c.fill();
        c.fillStyle = cols[i % 4] === P.yellow ? P.ink : P.cream; c.font = '800 170px "Inter Tight"'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 128, 140);
        return new THREE.MeshStandardMaterial({ map: tex(cv), roughness: .6 });
      });
      const m = new THREE.Mesh(new THREE.BoxGeometry(.34, .34, .34), mats); m.position.y = .17; const g = new THREE.Group(); g.add(m); return g;
    } }),
  crayon: toy({ label: 'Bút sáp', icon: '🖍', props: { color: P.red }, fields: [C('color', 'Màu sáp')],
    build(p) {
      const g = new THREE.Group(), [cv, c] = mkCanvas(256, 64);
      c.fillStyle = p.color; c.fillRect(0, 0, 256, 64); c.fillStyle = 'rgba(0,0,0,.65)'; c.fillRect(18, 0, 6, 64); c.fillRect(232, 0, 6, 64);
      c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '700 22px "Inter Tight"'; c.fillText('WAX', 104, 40);
      const wax = new THREE.MeshStandardMaterial({ color: p.color, roughness: .55 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, .42, 20), wax);
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(.034, .034, .3, 20, 1, true), new THREE.MeshStandardMaterial({ map: tex(cv), roughness: .8 }));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.032, .07, 20), wax); tip.position.y = .245;
      g.add(body, wrap, tip); g.rotation.z = Math.PI / 2; g.position.y = .033; const o = new THREE.Group(); o.add(g); return o;
    } }),
  marble: toy({ label: 'Bi ve', icon: '🔮', props: { color: P.blue }, fields: [C('color', 'Màu lõi')],
    build(p) {
      const g = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.SphereGeometry(.05, 32, 16), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .03, transparent: true, opacity: .35, clearcoat: 1, depthWrite: false }));
      const core = new THREE.Mesh(new THREE.SphereGeometry(.05, 24, 12), new THREE.MeshStandardMaterial({ color: p.color, roughness: .3 }));
      core.scale.set(.25, .8, .55); core.rotation.set(1.2, .4, 2.1);
      g.add(core, glass); g.position.y = .05; const o = new THREE.Group(); o.add(g); return o;
    } }),
  plane: toy({ label: 'Máy bay giấy', icon: '✈', props: { paper: '#fbf7ef', stripe: P.red }, fields: [C('paper', 'Màu giấy'), C('stripe', 'Sọc')],
    build(p) {
      const v = [.45, .02, 0, -.35, .06, -.32, -.35, .02, 0, -.35, .06, .32, -.3, -.08, 0];
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex([0, 1, 2, 0, 2, 3, 0, 4, 2]); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: p.paper, side: THREE.DoubleSide, flatShading: true, roughness: .9 })); m.position.y = .09;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(.04, .003, .5), new THREE.MeshStandardMaterial({ color: p.stripe })); stripe.position.set(-.27, .14, 0);
      const o = new THREE.Group(); o.add(m, stripe); return o;
    } }),
  ball: toy({ label: 'Bóng chấm bi', icon: '⚽', props: { color: P.red, dots: P.cream }, fields: [C('color', 'Màu bóng'), C('dots', 'Chấm bi')],
    build(p) {
      const [cv, c] = mkCanvas(1024, 512); c.fillStyle = p.color; c.fillRect(0, 0, 1024, 512); c.fillStyle = p.dots;
      for (let row = 1; row < 6; row++) { const lat = (row / 6 - .5) * Math.PI, y = row / 6 * 512, n = Math.max(2, Math.round(8 * Math.cos(lat)));
        for (let k = 0; k < n; k++) { const x = (k + (row % 2) * .5) / n * 1024; c.beginPath(); c.ellipse(x, y, 34 / Math.max(.3, Math.cos(lat)), 34, 0, 0, 7); c.fill(); } }
      const m = new THREE.Mesh(new THREE.SphereGeometry(.3, 64, 32), new THREE.MeshPhysicalMaterial({ map: tex(cv), roughness: .35, clearcoat: .7 }));
      m.position.y = .3; m.rotation.set(.5, .3, .2); const o = new THREE.Group(); o.add(m); return o;
    } }),
  arch: toy({ label: 'Cổng gỗ', icon: '⛩', props: { left: P.blue, right: P.yellow, top: P.red }, fields: [C('left', 'Cột trái'), C('right', 'Cột phải'), C('top', 'Thanh ngang')],
    build(p) {
      const g = new THREE.Group();
      const a = new THREE.Mesh(new THREE.BoxGeometry(.24, .36, .28), paint(p.left)); a.position.set(-.26, .18, 0);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .36, 32), paint(p.right)); b.position.set(.26, .18, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(.8, .2, .3), paint(p.top)); top.position.y = .46;
      g.add(a, b, top); return g;
    } }),
  prism: toy({ label: 'Khối tam giác', icon: '🔺', props: { color: P.green }, fields: [C('color', 'Màu')],
    build(p) {
      const tri = new THREE.Shape(); tri.moveTo(-.2, 0); tri.lineTo(.2, 0); tri.lineTo(0, .3); tri.lineTo(-.2, 0);
      const geo = new THREE.ExtrudeGeometry(tri, { depth: .28, bevelEnabled: false }); geo.translate(0, 0, -.14);
      const o = new THREE.Group(); o.add(new THREE.Mesh(geo, paint(p.color))); return o;
    } }),
  snail: toy({ label: 'Ốc sên kéo dây', icon: '🐌', props: { body: P.green, shell: P.blue, swirl: P.yellow, wheels: P.red }, fields: [C('body', 'Thân'), C('shell', 'Vỏ'), C('swirl', 'Xoắn'), C('wheels', 'Bánh xe')],
    build(p) {
      const g = new THREE.Group(), green = paint(p.body, .4);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(.08, .42, 8, 16), green); body.rotation.z = Math.PI / 2; body.position.y = .13;
      const head = new THREE.Mesh(new THREE.SphereGeometry(.1, 24, 16), green); head.position.set(.3, .2, 0);
      [-.04, .04].forEach(z => { const st = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .12), green); st.position.set(.32, .32, z); st.rotation.x = z * 4;
        const eye = new THREE.Mesh(new THREE.SphereGeometry(.026, 16, 8), paint('#1d1209', .2)); eye.position.set(.32, .38, z * 1.6); g.add(st, eye); });
      const [cv, c] = mkCanvas(512, 512); c.fillStyle = p.shell; c.fillRect(0, 0, 512, 512); c.strokeStyle = p.swirl; c.lineWidth = 26; c.lineCap = 'round';
      c.beginPath(); for (let a = 0; a < 17; a += .1) c.lineTo(256 + Math.cos(a) * a * 13, 256 + Math.sin(a) * a * 13); c.stroke();
      c.strokeStyle = p.wheels; c.lineWidth = 22; c.beginPath(); c.arc(256, 256, 240, 0, 7); c.stroke();
      const sm = new THREE.MeshPhysicalMaterial({ map: tex(cv), roughness: .4, clearcoat: .6 });
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .14, 48), [paint(p.shell), sm, sm]); shell.rotation.x = Math.PI / 2; shell.position.set(-.04, .32, 0);
      ([[-.2, .1], [.2, .1], [-.2, -.1], [.2, -.1]] as const).forEach(([x, z]) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .035, 24), paint(p.wheels)); w.rotation.x = Math.PI / 2; w.position.set(x, .06, z); g.add(w); });
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(.38, .14, 0), new THREE.Vector3(.7, .01, .05), new THREE.Vector3(1.1, .01, .3), new THREE.Vector3(1.4, .02, .1)]);
      const str = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .005, 6), new THREE.MeshStandardMaterial({ color: '#f5ead2' }));
      const bead = new THREE.Mesh(new THREE.SphereGeometry(.04, 16, 12), paint('#c98a4b')); bead.position.set(1.42, .04, .1);
      g.add(body, head, shell, str, bead); return g;
    } }),
  pinwheel: toy({ label: 'Chong chóng', icon: '🎐', props: { c1: P.red, c2: P.yellow, c3: P.cream, c4: P.blue, speed: 1.6 }, fields: [C('c1', 'Cánh 1'), C('c2', 'Cánh 2'), C('c3', 'Cánh 3'), C('c4', 'Cánh 4'), ['speed', 'Tốc độ quay', 'range', 0, 6, .1]],
    build(p) {
      const g = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .8, 12), paint(P.wood, .6)); stick.position.y = .4; g.add(stick);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, .05, 32), paint(P.wood, .6)); base.position.y = .025; g.add(base);
      const head = new THREE.Group(); head.position.set(0, .8, .03); head.rotation.x = -.35; g.add(head);
      [p.c1, p.c2, p.c3, p.c4].forEach((col, k) => {
        const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0, .3); s.lineTo(.22, .1); s.lineTo(0, 0);
        const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: .7 }));
        m.rotation.z = k * Math.PI / 2; head.add(m);
      });
      const pin = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 8), paint(P.yellow)); pin.position.z = .01; head.add(pin);
      // `??` kept from legacy: props come from user JSON and may lack speed
      const spinners: Spinner[] = [{ obj: head, axis: 'z', speed: -((p.speed as number | undefined) ?? 1.6) }];
      g.userData.spinners = spinners;
      return g;
    } }),
  star: toy({ label: 'Ngôi sao', icon: '⭐', props: { color: P.yellow }, fields: [C('color', 'Màu')],
    build(p) {
      const s = new THREE.Shape();
      for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? .09 : .22; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const geo = new THREE.ExtrudeGeometry(s, { depth: .05, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 3 });
      const m = new THREE.Mesh(geo, paint(p.color, .3)); m.rotation.x = -Math.PI / 2; m.position.y = .015;
      const o = new THREE.Group(); o.add(m); return o;
    } }),
  duck: toy({ label: 'Vịt cao su', icon: '🦆', props: { color: P.yellow, beak: '#ff8a1e' }, fields: [C('color', 'Thân'), C('beak', 'Mỏ')],
    build(p) {
      const g = new THREE.Group(), y = paint(p.color, .25);
      const body = new THREE.Mesh(new THREE.SphereGeometry(.16, 32, 20), y); body.scale.set(1.3, .8, 1); body.position.y = .13;
      const tail = new THREE.Mesh(new THREE.ConeGeometry(.06, .12, 16), y); tail.rotation.z = Math.PI / 2 + .7; tail.position.set(-.21, .2, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(.1, 32, 20), y); head.position.set(.12, .32, 0);
      const beak = new THREE.Mesh(new THREE.SphereGeometry(.05, 16, 10), paint(p.beak, .3)); beak.scale.set(1.3, .45, 1); beak.position.set(.22, .3, 0);
      g.add(body, tail, head, beak);
      [-.05, .05].forEach(z => { const e = new THREE.Mesh(new THREE.SphereGeometry(.016, 12, 8), paint('#1d1209', .2)); e.position.set(.19, .36, z); g.add(e); });
      return g;
    } }),
  phone: toy({ label: 'Điện thoại đồ chơi', icon: '☎️', props: { body: P.red, handset: P.blue, dial: P.cream, wheels: P.yellow }, fields: [C('body', 'Thân máy'), C('handset', 'Ống nghe'), C('dial', 'Mặt quay số'), C('wheels', 'Bánh xe')],
    build(p) {
      const g = new THREE.Group(), hm = paint(p.handset, .3), wm = paint(p.wheels, .4);
      const body = new THREE.Mesh(new RoundedBoxGeometry(.44, .28, .34, 4, .07), paint(p.body, .35)); body.position.y = .19;
      // rotary dial on the front face (local y → +z), rocking back and forth as if a finger dials
      const dial = new THREE.Group(); dial.position.set(0, .19, .18); dial.rotation.x = Math.PI / 2;
      dial.add(new THREE.Mesh(new THREE.CylinderGeometry(.095, .095, .02, 40), paint(p.dial, .3)));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .03, 24), paint(p.body, .35)); dial.add(cap);
      const holeGeo = new THREE.CylinderGeometry(.014, .014, .024, 16), dots = [P.red, P.blue, P.yellow, P.green, P.purple];
      for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 1.6, h = new THREE.Mesh(holeGeo, paint(dots[k % 5]!, .3)); h.position.set(Math.cos(a) * .065, .002, Math.sin(a) * .065); dial.add(h); }
      // handset on two prongs; cups point down like an old receiver
      const top = .33, prong = new THREE.BoxGeometry(.04, .03, .07);
      [-.12, .12].forEach(x => { const m = new THREE.Mesh(prong, paint(p.body, .35)); m.position.set(x, top + .01, 0); g.add(m); });
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(.032, .28, 6, 16), hm); grip.rotation.z = Math.PI / 2; grip.position.y = top + .06;
      [-.17, .17].forEach(x => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.055, .045, .05, 24), hm); c.position.set(x, top + .04, 0); g.add(c); });
      ([[-.15, .17], [.15, .17], [-.15, -.17], [.15, -.17]] as const).forEach(([x, z]) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .03, 24), wm); w.rotation.x = Math.PI / 2; w.position.set(x, .055, z); g.add(w); });
      // coiled cord: a helix wrapped round a curve from the handset to the body's side
      const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-.2, top + .04, 0), new THREE.Vector3(-.38, top + .02, .06), new THREE.Vector3(-.225, .2, 0));
      const pts = Array.from({ length: 121 }, (_, i) => { const t = i / 120, q = path.getPoint(t), a = t * 44; return q.add(new THREE.Vector3(0, Math.cos(a) * .014, Math.sin(a) * .014)); });
      const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, .005, 6), hm);
      g.add(body, dial, grip, cord);
      const spinners: Spinner[] = [{ obj: dial, axis: 'y', speed: 1.3, amp: .9 }];
      g.userData.spinners = spinners;
      return g;
    } }),
  smartphone: toy({ label: 'Điện thoại thông minh', icon: '📱', props: { frame: P.blue, screen: '#1f4fb8' }, fields: [C('frame', 'Viền máy'), C('screen', 'Nền màn hình')],
    build(p) {
      // kids' play phone lying face up: rounded slab + a glowing screen of app icons (emoji glyphs, no labels)
      const W = .42, L = .82, R = .07, w = W / 2, l = L / 2, sh = new THREE.Shape();
      sh.moveTo(-w + R, -l); sh.lineTo(w - R, -l); sh.quadraticCurveTo(w, -l, w, -l + R); sh.lineTo(w, l - R); sh.quadraticCurveTo(w, l, w - R, l);
      sh.lineTo(-w + R, l); sh.quadraticCurveTo(-w, l, -w, l - R); sh.lineTo(-w, -l + R); sh.quadraticCurveTo(-w, -l, -w + R, -l);
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .02, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 3 }).rotateX(-Math.PI / 2), paint(p.frame, .35)); body.position.y = .01;
      const [cv, c] = mkCanvas(512, 1024), bg = c.createLinearGradient(0, 0, 0, 1024);
      bg.addColorStop(0, p.screen); bg.addColorStop(1, '#6fb6ff');
      c.fillStyle = p.frame; c.fillRect(0, 0, 512, 1024); c.fillStyle = bg; rrect(c, 0, 0, 512, 1024, 52); c.fill();
      // status bar: signal, wifi, notch with camera, battery
      c.fillStyle = '#fff'; [0, 1, 2, 3].forEach(i => c.fillRect(40 + i * 12, 46 - i * 6, 8, 10 + i * 6));
      c.strokeStyle = '#fff'; c.lineWidth = 5; [10, 19, 28].forEach(r => { c.beginPath(); c.arc(120, 58, r, -Math.PI * .75, -Math.PI * .25); c.stroke(); });
      c.fillStyle = '#111'; rrect(c, 181, 30, 150, 34, 17); c.fill(); c.fillStyle = '#3a4a6a'; c.beginPath(); c.arc(310, 47, 8, 0, 7); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 3; rrect(c, 410, 34, 54, 26, 5); c.stroke(); c.fillStyle = '#7dff8a'; c.fillRect(415, 39, 44, 16); c.fillStyle = '#fff'; c.fillRect(466, 41, 5, 12);
      const apps = '🎵📅📚🎓🌙📖🔤🅰➕➖🎹📱✖➗🎨🔔😄😊📆🐾👷💬🥁🚗🌈🍉👪💡⏮⏯⏭🔦📷🔉🔊🔒'.match(/\p{Extended_Pictographic}\uFE0F?|./gu)!;
      const tiles = [P.red, '#ff8fb1', P.yellow, '#ff9a3c', P.green, '#29b6a8', '#5aa8ff', P.purple, '#ffffff'];
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '50px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
      apps.slice(0, 36).forEach((a, i) => {
        const x = 64 + (i % 4) * 128, y = 140 + Math.floor(i / 4) * 98, g = c.createLinearGradient(0, y - 40, 0, y + 40);
        g.addColorStop(0, '#ffffffaa'); g.addColorStop(.35, tiles[(i * 5) % tiles.length]!); g.addColorStop(1, tiles[(i * 5) % tiles.length]!);
        c.fillStyle = 'rgba(0,0,0,.25)'; rrect(c, x - 40, y - 36, 80, 80, 20); c.fill(); c.fillStyle = g; rrect(c, x - 40, y - 40, 80, 80, 20); c.fill();
        c.fillText(a, x, y + 3);
      });
      const map = tex(cv), screen = new THREE.Mesh(new THREE.PlaneGeometry(W - .03, (W - .03) * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .35, roughness: .25 }));
      screen.position.y = .0405;
      const g = new THREE.Group(); g.add(body, screen); return g;
    } }),
};
export default toys;

const T = (type: string, x: number, z: number, ry = 0, extra: { y?: number; props?: ToyProps } = {}): Toy =>
  ({ id: uid('t'), type, x, z, y: 0, ry, s: 1, ...extra, props: { ...toys[type]!.props, ...(extra.props || {}) } });
export function defaultToys(): Toy[] {
  const five = [P.red, P.blue, P.yellow, P.green, P.purple];
  return [
    T('block', -2.95, -0.1, .4), T('block', -2.5, .32, -.3, { props: { letters: '123456' } }), T('block', -2.9, .05, .9, { y: .34, props: { letters: 'XYZPQR' } }),
    ...([[-2.3, 1.25, .5], [-2.05, 1.45, 2.1], [-2.7, 1.55, -.6], [-1.85, 1.1, 1.2], [-2.55, 1.0, 2.8]] as const).map(([x, z, r], i) => T('crayon', x, z, r, { props: { color: five[i]! } })),
    ...([[-1.2, 1.15], [-.55, 1.32], [.25, 1.2], [.9, 1.42], [1.55, 1.18], [2.05, .6]] as const).map(([x, z], i) => T('marble', x, z, 0, { props: { color: five[i % 5]! } })),
    T('plane', 1.75, -1.15, .7), T('ball', 2.95, -.15), T('arch', 2.75, -1.55, -.35), T('prism', 3.55, -1.05, .6),
    T('snail', 2.7, 1.05, Math.PI - .25), T('pinwheel', -3.3, -1.3, .3), T('duck', 3.7, .55, -2.4),
    T('phone', 1.45, -1.9, -.3), T('smartphone', 2.2, -.45, -.35),
  ];
}
export const randomSpot = (): [number, number] => { const a = Math.random() * Math.PI * 2, r = 2.2 + Math.random() * 1.4; return [Math.cos(a) * r * 1.3, Math.sin(a) * r * .7]; };

