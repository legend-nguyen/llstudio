// Nature palette, shared by every file of the theme (index.ts would be a circular import).
import * as THREE from 'three';
import type { Palette } from '../types';

export const NAT = { moss: '#3f6b3a', leaf: '#8fbf6a', river: '#5aa6c8', bark: '#6b4a2b', sand: '#d9c48f', berry: '#c8483a', ink: '#1f2a1c', sun: '#e8b84a', pine: '#2f4f2a' } as const;
/** Mapped onto the shared Palette slots that templates and the TOC read (wood = secondary text, dots = TOC bullets). */
export const P: Palette = {
  ink: NAT.ink, inkSoft: '#4a5a44', cream: '#f6f0dc', wood: NAT.bark, red: NAT.berry, blue: NAT.river, yellow: NAT.sun,
  green: NAT.leaf, purple: '#7a6aa8', dots: [NAT.moss, NAT.berry, NAT.river, NAT.bark],
};
export const SWATCHES = [NAT.moss, NAT.leaf, NAT.river, NAT.bark, NAT.sand, NAT.berry, NAT.ink, P.cream, NAT.sun, NAT.pine, '#e7d9b0', '#9cc7d9'];

export const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 2 : 4; return t; };
export const matte = (color: THREE.ColorRepresentation, rough = .85) => new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
