// Wedding environment: dusk garden ceremony. A white stage under the book (top y = 0),
// aisle-width turf steps and a long white runner toward +z lined with rose banks and tall glass candles; behind (−z) a
// high floral cloud dripping crystal strands to the stage, a full-width black truss with moving heads and tall banana
// leaves; falling petals and sparkles as motes.
import * as THREE from 'three';
import { seeded } from '@bs/shared';
import type { QualityLevel } from '@bs/shared';
import { mkCanvas } from '../../core/canvas';
import { disposeTree } from '../../core/dispose';
import type { Environment } from '../types';
import { petal } from './backgrounds';
import { W, merge, tex } from './palette';

/** Stage footprint (top at y = 0); toys.ts randomSpot stays inside it. */
export const STAGE = { x: 4.2, z0: -2.6, z1: 1.3 };
const TY = -.12, AW = 1.1; // turf level; half-width of the turf steps in front of the aisle
const STEPS = [[STAGE.z1, 1.65, -.04], [1.65, 2, -.08]] as const; // [z0, z1, top]

export function buildEnvironment(scene: THREE.Scene, _r: THREE.WebGLRenderer, ql: QualityLevel): Environment {
  const rnd = seeded(29), rr = (a: number, b: number) => a + (b - a) * rnd();
  const added: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => { scene.add(...o); added.push(...o); };
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const [dc, dx] = mkCanvas(64, 64), dg = dx.createRadialGradient(32, 32, 0, 32, 32, 32); // soft round dot for Points
  dg.addColorStop(0, 'rgba(255,255,255,1)'); dg.addColorStop(.4, 'rgba(255,255,255,.6)'); dg.addColorStop(1, 'rgba(255,255,255,0)'); dx.fillStyle = dg; dx.fillRect(0, 0, 64, 64);
  const dot = tex(dc);
  const points = (pos: number[], colors: number[], size: number, additive: boolean) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !additive }));
  };

  // dusk sky; fog melts the far turf into it
  const [sc, sx] = mkCanvas(2, 512), sg = sx.createLinearGradient(0, 0, 0, 512);
  sg.addColorStop(0, '#9C8FB8'); sg.addColorStop(.5, '#E9B7AE'); sg.addColorStop(1, '#F6DCCB');
  sx.fillStyle = sg; sx.fillRect(0, 0, 2, 512);
  const sky = tex(sc);
  scene.background = sky; scene.fog = new THREE.Fog('#EFE6E4', 11, 24);

  // turf with blade noise + the stage's soft contact shadow (canvas row = (z + FLOOR/2) * S, as in the other themes)
  const FLOOR = 18, FPX = 2048, S = FPX / FLOOR, px = (v: number) => (v + FLOOR / 2) * S;
  const [fc, fx] = mkCanvas(ql.tex, ql.tex); fx.scale(ql.tex / FPX, ql.tex / FPX); // drawn in FPX units at the tier's texture size
  fx.fillStyle = '#6E8C5A'; fx.fillRect(0, 0, FPX, FPX);
  for (let i = 0; i < 60000; i++) { fx.fillStyle = `hsla(${rr(78, 105)},${rr(25, 45)}%,${rr(28, 55)}%,${rr(.35, .8)})`; fx.fillRect(rr(0, FPX), rr(0, FPX), rr(.8, 1.6), rr(2, 5)); }
  fx.save(); fx.shadowColor = 'rgba(20,30,15,.55)'; fx.shadowBlur = 30; fx.fillStyle = 'rgba(30,40,25,.35)';
  fx.fillRect(px(-STAGE.x), px(STAGE.z0), STAGE.x * 2 * S, (STAGE.z1 + .3 - STAGE.z0) * S); fx.restore();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(fc), roughness: .95 }));
  floor.position.y = TY; floor.receiveShadow = true; add(floor);

  // stage: white boards with faint seams; two aisle-width turf steps in front of it
  const [bc, bx] = mkCanvas(1024, 512);
  bx.fillStyle = '#F8F6F2'; bx.fillRect(0, 0, 1024, 512);
  for (let x = 0; x < 1024; x += 48) { bx.fillStyle = 'rgba(150,140,130,.16)'; bx.fillRect(x, 0, 2, 512); }
  for (let i = 0; i < 900; i++) { bx.fillStyle = `rgba(${rnd() < .5 ? '170,160,150' : '255,255,255'},.08)`; bx.fillRect(rr(0, 1024), rr(0, 512), rr(1, 30), 1); }
  const SW = STAGE.x * 2, SD = STAGE.z1 - STAGE.z0;
  const stage = new THREE.Mesh(new THREE.BoxGeometry(SW, -TY, SD), new THREE.MeshStandardMaterial({ map: tex(bc), roughness: .6 }));
  stage.position.set(0, TY / 2, (STAGE.z0 + STAGE.z1) / 2); stage.receiveShadow = true; add(stage);
  const [tc, tx] = mkCanvas(256, 64); tx.fillStyle = '#6E8C5A'; tx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 2500; i++) { tx.fillStyle = `hsla(${rr(78, 105)},35%,${rr(30, 55)}%,.7)`; tx.fillRect(rr(0, 256), rr(0, 64), 1, rr(2, 5)); }
  const turfTex = tex(tc); turfTex.wrapS = THREE.RepeatWrapping; turfTex.repeat.x = 4;
  const stepMat = new THREE.MeshStandardMaterial({ map: turfTex, roughness: .95 });
  for (const [z0, z1, top] of STEPS) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(AW * 2, top - TY, z1 - z0), stepMat); st.position.set(0, (top + TY) / 2, (z0 + z1) / 2); st.receiveShadow = true; add(st);
  }

  // aisle runner: one strip whose rows follow the stage → steps → turf profile; petals painted into the fabric.
  // Lifted and pushed +z by .006 so its risers never share a plane with the stage / step fronts (z-fighting flicker).
  const prof: [number, number][] = [[.98, 0], [STAGE.z1, 0], ...STEPS.flatMap(([z0, z1, y]) => [[z0, y], [z1, y]] as [number, number][]), [STEPS[1][1], TY], [12, TY]];
  const rg = new THREE.PlaneGeometry(1.2, 1, 1, prof.length - 1), rp = rg.attributes.position!, ru = rg.attributes.uv!;
  const lens = prof.map((_, i) => (i ? Math.hypot(prof[i]![0] - prof[i - 1]![0], prof[i]![1] - prof[i - 1]![1]) : 0)), total = lens.reduce((a, b) => a + b);
  let acc = 0;
  prof.forEach(([z, y], j) => { acc += lens[j]!; for (let k = 0; k < 2; k++) { rp.setXYZ(j * 2 + k, k ? .6 : -.6, y + .006, z + .006); ru.setXY(j * 2 + k, k, 1 - acc / total); } });
  rg.computeVertexNormals();
  const [rc, rx] = mkCanvas(256, 2048);
  rx.fillStyle = '#FBFAF7'; rx.fillRect(0, 0, 256, 2048);
  for (let y = 0; y < 2048; y += 3) { rx.fillStyle = `rgba(180,170,160,${rr(.03, .07)})`; rx.fillRect(0, y, 256, 1); }
  rx.fillStyle = 'rgba(201,164,92,.5)'; rx.fillRect(10, 0, 3, 2048); rx.fillRect(243, 0, 3, 2048);
  for (let i = 0; i < 360; i++) { rx.save(); rx.translate(rr(20, 236), rr(0, 2048)); rx.rotate(rr(0, 6.3)); rx.scale(1, rr(.5, 1)); rx.fillStyle = [W.blush, W.rose, '#FFFFFF', '#F7DCE2'][i % 4]!; rx.globalAlpha = rr(.6, .95); petal(rx, rr(3, 6)); rx.restore(); }
  const runner = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: tex(rc), roughness: .8 })); runner.receiveShadow = true; add(runner);

  // aisle edges on the turf (z > the steps): dense rose banks, leaves, baby's breath, tall glass candles with flames
  const SPOTS = Array.from({ length: 15 }, (_, i) => 2.15 + i * .45), spots = [-1, 1].flatMap(s => SPOTS.map(z => [s, z] as const));
  const NB = 8, NL = 5, BLUSH = [W.blush, W.ivory, '#FFFFFF', '#F7DCE2', W.blush, '#EFC0C8', W.rose, '#FFFFFF', '#F7DCE2'];
  const blooms = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: .7, flatShading: true }), spots.length * NB);
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: .8, flatShading: true }), spots.length * NL);
  const bb: number[] = [], bbc: number[] = [];
  spots.forEach(([s, z], i) => {
    const cx = s * rr(1.05, 1.2), cz = z + rr(-.1, .1);
    for (let k = 0; k < NB; k++) {
      const r = rr(.07, .12); dummy.position.set(cx + rr(-.24, .24), TY + r * .8 + rr(0, .12), cz + rr(-.24, .24)); dummy.rotation.set(rr(0, 3), rr(0, 3), 0); dummy.scale.set(r, r * .85, r); dummy.updateMatrix();
      blooms.setMatrixAt(i * NB + k, dummy.matrix); blooms.setColorAt(i * NB + k, col.set(BLUSH[k]!));
    }
    for (let k = 0; k < NL; k++) {
      dummy.position.set(cx + rr(-.28, .28), TY + .05, cz + rr(-.26, .26)); dummy.rotation.set(rr(-.3, .3), rr(0, 6.3), 0); dummy.scale.set(.15, .03, .08); dummy.updateMatrix();
      leaves.setMatrixAt(i * NL + k, dummy.matrix); leaves.setColorAt(i * NL + k, col.set(k % 2 ? W.sage : W.foliage));
    }
    for (let k = 0; k < 24; k++) { bb.push(cx + rr(-.3, .3), TY + rr(.1, .36), cz + rr(-.28, .28)); bbc.push(1, 1, 1); }
  });
  blooms.castShadow = leaves.castShadow = true; add(blooms, leaves, points(bb, bbc, .04, false));
  // two tall open tubes per spot with a floating candle inside (heights vary, like a row of hurricane vases)
  const tubes = spots.flatMap(([s, z]) => [[s * .76, z, rr(.45, 1.05)], [s * .87, z + .2, rr(.25, .6)]] as const);
  const glassMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.065, .06, 1, 16, 1, true), new THREE.MeshStandardMaterial({ color: W.crystal, roughness: .08, metalness: .1, transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), tubes.length);
  const wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(.042, .042, .07, 12), new THREE.MeshStandardMaterial({ color: W.ivory, roughness: .7 }), tubes.length);
  const fl: number[] = [];
  tubes.forEach(([x, z, h], i) => {
    dummy.rotation.set(0, 0, 0); dummy.position.set(x, TY + h / 2, z); dummy.scale.set(1, h, 1); dummy.updateMatrix(); glassMesh.setMatrixAt(i, dummy.matrix);
    const wy = TY + h * .55; dummy.position.set(x, wy, z); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); wax.setMatrixAt(i, dummy.matrix);
    fl.push(x, wy + .065, z);
  });
  add(glassMesh, wax);
  const black = new Array<number>(fl.length).fill(0), flames = points(fl, black, .08, true), halos = points(fl, [...black], .6, true);
  add(flames, halos);
  const fcol = flames.geometry.attributes.color as THREE.BufferAttribute, hcol = halos.geometry.attributes.color as THREE.BufferAttribute;
  for (const z of [2.3, 4.5] as const) { const pl = new THREE.PointLight('#FFB870', 1.8, 5.5, 2); pl.position.set(0, .55, z); add(pl); }

  // backdrop (−z), framed for the overview camera: floral cloud with crystal strands down to the stage, banana leaves, full-width truss
  const CN = 360, CZ = -2.75, cloud = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: .75, flatShading: true }), CN), cp: number[] = [], cpc: number[] = [];
  for (let i = 0; i < CN; i++) {
    const u = rr(-1, 1), b = 1 - u * u, x = u * 2.6, y = 1.08 + rr(-.3, .3) * (.35 + .65 * b), z = CZ + rr(-.28, .28) * (.5 + .5 * b), r = rr(.07, .14);
    dummy.position.set(x, y, z); dummy.rotation.set(rr(0, 3), rr(0, 3), 0); dummy.scale.setScalar(r); dummy.updateMatrix(); cloud.setMatrixAt(i, dummy.matrix);
    cloud.setColorAt(i, col.set([W.blush, W.ivory, '#FFFFFF', '#F7DCE2', '#EFC0C8'][i % 5]!));
    if (i % 2 === 0) for (let k = 0; k < 2; k++) { cp.push(x + rr(-.15, .15), y + rr(-.1, .16), z + rr(.05, .3)); cpc.push(1, 1, 1); }
  }
  cloud.castShadow = true; add(cloud, points(cp, cpc, .04, false));
  const NS = 90, BEADS = 7, TOP = .85, strands = Array.from({ length: NS }, (_, i) => ({ x: -2.4 + i * 4.8 / (NS - 1) + rr(-.02, .02), L: rr(.6, .8), ph: rr(0, 6.3) }));
  const sgeo = new THREE.BufferGeometry(), spos = new Float32Array(NS * 6); sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  const curtain = new THREE.LineSegments(sgeo, new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: .5 }));
  const beadPos: number[] = new Array<number>(NS * BEADS * 3).fill(0), beads = points(beadPos, new Array<number>(NS * BEADS * 3).fill(.95), .03, true);
  const bpos = beads.geometry.attributes.position as THREE.BufferAttribute;
  add(curtain, beads);
  const [lc, lx] = mkCanvas(512, 384); // banana / palm leaves, dark against the dusk
  for (let i = 0; i < 9; i++) {
    lx.save(); lx.translate(256 + (i - 4) * 40, 384); lx.rotate((i - 4) * .28 + rr(-.1, .1)); const L = rr(260, 360);
    lx.fillStyle = i % 2 ? 'rgba(38,62,46,.92)' : 'rgba(47,74,58,.92)'; lx.beginPath(); lx.moveTo(0, 0); lx.quadraticCurveTo(L * .32, -L * .5, 0, -L); lx.quadraticCurveTo(-L * .32, -L * .5, 0, 0); lx.fill();
    lx.globalCompositeOperation = 'destination-out'; lx.lineWidth = 3; for (let k = 1; k < 9; k++) { const y = -L * k / 10; lx.beginPath(); lx.moveTo(0, y); lx.lineTo(L * .3, y - 30); lx.moveTo(0, y - 8); lx.lineTo(-L * .3, y - 38); lx.stroke(); }
    lx.restore();
  }
  const leafMat = new THREE.MeshBasicMaterial({ map: tex(lc), alphaTest: .5, side: THREE.DoubleSide }); // opaque cut-out: overlapping planes never re-sort (popping)
  for (const [x, w, h, z, ry] of [[-3.4, 3.4, 2.6, -3.4, .25], [3.4, 3.4, 2.6, -3.4, -.25], [0, 6, 3, -3.8, 0]] as const) {
    const lp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), leafMat); lp.position.set(x, TY + h / 2, z); lp.rotation.y = ry; add(lp);
  }
  const HEADS = [-3.3, -2, -.7, .7, 2, 3.3], TX = 4.5, TZ = -3.25, TH = 2.4, ink = W.piano, PB: [THREE.BufferGeometry, string][] = [];
  for (let i = 0; i < 8; i++) PB.push([new THREE.CylinderGeometry(.06, .07, .12, 10).translate(-3.85 + i * 1.1, TH + TY + .11, TZ), '#2A2A2E']); // par cans on top
  const truss = new THREE.Mesh(merge([
    ...[-TX, TX].flatMap(x => [[new THREE.BoxGeometry(.1, TH, .1).translate(x, TH / 2 + TY, TZ), ink], [new THREE.BoxGeometry(.5, .04, .5).translate(x, TY + .02, TZ), ink]] as [THREE.BufferGeometry, string][]),
    [new THREE.BoxGeometry(TX * 2 + .1, .08, .08).translate(0, TH + TY, TZ), ink], [new THREE.BoxGeometry(TX * 2 + .1, .05, .05).translate(0, TH + TY - .22, TZ), ink],
    ...HEADS.map(x => [new THREE.BoxGeometry(.16, .14, .14).translate(x, TH + TY - .34, TZ), '#2A2A2E'] as [THREE.BufferGeometry, string]), ...PB,
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3 }));
  add(truss);
  const [gc, gx] = mkCanvas(4, 256), gg = gx.createLinearGradient(0, 0, 0, 256); // beam: bright at the lamp (top of canvas = cone apex)
  gg.addColorStop(0, '#ffffff'); gg.addColorStop(.6, '#5a5048'); gg.addColorStop(1, '#000000'); gx.fillStyle = gg; gx.fillRect(0, 0, 4, 256);
  const coneMat = new THREE.MeshBasicMaterial({ map: tex(gc), color: '#FFE8D0', transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }); // additive is order-free: one pass instead of back + front
  const coneGeo = new THREE.ConeGeometry(.28, 1, 20, 1, true).translate(0, -.5, 0).rotateX(-Math.PI / 2); // apex at origin, opening along +z
  const cones = HEADS.map((x, i) => { const m = new THREE.Mesh(coneGeo, coneMat); m.position.set(x, TH + TY - .4, TZ); add(m); return { m, x, ph: i * 1.7 }; });
  const tgt = new THREE.Vector3();

  // light: dusk hemisphere + one warm stage light (shadows) + a soft pool on the stage and aisle
  add(new THREE.HemisphereLight('#CFD8EA', '#E8B89A', 1.0));
  const sunDir = new THREE.Vector3(), sun = new THREE.DirectionalLight('#FFE6CC', 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.015;
  add(sun, sun.target);
  const [pc, pcx] = mkCanvas(256, 256), pg = pcx.createRadialGradient(128, 128, 0, 128, 128, 128);
  pg.addColorStop(0, 'rgba(255,220,180,.9)'); pg.addColorStop(.6, 'rgba(255,210,170,.35)'); pg.addColorStop(1, 'rgba(255,210,170,0)'); pcx.fillStyle = pg; pcx.fillRect(0, 0, 256, 256);
  const poolMat = new THREE.MeshBasicMaterial({ map: tex(pc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.6).rotateX(-Math.PI / 2), poolMat); pool.renderOrder = 1; add(pool);

  function setSun(az = 320, el = 50, intensity = 1) {
    const a = az * Math.PI / 180, e = el * Math.PI / 180;
    sunDir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
    sun.position.copy(sunDir).multiplyScalar(22); sun.intensity = 2.4 * intensity;
    const h = Math.hypot(sunDir.x, sunDir.z) || 1;
    pool.position.set(sunDir.x / h * 1.1, .015, Math.min(STAGE.z1 - 1.8, .3 + sunDir.z / h * .9)); // stays on the stage: never floats over the lower steps
    poolMat.opacity = .28 * intensity * (.4 + .6 * Math.sin(e));
  }
  setSun();

  // motes: tumbling petals everywhere + sparkles in the crystal strands
  const ps = new THREE.Shape(); ps.moveTo(0, .03); ps.bezierCurveTo(.027, .018, .021, -.024, 0, -.03); ps.bezierCurveTo(-.021, -.024, -.027, .018, 0, .03);
  const PN = 70, petals = new THREE.InstancedMesh(new THREE.ShapeGeometry(ps, 4), new THREE.MeshStandardMaterial({ roughness: .7, side: THREE.DoubleSide }), PN);
  const pd = Array.from({ length: PN }, (_, i) => { petals.setColorAt(i, col.set([W.blush, W.ivory, '#FFFFFF', '#F7DCE2'][i % 4]!)); return { x: rr(-4.5, 4.5), z: rr(-3, 2.5), y0: rr(0, 3), v: rr(.12, .25), sw: rr(.5, 1.2), ph: rr(0, 6.3) }; });
  add(petals);
  const SPN = 50, sp: number[] = [], spc = new Array<number>(SPN * 3).fill(0);
  for (let i = 0; i < SPN; i++) sp.push(rr(-2.4, 2.4), rr(.2, 1.2), rr(CZ - .1, CZ + .15));
  const sparkles = points(sp, spc, .09, true), spcol = sparkles.geometry.attributes.color as THREE.BufferAttribute; add(sparkles);

  const backBox = new THREE.Box3(new THREE.Vector3(-TX - .5, TY, -3.9), new THREE.Vector3(TX + .5, TH + .3, -1.0));
  const aisleBox = new THREE.Box3(new THREE.Vector3(-1.5, TY, 2.0), new THREE.Vector3(1.5, 1.3, 9.0));
  const pose = (t: number, motesOn = true, frustum?: THREE.Frustum) => {
    const backVis = !frustum || frustum.intersectsBox(backBox);
    if (backVis) {
      strands.forEach((st, i) => {
        const sw = Math.sin(t * 1.1 + st.ph) * .025;
        spos.set([st.x, TOP, CZ, st.x + sw, TOP - st.L, CZ + sw * .5], i * 6);
        for (let b = 0; b < BEADS; b++) { const f = (b + 1) / BEADS; bpos.setXYZ(i * BEADS + b, st.x + sw * f * f, TOP - st.L * f, CZ + sw * .5 * f * f); }
      });
      sgeo.attributes.position!.needsUpdate = true; bpos.needsUpdate = true;
      cones.forEach(c => { tgt.set(c.x * .8 + Math.sin(t * .3 + c.ph) * 1.1, 0, -1.6 + Math.sin(t * .23 + c.ph * 1.3) * .6); c.m.lookAt(tgt); c.m.scale.set(1, 1, c.m.position.distanceTo(tgt)); });
    }
    if (!frustum || frustum.intersectsBox(aisleBox)) {
      for (let i = 0; i < fl.length / 3; i++) { const f = .75 + .25 * Math.sin(t * 9 + i * 2.1) * Math.sin(t * 5.3 + i); fcol.setXYZ(i, f, f * .82, f * .5); hcol.setXYZ(i, f * .3, f * .19, f * .07); }
      fcol.needsUpdate = hcol.needsUpdate = true;
    }
    if (motesOn) {
      pd.forEach((q, i) => {
        const y = 3 - ((q.y0 + t * q.v) % 3.2);
        dummy.position.set(q.x + Math.sin(t * q.sw + q.ph) * .3, y, q.z + Math.cos(t * q.sw * .7 + q.ph) * .2); dummy.rotation.set(t * q.sw * 2 + q.ph, t * q.sw + i, t * .7 + q.ph); dummy.scale.setScalar(1); dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
      });
      petals.instanceMatrix.needsUpdate = true;
      if (backVis) {
        for (let i = 0; i < SPN; i++) { const f = Math.max(0, Math.sin(t * 2.3 + i * 1.37)) ** 6; spcol.setXYZ(i, f, f * .95, f * .85); }
        spcol.needsUpdate = true;
      }
    }
  };
  pose(0);
  return {
    floor, setSun,
    update(_dt, elapsed, paused, motesOn, frustum) {
      const prevVis = petals.visible; petals.visible = sparkles.visible = motesOn;
      if (paused) return prevVis !== motesOn;
      pose(elapsed, motesOn, frustum);
      return true;
    },
    dispose() {
      added.forEach(o => { scene.remove(o); disposeTree(o); });
      sky.dispose(); scene.background = null; scene.fog = null;
    },
  };
}
