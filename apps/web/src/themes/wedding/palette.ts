// Wedding palette + small three/canvas helpers, shared by every file of the theme (index.ts would be a circular import).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Palette } from '../types';

export const W = {
  ivory: '#FBF7F1', blush: '#F2C4CE', rose: '#D9768F', champagne: '#C9A45C', sage: '#8FA58A', foliage: '#2F4A3A',
  crystal: '#EAF2F5', ink: '#3A2E33', inkSoft: '#6B5A60', piano: '#1A1A1C', white: '#FFFFFF', cloth: '#F4EEE6',
  /** champagne deep enough for small text on ivory */ gold: '#8C6D35',
} as const;
/** Mapped onto the shared Palette slots that templates and the TOC read (wood = secondary text, dots = TOC bullets). */
export const P: Palette = {
  ink: W.ink, inkSoft: W.inkSoft, cream: W.ivory, wood: W.gold, red: W.rose, blue: W.foliage, yellow: W.champagne,
  green: W.sage, purple: '#A98AA0', dots: [W.blush, W.champagne, W.sage, W.ivory],
};
export const SWATCHES = [W.ivory, W.white, W.blush, '#F7E1E6', W.rose, W.champagne, W.gold, '#E8D5B5', W.sage, '#C9D6C4', W.foliage, W.crystal, W.cloth, W.inkSoft, W.ink, W.piano];
/** Script face for names and wishes (Google Fonts, Vietnamese subset). */
export const SCRIPT = '"Dancing Script", "Playfair Display", cursive';

export const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 2 : 4; return t; };
export const satin = (color: THREE.ColorRepresentation, rough = .55) => new THREE.MeshStandardMaterial({ color, roughness: rough });
/** Clear glass without transmission (cheap): see-through, glossy. */
export const glass = (color: THREE.ColorRepresentation = W.crystal, opacity = .28) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
export const metal = (gold: boolean) => new THREE.MeshStandardMaterial({ color: gold ? '#D8B46A' : '#D9DDE2', metalness: .9, roughness: .25 });

/** Merges pieces into one geometry with per-piece vertex colours (one draw call; mesh needs vertexColors: true). */
export function merge(parts: [THREE.BufferGeometry, THREE.ColorRepresentation][]): THREE.BufferGeometry {
  const c = new THREE.Color();
  const geos = parts.map(([g0, col]) => {
    const g = g0.index ? g0.toNonIndexed() : g0; if (g !== g0) g0.dispose();
    g.deleteAttribute('uv'); c.set(col);
    const n = g.attributes.position!.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  });
  const out = mergeGeometries(geos); geos.forEach(g => g.dispose());
  if (!out) throw new Error('merge: incompatible geometries');
  return out;
}
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
/** geo moved to (x, y, z), rotated (rx, ry, rz), scaled (sx, sy, sz) — for merge(). */
export const placed = (g: THREE.BufferGeometry, x: number, y: number, z: number, r: [number, number, number] = [0, 0, 0], sc: [number, number, number] | number = 1) =>
  g.applyMatrix4(m4.compose(v.set(x, y, z), q.setFromEuler(e.set(...r)), typeof sc === 'number' ? s.setScalar(sc) : s.set(...sc)));
/** A low-poly rose bloom of radius r: a cupped bud plus an outer petal ring (geometries for merge()). */
export const roseBloom = (r: number, x: number, y: number, z: number, col: string): [THREE.BufferGeometry, string][] => [
  [placed(new THREE.IcosahedronGeometry(r * .62, 1), x, y + r * .15, z, [0, 0, 0], [1, .8, 1]), col],
  [placed(new THREE.TorusGeometry(r * .62, r * .32, 5, 9).rotateX(Math.PI / 2), x, y, z, [0, x * 7, 0], [1, .7, 1]), col],
];
