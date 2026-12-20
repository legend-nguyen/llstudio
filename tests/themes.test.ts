// Theme contract, checked for every registered (non coming-soon) theme.
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { QUALITY_LEVELS, parseDoc, type Surface } from '@bs/shared';
import { newPage } from '../apps/web/src/core/templates';
import { getTheme, loadAllThemes } from '../apps/web/src/themes';
import { L } from '../apps/web/src/themes/love/palette';
import { TT } from '../apps/web/src/themes/tet/palette';
import { WN } from '../apps/web/src/themes/winter/palette';
import { stubCtx } from './stubCtx';

// mkCanvas needs document.createElement('canvas') in node
beforeAll(() => vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx(), toDataURL: () => '' }) }));

const themes = await loadAllThemes(); // all but playroom are lazy chunks

it('eager theme previews (literal hex in themes/info.ts) match the palettes', () => {
  expect(getTheme('love').preview).toEqual([L.oat, L.terracotta, L.sage, L.oak]);
  expect(getTheme('winter').preview).toEqual([WN.pine, WN.berry, WN.gold, WN.cream]);
  expect(getTheme('tet').preview).toEqual([TT.red, TT.gold, TT.mai, TT.leaf]);
});

describe.each(themes.map(t => [t.key, t] as const))('theme %s', (key, th) => {
  const ownAssets = (pg: Surface) => {
    if (pg.bg.type === 'preset') expect(th.backgrounds, pg.bg.name).toHaveProperty([pg.bg.name]);
    for (const e of pg.elements) {
      if (e.type === 'sticker') expect(th.stickers, e.shape).toHaveProperty([e.shape]);
      if (e.type === 'image' && e.src.startsWith('art:')) expect(th.arts, e.src).toHaveProperty([e.src.slice(4)]);
    }
  };
  it('has every required part', () => {
    for (const k of ['name', 'tagline', 'preview', 'palette', 'swatches', 'ui', 'camera', 'buildEnvironment', 'toys', 'defaultToys', 'randomSpot', 'backgrounds', 'arts', 'stickers', 'defaultDoc', 'music'] as const) expect(th[k], k).toBeTruthy();
    expect(th.backgrounds.paper).toBeTruthy(); expect(th.backgrounds.endpaper).toBeTruthy();
  });

  it('defaultDoc passes parseDoc and uses only this theme\'s assets', () => {
    const doc = parseDoc(JSON.parse(JSON.stringify(th.defaultDoc(th))));
    expect(doc.theme).toBe(key);
    [doc.cover, ...doc.pages].forEach(ownAssets);
    if (th.variants) expect(th.variants.map(v => v.key)).toContain(doc.scene.variant ?? th.variants[0]!.key);
  });

  it('its own page templates parse and use only this theme\'s assets', () => {
    const doc = th.defaultDoc(th); doc.pages = (th.templates ?? []).map(tp => newPage(th, tp.key));
    parseDoc(JSON.parse(JSON.stringify(doc))).pages.forEach(ownAssets);
  });

  it('every toy builds from its default props and its fields name real props', () => {
    for (const [type, def] of Object.entries(th.toys)) {
      expect(def.build({ ...def.props })).toBeInstanceOf(THREE.Group);
      for (const [f] of def.fields) expect(def.props, `${type}.${f}`).toHaveProperty([f]);
    }
  });

  it('default toys are known and stay off the book; randomSpot too', () => {
    const off = (x: number, z: number) => Math.abs(x) > 1.9 || Math.abs(z) > .95;
    for (const t of th.defaultToys()) { expect(th.toys, t.type).toHaveProperty([t.type]); expect(off(t.x, t.z), `${t.type} @ ${t.x},${t.z}`).toBe(true); }
    for (let i = 0; i < 200; i++) { const [x, z] = th.randomSpot(); expect(off(x, z)).toBe(true); }
  });

  it('backgrounds, arts and stickers draw without throwing', () => {
    const c = stubCtx();
    for (const b of Object.values(th.backgrounds)) b.draw(c, 1024, 640, 1.5);
    for (const a of Object.values(th.arts)) a.draw(c, 980, 596, 1.5);
    for (const s of Object.values(th.stickers)) s.draw(c, 120, 120, '#f00', undefined, 1.5);
  });
});

it('sea crab scuttles within its range and raises its claws in the threat window', () => {
  const crab = getTheme('sea').toys.crab!, g = crab.build({ ...crab.props }), tick = g.userData.tick as (t: number) => void;
  const rig = g.children[0]!, arm = rig.children[0]!.children.find(o => o.children.length === 4)!; // torso → first claw arm
  for (let t = 0; t < 16; t += .05) { tick(t); expect(Math.abs(rig.position.x)).toBeLessThanOrEqual(.3 + 1e-9); }
  tick(1); const rest = arm.rotation.x; tick(3.75); expect(arm.rotation.x).toBeLessThan(rest - 1);
});

it('winter variants swap only their own objects (room kept) and dispose what they remove', () => {
  const scene = new THREE.Scene(), env = getTheme('winter').buildEnvironment(scene, {} as THREE.WebGLRenderer, QUALITY_LEVELS[0]), room = [...scene.children];
  const variant = () => scene.children.filter(o => !room.includes(o));
  env.setVariant!(undefined); const xmas = variant(); expect(xmas).toHaveLength(1);
  let disposed = 0, instDisposed = 0;
  xmas[0]!.traverse(o => {
    (o as THREE.Mesh).geometry?.addEventListener('dispose', () => disposed++);
    if (o instanceof THREE.InstancedMesh) o.addEventListener('dispose', () => instDisposed++);
  });
  env.setVariant!('winter'); env.update(.016, 1, false, true);
  expect(scene.children.slice(0, room.length)).toEqual(room); expect(variant()).toHaveLength(1); expect(variant()[0]).not.toBe(xmas[0]);
  expect(disposed).toBeGreaterThan(0); expect(instDisposed).toBeGreaterThan(0);
  const w = variant()[0]; env.setVariant!('winter'); expect(variant()[0]).toBe(w); // same key: no rebuild
  env.setVariant!('christmas'); env.update(.016, 2, false, true); expect(variant()).toHaveLength(1);
  env.dispose(); expect(scene.children).toHaveLength(0);
});

it('tet variants rebuild only the big tree, the blossom toy follows the variant, petals freeze when paused', () => {
  const th = getTheme('tet'), scene = new THREE.Scene(), env = th.buildEnvironment(scene, {} as THREE.WebGLRenderer, QUALITY_LEVELS[0]), room = [...scene.children];
  const variant = () => scene.children.filter(o => !room.includes(o));
  const toy = th.toys.blossom!.build({ ...th.toys.blossom!.props }), tick = toy.userData.tick as () => void, flowers = toy.children.find(o => o instanceof THREE.InstancedMesh)!;
  const col = () => { const c = new THREE.Color(); flowers.getColorAt(0, c); return c.getHexString(); };
  env.setVariant!(undefined); tick(); const mai = col(), tree = variant()[0];
  env.setVariant!('dao'); tick(); expect(col()).not.toBe(mai); expect(variant()).toHaveLength(1); expect(variant()[0]).not.toBe(tree);
  expect(scene.children.slice(0, room.length)).toEqual(room);
  const petals = room.find(o => o instanceof THREE.InstancedMesh)!, m = () => Array.from(petals.instanceMatrix.array);
  env.update(.016, 1, false, true); const a = m(); env.update(.016, 2, true, true); expect(m()).toEqual(a); env.update(.016, 2, false, true); expect(m()).not.toEqual(a);
  env.dispose(); expect(scene.children).toHaveLength(0);
});

it('off-screen room backdrops skip CPU vertex/instance updates when the camera frames an open book', () => {
  const cam = new THREE.PerspectiveCamera(35, 16 / 9, .05, 60);
  cam.up.set(0, 0, -1);
  const frustumAt = (pos: [number, number, number], look: [number, number, number]) => {
    cam.position.set(...pos); cam.lookAt(...look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  };
  const openBook = frustumAt([0, 3.4, 1.26], [0, .04, .02]), overview = frustumAt([.45, 6.0, 3.6], [.25, 0, -.45]);

  // sea: 429-vertex water plane sits at z ≤ -2.4, outside the open-book view (throttled to every 2nd frame)
  const seaScene = new THREE.Scene(), sea = getTheme('sea').buildEnvironment(seaScene, {} as THREE.WebGLRenderer, QUALITY_LEVELS[0]);
  const water = seaScene.children.find(o => o instanceof THREE.Mesh && o.renderOrder === 1 && (o.geometry.attributes.position?.count ?? 0) > 400) as THREE.Mesh;
  const wSnap = () => Array.from((water.geometry.attributes.position as THREE.BufferAttribute).array);
  const w0 = wSnap();
  sea.update(.016, 1.5, false, false, openBook);
  sea.update(.016, 1.52, false, false, openBook);
  expect(wSnap()).toEqual(w0);
  sea.update(.016, 1.5, false, false, overview);
  sea.update(.016, 1.52, false, false, overview);
  expect(wSnap()).not.toEqual(w0);
  sea.dispose();

  // love: 494-vertex curtains sit at x ≈ -3.87, outside the open-book view
  const loveScene = new THREE.Scene(), love = getTheme('love').buildEnvironment(loveScene, {} as THREE.WebGLRenderer, QUALITY_LEVELS[0]);
  const curtains = loveScene.children.find(o => o instanceof THREE.Mesh && (o.material as THREE.Material).transparent && (o.geometry.attributes.position?.count ?? 0) > 400) as THREE.Mesh;
  const cSnap = () => Array.from((curtains.geometry.attributes.position as THREE.BufferAttribute).array);
  const c0 = cSnap();
  love.update(.016, 2.1, false, true, openBook);
  expect(cSnap()).toEqual(c0);
  love.update(.016, 2.1, false, true, overview);
  expect(cSnap()).not.toEqual(c0);
  love.dispose();
});
