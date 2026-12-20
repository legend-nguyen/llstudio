// Playroom environment: honey-pine floor with crayon scribbles, afternoon sun through a window, dust motes.
import * as THREE from 'three';
import { seeded } from '@bs/shared';
import type { QualityLevel } from '@bs/shared';
import { mkCanvas } from '../../core/canvas';
import { disposeTree } from '../../core/dispose';
import type { Environment } from '../types';
import { P, tex } from './palette';

export function buildEnvironment(scene: THREE.Scene, _r: THREE.WebGLRenderer, ql: QualityLevel): Environment {
  const rnd = seeded(11), rr = (a: number, b: number) => a + (b - a) * rnd();
  const added: THREE.Object3D[] = [];
  const add = (...o: THREE.Object3D[]) => { scene.add(...o); added.push(...o); };
  scene.background = new THREE.Color('#5a3213'); scene.fog = new THREE.Fog('#5a3213', 11, 24);

  // floor: honey pine planks painted in code
  const FLOOR = 18, FPX = 2048, S = FPX / FLOOR;
  const [fc, fx] = mkCanvas(ql.tex, ql.tex); fx.scale(ql.tex / FPX, ql.tex / FPX); // drawn in FPX units at the tier's texture size
  const pw = 0.62 * S;
  for (let col = 0; col * pw < FPX; col++) {
    const x0 = col * pw; let y = -rr(0, 4) * S;
    while (y < FPX) {
      const len = rr(2.5, 6) * S;
      fx.fillStyle = `hsl(${rr(29, 36)},${rr(55, 68)}%,${rr(46, 57)}%)`; fx.fillRect(x0, y, pw, len);
      const g = fx.createLinearGradient(x0, 0, x0 + pw, 0);
      g.addColorStop(0, 'rgba(90,40,10,.16)'); g.addColorStop(.5, 'rgba(255,220,160,.07)'); g.addColorStop(1, 'rgba(90,40,10,.18)');
      fx.fillStyle = g; fx.fillRect(x0, y, pw, len);
      fx.save(); fx.beginPath(); fx.rect(x0, y, pw, len); fx.clip();
      for (let k = 0; k < 26; k++) {
        const gx = x0 + rr(0, pw), amp = rr(1, 6), f = rr(.004, .012), ph = rr(0, 6);
        fx.strokeStyle = `rgba(${rnd() < .5 ? '110,55,15' : '160,85,30'},${rr(.07, .22)})`; fx.lineWidth = rr(.6, 2.2);
        fx.beginPath(); for (let yy = y; yy <= y + len; yy += 8) fx.lineTo(gx + Math.sin(yy * f + ph) * amp, yy); fx.stroke();
      }
      if (rnd() < .35) {
        const kx = x0 + rr(.25, .75) * pw, ky = y + rr(.1, .9) * len, rx = rr(4, 8), ry = rx * rr(1.4, 2.2);
        const kg = fx.createRadialGradient(kx, ky, 0, kx, ky, ry * 2);
        kg.addColorStop(0, 'rgba(60,25,5,.9)'); kg.addColorStop(.4, 'rgba(100,45,12,.45)'); kg.addColorStop(1, 'rgba(100,45,12,0)');
        fx.fillStyle = kg; fx.beginPath(); fx.ellipse(kx, ky, rx * 2, ry * 2, 0, 0, 7); fx.fill();
      }
      fx.restore();
      fx.fillStyle = 'rgba(55,25,8,.8)'; fx.fillRect(x0, y, pw, 2.5);
      y += len;
    }
    fx.fillStyle = 'rgba(50,22,6,.85)'; fx.fillRect(x0 - 1.5, 0, 3, FPX);
  }
  const toPx = (x: number, z: number) => [(x + FLOOR / 2) * S, (z + FLOOR / 2) * S] as const;
  const scribble = (x: number, z: number, color: string, kind: 'spiral' | 'zig' | 'wave' | 'loop') => {
    const [px, pz] = toPx(x, z);
    for (let pass = 0; pass < 3; pass++) {
      fx.strokeStyle = color; fx.globalAlpha = .55; fx.lineWidth = rr(3, 5); fx.lineCap = fx.lineJoin = 'round'; fx.beginPath();
      const j = () => rr(-1.4, 1.4);
      if (kind === 'spiral') for (let a = 0; a < 18; a += .15) fx.lineTo(px + Math.cos(a) * a * 2.2 + j(), pz + Math.sin(a) * a * 2.2 + j());
      if (kind === 'zig') for (let i = 0; i < 12; i++) fx.lineTo(px + i * 9 + j(), pz + (i % 2 ? -14 : 14) + j());
      if (kind === 'wave') for (let i = 0; i < 70; i++) fx.lineTo(px + i * 2.4 + j(), pz + Math.sin(i * .25) * 12 + j());
      if (kind === 'loop') for (let a = 0; a < 20; a += .12) fx.lineTo(px + a * 5 + Math.cos(a * 1.6) * 14 + j(), pz + Math.sin(a * 1.6) * 14 + j());
      fx.stroke();
    }
    fx.globalAlpha = 1;
  };
  scribble(-3.05, 1.15, P.yellow, 'spiral'); scribble(-2.25, 1.75, P.red, 'zig'); scribble(-3.35, 1.85, P.blue, 'wave'); scribble(-2.0, 0.95, P.green, 'loop');
  const floorMat = new THREE.MeshStandardMaterial({ map: tex(fc), roughness: .62 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), floorMat);
  floor.receiveShadow = true; add(floor);

  // sun through a window: invisible wall with pane holes casts the window pattern
  add(new THREE.HemisphereLight('#ffe6c2', '#6b3a17', 1.05));
  const sunDir = new THREE.Vector3();
  const sun = new THREE.DirectionalLight('#ffd08e', 2.7);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.015;
  add(sun, sun.target);
  const wall = new THREE.Shape();
  wall.moveTo(-40, -40); wall.lineTo(40, -40); wall.lineTo(40, 40); wall.lineTo(-40, 40); wall.lineTo(-40, -40);
  { const cols = 3, rows = 2, w = 1.35, h = 1.75, bar = .13, tw = cols * w + (cols + 1) * bar, th = rows * h + (rows + 1) * bar;
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = -tw / 2 + bar + c * (w + bar), y = -th / 2 + bar + r * (h + bar);
      const hole = new THREE.Path(); hole.moveTo(x, y); hole.lineTo(x, y + h); hole.lineTo(x + w, y + h); hole.lineTo(x + w, y); hole.lineTo(x, y); wall.holes.push(hole);
    } }
  const occ = new THREE.Mesh(new THREE.ShapeGeometry(wall), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  occ.castShadow = true; add(occ);

  // dust motes in the beam
  const MOTES = Math.round(260 * ql.fx), motePos = new Float32Array(MOTES * 3), moteBase: THREE.Vector3[] = [];
  const moteGeo = new THREE.BufferGeometry(), moteAttr = new THREE.BufferAttribute(motePos, 3); moteGeo.setAttribute('position', moteAttr);
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: '#fff0c4', size: .014, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }));
  add(motes);
  const mrnd = seeded(5);

  function setSun(az = 240, el = 44, intensity = 1) {
    const a = az * Math.PI / 180, e = el * Math.PI / 180;
    sunDir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
    sun.position.copy(sunDir).multiplyScalar(22); sun.intensity = 2.7 * intensity;
    occ.position.copy(sunDir).multiplyScalar(8).add(new THREE.Vector3(.9, 0, .2));
    occ.lookAt(occ.position.clone().sub(sunDir)); occ.rotateZ(.08);
    moteBase.length = 0;
    for (let i = 0; i < MOTES; i++) moteBase.push(new THREE.Vector3(-1.5 + mrnd() * 4.5, 0, -2 + mrnd() * 3.5).addScaledVector(sunDir, .2 + mrnd() * 3.3));
  }
  setSun();
  return {
    floor, setSun,
    update(_dt, elapsed, paused, motesOn) {
      const vis = motes.visible; motes.visible = motesOn;
      if (paused || !motesOn) return vis !== motesOn;
      for (let i = 0; i < MOTES; i++) { const b = moteBase[i]!; motePos[i * 3] = b.x + Math.sin(elapsed * .25 + i) * .06; motePos[i * 3 + 1] = b.y + Math.sin(elapsed * .2 + i * 1.7) * .05; motePos[i * 3 + 2] = b.z + Math.cos(elapsed * .22 + i * .7) * .06; }
      moteAttr.needsUpdate = true;
      return true;
    },
    dispose() { added.forEach(o => { scene.remove(o); disposeTree(o); }); },
  };
}

