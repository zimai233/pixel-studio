import * as T from 'three';
import { disc, metal, part, ring, shell, slab } from './geometry';
import type { DeviceSpec } from './devices';

export const BANDS = [
  ['午夜蓝', '#202e42'], ['云雾白', '#e4e0d5'], ['橘橙', '#f45a22'], ['松针绿', '#35554b'],
] as const;

// Sweep two halves of a rounded silicone strip around the wrist. At each hole
// the centre seam splits into two semicircles with a wall through the strap.
function sportBand() {
  const start = 0.59, end = 2 * Math.PI - start;
  const rows: [number, number][] = [];
  const advance = (to: number) => {
    const from = rows.length ? rows[rows.length - 1][0] : start;
    for (let t = from + 0.035; t < to - 0.004; t += 0.035) rows.push([t, 0]);
    rows.push([to, 0]);
  };
  rows.push([start, 0]);
  for (let i = -3; i <= 3; i++) {
    const center = Math.PI + i * 0.153;
    advance(center - 0.036);
    for (let j = 1; j < 24; j++) {
      const angle = Math.PI * j / 24;
      rows.push([center - Math.cos(angle) * 0.036, Math.sin(angle) * 0.081]);
    }
    rows.push([center + 0.036, 0]);
  }
  advance(end);

  const positions: number[] = [], indices: number[] = [];
  const stride = 16;
  const walls: number[] = [];
  const colors: number[] = [];
  const tint = (level: number) => colors.push(level, level, level);
  for (const side of [-1, 1]) {
    const base = positions.length / 3;
    rows.forEach(([t, hole], i) => {
      const flare = Math.exp(-Math.min(t - start, end - t) * 5);
      const half = 0.675 + 0.24 * flare;
      const push = (x: number, offset: number) => {
        const y = (2.24 + offset) * Math.sin(t);
        const z = -1.395 + (1.54 + offset) * Math.cos(t);
        positions.push(side * x, y, z);
        // Occlusion from the case, the inner loop and the strap keeper.
        const inner = T.MathUtils.smoothstep(-offset, -0.065, 0.064);
        const latch = Math.exp(-Math.abs(t - Math.PI - 0.23) * 20);
        const shade = (1 - 0.82 * flare) * (1 - 0.52 * inner) * (1 - 0.77 * latch);
        tint(shade);
      };
      for (const face of [1, -1]) {
        push(hole, face * 0.089);
        for (let j = 0; j <= 6; j++) {
          const angle = j * Math.PI / 12;
          push(half - 0.062 + 0.062 * Math.sin(angle), face * (0.02 + 0.062 * Math.cos(angle)));
        }
      }
      if (!i) return;
      const k = base + stride * i;
      const quad = (a: number, b: number) => {
        const p = k + a, q = k + b;
        indices.push(p - stride, q - stride, p, p, q - stride, q);
      };
      for (let j = 0; j < 7; j++) {
        quad(j, j + 1);
        quad(j + 9, j + 8);
      }
      quad(7, 15);
      if (hole || rows[i - 1][1]) {
        // Separate vertices keep the hole rims sharp.
        const p = rows.length * stride * 2 + walls.length / 3;
        for (const j of [k - stride, k, k + 8, k - stride + 8]) {
          walls.push(...positions.slice(j * 3, j * 3 + 3));
        }
        indices.push(p, p + 1, p + 2, p, p + 2, p + 3);
      }
    });
  }
  for (let i = 0; i < walls.length; i += 3) tint(0.36);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions.concat(walls), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function watch(body: T.Group, spec: DeviceSpec, frame: T.Material, dark: T.Material, bandColor: string) {
  const rubber = metal(bandColor, 0.69, 0);
  rubber.side = T.DoubleSide;
  const strap = rubber.clone();
  strap.vertexColors = true;
  part(body, sportBand(), strap);

  const { width: w, height: h, cornerRadius: r } = spec;
  part(body, shell(w, h, r, [
    [0.29, -0.297], [0.21, -0.29], [0.145, -0.275], [0.088, -0.247],
    [0.045, -0.207], [0.017, -0.16], [0.004, -0.105], [0, -0.045],
    [0.002, 0.015], [0.01, 0.065], [0.022, 0.109], [0.03, 0.12], [0.046, 0.122],
  ], 36), frame);

  const crystal = metal(0x050609, 0.115, 0.26);
  part(body, shell(w, h, r, [
    [0.035, 0.121], [0.027, 0.124], [0.03, 0.15], [0.037, 0.178],
    [0.052, 0.215], [0.076, 0.249], [0.105, 0.274], [0.135, 0.289],
    [0.16, 0.295], [0.2, 0.297],
  ], 36), crystal);

  const crown = new T.Group();
  crown.position.set(w / 2 - 0.027, 0.568, -0.055);
  crown.rotation.y = Math.PI / 2;
  body.add(crown);
  disc(crown, dark, 0.229, 0.068, 0, 0, 0.017);
  disc(crown, frame, 0.212, 0.119, 0, 0, 0.101);
  ring(crown, frame, 0.193, 0.019, 0, 0, 0.149);
  disc(crown, metal(0x28282b, 0.2), 0.172, 0.012, 0, 0, 0.163);
  ring(crown, metal(0xed4627, 0.26, 0.3), 0.152, 0.009, 0, 0, 0.17);
  const teeth = new T.InstancedMesh(new T.CylinderGeometry(0.009, 0.009, 0.09, 8)
    .rotateX(Math.PI / 2), frame, 52);
  for (let i = 0; i < teeth.count; i++) {
    const a = i * 2 * Math.PI / teeth.count;
    teeth.setMatrixAt(i, new T.Matrix4().makeTranslation(0.211 * Math.cos(a), 0.211 * Math.sin(a), 0.101));
  }
  crown.add(teeth);
  for (const side of [-1, 1]) {
    const key = new T.Group();
    key.position.x = side * w / 2;
    key.rotation.y = side * Math.PI / 2;
    body.add(key);
    if (side === 1) {
      part(key, slab(0.159, 0.7, 0.079, 0.025, 0.01), dark, 0, -0.49, -0.006);
      part(key, slab(0.136, 0.67, 0.067, 0.052, 0.019), frame, 0, -0.49, -0.004);
      disc(key, dark, 0.032, 0.016, 0, 0.048, 0);
    } else {
      for (const y of [-0.37, 0.37]) part(key, slab(0.074, 0.59, 0.036, 0.006, 0.002), dark, 0, y, -0.002);
    }
  }

  const rear = new T.Group();
  rear.rotation.y = Math.PI;
  rear.position.z = -0.295;
  body.add(rear);
  const ceramic = metal(0x17181d, 0.18, 0.36);
  disc(rear, ceramic, 0.86, 0.051, 0, 0, 0.018);
  ring(rear, frame, 0.847, 0.012, 0, 0, 0.037);
  ring(rear, dark, 0.617, 0.027, 0, 0, 0.048);
  disc(rear, crystal, 0.61, 0.084, 0, 0, 0.038);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, x = 0.39 * Math.cos(a), y = 0.39 * Math.sin(a);
    ring(rear, ceramic, 0.106, 0.014, x, y, 0.084);
    disc(rear, metal(i % 2 ? 0x213b3d : 0x1c243b, 0.12), 0.091, 0.012, x, y, 0.085);
  }
  for (const y of [-1, 1]) part(rear, slab(0.5, 0.078, 0.039, 0.012, 0.005), ceramic, 0, y);

  const clasp = new T.Group();
  clasp.position.z = -3.017;
  clasp.rotation.y = Math.PI;
  body.add(clasp);
  disc(clasp, frame, 0.154, 0.055, 0, 0, 0.011);
  ring(clasp, frame, 0.141, 0.012, 0, 0, 0.036);
  part(clasp, slab(1.42, 0.193, 0.092, 0.283, 0.065), rubber, 0, -0.515, -0.13)
    .rotation.x = -0.16;
}
