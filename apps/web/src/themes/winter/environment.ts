// Winter environment: a log-cabin living room on a snowy night. Wide oak planks with a cream cable-knit rug under the
// book; back wall (−z) with a big window onto falling snow (left of centre) and a stone fireplace (right of centre) with
// layered flame sprites, a flickering point light and an ember glow on the hearth. Two variants (Theme.variants):
// 'christmas' adds a tree with instanced twinkling bulbs, gifts, stockings and a mantel garland; 'winter' swaps them for
// an armchair with a blanket, stacked books and candles. setVariant only builds/disposes that variant group.
// Lights: hemisphere + ONE shadow-casting directional light (daylight through the window by day, swung to the fire side
// at night) + two shadowless point lights (fire, variant accent) that exist in both variants so no shader recompiles.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '@bs/shared';
import type { QualityLevel } from '@bs/shared';
import { mkCanvas } from '../../core/canvas';
import { disposeTree, shared } from '../../core/dispose';
import type { Environment } from '../types';
import { glow } from '../wedding/toys';
import { knit } from './backgrounds';
import { WN, merge, placed, tex } from './palette';

/** Room layout shared with toys.ts (default toys sit on this furniture; y = top height). */
export const ROOM = { backZ: -3.2, leftX: -5, rightX: 5.4, wallH: 3.4, win: { x0: -2.1, x1: .3, y0: .95, y1: 2.65 },
  fire: { x: 2.3, w: 1.9, h: 1.3, d: .55, ow: .95, oh: .78 }, corner: { x: -3.55, z: -2.35 }, rug: { x0: -2.7, x1: 2.7, z0: -1.85, z1: 1.95 } };
/** Night level 0..1, written by setSun; the lantern toy follows it. */
export const room = { night: 0 };
export const VARIANTS = [{ key: 'christmas', label: 'Giáng sinh' }, { key: 'winter', label: 'Mùa đông' }];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type Part = [THREE.BufferGeometry, THREE.ColorRepresentation];
const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: string, r = .01): Part => [new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y, z), col];
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, col: string, seg = 12): Part => [new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), col];
const vc = (rough = .8, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, ...extra });
const shadowed = <T extends THREE.Object3D>(o: T) => { o.traverse(c => { c.castShadow = c.receiveShadow = true; }); return o; };
/** Soft radial dot texture (snowflakes, sparkles, embers), made once and shared by every build. */
let dot: THREE.Texture | undefined;
const dotTex = () => dot ??= shared(mkDot());
const mkDot = () => { const [cv, c] = mkCanvas(32, 32), g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); return tex(cv); };
export function buildEnvironment(scene: THREE.Scene, _r: THREE.WebGLRenderer, ql: QualityLevel): Environment {
  const rnd = seeded(22), rr = (a: number, b: number) => a + (b - a) * rnd();
  const added: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => { scene.add(...o); added.push(...o); };
  const DAY_BG = new THREE.Color('#9AA6B4'), NIGHT = new THREE.Color(WN.night), bg = DAY_BG.clone();
  scene.background = bg; scene.fog = new THREE.Fog(bg, 14, 28);
  const { backZ: BZ, leftX: LX, rightX: RX, wallH: WH, win: W, fire: F, rug } = ROOM, WX = (W.x0 + W.x1) / 2, WW = W.x1 - W.x0, WHt = W.y1 - W.y0;

  // floor: wide oak planks along z + the knitted rug painted in (one texture, receives shadows)
  const FLOOR = 18, FPX = 2048, S = FPX / FLOOR, px = (v: number) => (v + FLOOR / 2) * S;
  const [fc, fx] = mkCanvas(ql.tex, ql.tex), pw = .5 * S; fx.scale(ql.tex / FPX, ql.tex / FPX); // drawn in FPX units at the tier's texture size
  for (let col = 0; col * pw < FPX; col++) {
    const x0 = col * pw; let y = -rr(0, 4) * S;
    while (y < FPX) {
      const len = rr(2.6, 6) * S;
      fx.fillStyle = `hsl(${rr(22, 28)},${rr(36, 44)}%,${rr(30, 38)}%)`; fx.fillRect(x0, y, pw, len);
      for (let k = 0; k < 14; k++) { const gx = x0 + rr(0, pw), amp = rr(1, 4), f = rr(.004, .01), ph = rr(0, 6);
        fx.strokeStyle = `rgba(40,22,10,${rr(.08, .2)})`; fx.lineWidth = rr(.6, 1.8); fx.beginPath(); for (let yy = y; yy <= y + len; yy += 10) fx.lineTo(gx + Math.sin(yy * f + ph) * amp, yy); fx.stroke(); }
      fx.fillStyle = 'rgba(30,16,8,.5)'; fx.fillRect(x0, y, pw, 2); y += len;
    }
    fx.fillStyle = 'rgba(30,16,8,.55)'; fx.fillRect(x0 - 1, 0, 2, FPX);
  }
  { const X0 = px(rug.x0), X1 = px(rug.x1), Y0 = px(rug.z0), Y1 = px(rug.z1);
    fx.save(); fx.shadowColor = 'rgba(20,10,5,.55)'; fx.shadowBlur = 18; fx.shadowOffsetY = 3; fx.fillStyle = '#E9DFCC'; fx.fillRect(X0, Y0, X1 - X0, Y1 - Y0); fx.restore();
    fx.save(); fx.beginPath(); fx.rect(X0 + 10, Y0 + 10, X1 - X0 - 20, Y1 - Y0 - 20); fx.clip(); knit(fx, X0 + 10, Y0 + 10, X1 - 10, Y1 - 10, '#EDE3D2', rnd); fx.restore();
    fx.strokeStyle = '#D9CCB4'; fx.lineWidth = 14; fx.strokeRect(X0 + 7, Y0 + 7, X1 - X0 - 14, Y1 - Y0 - 14); // ribbed edge
    fx.strokeStyle = 'rgba(120,100,75,.25)'; fx.lineWidth = 1; for (let k = 2; k < 14; k += 3) fx.strokeRect(X0 + k, Y0 + k, X1 - X0 - 2 * k, Y1 - Y0 - 2 * k);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(fc), roughness: .7 }));
  floor.receiveShadow = true; add(floor);

  // walls: warm plaster over a dark wood wainscot; the back wall has the window cut out
  const plaster = '#E6D7BF', panel = '#5E3B22', rail = '#4A2E1A';
  const back = new THREE.Shape(); back.moveTo(-7, 0); back.lineTo(7, 0); back.lineTo(7, WH); back.lineTo(-7, WH); back.lineTo(-7, 0);
  const hole = new THREE.Path(); hole.moveTo(W.x0, W.y0); hole.lineTo(W.x0, W.y1); hole.lineTo(W.x1, W.y1); hole.lineTo(W.x1, W.y0); hole.lineTo(W.x0, W.y0); back.holes.push(hole);
  const side = (x: number, ry: number): Part[] => [[new THREE.PlaneGeometry(10, WH).rotateY(ry).translate(x, WH / 2, BZ + 5), plaster],
    [new THREE.BoxGeometry(.04, .95, 10).translate(x + Math.sign(ry) * .02, .475, BZ + 5), panel], [new THREE.BoxGeometry(.07, .05, 10).translate(x + Math.sign(ry) * .035, .95, BZ + 5), rail]];
  const wainscot: Part[] = [];
  for (let x = -6.6; x < 6.7; x += .6) wainscot.push(box(.5, .62, .02, x + .25, .47, BZ + .045, '#694329', .01)); // raised panels
  const wall = new THREE.Mesh(merge([[new THREE.ShapeGeometry(back).translate(0, 0, BZ), plaster], box(14, .95, .04, 0, .475, BZ + .02, panel), box(14, .05, .08, 0, .95, BZ + .04, rail),
    box(14, .08, .05, 0, .04, BZ + .06, rail), ...wainscot, ...side(LX, Math.PI / 2), ...side(RX, -Math.PI / 2),
    box(14, .14, .14, 0, WH - .07, BZ + .07, rail)]), vc(.92)); // crown moulding only: free-standing ceiling beams crossed the camera and hid the book on portrait phones
  wall.receiveShadow = true; add(wall);

  // window: dark wood frame + cross mullions, inner sill; outside: snow on the sill and in the pane corners
  const frame = '#4E301B', sn = WN.snow, my = W.y0 + WHt * .56;
  const win = new THREE.Mesh(merge([box(.1, WHt + .2, .22, W.x0 - .05, (W.y0 + W.y1) / 2, BZ, frame), box(.1, WHt + .2, .22, W.x1 + .05, (W.y0 + W.y1) / 2, BZ, frame),
    box(WW + .2, .1, .22, WX, W.y1 + .05, BZ, frame), box(WW + .36, .05, .3, WX, W.y0 - .01, BZ + .07, '#6A4327'), box(WW + .2, .06, .12, WX, W.y0 - .06, BZ + .17, frame),
    box(.05, WHt, .06, WX, (W.y0 + W.y1) / 2, BZ - .03, frame), box(WW, .05, .06, WX, my, BZ - .03, frame),
    box(WW + .1, .04, .2, WX, W.y0 - .02, BZ - .13, frame), box(WW + .04, .07, .17, WX, W.y0 + .03, BZ - .13, sn, .03),
    ...[W.x0, WX, W.x1].flatMap(x => [W.y0 + .04, my + .03].map(y => [placed(new THREE.SphereGeometry(.07, 8, 6), x, y, BZ - .06, [0, 0, 0], [1, .45, .5]), sn] as Part))]), vc(.75));
  win.castShadow = win.receiveShadow = true; add(win);

  // outside: a painted snowy pine wood (fog-free, tinted from afternoon to deep blue night)
  const [sc, sx] = mkCanvas(512, 384), sg = sx.createLinearGradient(0, 0, 0, 384);
  [[0, '#A9B7C6'], [.45, '#D8DFE6'], [.6, '#E9EDF0'], [1, '#F4F6F8']].forEach(([o, c]) => sg.addColorStop(o as number, c as string)); sx.fillStyle = sg; sx.fillRect(0, 0, 512, 384);
  sx.fillStyle = '#C9D2DB'; sx.beginPath(); sx.moveTo(0, 220); for (let x = 0; x <= 512; x += 16) sx.lineTo(x, 205 + Math.sin(x * .02) * 14 + Math.sin(x * .053) * 6); sx.lineTo(512, 384); sx.lineTo(0, 384); sx.fill();
  const pine = (x: number, base: number, h: number, col: string) => { sx.fillStyle = col; for (let k = 0; k < 4; k++) { const y = base - h * k / 4.4, w = h * (.36 - k * .07);
    sx.beginPath(); sx.moveTo(x - w, y); sx.lineTo(x, y - h * .42); sx.lineTo(x + w, y); sx.fill(); sx.fillStyle = 'rgba(247,247,242,.85)'; sx.beginPath(); sx.moveTo(x - w * .5, y - h * .2); sx.lineTo(x, y - h * .42); sx.lineTo(x + w * .5, y - h * .2); sx.fill(); sx.fillStyle = col; } };
  for (let i = 0; i < 26; i++) pine(rr(0, 512), rr(214, 232), rr(30, 60), '#7D8D8E');
  for (let i = 0; i < 14; i++) pine(rr(0, 512), rr(250, 290), rr(70, 120), '#4C5F5B');
  sx.fillStyle = '#F6F8F9'; sx.fillRect(0, 286, 512, 98);
  for (let i = 0; i < 30; i++) { sx.fillStyle = 'rgba(160,180,205,.25)'; sx.beginPath(); sx.ellipse(rr(0, 512), rr(300, 384), rr(20, 60), rr(3, 8), 0, 0, 7); sx.fill(); }
  sx.fillStyle = '#FFD88A'; for (const [x, y] of [[96, 236], [104, 236], [380, 240]] as const) sx.fillRect(x, y, 5, 5); // far cabin windows
  const skyMat = new THREE.MeshBasicMaterial({ map: tex(sc), fog: false });
  add(new THREE.Mesh(new THREE.PlaneGeometry(10, 7.5).translate(WX, 1.6, BZ - 3.2), skyMat));
  // frosted glass (corners), one plane over the whole window
  const [gc, gx] = mkCanvas(128, 128); for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128]] as const) { const g = gx.createRadialGradient(x, y, 0, x, y, 52); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = g; gx.fillRect(0, 0, 128, 128); }
  gx.fillStyle = 'rgba(230,238,246,.05)'; gx.fillRect(0, 0, 128, 128);
  add(new THREE.Mesh(new THREE.PlaneGeometry(WW, WHt).translate(WX, (W.y0 + W.y1) / 2, BZ - .05), new THREE.MeshBasicMaterial({ map: tex(gc), transparent: true, depthWrite: false })));

  // falling snow beyond the glass: instanced quads, moved on the CPU (frozen when paused)
  const SNOW = Math.round(260 * ql.fx), flakes = Array.from({ length: SNOW }, () => ({ x: rr(W.x0 - .8, W.x1 + .8), y: rr(-.6, 3.4), z: rr(BZ - 2.6, BZ - .25), s: rr(.018, .05), v: rr(.22, .5), ph: rr(0, 6) }));
  const snowMat = new THREE.MeshBasicMaterial({ map: dotTex(), transparent: true, depthWrite: false, fog: false });
  const snow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), snowMat, SNOW); snow.frustumCulled = false; add(snow);
  const m4 = new THREE.Matrix4();
  const placeSnow = (t: number) => { for (let i = 0; i < SNOW; i++) { const f = flakes[i]!; snow.setMatrixAt(i, m4.makeScale(f.s, f.s, 1).setPosition(f.x + Math.sin(t * .7 + f.ph) * .08, f.y, f.z)); } snow.instanceMatrix.needsUpdate = true; };
  placeSnow(0);

  // stone fireplace: piers, lintel and chimney breast with planar-mapped stone texture; oak mantel; dark firebox with logs
  const [stc, stx] = mkCanvas(512, 512); stx.fillStyle = '#5E5650'; stx.fillRect(0, 0, 512, 512);
  for (let y = 0, row = 0; y < 540; y += rr(44, 60), row++) for (let x = -rr(0, 60); x < 540;) { const w = rr(60, 110), h = rr(38, 54);
    stx.fillStyle = `hsl(${rr(20, 35)},${rr(6, 14)}%,${rr(48, 66)}%)`; stx.beginPath(); stx.roundRect(x + 3, y + 3, w - 6, h - 6, rr(8, 16)); stx.fill();
    stx.fillStyle = 'rgba(255,255,255,.08)'; stx.beginPath(); stx.roundRect(x + 6, y + 5, w - 16, (h - 10) * .4, 8); stx.fill(); x += w; }
  const stoneTex = tex(stc); stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  const pier = (F.w - F.ow) / 2, D = F.d, H = F.h, FZ = BZ + D / 2;
  const stoneGeo = mergeGeometries([new THREE.BoxGeometry(pier, H, D).translate(F.x - F.w / 2 + pier / 2, H / 2, FZ), new THREE.BoxGeometry(pier, H, D).translate(F.x + F.w / 2 - pier / 2, H / 2, FZ),
    new THREE.BoxGeometry(F.ow, H - F.oh, D).translate(F.x, F.oh + (H - F.oh) / 2, FZ), new THREE.BoxGeometry(F.w - .25, WH - H, .35).translate(F.x, H + (WH - H) / 2, BZ + .175),
    new THREE.BoxGeometry(F.w + .5, .08, .55).translate(F.x, .04, BZ + D + .27)])!;
  { const p = stoneGeo.attributes.position!, n = stoneGeo.attributes.normal!, uv = stoneGeo.attributes.uv!;
    for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); uv.setXY(i, (ax > .5 ? p.getZ(i) : p.getX(i)) * 1.1, (ay > .5 ? p.getZ(i) : p.getY(i)) * 1.1); } }
  add(shadowed(new THREE.Mesh(stoneGeo, new THREE.MeshStandardMaterial({ map: stoneTex, roughness: .95 }))));
  const logs: Part[] = [[-.14, .07, .32, .05], [.12, .07, .3, -.08], [0, .15, .36, .25]].map(([x, y, z, r]) =>
    [new THREE.CylinderGeometry(.055, .06, .62, 10).rotateZ(Math.PI / 2).rotateY(r!).translate(F.x + x!, y!, BZ + z!), '#5A3A22']);
  add(shadowed(new THREE.Mesh(merge([box(F.w + .34, .09, D + .14, F.x, H + .045, BZ + (D + .14) / 2, '#6A4327', .015),
    ...[-1, 1].map(s => box(.12, .16, .1, F.x + s * (F.w / 2 - .1), H - .08, BZ + D + .03, '#5A3820')),
    box(F.ow, F.oh, .03, F.x, F.oh / 2, BZ + .02, '#1A1210'), box(F.ow, .02, D, F.x, .01, FZ, '#2A1E18'),
    ...[-1, 1].map(s => box(.02, F.oh, D, F.x + s * (F.ow / 2 - .01), F.oh / 2, FZ, '#231915')), ...logs,
    ...[-.22, .22].map(x => box(.03, .1, .3, F.x + x, .05, BZ + .32, '#1C1C1C')), box(.6, .02, .02, F.x, .09, BZ + .42, '#1C1C1C')]), vc(.85))));

  // fire: layered additive flame sprites growing from the logs (inner yellow over outer orange), ember glow on hearth and floor
  const [flc, flx] = mkCanvas(64, 128); flx.translate(32, 128); flx.scale(1, 2.4);
  { const g = flx.createRadialGradient(0, -14, 0, 0, -18, 28); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,230,170,.85)'); g.addColorStop(.7, 'rgba(255,140,60,.35)'); g.addColorStop(1, 'rgba(255,90,20,0)'); flx.fillStyle = g; flx.fillRect(-32, -54, 64, 54); }
  const flameTex = tex(flc);
  const flames = [...[-.26, -.12, .02, .16, .27].map((x, i) => ({ x, w: .24, h: .5, col: '#FF7A2E', ph: i * 1.7 })), ...[-.16, 0, .14].map((x, i) => ({ x, w: .15, h: .32, col: '#FFD27A', ph: i * 2.3 + .5 }))]
    .map(f => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: f.col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      s.center.set(.5, .05); s.position.set(F.x + f.x, .1, BZ + .34 + (f.w < .2 ? .04 : 0)); s.raycast = () => {}; add(s); return { s, ...f }; });
  const [ec, ex] = mkCanvas(128, 128), eg = ex.createRadialGradient(64, 40, 0, 64, 40, 64); eg.addColorStop(0, 'rgba(255,150,70,.9)'); eg.addColorStop(1, 'rgba(255,110,40,0)'); ex.fillStyle = eg; ex.fillRect(0, 0, 128, 128);
  const emberMat = new THREE.MeshBasicMaterial({ map: tex(ec), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: .5 });
  add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2).rotateX(-Math.PI / 2).translate(F.x, .085, BZ + D + .75), emberMat));
  const fireL = new THREE.PointLight('#FF8A3D', 1, 9, 1.4); fireL.position.set(F.x, .5, BZ + .85); add(fireL);
  const accentL = new THREE.PointLight('#FFC27A', 0, 6, 1.6); add(accentL);

  // light: cool hemisphere + one shadow-casting directional light
  const hemi = new THREE.HemisphereLight('#DCE4EE', '#6A4A30', 1); add(hemi);
  const sunL = new THREE.DirectionalLight('#DCE8FF', 2.4);
  sunL.castShadow = true; sunL.shadow.mapSize.set(4096, 4096);
  Object.assign(sunL.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 });
  sunL.shadow.bias = -0.0003; sunL.shadow.normalBias = 0.015; add(sunL, sunL.target);

  // sparkles near the lights (the variant sets their anchors): additive points twinkling through their vertex colours
  const SPARK = Math.round(90 * ql.fx), sparkPos = new Float32Array(SPARK * 3), sparkCol = new Float32Array(SPARK * 3), sparkBase: THREE.Vector3[] = [];
  const sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3)); sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ map: dotTex(), size: .045, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false; add(sparks);
  const gold = new THREE.Color('#FFD9A0');

  /* ---------- variants ---------- */
  interface Variant { group: THREE.Group; tick(t: number): void }
  const { x: TX, z: TZ } = ROOM.corner, mantelY = H + .09, front = BZ + D + .14;
  /** Spreads `n` sparkle anchors over `pts` (jittered). */
  const anchor = (pts: THREE.Vector3[], spread: number) => { sparkBase.length = 0; const r = seeded(5);
    for (let i = 0; i < SPARK; i++) sparkBase.push(pts[i % pts.length]!.clone().add(new THREE.Vector3((r() - .5) * spread, (r() - .5) * spread, (r() - .5) * spread))); };

  function christmas(): Variant {
    const g = new THREE.Group(), r = seeded(31);
    // tree: six flat-shaded tiers on a trunk in a berry-red stand
    const tiers = Array.from({ length: 6 }, (_, i) => ({ y0: .34 + i * .34, rad: .95 * (1 - i / 6.6), h: .64 }));
    g.add(shadowed(new THREE.Mesh(merge([...tiers.map((t, i) => [new THREE.ConeGeometry(t.rad, t.h, 14, 1).rotateY(i * .7).translate(TX, t.y0 + t.h / 2, TZ), ['#2F5D50', '#295246', '#346657'][i % 3]!] as Part),
      cyl(.08, .1, .4, TX, .2, TZ, '#5A3A22'), cyl(.42, .48, .16, TX, .08, TZ, '#9E2F2F', 20), cyl(.43, .43, .02, TX, .165, TZ, WN.gold, 20)]), vc(.85, { flatShading: true }))));
    const surf = (y: number) => Math.max(0, ...tiers.filter(t => y >= t.y0 && y <= t.y0 + t.h).map(t => t.rad * (1 - (y - t.y0) / t.h)));
    const onTree = (y: number, a: number, out = 1.02) => { const rad = surf(y) * out; return new THREE.Vector3(TX + Math.cos(a) * rad, y, TZ + Math.sin(a) * rad); };
    // ornaments (glossy), then bulbs: tree spiral + mantel garland in ONE instanced mesh
    g.add(shadowed(new THREE.Mesh(merge(Array.from({ length: 34 }, (_, i) => { const y = .5 + r() * 1.9, p = onTree(y, r() * 7, .96);
      return [new THREE.SphereGeometry(.045, 10, 8).translate(p.x, p.y - .03, p.z), [WN.berry, WN.gold, WN.snow, '#C9D6E3'][i % 4]!] as Part; })), vc(.25, { metalness: .5 }))));
    const garland = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(F.x - 1.1 + i * 2.2 / 8, mantelY - (i % 2 ? .16 : .01), front)));
    const bulbPts = [...Array.from({ length: 64 }, (_, k) => onTree(.45 + k / 64 * 2.05, k * 2.1 + k * k * .004)), ...Array.from({ length: 16 }, (_, k) => garland.getPointAt((k + .5) / 16).add(new THREE.Vector3(0, -.03, .04)))];
    const bulbCols = ['#FFD27A', '#FF6B5A', '#7FD0FF', '#B7F28A', '#FFB0E0'].map(c => new THREE.Color(c));
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.026, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbPts.length);
    bulbPts.forEach((p, i) => { bulbs.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)); bulbs.setColorAt(i, bulbCols[i % 5]!); });
    bulbs.raycast = () => {}; g.add(bulbs);
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? .055 : .14; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); }
    const topY = tiers[5]!.y0 + tiers[5]!.h + .1;
    g.add(shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: .03, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 1 }).translate(TX, topY, TZ),
      new THREE.MeshStandardMaterial({ color: WN.gold, metalness: .6, roughness: .3, emissive: WN.gold, emissiveIntensity: .7 }))));
    const halo = glow('#FFE2A0', .7, .5); halo.position.set(TX, topY, TZ + .05); g.add(halo);
    // gifts under the tree, stockings on the mantel, a garland swagged along its front
    const gifts: Part[] = ([[-.55, .55, .32, .26, .3, WN.berry, WN.gold], [.15, .75, .28, .2, .24, WN.cream, WN.berry], [.6, .35, .36, .22, .3, WN.pine, WN.snow], [-.2, .95, .22, .16, .2, WN.gold, WN.pine],
      [.75, .85, .24, .3, .2, '#C9D6E3', WN.berry], [-.85, .1, .26, .18, .28, WN.snow, WN.pine]] as const).flatMap(([dx, dz, w, h, d, paper, rib]) => { const x = TX + dx, z = TZ + dz, ry = r() - .5;
      return [[placed(new RoundedBoxGeometry(w, h, d, 2, .012), x, h / 2, z, [0, ry, 0]), paper], [placed(new THREE.BoxGeometry(w + .004, h + .004, .035), x, h / 2, z, [0, ry, 0]), rib], [placed(new THREE.BoxGeometry(.035, h + .004, d + .004), x, h / 2, z, [0, ry, 0]), rib],
        ...[-1, 1].map(s => [placed(new THREE.TorusGeometry(.035, .012, 5, 10), x + s * .03, h + .02, z, [0, ry, s * .6]), rib] as Part)]; });
    const boot = new THREE.Shape(); boot.moveTo(-.08, 0); boot.lineTo(.08, 0); boot.lineTo(.08, -.3); boot.quadraticCurveTo(.08, -.36, .15, -.38); boot.quadraticCurveTo(.21, -.41, .19, -.46);
    boot.quadraticCurveTo(.16, -.5, .05, -.48); boot.quadraticCurveTo(-.08, -.46, -.08, -.36); boot.lineTo(-.08, 0);
    const stock: Part[] = ([[-.84, WN.berry, 1], [-.6, WN.pine, 1], [.72, WN.berry, -1]] as const).flatMap(([dx, col, s]) => [
      [new THREE.ExtrudeGeometry(boot, { depth: .05, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 2 }).scale(s, 1, 1).translate(F.x + dx, mantelY - .07, front - .02), col],
      box(.2, .08, .09, F.x + dx, mantelY - .06, front + .005, WN.snow, .03)]);
    g.add(shadowed(new THREE.Mesh(merge([...gifts, ...stock, [new THREE.TubeGeometry(garland, 64, .045, 6), '#2B5446'],
      ...Array.from({ length: 22 }, (_, k) => [new THREE.SphereGeometry(.018, 6, 5).translate(...garland.getPointAt((k + .25) / 22).add(new THREE.Vector3(0, .03, .04)).toArray()), WN.berry] as Part)]), vc(.7))));
    const bc = new THREE.Color(); let last = -1;
    anchor([...bulbPts.slice(0, 64), ...bulbPts.slice(64)], .18);
    accentL.color.set('#FFC27A'); accentL.position.set(TX + .4, 1.4, TZ + .7);
    return { group: g, tick(t) {
      if (t === last) return; last = t;
      for (let i = 0; i < bulbPts.length; i++) bulbs.setColorAt(i, bc.copy(bulbCols[i % 5]!).multiplyScalar(.35 + .65 * (.5 + .5 * Math.sin(t * (1.1 + (i * .37) % 1.4) + i * 2.3))));
      bulbs.instanceColor!.needsUpdate = true; halo.material.opacity = .45 + Math.sin(t * 1.3) * .1;
    } };
  }

  function winter(): Variant {
    const g = new THREE.Group(), r = seeded(37);
    // armchair in the corner (deep green velvet) with a red blanket over the arm
    const chair = new THREE.Group(), velvet = '#2F5D50', bl = WN.berry;
    chair.add(shadowed(new THREE.Mesh(merge([box(.9, .3, .82, 0, .26, 0, velvet, .06), box(.66, .12, .64, 0, .47, .06, '#386B5C', .05), box(.92, .72, .2, 0, .72, -.34, velvet, .08),
      ...[-1, 1].map(s => box(.16, .32, .82, s * .44, .56, 0, velvet, .07)), ...[-1, 1].flatMap(s => [-1, 1].map(k => cyl(.025, .02, .12, s * .38, .06, k * .33, '#3B2414', 8))),
      box(.5, .025, .7, -.44, .735, .02, bl, .01), box(.025, .42, .7, -.535, .53, .02, bl, .01), box(.4, .06, .34, .05, .56, .16, bl, .02),
      ...[-.15, .15].map(z => box(.505, .028, .05, -.44, .737, z, WN.cream, .005)), ...[-.15, .15].map(z => box(.028, .422, .05, -.538, .53, z, WN.cream, .005))]), vc(.95))));
    chair.position.set(TX, 0, TZ + .15); chair.rotation.y = .5; g.add(chair);
    // stacked books (corner + hearth) and pillar candles (mantel + hearth) with flames in one instanced mesh
    const stack = (x: number, z: number, n: number, y0 = 0): Part[] => { let y = y0; return Array.from({ length: n }, () => { const h = .04 + r() * .03, w = .26 + r() * .08, d = .19 + r() * .05; y += h;
      return [[placed(new RoundedBoxGeometry(w, h, d, 2, .006), x, y - h / 2, z, [0, r() - .5, 0]), [WN.berry, WN.pine, WN.cream, WN.wood, WN.night, WN.gold][Math.floor(r() * 6)]!], [placed(new THREE.BoxGeometry(w - .01, h * .8, d - .012), x + .006, y - h / 2, z, [0, 0, 0]), '#F1E9DA']] as Part[]; }).flat(); };
    const candles: [number, number, number, number][] = [...[-.82, -.66, -.5].map((dx, i) => [F.x + dx, mantelY, BZ + .35, [.2, .14, .26][i]!] as [number, number, number, number]),
      ...[.56, .76].map((dx, i) => [F.x + dx, mantelY, BZ + .32, [.16, .22][i]!] as [number, number, number, number]),
      [F.x + 1.05, .08 + .2, BZ + D + .3, .12], [F.x - 1.0, .08, BZ + D + .32, .18], [F.x - .86, .08, BZ + D + .42, .11]];
    g.add(shadowed(new THREE.Mesh(merge([...stack(TX + .75, TZ - .2, 5), ...stack(TX + .7, TZ + .12, 3), ...stack(F.x + 1.05, BZ + D + .3, 4, .08),
      ...candles.flatMap(([x, y, z, h]) => [cyl(.045, .045, h, x, y + h / 2, z, '#F3E9DC', 14), cyl(.003, .003, .02, x, y + h + .01, z, WN.ink, 4)])]), vc(.75))));
    const fl = new THREE.InstancedMesh(new THREE.ConeGeometry(.014, .05, 8).translate(0, .025, 0), new THREE.MeshBasicMaterial({ color: '#FFD9A0', toneMapped: false }), candles.length);
    fl.raycast = () => {}; g.add(fl);
    const tips = candles.map(([x, y, z, h]) => new THREE.Vector3(x, y + h + .015, z));
    const halos = [[F.x - .66, mantelY + .3, BZ + .4], [F.x + .66, mantelY + .3, BZ + .36], [F.x - .95, .3, BZ + D + .4]].map(([x, y, z]) => { const s = glow('#FFC88A', .55, .35); s.position.set(x!, y!, z!); g.add(s); return s; });
    anchor(tips, .25);
    accentL.color.set('#FFB060'); accentL.position.set(F.x - .6, mantelY + .4, BZ + .7);
    const qt = new THREE.Quaternion(), sc = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
    const tick = (t: number) => {
      for (let i = 0; i < tips.length; i++) { const k = 1 + Math.sin(t * 9 + i * 3) * .12 + Math.sin(t * 14.3 + i) * .06; qt.setFromAxisAngle(Z, Math.sin(t * 5 + i) * .08); fl.setMatrixAt(i, m4.compose(tips[i]!, qt, sc.set(1, k, 1))); }
      fl.instanceMatrix.needsUpdate = true; for (let i = 0; i < halos.length; i++) halos[i]!.material.opacity = .3 + Math.sin(t * 7 + i * 2) * .04;
    };
    tick(0);
    return { group: g, tick };
  }

  let cur: { key: string; v: Variant } | null = null, night = 0, fireBase = 1, accentBase = 0;
  function setVariant(key: string | undefined) {
    const k = VARIANTS.some(v => v.key === key) ? key! : VARIANTS[0]!.key;
    if (cur?.key === k) return;
    if (cur) { scene.remove(cur.v.group); disposeTree(cur.v.group); }
    cur = { key: k, v: k === 'winter' ? winter() : christmas() }; scene.add(cur.v.group);
    for (let i = 0; i < SPARK; i++) sparkPos.set(sparkBase[i]!.toArray(), i * 3);
    sparkGeo.attributes.position!.needsUpdate = true; cur.v.tick(0);
  }

  const sunDir = new THREE.Vector3(), nightDir = new THREE.Vector3(.5, .6, -.62).normalize(), cool = new THREE.Color('#DCE8FF'), warm = new THREE.Color('#FFB070');
  const white = new THREE.Color('#ffffff'), skyNight = new THREE.Color('#2E4470'), snowNight = new THREE.Color('#AFC0DC');
  function setSun(az = 200, el = 30, intensity = 1) {
    const a = az * Math.PI / 180, e = el * Math.PI / 180, n = night = room.night = 1 - smooth(14, 42, el);
    sunDir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize().lerp(nightDir, n).normalize(); // daylight → firelight key
    sunL.position.copy(sunDir).multiplyScalar(22); sunL.color.copy(cool).lerp(warm, n); sunL.intensity = 2.4 * intensity * (1 - n) + .7 * n;
    hemi.intensity = .25 + .85 * (1 - n); bg.copy(DAY_BG).lerp(NIGHT, n); (scene.fog as THREE.Fog).color.copy(bg);
    skyMat.color.copy(white).lerp(skyNight, n); snowMat.color.copy(white).lerp(snowNight, n);
    fireBase = 1.6 + 4.4 * n; accentBase = .4 + 2.4 * n; accentL.intensity = accentBase; emberMat.opacity = .35 + .35 * n;
  }
  setSun();

  const snowBox = new THREE.Box3(new THREE.Vector3(W.x0 - .9, -.6, BZ - 2.7), new THREE.Vector3(W.x1 + .9, 3.5, BZ - .2));
  const fireBox = new THREE.Box3(new THREE.Vector3(F.x - .6, 0, BZ), new THREE.Vector3(F.x + .6, 1, BZ + D + .2));
  const backBox = new THREE.Box3(new THREE.Vector3(ROOM.corner.x - 1.1, 0, BZ - .2), new THREE.Vector3(F.x + 1.3, 3.2, BZ + D + .5));
  return {
    floor, setSun, setVariant,
    update(dt, elapsed, paused, motesOn, frustum) {
      const prevVis = snow.visible; snow.visible = sparks.visible = motesOn;
      if (paused) return prevVis !== motesOn;
      const t = elapsed, fk = .86 + Math.sin(t * 11) * .07 + Math.sin(t * 17.3) * .05 + Math.sin(t * 29.1) * .03;
      fireL.intensity = fireBase * fk; accentL.intensity = accentBase * (.95 + Math.sin(t * 6.3) * .05);
      emberMat.opacity = (.35 + .35 * night) * fk;
      if (!frustum || frustum.intersectsBox(fireBox)) {
        for (const f of flames) { f.s.scale.set(f.w * (.9 + Math.sin(t * 7 + f.ph) * .1), f.h * (.75 + Math.sin(t * 9.3 + f.ph) * .18 + Math.sin(t * 15.1 + f.ph * 2) * .1), 1);
          f.s.position.x = F.x + f.x + Math.sin(t * 4.7 + f.ph) * .015; f.s.material.opacity = .75 + Math.sin(t * 12 + f.ph) * .2; }
      }
      const backVis = !frustum || frustum.intersectsBox(backBox);
      if (backVis) cur?.v.tick(t);
      if (motesOn) {
        if (!frustum || frustum.intersectsBox(snowBox)) {
          for (const f of flakes) { f.y -= f.v * dt; if (f.y < -.6) { f.y = 3.4; f.x = rr(W.x0 - .8, W.x1 + .8); } }
          placeSnow(t);
        }
        if (backVis) {
          for (let i = 0; i < SPARK; i++) { const b = sparkBase[i]!, k = Math.max(0, Math.sin(t * (1.3 + (i % 7) * .21) + i * 1.9)) ** 3;
            sparkPos[i * 3] = b.x + Math.sin(t * .4 + i) * .03; sparkPos[i * 3 + 1] = b.y + Math.sin(t * .3 + i * 1.3) * .03; sparkPos[i * 3 + 2] = b.z;
            sparkCol[i * 3] = gold.r * k; sparkCol[i * 3 + 1] = gold.g * k; sparkCol[i * 3 + 2] = gold.b * k; }
          sparkGeo.attributes.position!.needsUpdate = sparkGeo.attributes.color!.needsUpdate = true;
        }
      }
      return true;
    },
    dispose() {
      if (cur) { scene.remove(cur.v.group); disposeTree(cur.v.group); cur = null; }
      added.forEach(o => { scene.remove(o); disposeTree(o); });
      scene.background = null; scene.fog = null; room.night = 0;
    },
  };
}
