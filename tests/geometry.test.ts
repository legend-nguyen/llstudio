import { expect, it } from 'vitest';
import { hitTest, toLocal, type ShapeElement } from '@bs/shared';

const el = (o: Partial<ShapeElement>): ShapeElement => ({ id: 'e', type: 'shape', x: 100, y: 100, w: 200, h: 40, rot: 0, opacity: 1, anim: 'none', kind: 'rect', fill: '#000', radius: 0, stroke: '#000', strokeW: 0, ...o });

it('toLocal undoes rotation around the centre', () => {
  const [lx, ly] = toLocal(el({ rot: 90 }), 200, 20); // centre (200,120); 100px above it = local right end
  expect(lx).toBeCloseTo(0); expect(ly).toBeCloseTo(20);
  const [cx, cy] = toLocal(el({ rot: 37 }), 200, 120);
  expect(cx).toBeCloseTo(100); expect(cy).toBeCloseTo(20);
});

it('hitTest respects rotation, z-order, hidden and locked', () => {
  const flat = el({ id: 'flat' }), tall = el({ id: 'tall', rot: 90 });
  const data = { elements: [flat, tall] };
  expect(hitTest(data, 200, 40)?.el.id).toBe('tall');   // only inside the rotated box
  expect(hitTest(data, 110, 120)?.el.id).toBe('flat');  // only inside the flat box
  expect(hitTest(data, 200, 120)?.el.id).toBe('tall');  // both → topmost
  tall.hidden = true; expect(hitTest(data, 200, 40)).toBeNull();
  tall.hidden = false; tall.locked = true;
  expect(hitTest(data, 200, 120, true)?.el.id).toBe('flat');
  expect(hitTest(data, 200, 120, false)?.el.id).toBe('tall');
});
