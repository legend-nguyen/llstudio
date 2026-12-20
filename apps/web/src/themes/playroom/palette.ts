// Playroom palette, shared by every file of the theme (index.ts would be a circular import).
import * as THREE from 'three';
import type { Palette } from '../types';

export const P: Palette = {
  wood: '#6E3F18', blue: '#2B7CDC', red: '#E2452C', yellow: '#F6BD22', cream: '#FFF5E0', green: '#3aa65a', purple: '#7b4bc4',
  ink: '#2a1606', inkSoft: '#5b3a22', dots: ['#E2452C', '#2B7CDC', '#F6BD22', '#3aa65a'],
};
export const SWATCHES = [P.red, P.blue, P.yellow, P.green, P.purple, P.cream, '#ffffff', P.wood, P.ink, '#ff8fb1', '#29b6a8', '#ff9a3c'];

export const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 2 : 4; return t; };
export const paint = (color: THREE.ColorRepresentation, gloss = .45) => new THREE.MeshStandardMaterial({ color, roughness: gloss });

