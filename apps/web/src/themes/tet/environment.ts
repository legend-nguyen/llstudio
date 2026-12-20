// Tết environment: the porch of a house on the first morning of the year. Gạch tàu terracotta tiles with a chiếu cói
// mat under the book (one painted floor texture); back (−z) a low wooden house front: lattice double door under a red
// "Cung chúc tân xuân" plaque, lattice windows, red lacquer pillars (the couplet toys hang on them) and an eave with
// tile ends; a low tea table (left) and an altar console (right) carry default toys. Left of the book stands the big
// blossom tree in a glazed pot (variant: mai yellow / đào pink); setVariant only rebuilds that tree and recolours the
// falling petals (motes), which spawn at the sides and back so they never cover the book.
// Lights: warm hemisphere + ONE shadow-casting directional sun.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seeded } from '@bs/shared';
import type { QualityLevel } from '@bs/shared';
import { mkCanvas } from '../../core/canvas';
import { disposeTree } from '../../core/dispose';
import type { Environment } from '../types';
import { BLOOM, ROOM, TT, VARIANTS, merge, placed, tet, tex, type Bloom } from './palette';
import { blossomTree, brushText } from './toys';

type Part = [THREE.BufferGeometry, THREE.ColorRepresentation];
const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: string, r = .01): Part => [new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(x, y, z), col];
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, col: string, seg = 14): Part => [new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), col];
const vc = (rough = .8) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
const shadowed = <T extends THREE.Object3D>(o: T) => { o.traverse(c => { c.castShadow = c.receiveShadow = true; }); return o; };
/** A lattice panel (frame + grid of thin slats) in the plane z, centred at x, from y0 to y1. */
const lattice = (x: number, w: number, y0: number, y1: number, z: number, frame: string, slat: string, nx = 4, ny = 6): Part[] => {
  const h = y1 - y0, cy = (y0 + y1) / 2, out: Part[] = [box(w, h, .03, x, cy, z - .02, '#2A1A10'), box(.06, h, .06, x - w / 2, cy, z, frame), box(.06, h, .06, x + w / 2, cy, z, frame), box(w, .06, .06, x, y0, z, frame), box(w, .06, .06, x, y1, z, frame)];
  for (let i = 1; i < nx; i++) out.push(box(.022, h, .03, x - w / 2 + w * i / nx, cy, z, slat, .004));
  for (let j = 1; j < ny; j++) out.push(box(w, .022, .03, x, y0 + h * j / ny, z, slat, .004));
  return out;
};

export function buildEnvironment(scene: THREE.Scene, _r: THREE.WebGLRenderer, ql: QualityLevel): Environment {
  const rnd = seeded(23), rr = (a: number, b: number) => a + (b - a) * rnd();
  const added: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => { scene.add(...o); added.push(...o); };
  const bg = new THREE.Color('#F4E6CF'); scene.background = bg; scene.fog = new THREE.Fog(bg, 13, 26);
  const { backZ: BZ, wallH: WH, pillarX: PX, eave: E, tea: T, altar: A, mat } = ROOM;

  // floor: gạch tàu (≈45 cm terracotta tiles, grout, worn patches) + the chiếu cói mat painted in
  const FLOOR = 18, FPX = 2048, S = FPX / FLOOR, px = (v: number) => (v + FLOOR / 2) * S, tile = .45 * S;
  const [fc, fx] = mkCanvas(ql.tex, ql.tex); fx.scale(ql.tex / FPX, ql.tex / FPX); // drawn in FPX units at the tier's texture size
  fx.fillStyle = '#7A3A24'; fx.fillRect(0, 0, FPX, FPX);
  for (let y = 0; y < FPX; y += tile) for (let x = 0; x < FPX; x += tile) {
    fx.fillStyle = `hsl(${rr(12, 19)},${rr(46, 58)}%,${rr(40, 49)}%)`; fx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    for (let k = 0; k < 3; k++) { const g = fx.createRadialGradient(x + rr(0, tile), y + rr(0, tile), 0, x + tile / 2, y + tile / 2, tile * rr(.3, .7)); g.addColorStop(0, `rgba(${rnd() < .5 ? '235,170,130' : '90,40,20'},${rr(.05, .16)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); fx.fillStyle = g; fx.fillRect(x + 2, y + 2, tile - 4, tile - 4); }
    if (rnd() < .25) { fx.strokeStyle = 'rgba(70,30,15,.25)'; fx.lineWidth = 1; fx.beginPath(); fx.moveTo(x + rr(0, tile), y + rr(0, tile)); fx.lineTo(x + rr(0, tile), y + rr(0, tile)); fx.stroke(); } // hairline crack
  }
  { const X0 = px(mat.x0), X1 = px(mat.x1), Y0 = px(mat.z0), Y1 = px(mat.z1), Wm = X1 - X0, Hm = Y1 - Y0;
    fx.save(); fx.shadowColor = 'rgba(60,25,10,.5)'; fx.shadowBlur = 16; fx.shadowOffsetY = 3; fx.fillStyle = '#D9C08A'; fx.fillRect(X0, Y0, Wm, Hm); fx.restore();
    for (let y = Y0; y < Y1; y += 3) { fx.fillStyle = `rgba(${rnd() < .5 ? '150,120,60' : '240,220,170'},${rr(.15, .35)})`; fx.fillRect(X0, y, Wm, 1.4); } // sedge strands run across
    for (let x = X0 + 6; x < X1; x += 22) { fx.fillStyle = 'rgba(120,90,40,.35)'; fx.fillRect(x, Y0, 1.5, Hm); } // warp threads
    const band = (k: number, col: string, w: number) => { fx.strokeStyle = col; fx.lineWidth = w; fx.strokeRect(X0 + k, Y0 + k, Wm - 2 * k, Hm - 2 * k); };
    band(14, TT.red, 8); band(24, TT.leaf, 4); band(31, TT.red, 3);
    fx.save(); fx.globalAlpha = .55; fx.fillStyle = TT.red; // small woven diamonds in the corners
    for (const [cx, cy] of [[X0 + 60, Y0 + 60], [X1 - 60, Y0 + 60], [X0 + 60, Y1 - 60], [X1 - 60, Y1 - 60]] as const) { fx.beginPath(); fx.moveTo(cx, cy - 18); fx.lineTo(cx + 18, cy); fx.lineTo(cx, cy + 18); fx.lineTo(cx - 18, cy); fx.fill(); }
    fx.restore(); fx.strokeStyle = 'rgba(200,170,110,.9)'; fx.lineWidth = 1.2;
    for (const [yy, dir] of [[Y0, -1], [Y1, 1]] as const) for (let x = X0 + 2; x < X1; x += 5) { fx.beginPath(); fx.moveTo(x, yy); fx.lineTo(x + rr(-2, 2), yy + dir * rr(6, 11)); fx.stroke(); } // fringe
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(fc), roughness: .85 }));
  floor.receiveShadow = true; add(floor);

  // house front: vertical wood boards (texture) with the red plaque painted in
  const [wc, wx] = mkCanvas(1024, 256); wx.fillStyle = TT.wood; wx.fillRect(0, 0, 1024, 256);
  for (let x = 0; x < 1024; x += 18) { wx.fillStyle = `hsl(${rr(20, 27)},${rr(36, 46)}%,${rr(22, 30)}%)`; wx.fillRect(x, 0, 17, 256);
    for (let k = 0; k < 3; k++) { wx.strokeStyle = 'rgba(30,15,5,.25)'; wx.lineWidth = .8; wx.beginPath(); const gx = x + rr(2, 15); for (let y = 0; y <= 256; y += 16) wx.lineTo(gx + Math.sin(y * .05 + k) * 1.5, y); wx.stroke(); } }
  const wallTex = tex(wc);
  add(shadowed(new THREE.Mesh(new THREE.PlaneGeometry(14, WH).translate(0, WH / 2, BZ), new THREE.MeshStandardMaterial({ map: wallTex, roughness: .9 }))));
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .36).translate(0, 2.62, BZ + .07), new THREE.MeshStandardMaterial({ map: (() => { const [pc, px2] = mkCanvas(512, 124);
    px2.fillStyle = TT.red; px2.fillRect(0, 0, 512, 124); px2.strokeStyle = TT.gold; px2.lineWidth = 6; px2.strokeRect(8, 8, 496, 108); px2.lineWidth = 2; px2.strokeRect(18, 18, 476, 88);
    brushText(px2, 'Cung chúc tân xuân', 256, 66, 440, 64, '#F7D27A', '#5A0E0E'); return tex(pc); })(), roughness: .6 }));
  add(plaque);
  const slope = Math.atan2(.25, E.z - BZ), lacquer = '#A3241F', frame = '#4A2C18', slat = '#7A4E2C', stone = '#8E8578';
  const front: Part[] = [
    ...lattice(-.42, .8, .05, 2.3, BZ + .05, frame, slat, 4, 8), ...lattice(.42, .8, .05, 2.3, BZ + .05, frame, slat, 4, 8), box(1.9, .12, .12, 0, 2.38, BZ + .07, frame), box(1.9, .06, .2, 0, .03, BZ + .1, stone),
    ...[-2.6, 2.6].flatMap(x => [...lattice(x, 1.1, 1.0, 2.0, BZ + .05, frame, slat, 5, 5), box(1.3, .06, .16, x, .97, BZ + .08, frame)]),
    box(1.6, .42, .05, 0, 2.62, BZ + .035, TT.goldDeep), // plaque backing
    ...[-PX, PX].flatMap(x => [cyl(.12, .12, WH + .15, x, (WH + .15) / 2, BZ + .25, lacquer, 20), box(.34, .14, .34, x, .07, BZ + .25, stone, .03), cyl(.15, .13, .06, x, .17, BZ + .25, stone, 20)]),
    // eave: sloping underside, a fascia with round tile ends, two front columns on stone plinths
    [placed(new THREE.BoxGeometry(14, .08, Math.hypot(E.z - BZ, .25)), 0, (WH + .15 + E.y) / 2 + .04, (BZ + E.z) / 2, [slope, 0, 0]), '#8A4A30'], // solid: the camera sees its top
    box(14, .16, .1, 0, E.y - .02, E.z, frame), ...Array.from({ length: 36 }, (_, i) => [placed(new THREE.CylinderGeometry(.055, .055, .08, 10), -7 + (i + .5) * 14 / 36, E.y + .08, E.z + .02, [Math.PI / 2, 0, 0]), TT.terracotta] as Part),
    box(14, .1, .35, 0, E.y + .1, E.z - .14, '#8A4A30'),
    ...[-E.colX, E.colX].flatMap(x => [cyl(.1, .1, E.y, x, E.y / 2, E.z, lacquer, 16), box(.28, .12, .28, x, .06, E.z, stone, .03)]),
    // rafters under the eave
    ...Array.from({ length: 15 }, (_, i) => [placed(new THREE.BoxGeometry(.07, .07, 1.5), -7 + i, (WH + .15 + E.y) / 2 - .04, (BZ + E.z) / 2, [slope, 0, 0]), frame] as Part),
    // tea table (low, dark wood, curved apron) with two flat cushions; altar console with scroll feet
    box(T.w, .05, T.d, T.x, T.y - .025, T.z, '#4A2C18', .015), box(T.w - .1, .06, T.d - .1, T.x, T.y - .08, T.z, '#3A2212', .01),
    ...[-1, 1].flatMap(sx => [-1, 1].map(sz => box(.07, T.y - .05, .07, T.x + sx * (T.w / 2 - .08), (T.y - .05) / 2, T.z + sz * (T.d / 2 - .08), '#3A2212', .01))),
    ...[-1, 1].map(s => box(.5, .05, .5, T.x + s * .35, .025, T.z + T.d / 2 + .32, s < 0 ? TT.red : TT.leaf, .025)),
    box(A.w, .05, A.d, A.x, A.y - .025, A.z, '#4A2C18', .015), box(A.w + .12, .03, A.d + .04, A.x, A.y - .005, A.z, '#5A3420', .01), box(A.w - .1, .14, .04, A.x, A.y - .12, A.z + A.d / 2 - .03, '#5A3420'),
    ...[-1, 1].flatMap(sx => [-1, 1].map(sz => box(.07, A.y - .05, .07, A.x + sx * (A.w / 2 - .07), (A.y - .05) / 2, A.z + sz * (A.d / 2 - .06), '#3A2212', .01))),
    box(A.w - .14, .04, A.d - .1, A.x, .18, A.z, '#3A2212'),
  ];
  add(shadowed(new THREE.Mesh(merge(front), vc(.75))));

  // light: warm spring morning
  const hemi = new THREE.HemisphereLight('#FFF1DC', '#9A5A3A', 1.05); add(hemi);
  const sunL = new THREE.DirectionalLight('#FFE2B8', 2.6);
  sunL.castShadow = true; sunL.shadow.mapSize.set(4096, 4096);
  Object.assign(sunL.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 });
  sunL.shadow.bias = -0.0003; sunL.shadow.normalBias = 0.015; add(sunL, sunL.target);

  // falling petals (motes): instanced, spawned only beside/behind the book, tumbling; frozen when paused
  const NP = Math.round(160 * ql.fx), petalGeo = new THREE.CircleGeometry(.022, 7).scale(1, .62, 1);
  const petalMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .7 });
  const petals = new THREE.InstancedMesh(petalGeo, petalMat, NP); petals.frustumCulled = false; petals.raycast = () => {}; add(petals);
  const spawn = (v = new THREE.Vector3()) => { const side = rnd(); return side < .7 ? v.set((rnd() < .5 ? -1 : 1) * rr(2.2, 5.5), 0, rr(-2.8, 2.4)) : v.set(rr(-5, 5), 0, rr(-2.9, -1.6)); };
  const P = Array.from({ length: NP }, () => { const p = spawn(); p.y = rr(0, 3.2); return { p, v: rr(.12, .26), sp: rr(1, 3), ph: rr(0, 6), ax: new THREE.Vector3(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize(), s: rr(.7, 1.3), rest: 0 }; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), petalCols = [new THREE.Color(), new THREE.Color(), new THREE.Color('#FFFFFF')];
  const placePetals = (t: number) => { for (let i = 0; i < NP; i++) { const f = P[i]!; q.setFromAxisAngle(f.ax, f.rest ? 1.2 : t * f.sp + f.ph); pos.set(f.p.x + Math.sin(t * .8 + f.ph) * .12 * (f.rest ? 0 : 1), f.p.y, f.p.z + Math.cos(t * .6 + f.ph) * .08 * (f.rest ? 0 : 1));
    petals.setMatrixAt(i, m4.compose(pos, q, sc.setScalar(f.s))); } petals.instanceMatrix.needsUpdate = true; };

  /* ---------- variant: the big tree + petal colours ---------- */
  let cur: { key: Bloom; g: THREE.Group } | null = null;
  function setVariant(key: string | undefined) {
    const k = (VARIANTS.some(v => v.key === key) ? key : VARIANTS[0]!.key) as Bloom;
    if (cur?.key === k) return;
    if (cur) { scene.remove(cur.g); disposeTree(cur.g); }
    tet.variant = k;
    const t = blossomTree({ kind: () => k, density: 1.4 * ql.fx, envelopes: 14, seed: k === 'mai' ? 7 : 11, pot: k === 'mai' ? TT.jade : '#22508A' });
    t.group.position.set(ROOM.tree.x, 0, ROOM.tree.z); t.group.scale.setScalar(2.3); t.group.rotation.y = .6;
    cur = { key: k, g: shadowed(t.group) }; scene.add(cur.g);
    const b = BLOOM[k]; petalCols[0]!.set(b.petal); petalCols[1]!.set(b.deep).lerp(petalCols[0]!, .5);
    for (let i = 0; i < NP; i++) petals.setColorAt(i, petalCols[i % 7 === 0 ? 1 : i % 11 === 0 ? 2 : 0]!.clone().lerp(petalCols[2]!, (i % 5) * .04));
    petals.instanceColor!.needsUpdate = true;
  }
  placePetals(0);

  const sunDir = new THREE.Vector3();
  function setSun(az = 150, el = 38, intensity = 1) {
    const a = az * Math.PI / 180, e = Math.max(5, el) * Math.PI / 180;
    sunDir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
    sunL.position.copy(sunDir).multiplyScalar(22); sunL.intensity = 2.6 * intensity; hemi.intensity = .55 + .5 * intensity;
  }
  setSun();

  return {
    floor, setSun, setVariant,
    update(dt, elapsed, paused, motesOn) {
      const vis = petals.visible; petals.visible = motesOn;
      if (paused || !motesOn) return vis !== motesOn;
      for (const f of P) {
        if (f.rest) { f.rest -= dt; if (f.rest <= 0) { f.rest = 0; spawn(f.p).y = 3.2; } continue; }
        f.p.y -= f.v * Math.min(dt, .1); if (f.p.y <= .01) { f.p.y = .01; f.rest = rr(1.5, 4); } // lies on the tiles a moment, then falls again
      }
      placePetals(elapsed);
      return true;
    },
    dispose() {
      if (cur) { scene.remove(cur.g); disposeTree(cur.g); cur = null; }
      added.forEach(o => { scene.remove(o); disposeTree(o); });
      scene.background = null; scene.fog = null; tet.variant = 'mai';
    },
  };
}
