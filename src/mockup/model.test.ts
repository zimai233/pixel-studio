import { describe, expect, it } from 'vitest';
import { Box3, Mesh } from 'three';
import { DEVICE_SPECS, displaySize } from './devices';
import { buildModel } from './model';
import { disposeModel } from './geometry';

describe.each(Object.values(DEVICE_SPECS))('$name mockup', (spec) => {
  it('fits the declared screenshot aspect inside the case', () => {
    const { width, height, radius } = displaySize(spec);
    expect(width / height).toBeCloseTo(spec.visiblePx.w / spec.visiblePx.h, 8);
    expect(width).toBeLessThan(spec.width);
    expect(height).toBeLessThan(spec.height);
    expect(radius).toBeGreaterThan(0);
    expect(radius * 2).toBeLessThan(width);
  });

  it('builds finite indexed meshes and a single replaceable screen', () => {
    const { body, screen } = buildModel(spec, '#aba398', '#202e42');
    let panels = 0;
    body.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const { attributes, index } = mesh.geometry;
      expect(attributes.position.array.every(Number.isFinite)).toBe(true);
      expect(attributes.normal.array.every(Number.isFinite)).toBe(true);
      if (attributes.color) expect(attributes.color.count).toBe(attributes.position.count);
      if (index) expect(index.array.every((i: number) => i < attributes.position.count)).toBe(true);
      if (mesh.material === screen) {
        panels++;
        const box = new Box3().setFromObject(mesh);
        expect(box.max.x - box.min.x).toBeCloseTo(displaySize(spec).width);
        expect(box.max.y - box.min.y).toBeCloseTo(displaySize(spec).height);
        expect(attributes.uv.array.every((n: number) => n >= 0 && n <= 1)).toBe(true);
      }
    });
    expect(panels).toBe(1);
    disposeModel(body);
  });
});
