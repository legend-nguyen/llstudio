// What the render loop is told each frame: when toys need a new picture, and how page repaints are spread over frames.
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { Book } from '../apps/web/src/core/book';
import { newPage } from '../apps/web/src/core/templates';
import { ToyManager } from '../apps/web/src/core/toys';
import type { Theme } from '../apps/web/src/themes/types';
import { getTheme } from '../apps/web/src/themes';
import { stubCtx } from './stubCtx';

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx(), toDataURL: () => '' }) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

it('toys: shadowless ticks and a cleared ring still ask for a frame, moving casters win', () => {
  const toy = (ud: object) => ({ label: '', icon: '', props: {}, fields: [], build: () => { const g = new THREE.Group(); Object.assign(g.userData, ud); return g; } });
  const theme = { toys: { still: toy({}), glow: toy({ tick() {}, tickNoShadow: true }), move: toy({ tick() {} }) } } as unknown as Theme;
  const m = new ToyManager(new THREE.Scene()), at = (...types: string[]) => { m.build(types.map((type, i) => ({ id: 't' + i, type, x: 0, y: 0, z: 0, ry: 0, s: 1, props: {} })), theme); m.update(.016, false); };
  at('still'); expect(m.update(.016, false)).toBe(null);
  m.showRing('t0'); m.update(.016, false); m.showRing(null);
  expect(m.update(.016, false)).not.toBe(null); expect(m.update(.016, false)).toBe(null);
  at('glow'); expect(m.update(.016, false)).toBe('draw');
  at('glow', 'move'); expect(m.update(.016, false)).toBe('anim');
});

it('book: hidden pages repaint one per frame, far pages stay small, a turn only grows far pages about to show, a resized page is painted at once', () => {
  const th = getTheme('playroom'), doc = th.defaultDoc(th); doc.pages = Array.from({ length: 10 }, () => newPage(th, 'blank'));
  const b = new Book(new THREE.Scene(), { capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, () => '');
  let painted: string[] = []; b.onPaint = id => painted.push(id);
  const frame = () => { painted = []; b.tick(.016, false); return painted; }, k = (i: number) => b.surfaces.get(doc.pages[i]!.id)!.k;
  b.build(doc, th); expect(painted).toHaveLength(11); // cover + pages: nothing is blank on the first frame
  expect([k(0), k(2), k(3), k(9)]).toEqual([1, 1, .5, .5]); expect(b.surfaces.get(doc.pages[9]!.id)!.cv).toMatchObject({ width: 512, height: 320 });
  b.spread = 2; b.turns.forEach((t, i) => { t.theta = i < 2 ? Math.PI : 0; });
  for (const i of [1, 2, 3, 4, 5, 6]) expect(frame()).toEqual([doc.pages[i]!.id]); expect(frame()).toEqual([]);
  expect([k(1), k(2), k(3), k(6), k(7)]).toEqual([2, 2, 1, 1, .5]);

  b.markAll(); expect(frame()).toHaveLength(3); // the open spread + one hidden page
  let n = 1; while (b.dirty.size) { expect(frame()).toHaveLength(1); n++; } expect(n).toBe(9);

  b.goTo(3); expect(b.isTurning()).toBe(true);
  for (const i of [7, 8]) expect(frame()).toEqual([doc.pages[i]!.id]); expect(frame()).toEqual([]); expect([k(3), k(7), k(9)]).toEqual([1, 1, .5]);
  b.turns.forEach((t, i) => { t.tw = null; t.theta = i < 3 ? Math.PI : 0; });
  for (let i = 0; i < 4; i++) expect(frame()).toHaveLength(1); // two pages back to 1×, two up to 2×
  expect([k(1), k(2), k(3), k(4)]).toEqual([1, 1, 2, 2]); expect(b.dirty.size).toBe(0);
});
