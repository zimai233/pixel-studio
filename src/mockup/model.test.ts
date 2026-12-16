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

it('folds continuously and puts the round cover camera in the upper right', () => {
  const model = buildModel(DEVICE_SPECS['iphone-duo'], '#efede8', '#202e42');
  expect(model.cover).toBeDefined();
  expect(model.cover).not.toBe(model.screen);
  const camera = model.body.getObjectByName('cover-camera')!;
  for (const degrees of [180, 135, 90, 45, 0]) {
    model.fold!(degrees);
    model.body.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(model.body, true);
    expect(bounds.max.x - bounds.min.x).toBeGreaterThan(2.4);
    expect(bounds.max.y - bounds.min.y).toBeCloseTo(3.55, 1);
  }
  const hole = new Box3().setFromObject(camera, true);
  expect(hole.min.x).toBeGreaterThan(0.8);
  expect(hole.min.y).toBeGreaterThan(1.4);
  expect(hole.min.z).toBeGreaterThan(0.16);
  expect(hole.max.x - hole.min.x).toBeCloseTo(hole.max.y - hole.min.y, 4);
  disposeModel(model.body);
});
