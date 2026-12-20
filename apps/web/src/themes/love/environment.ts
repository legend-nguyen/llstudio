// Love environment: a Japandi living room at golden hour, glass door on the left, console on the back wall.
// Left wall (−x): floor-length sliding glass door onto a small balcony, sheer curtains, rain on the glass. Back wall (−z):
// low oak media console with a paper lamp, record player and records; a low oak coffee table behind the book; a woven
// jute rug under it all. The sun enters only through the door panes (an invisible occluder in the wall plane); below ~15°
// elevation the room slides to dusk and the paper lamp takes over.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seeded } from '@bs/shared';
import type { QualityLevel } from '@bs/shared';
import { mkCanvas } from '../../core/canvas';
import { disposeTree } from '../../core/dispose';
import type { Environment } from '../types';
import { glow } from '../wedding/toys';
import { L, merge, tex } from './palette';

/** Room layout shared with toys.ts (default toys sit on this furniture; y = top height). */
export const ROOM = { backZ: -3, leftX: -4, door: { z0: -2.45, z1: -.25, h: 2.45 }, rug: { x0: -2.6, x1: 3.5, z0: -1.95, z1: 2.4 },
  table: { x: 2.05, z: -1.2, w: 1.8, d: .9, y: .42 }, board: { x: 1.9, z: -2.72, w: 3.2, y: .625 } };
/** Dusk level 0..1, written by setSun; the floor-lamp toy follows it unless switched on. */
export const room = { night: 0 };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type Part = [THREE.BufferGeometry, THREE.ColorRepresentation];
const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: string, r = .01): Part => [new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y, z), col];
const up = new THREE.Vector3(0, 1, 0);
/** Tapered leg from a (top) to b (floor). */
const leg = (a: THREE.Vector3, b: THREE.Vector3, r: number, col: string): Part => { const d = a.clone().sub(b);
  return [new THREE.CylinderGeometry(r, r * .7, d.length(), 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), col]; };
/** Shape drawn in (u = −z, y) → a plane at x = 0 facing +x. */
const yz = (s: THREE.Shape) => new THREE.ShapeGeometry(s).rotateY(Math.PI / 2);
const rect = <P extends THREE.Path>(p: P, u0: number, u1: number, y0: number, y1: number): P => { p.moveTo(u0, y0); p.lineTo(u1, y0); p.lineTo(u1, y1); p.lineTo(u0, y1); p.lineTo(u0, y0); return p; };

export function buildEnvironment(scene: THREE.Scene, _r: THREE.WebGLRenderer, ql: QualityLevel): Environment {
  const rnd = seeded(41), rr = (a: number, b: number) => a + (b - a) * rnd();
  const added: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => { scene.add(...o); added.push(...o); };
  const vc = (rough = .7, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, ...extra });
  const solid = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; add(o); return o; };
  const DAY_BG = new THREE.Color('#B8A48E'), NIGHT = new THREE.Color(L.night), bg = DAY_BG.clone();
  scene.background = bg; scene.fog = new THREE.Fog(bg, 13, 26);
  const { backZ: BZ, leftX: LX, door: D, table: T, board: B } = ROOM, DZ = (D.z0 + D.z1) / 2;

  // floor: honey-oak planks along z (grain, tone variation, seams) + the woven jute rug painted in (receives shadows)
  const FLOOR = 18, FPX = 2048, S = FPX / FLOOR, px = (v: number) => (v + FLOOR / 2) * S;
  const [fc, fx] = mkCanvas(ql.tex, ql.tex), pw = .38 * S; fx.scale(ql.tex / FPX, ql.tex / FPX); // drawn in FPX units at the tier's texture size
  for (let col = 0; col * pw < FPX; col++) {
    const x0 = col * pw; let y = -rr(0, 4) * S;
    while (y < FPX) {
      const len = rr(2.4, 5.5) * S;
      fx.fillStyle = `hsl(${rr(29, 33)},${rr(40, 45)}%,${rr(60, 65)}%)`; fx.fillRect(x0, y, pw, len);
      fx.save(); fx.beginPath(); fx.rect(x0, y, pw, len); fx.clip();
      for (let k = 0; k < 16; k++) {
        const gx = x0 + rr(0, pw), amp = rr(1, 4), f = rr(.004, .01), ph = rr(0, 6);
        fx.strokeStyle = `rgba(130,85,45,${rr(.06, .16)})`; fx.lineWidth = rr(.6, 1.8);
        fx.beginPath(); for (let yy = y; yy <= y + len; yy += 10) fx.lineTo(gx + Math.sin(yy * f + ph) * amp, yy); fx.stroke();
      }
      fx.restore();
      fx.fillStyle = 'rgba(95,62,35,.4)'; fx.fillRect(x0, y, pw, 1.5);
      y += len;
    }
    fx.fillStyle = 'rgba(90,60,35,.45)'; fx.fillRect(x0 - .75, 0, 1.5, FPX);
  }
  { const { x0, x1, z0, z1 } = ROOM.rug, X0 = px(x0), X1 = px(x1), Y0 = px(z0), Y1 = px(z1);
    fx.save(); fx.shadowColor = 'rgba(60,40,20,.45)'; fx.shadowBlur = 16; fx.shadowOffsetY = 3; fx.fillStyle = '#B3A080'; fx.fillRect(X0, Y0, X1 - X0, Y1 - Y0); fx.restore();
    for (let y = Y0 + 9, row = 0; y < Y1 - 7; y += 4, row++) for (let x = X0 + 10 + (row % 2) * 3.5; x < X1 - 9; x += 7) { // chunky braided jute loops, tight enough to read as one weave
      fx.fillStyle = `hsl(${rr(36, 40)},${rr(24, 29)}%,${rr(63, 69)}%)`; fx.beginPath(); fx.ellipse(x, y, 4, 2.4, row % 2 ? .35 : -.35, 0, 7); fx.fill();
      fx.fillStyle = 'rgba(255,246,228,.14)'; fx.fillRect(x - 2, y - 1.5, 4, 1);
    }
    for (let i = 0; i < 1800; i++) { fx.fillStyle = rnd() < .5 ? 'rgba(90,70,45,.18)' : 'rgba(255,240,210,.16)'; fx.fillRect(rr(X0, X1), rr(Y0, Y1), rr(1, 3), 1); }
    fx.strokeStyle = '#94815F'; fx.lineWidth = 8; fx.strokeRect(X0 + 4, Y0 + 4, X1 - X0 - 8, Y1 - Y0 - 8); // bound edge
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(fc), roughness: .65 }));
  floor.receiveShadow = true; add(floor);

  // walls (receive, never cast: the sun reaches the room only through the occluder below); the left wall is notched for the door
  const WH = 3.2, wallC = '#E9E2D8', trim = '#F3EFE9', u0 = -D.z1, u1 = -D.z0;
  const lw = new THREE.Shape(); lw.moveTo(-7, 0); lw.lineTo(u0, 0); lw.lineTo(u0, D.h); lw.lineTo(u1, D.h); lw.lineTo(u1, 0); lw.lineTo(-BZ, 0); lw.lineTo(-BZ, WH); lw.lineTo(-7, WH); lw.lineTo(-7, 0);
  const pane = (z0: number, z1: number, x: number): Part[] => [box(.04, 2.31, .05, x, 1.215, z0 + .025, trim), box(.04, 2.31, .05, x, 1.215, z1 - .025, trim),
    box(.04, .09, z1 - z0, x, .115, (z0 + z1) / 2, trim), box(.04, .06, z1 - z0, x, 2.34, (z0 + z1) / 2, trim)];
  const wall = new THREE.Mesh(merge([[new THREE.PlaneGeometry(14, WH).translate(3, WH / 2, BZ), wallC], [yz(lw).translate(LX, 0, 0), wallC],
    box(14, .1, .025, 3, .05, BZ + .012, trim), box(.025, .1, D.z0 - BZ, LX + .012, .05, (D.z0 + BZ) / 2, trim), box(.025, .1, 7 - D.z1, LX + .012, .05, (D.z1 + 7) / 2, trim), // skirting
    box(.13, D.h, .06, LX, D.h / 2, D.z0 + .03, trim), box(.13, D.h, .06, LX, D.h / 2, D.z1 - .03, trim), box(.13, .06, D.z1 - D.z0, LX, D.h - .03, DZ, trim), box(.16, .03, D.z1 - D.z0, LX, .015, DZ, '#D9D3CA'),
    ...pane(D.z0 + .06, DZ + .03, LX - .03), ...pane(DZ - .03, D.z1 - .06, LX + .02), box(.03, .2, .025, LX + .05, 1.05, D.z1 - .14, '#BDB8B0'),
    [new THREE.CylinderGeometry(.014, .014, 3.6, 8).rotateX(Math.PI / 2).translate(LX + .16, 2.74, -1.2), L.oakDeep], // curtain rod
    ...[-2.98, .58].map(z => [new THREE.SphereGeometry(.03, 8, 6).translate(LX + .16, 2.74, z), L.oakDeep] as Part)]), vc(.9));
  wall.receiveShadow = true; add(wall);

  // outside: tiled balcony, a dark rail, then a painted dusk city behind (fog-free so it stays luminous)
  const [tc, tx] = mkCanvas(64, 64); tx.fillStyle = '#BDB7AE'; tx.fillRect(0, 0, 64, 64); tx.fillStyle = 'rgba(80,70,60,.35)'; tx.fillRect(0, 0, 64, 2); tx.fillRect(0, 0, 2, 64);
  const tileTex = tex(tc); tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(4, 5);
  const balcony = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 3.6).rotateX(-Math.PI / 2).translate(LX - 1.25, .004, DZ), new THREE.MeshStandardMaterial({ map: tileTex, roughness: .8 }));
  balcony.receiveShadow = true; add(balcony);
  const RX = LX - 2.25;
  solid(merge([box(.06, .05, 3.6, RX, 1.0, DZ, '#3B3836'), box(.04, .04, 3.6, RX, .12, DZ, '#3B3836'),
    ...Array.from({ length: 30 }, (_, i) => box(.018, .86, .018, RX, .55, DZ - 1.75 + i * .12, '#3B3836'))]), vc(.5, { metalness: .4 }));
  const [sc, sx] = mkCanvas(512, 340), sg = sx.createLinearGradient(0, 0, 0, 340);
  [[0, '#6C7596'], [.35, '#A99DB2'], [.55, '#E9B992'], [.64, '#F6D3A4'], [1, '#6A6460']].forEach(([o, c]) => sg.addColorStop(o as number, c as string)); sx.fillStyle = sg; sx.fillRect(0, 0, 512, 340);
  const sun = sx.createRadialGradient(330, 200, 0, 330, 200, 150); sun.addColorStop(0, 'rgba(255,226,170,.95)'); sun.addColorStop(1, 'rgba(255,200,150,0)'); sx.fillStyle = sun; sx.fillRect(0, 0, 512, 340);
  for (const [base, col, hMin, hMax] of [[214, '#A49CAE', 14, 40], [218, '#7D778A', 8, 28]] as const) for (let x = -10; x < 520;) {
    const w = rr(14, 34), h = rr(hMin, hMax); sx.fillStyle = col; sx.fillRect(x, base - h, w, h + 6);
    sx.fillStyle = 'rgba(255,214,150,.75)'; for (let k = 0; k < 4; k++) if (rnd() < .4) sx.fillRect(x + rr(2, w - 4), base - rr(3, h - 2), 2, 2);
    x += w + rr(1, 6);
  }
  for (let i = 0; i < 70; i++) { sx.fillStyle = `rgba(${rr(70, 95)},${rr(80, 100)},${rr(65, 80)},.92)`; sx.beginPath(); sx.arc(rr(0, 512), rr(222, 250), rr(8, 18), 0, 7); sx.fill(); }
  sx.fillStyle = '#56594C'; sx.fillRect(0, 246, 512, 94);
  const skyMat = new THREE.MeshBasicMaterial({ map: tex(sc), fog: false });
  add(new THREE.Mesh(new THREE.PlaneGeometry(9, 6).rotateY(Math.PI / 2).translate(LX - 2.5, 1.5, DZ), skyMat));
  // glass with raindrops (one shared texture on both panes)
  const [rc, rx] = mkCanvas(128, 256); rx.fillStyle = 'rgba(220,230,240,.07)'; rx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 18; i++) { const x = rr(4, 124), y0 = rr(0, 160); rx.strokeStyle = 'rgba(235,242,250,.28)'; rx.lineWidth = rr(.8, 1.6); rx.beginPath(); for (let y = y0; y < y0 + rr(30, 90); y += 4) rx.lineTo(x + Math.sin(y * .15) * 1.2, y); rx.stroke(); }
  for (let i = 0; i < 170; i++) { rx.fillStyle = `rgba(240,245,252,${rr(.25, .55)})`; rx.beginPath(); rx.arc(rr(0, 128), rr(0, 256), rr(.6, 2), 0, 7); rx.fill(); }
  const glassMat = new THREE.MeshBasicMaterial({ map: tex(rc), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); // flat panes: no back-then-front pass needed
  for (const [z0, z1, x] of [[D.z0 + .06, DZ + .03, LX - .03], [DZ - .03, D.z1 - .06, LX + .02]] as const) add(new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0 - .1, 2.2).rotateY(Math.PI / 2).translate(x, 1.24, (z0 + z1) / 2), glassMat));

  // sheer linen curtains either side of the door, gathered in folds; sway is a vertex animation (top edge fixed)
  const CH = 2.72, cg = merge([[new THREE.PlaneGeometry(.66, CH, 12, 8).rotateY(Math.PI / 2).translate(LX + .13, CH / 2, -2.64), '#F5F0E8'],
    [new THREE.PlaneGeometry(.78, CH, 12, 8).rotateY(Math.PI / 2).translate(LX + .13, CH / 2, -.02), '#F5F0E8']]);
  const cpos = cg.attributes.position as THREE.BufferAttribute, cbase = Float32Array.from(cpos.array as Float32Array);
  const curtains = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, transparent: true, opacity: .66, side: THREE.DoubleSide, depthWrite: false })); add(curtains);

  // media console on the back wall: two drawers, an open shelf with magazines and books, a slatted door; records at the right end
  const oak = L.oak, front = '#CFA97F', groove = '#6B4F38', zf = B.z + .24, BX0 = B.x - B.w / 2;
  const spines = ['#2E2A27', L.terracotta, '#E8E1D5', '#6F7D5C', L.warmGrey, '#D9B48A', '#3B4A5C', '#B5654A', L.oat, L.inkSoft];
  solid(merge([box(B.w, .46, .48, B.x, .37, B.z, oak), box(B.w + .04, .025, .5, B.x, B.y - .0125, B.z, '#C29A70', .008),
    ...[.495, .26].flatMap(y => [box(1.03, .215, .02, BX0 + .525, y, zf, front), box(.2, .012, .012, BX0 + .525, y + .085, zf + .012, groove)]),
    box(1.06, .44, .01, B.x, .37, zf, '#4F3C2E'), box(1.06, .02, .03, B.x, .37, zf + .01, oak),
    ...[0, 1, 2, 3].map(k => box(.36 - k * .02, .024, .03, B.x - .25, .17 + k * .026, zf + .012, ['#EDE6DA', '#8C8279', '#C98B6B', '#F7F3EC'][k]!)),
    ...Array.from({ length: 9 }, (_, k) => box(.034, rr(.13, .17), .03, B.x - .4 + k * .04, .38 + .08, zf + .012, spines[k]!)),
    box(1.03, .44, .02, BX0 + B.w - .525, .37, zf, front), ...Array.from({ length: 11 }, (_, k) => box(.008, .4, .006, BX0 + B.w - .975 + k * .09, .37, zf + .012, '#B38D66')),
    box(.012, .46, .012, BX0 + 1.05, .37, zf + .006, groove), box(.012, .46, .012, BX0 + B.w - 1.05, .37, zf + .006, groove),
    ...[BX0 + .15, BX0 + B.w - .15].flatMap(x => [-.16, .16].map(dz => leg(new THREE.Vector3(x, .15, B.z + dz), new THREE.Vector3(x + Math.sign(x - B.x) * .03, 0, B.z + dz * 1.15), .02, '#9C7A55'))),
    ...Array.from({ length: 10 }, (_, k) => [new THREE.BoxGeometry(.012, .31, .31).rotateZ(-.1 - k * .012).translate(B.x + 1.2 + k * .03, B.y + .155, B.z - .02), spines[(k * 3) % 10]!] as Part)]), vc(.6));

  // paper lamp (egg shade on a wire tripod) on the console, lit a little even by day
  const LP = new THREE.Vector3(B.x - 1.15, B.y, B.z + .02), prof: THREE.Vector2[] = [];
  for (let i = 0; i < 16; i++) { const v = i / 15; prof.push(new THREE.Vector2(.16 * Math.pow(Math.sin(Math.PI * (.06 + .88 * v)), .7) * (1.08 - .16 * v), .14 + v * .4)); }
  const [lc, lx] = mkCanvas(4, 128); lx.fillStyle = '#FFFFFF'; lx.fillRect(0, 0, 4, 128); lx.fillStyle = 'rgba(150,115,75,.4)'; for (let y = 3; y < 128; y += 8) lx.fillRect(0, y, 4, 1.5);
  const ribs = tex(lc), shadeMat = new THREE.MeshStandardMaterial({ map: ribs, emissiveMap: ribs, color: '#FBF4E8', emissive: '#FFCF8A', emissiveIntensity: .5, roughness: .95, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.LatheGeometry(prof, 28).translate(LP.x, LP.y, LP.z), shadeMat); shade.castShadow = true; add(shade);
  solid(merge([0, 1, 2].map(i => { const a = i * Math.PI * 2 / 3 + .3; return leg(new THREE.Vector3(LP.x, LP.y + .2, LP.z), new THREE.Vector3(LP.x + Math.cos(a) * .12, LP.y, LP.z + Math.sin(a) * .12), .005, L.ink); })), vc(.4));
  const lampLight = new THREE.PointLight(L.lamp, 0, 6, 1.6); lampLight.position.set(LP.x, LP.y + .34, LP.z + .05); add(lampLight);
  const lampGlow = glow(L.lamp, 1.3, 0); lampGlow.position.set(LP.x, LP.y + .34, LP.z); add(lampGlow);

  // low oak coffee table: soft-cornered top, apron, splayed tapered legs
  solid(merge([box(T.w, .045, T.d, T.x, T.y - .0225, T.z, oak, .04), box(T.w - .2, .06, T.d - .2, T.x, T.y - .075, T.z, '#BF9A70'),
    ...[-1, 1].flatMap(sx => [-1, 1].map(sz => leg(new THREE.Vector3(T.x + sx * (T.w / 2 - .14), T.y - .05, T.z + sz * (T.d / 2 - .12)), new THREE.Vector3(T.x + sx * (T.w / 2 - .09), 0, T.z + sz * (T.d / 2 - .09)), .03, oak)))]), vc(.55));

  // light: warm hemisphere + a golden sun that only enters through the door panes
  const hemi = new THREE.HemisphereLight('#FFF1DE', '#8A6A4A', 1.05); add(hemi);
  const sunDir = new THREE.Vector3(), sunL = new THREE.DirectionalLight('#FFD3A0', 2.8);
  sunL.castShadow = true; sunL.shadow.mapSize.set(4096, 4096);
  Object.assign(sunL.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
  sunL.shadow.bias = -0.0003; sunL.shadow.normalBias = 0.015;
  add(sunL, sunL.target);
  // occluder in the door's wall plane: with the sun on the −x side every ray into the room crosses it, so only the panes let light in
  const occShape = rect(new THREE.Shape(), -40, 40, -40, 40);
  for (const [z0, z1] of [[D.z0 + .1, DZ - .01], [DZ + .01, D.z1 - .1]] as const) occShape.holes.push(rect(new THREE.Path(), -z1, -z0, .16, 2.31));
  const occ = new THREE.Mesh(yz(occShape).translate(LX - .07, 0, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  occ.castShadow = true; add(occ);

  // dust motes floating in the beam
  const MOTES = Math.round(240 * ql.fx), motePos = new Float32Array(MOTES * 3), moteBase: THREE.Vector3[] = [], mrnd = seeded(7);
  const moteGeo = new THREE.BufferGeometry(), moteAttr = new THREE.BufferAttribute(motePos, 3); moteGeo.setAttribute('position', moteAttr);
  const moteMat = new THREE.PointsMaterial({ color: '#FFF0D0', size: .014, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false });
  const motes = new THREE.Points(moteGeo, moteMat); add(motes);

  const sunWarm = new THREE.Color('#FFD3A0'), sunLow = new THREE.Color('#FF9E62'), white = new THREE.Color('#ffffff'), skyNight = new THREE.Color('#414A66');
  function setSun(az = 250, el = 26, intensity = 1) {
    const a = az * Math.PI / 180, e = el * Math.PI / 180, n = room.night = 1 - smooth(3, 15, el);
    sunDir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
    const enter = smooth(.05, .25, -sunDir.x); // the sun has to be on the door's side to come in
    sunL.position.copy(sunDir).multiplyScalar(22); sunL.intensity = 2.8 * intensity * (1 - n) * enter;
    sunL.color.copy(sunWarm).lerp(sunLow, 1 - smooth(10, 35, el));
    hemi.intensity = 1.05 * (1 - .6 * n); bg.copy(DAY_BG).lerp(NIGHT, n); (scene.fog as THREE.Fog).color.copy(bg);
    skyMat.color.copy(white).lerp(skyNight, n);
    lampLight.intensity = .5 + 2.7 * n; shadeMat.emissiveIntensity = .5 + .5 * n; lampGlow.material.opacity = .3 + .55 * n;
    moteMat.opacity = .6 * (1 - n) * enter;
    moteBase.length = 0;
    for (let i = 0; i < MOTES; i++) { const y = .3 + mrnd() * 2, k = mrnd() * Math.min(3.5, y / Math.max(.1, sunDir.y));
      moteBase.push(new THREE.Vector3(LX, y, D.z0 + mrnd() * (D.z1 - D.z0)).addScaledVector(sunDir, -k)); }
  }
  setSun();

  const curtainBox = new THREE.Box3(new THREE.Vector3(LX - .1, 0, -3.1), new THREE.Vector3(LX + .35, CH, .5));
  const pose = (t: number) => {
    for (let i = 0; i < cpos.count; i++) {
      const y = cbase[i * 3 + 1]!, z = cbase[i * 3 + 2]!, k = 1 - y / CH;
      cpos.setX(i, cbase[i * 3]! + Math.abs(Math.sin(z * 26)) * .05 + (Math.sin(z * 5 + t * .9) * .03 + Math.sin(z * 2 - t * .55) * .02) * k * k);
    }
    cpos.needsUpdate = true; cg.computeVertexNormals();
  };
  pose(0);
  let curtainTick = 0;
  return {
    floor, setSun,
    update(_dt, elapsed, paused, motesOn, frustum) {
      const prevVis = motes.visible; motes.visible = motesOn && room.night < 1;
      if (paused) return prevVis !== motes.visible;
      let changed = prevVis !== motes.visible;
      if ((!frustum || frustum.intersectsBox(curtainBox)) && curtainTick++ % 2 === 0) { pose(elapsed); changed = true; }
      if (motes.visible) {
        for (let i = 0; i < MOTES; i++) { const b = moteBase[i]!; motePos[i * 3] = b.x + Math.sin(elapsed * .25 + i) * .06; motePos[i * 3 + 1] = b.y + Math.sin(elapsed * .2 + i * 1.7) * .05; motePos[i * 3 + 2] = b.z + Math.cos(elapsed * .22 + i * .7) * .06; }
        moteAttr.needsUpdate = true;
        changed = true;
      }
      return changed;
    },
    dispose() {
      added.forEach(o => { scene.remove(o); disposeTree(o); });
      scene.background = null; scene.fog = null; room.night = 0;
    },
  };
}
