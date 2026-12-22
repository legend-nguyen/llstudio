// Places theme toys (doc.toys) into the scene, keeps them in sync with data, handles hop / spin / selection ring.
import * as THREE from 'three';
import type { Toy } from '@bs/shared';
import type { Spinner, Theme } from '../themes/types';
import { disposeTree } from './dispose';

interface ToyObj { outer: THREE.Group; inner: THREE.Group; hop: number; baseY: number }
const BOX = new THREE.Box3(), SIZE = new THREE.Vector3();

export class ToyManager {
  root = new THREE.Group(); objs = new Map<string, ToyObj>();
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; ringFor: string | null = null;
  theme!: Theme; private clock = 0; private changed = true; private ringDirty = true;
  constructor(public scene: THREE.Scene) {
    scene.add(this.root);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#F6BD22', transparent: true, opacity: .9, depthWrite: false }));
    this.ring.visible = false; this.ring.renderOrder = 2; scene.add(this.ring);
  }
  build(list: Toy[], theme: Theme) {
    this.theme = theme;
    for (const id of [...this.objs.keys()]) this.remove(id);
    list.forEach(t => this.add(t));
  }
  add(t: Toy) {
    const def = this.theme.toys[t.type]; if (!def) return;
    const outer = new THREE.Group(), inner = def.build({ ...def.props, ...t.props });
    inner.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.receiveShadow = true; m.castShadow = !(m.material as THREE.Material & { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial; } }); // unlit bits (flames, bulbs) cast no shadow
    outer.add(inner); outer.userData = { id: t.id };
    this.root.add(outer); this.objs.set(t.id, { outer, inner, hop: 0, baseY: 0 }); this.sync(t);
  }
  sync(t: Toy) {
    const o = this.objs.get(t.id); if (!o) return;
    o.outer.position.set(t.x, t.y || 0, t.z); o.outer.rotation.y = t.ry || 0; o.outer.scale.setScalar(t.s || 1);
    o.baseY = t.y || 0; this.changed = this.ringDirty = true;
  }
  rebuild(t: Toy) { this.remove(t.id); this.add(t); }
  remove(id: string) {
    const o = this.objs.get(id); if (!o) return;
    disposeTree(o.outer); this.root.remove(o.outer); this.objs.delete(id); this.changed = true;
  }
  dispose() {
    for (const id of [...this.objs.keys()]) this.remove(id);
    disposeTree(this.ring); this.scene.remove(this.root, this.ring);
  }
  pick(ray: THREE.Raycaster): string | null {
    const h = ray.intersectObjects(this.root.children, true)[0]; if (!h) return null;
    let o: THREE.Object3D | null = h.object; while (o && !o.userData.id) o = o.parent;
    return o ? (o.userData.id as string) : null;
  }
  hop(id: string) { const o = this.objs.get(id); if (o && o.hop <= 0) o.hop = 1; }
  showRing(id: string | null) { this.ringFor = id; this.ring.visible = !!id; this.changed = this.ringDirty = true; }
  /** Returns how shadows are affected: 'now' (a toy was added/moved/removed or hops), 'anim' (spinners / ticks keep moving casters),
   *  'draw' (a tickNoShadow tick: only the picture changes), or null (nothing to draw). */
  update(dt: number, paused: boolean, music = true): 'now' | 'anim' | 'draw' | null {
    if (!paused) this.clock += dt;
    let res: 'now' | 'anim' | 'draw' | null = this.changed ? 'now' : null; this.changed = false;
    for (const u of this.objs.values()) {
      if (u.hop > 0) { u.hop = Math.max(0, u.hop - dt * 1.7); const s = Math.sin((1 - u.hop) * Math.PI); u.inner.position.y = s * .2; u.inner.rotation.y += dt * 3 * s; res = 'now'; this.ringDirty = true; }
      if (paused) continue;
      const sps = u.inner.userData.spinners as Spinner[] | undefined, tick = u.inner.userData.tick as ((t: number) => void) | undefined;
      if (sps) for (const sp of sps) { if (sp.music && !music) continue; if (sp.amp) sp.obj.rotation[sp.axis] = Math.sin(this.clock * sp.speed) * sp.amp; else sp.obj.rotation[sp.axis] += sp.speed * dt; if (res !== 'now') res = 'anim'; }
      if (tick) { tick(this.clock); if (u.inner.userData.tickNoShadow) res ??= 'draw'; else if (res !== 'now') res = 'anim'; }
    }
    if (this.ringFor) {
      const o = this.objs.get(this.ringFor);
      if (!o) { this.showRing(null); return res; }
      if (this.ringDirty) { // footprint only changes on select / move / scale / rebuild / hop — not worth a tree walk every frame
        BOX.setFromObject(o.outer).getSize(SIZE);
        const r = Math.max(SIZE.x, SIZE.z) * .62 + .06;
        this.ring.position.set((BOX.min.x + BOX.max.x) / 2, .004, (BOX.min.z + BOX.max.z) / 2); this.ring.scale.setScalar(r);
        this.ringDirty = false;
      }
      this.ring.material.opacity = .65 + Math.sin(performance.now() / 180) * .25;
    }
    return res;
  }
}
