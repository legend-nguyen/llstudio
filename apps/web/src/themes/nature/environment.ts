// Nature environment: mossy clearing, a river across the back (−z) with stones on its banks, instanced low-poly pines,
// mountain silhouettes, dappled morning light through the canopy (follows setSun), falling leaves as "motes".
import * as THREE from 'three';
import { seeded } from '@bs/shared';
import type { QualityLevel } from '@bs/shared';
import { mkCanvas } from '../../core/canvas';
import { disposeTree } from '../../core/dispose';
import type { Environment } from '../types';
import { NAT, tex } from './palette';

/** River centre line and width (z); land toys stay on the +z side of RIVER + RIVER_W / 2 (toys.ts). */
export const RIVER = -2.9, RIVER_W = .9;

export function buildEnvironment(scene: THREE.Scene, _r: THREE.WebGLRenderer, ql: QualityLevel): Environment {
  const rnd = seeded(23), rr = (a: number, b: number) => a + (b - a) * rnd();
  const added: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => { scene.add(...o); added.push(...o); };
  const near = RIVER + RIVER_W / 2, far = RIVER - RIVER_W / 2;

  // sky gradient + fog (only seen when the camera looks far, but keeps the far floor soft)
  const [sc, sx] = mkCanvas(2, 512), sg = sx.createLinearGradient(0, 0, 0, 512);
  sg.addColorStop(0, '#9fcbe0'); sg.addColorStop(.6, '#dcebd8'); sg.addColorStop(1, '#e9f0dc');
  sx.fillStyle = sg; sx.fillRect(0, 0, 2, 512);
  const sky = tex(sc);
  scene.background = sky; scene.fog = new THREE.Fog('#dfead6', 11, 24);

  // floor: moss + grass blades + leaf litter painted in code (canvas row = (z + FLOOR/2) * S, same mapping as playroom)
  const FLOOR = 18, FPX = 2048, S = FPX / FLOOR, row = (z: number) => (z + FLOOR / 2) * S;
  const [fc, fx] = mkCanvas(ql.tex, ql.tex); fx.scale(ql.tex / FPX, ql.tex / FPX); // drawn in FPX units at the tier's texture size
  fx.fillStyle = NAT.moss; fx.fillRect(0, 0, FPX, FPX);
  for (let i = 0; i < 260; i++) { // moss patches
    const x = rr(0, FPX), y = rr(0, FPX), r = rr(30, 120), g = fx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rnd() < .5 ? 'rgba(143,191,106,.28)' : 'rgba(30,60,28,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); fx.fillStyle = g; fx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const lit = fx.createRadialGradient(FPX / 2, row(0), 0, FPX / 2, row(0), FPX * .32); // sunlit clearing round the book
  lit.addColorStop(0, 'rgba(190,215,120,.35)'); lit.addColorStop(1, 'rgba(190,215,120,0)'); fx.fillStyle = lit; fx.fillRect(0, 0, FPX, FPX);
  for (let i = 0; i < 42000; i++) { fx.fillStyle = `hsla(${rr(78, 115)},${rr(30, 55)}%,${rr(22, 52)}%,${rr(.35, .8)})`; fx.fillRect(rr(0, FPX), rr(0, FPX), rr(1, 2), rr(3, 7)); }
  for (let i = 0; i < 900; i++) { // leaf litter
    const x = rr(0, FPX), y = rr(0, FPX), s = rr(4, 10);
    fx.save(); fx.translate(x, y); fx.rotate(rr(0, 6.3)); fx.fillStyle = [NAT.bark, '#a5552f', '#c98a3a', '#7a5a2a', NAT.berry][i % 5]!; fx.globalAlpha = rr(.5, .9);
    fx.beginPath(); fx.moveTo(-s, 0); fx.quadraticCurveTo(0, -s * .6, s, 0); fx.quadraticCurveTo(0, s * .6, -s, 0); fx.fill(); fx.restore();
  }
  fx.globalAlpha = 1;
  // sandy banks and the river bed under the transparent water
  fx.fillStyle = NAT.sand; fx.fillRect(0, row(far - .22), FPX, row(near + .22) - row(far - .22));
  const bed = fx.createLinearGradient(0, row(far), 0, row(near));
  bed.addColorStop(0, '#6f7a5a'); bed.addColorStop(.5, '#3f5a5a'); bed.addColorStop(1, '#7a7a5a'); fx.fillStyle = bed; fx.fillRect(0, row(far), FPX, row(near) - row(far));
  for (let i = 0; i < 1400; i++) { fx.fillStyle = `hsla(40,${rr(10, 30)}%,${rr(45, 75)}%,.6)`; fx.fillRect(rr(0, FPX), rr(row(far - .22), row(near + .22)), 2.5, 2.5); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex(fc), roughness: .97 }));
  floor.receiveShadow = true; add(floor);

  // river: a strip whose texture scrolls along x (u); soft alpha towards the banks (v)
  const [wc, wx] = mkCanvas(512, 128);
  const wg = wx.createLinearGradient(0, 0, 0, 128);
  wg.addColorStop(0, 'rgba(90,166,200,0)'); wg.addColorStop(.18, 'rgba(90,166,200,.75)'); wg.addColorStop(.5, 'rgba(70,140,180,.9)'); wg.addColorStop(.82, 'rgba(90,166,200,.75)'); wg.addColorStop(1, 'rgba(90,166,200,0)');
  wx.fillStyle = wg; wx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 140; i++) { const y = rr(16, 112), k = 1 - Math.abs(y - 64) / 64; wx.fillStyle = `rgba(230,248,255,${rr(.2, .6) * k})`; wx.fillRect(rr(0, 512), y, rr(12, 60), rr(1.5, 3)); }
  const waterTex = tex(wc); waterTex.wrapS = THREE.RepeatWrapping; waterTex.repeat.x = 6;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, RIVER_W + .1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: waterTex, transparent: true, roughness: .15, metalness: .05, depthWrite: false }));
  water.position.set(0, .012, RIVER); water.receiveShadow = true; water.renderOrder = 1; add(water);

  // stones along both banks (one instanced mesh)
  const stoneGeo = new THREE.IcosahedronGeometry(1, 0), stones = new THREE.InstancedMesh(stoneGeo, new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }), 64);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sv = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < 64; i++) {
    const bank = i % 2 ? near : far, x = -8.6 + (i >> 1) * .56 + rr(-.15, .15), s = rr(.07, .17);
    m4.compose(v.set(x, s * .25, bank + rr(-.1, .1)), q.setFromEuler(e.set(rr(0, 3), rr(0, 3), rr(0, 3))), sv.set(s * rr(1, 1.6), s * rr(.45, .7), s * rr(.9, 1.3)));
    stones.setMatrixAt(i, m4); stones.setColorAt(i, col.set(['#9a9a8c', '#b4b0a0', '#7f7f74', '#8c8f80'][i % 4]!));
  }
  stones.castShadow = stones.receiveShadow = true; add(stones);

  // low-poly pines: far bank, back corners; trunks + three stacked cones per tree (instanced)
  const spots: [number, number, number][] = [];
  for (let i = 0; i < 46; i++) spots.push([rr(-9, 9), rr(far - .5, -7.5), rr(1.4, 2.6)]);
  for (let i = 0; i < 12; i++) spots.push([(i % 2 ? 1 : -1) * rr(5, 8.5), rr(-2.3, -1), rr(1.2, 2.2)]);
  const trunkGeo = new THREE.CylinderGeometry(.05, .07, 1, 6).translate(0, .5, 0), coneGeo = new THREE.ConeGeometry(1, 1, 7).translate(0, .5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: NAT.bark, roughness: .9, flatShading: true }), spots.length);
  const cones = new THREE.InstancedMesh(coneGeo, new THREE.MeshStandardMaterial({ roughness: .85, flatShading: true }), spots.length * 3);
  const greens = [NAT.pine, NAT.moss, '#355c34', '#4c7a42'];
  spots.forEach(([x, z, H], i) => {
    const ry = rr(0, 6.3); q.setFromEuler(e.set(0, ry, 0));
    trunks.setMatrixAt(i, m4.compose(v.set(x, 0, z), q, sv.set(1, H * .25, 1)));
    for (let k = 0; k < 3; k++) {
      const r = H * .27 * (1 - k * .24);
      cones.setMatrixAt(i * 3 + k, m4.compose(v.set(x, H * (.16 + k * .24), z), q, sv.set(r, H * .42, r)));
      cones.setColorAt(i * 3 + k, col.set(greens[(i + k) % greens.length]!));
    }
  });
  trunks.castShadow = cones.castShadow = true; trunks.receiveShadow = cones.receiveShadow = true; add(trunks, cones);

  // layered mountain silhouettes far behind the forest
  const [mc, mx] = mkCanvas(2048, 512);
  ([[150, '#b9c8c4', 3], [260, '#93ad9e', 5], [360, '#6d8f74', 9]] as const).forEach(([y, c, seed]) => {
    const r = seeded(seed); mx.fillStyle = c; mx.beginPath(); mx.moveTo(0, 512); mx.lineTo(0, y);
    for (let x = 0; x <= 2100; x += 60 + r() * 120) mx.lineTo(x, y - r() * 140); mx.lineTo(2048, 512); mx.closePath(); mx.fill();
  });
  const mountains = new THREE.Mesh(new THREE.PlaneGeometry(60, 15), new THREE.MeshBasicMaterial({ map: tex(mc), transparent: true, depthWrite: false }));
  mountains.position.set(0, 6, -13); add(mountains);

  // light: soft green-tinted sky + warm low morning sun
  add(new THREE.HemisphereLight('#e6f2d8', NAT.moss, 1.0));
  const sunDir = new THREE.Vector3();
  const sun = new THREE.DirectionalLight('#fff0cc', 2.7);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.015;
  add(sun, sun.target);

  // light cookie: sun spots through the canopy, projected onto the floor away from the sun (additive)
  const [dc, dx] = mkCanvas(512, 512);
  for (let i = 0; i < 90; i++) {
    const x = rr(30, 482), y = rr(30, 482), r = rr(6, 26), g = dx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,240,190,.75)'); g.addColorStop(1, 'rgba(255,240,190,0)');
    dx.fillStyle = g; dx.save(); dx.translate(x, y); dx.scale(1, rr(.5, 1)); dx.translate(-x, -y); dx.beginPath(); dx.arc(x, y, r, 0, 7); dx.fill(); dx.restore();
  }
  const dappleTex = tex(dc), dappleMat = new THREE.MeshBasicMaterial({ map: dappleTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const dapple = new THREE.Mesh(new THREE.PlaneGeometry(9, 6).rotateX(-Math.PI / 2), dappleMat);
  dapple.renderOrder = 1; add(dapple);
  let dappleBase = .5;

  // falling leaves (the theme's "motes")
  const ls = new THREE.Shape(); ls.moveTo(-.05, 0); ls.quadraticCurveTo(0, -.03, .05, 0); ls.quadraticCurveTo(0, .03, -.05, 0);
  const LN = 40, leaves = new THREE.InstancedMesh(new THREE.ShapeGeometry(ls), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8 }), LN);
  const lf = Array.from({ length: LN }, (_, i) => ({ x: rr(-5, 5), z: rr(-3.5, 2), sp: rr(.05, .1), ph: rnd(), w: rr(1, 2.4), i }));
  lf.forEach(l => leaves.setColorAt(l.i, col.set(['#c98a3a', NAT.berry, '#d9a43a', NAT.leaf, '#a5552f'][l.i % 5]!)));
  add(leaves);

  function setSun(az = 230, el = 48, intensity = 1) {
    const a = az * Math.PI / 180, el_ = el * Math.PI / 180;
    sunDir.set(Math.cos(el_) * Math.sin(a), Math.sin(el_), Math.cos(el_) * Math.cos(a)).normalize();
    sun.position.copy(sunDir).multiplyScalar(22); sun.intensity = 2.7 * intensity;
    // canopy ~1.2 above the clearing: its light spots land on the side away from the sun, further when the sun is low
    const k = Math.min(2.4, 1.2 / Math.max(.2, sunDir.y));
    dapple.position.set(-sunDir.x * k, .007, Math.max(near + 2.6, -sunDir.z * k));
    dappleBase = .55 * intensity * (.5 + .5 * Math.sin(el_));
    dappleMat.opacity = dappleBase;
  }
  setSun();

  const riverBox = new THREE.Box3(new THREE.Vector3(-FLOOR / 2, -.1, far - .2), new THREE.Vector3(FLOOR / 2, .2, near + .2));
  const pose = (t: number, motesOn = true, frustum?: THREE.Frustum) => {
    if (!frustum || frustum.intersectsBox(riverBox)) waterTex.offset.x = -t * .05;
    dappleTex.offset.set(Math.sin(t * .6) * .008, Math.cos(t * .45) * .008); dappleMat.opacity = dappleBase * (.85 + .15 * Math.sin(t * 1.7));
    if (motesOn) {
      lf.forEach(l => {
        const k = (t * l.sp + l.ph) % 1;
        m4.compose(v.set(l.x + Math.sin(t * l.w + l.ph * 6) * .35, 3.4 * (1 - k), l.z + Math.cos(t * l.w * .7 + l.ph * 6) * .25),
          q.setFromEuler(e.set(t * l.w + l.ph * 6, t * .9, t * l.w * .6)), sv.set(1, 1, 1));
        leaves.setMatrixAt(l.i, m4);
      });
      leaves.instanceMatrix.needsUpdate = true;
    }
  };
  pose(0);
  return {
    floor, setSun,
    update(_dt, elapsed, paused, motesOn, frustum) {
      const prevVis = leaves.visible; leaves.visible = motesOn;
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
