// Sea palette, shared by every file of the theme (index.ts would be a circular import).
import * as THREE from 'three';
import type { Palette } from '../types';

export const SEA = { sand: '#f3dcae', ocean: '#29b6d8', deep: '#0f6f8f', coral: '#ff7a59', sun: '#ffd23f', white: '#ffffff', ink: '#12384a' } as const;
/** Mapped onto the shared Palette slots that templates and the TOC read (wood = secondary text, dots = TOC bullets). */
export const P: Palette = {
  ink: SEA.ink, inkSoft: '#3d6577', cream: '#fff7e8', wood: SEA.deep, red: SEA.coral, blue: SEA.ocean, yellow: SEA.sun,
  green: '#2fb39a', purple: '#6f6bd8', dots: [SEA.coral, SEA.ocean, SEA.sun, SEA.deep],
};
export const SWATCHES = [SEA.coral, SEA.ocean, SEA.sun, SEA.deep, P.green, P.cream, SEA.white, SEA.sand, SEA.ink, '#ff9fb2', '#7fd8e8', '#ffb347'];

export const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 2 : 4; return t; };
export const paint = (color: THREE.ColorRepresentation, gloss = .45) => new THREE.MeshStandardMaterial({ color, roughness: gloss });
