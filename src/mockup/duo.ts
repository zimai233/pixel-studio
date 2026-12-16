import * as T from 'three';
import { DEVICE_SPECS, DUO_CAMERA, DUO_COVER, displaySize } from './devices';
import { disc, metal, part, ring, slab } from './geometry';

const spec = DEVICE_SPECS['iphone-duo'];
const half = spec.width / 2;
const gap = 0.0135; // Half of the 0.9 mm clearance between the folded halves.

// Rounded on the outside only. The two inboard edges meet the hinge.
function leaf(width: number, height: number, radius: number, depth: number, side: number) {
  const geo = slab(width, height, radius, depth, 0.012);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * side;
    if (x >= 0) continue;
    const y = pos.getY(i);
    const scale = 0.048 / radius;
    pos.setX(i, side * (-width / 2 + scale * (x + width / 2)));
    pos.setY(i, Math.sign(y) * (height / 2 - scale * (height / 2 - Math.abs(y))));
  }
  return geo;
}

// Keep a single UV space across the two rigid leaves and a narrow flexible spine.
function foldingDisplay() {
  const { width, height, radius } = displaySize(spec);
  const xs = [0, 0.008, 0.016, 0.024, 0.032, 0.04, 0.054, 0.078, 0.12, 0.22];
  for (let i = 0; i <= 28; i++) xs.push(width / 2 - radius + radius * Math.sin(i * Math.PI / 56));
  xs.unshift(...xs.slice(1).reverse().map(x => -x));
  const uv: number[] = [], indices: number[] = [], positions: number[] = [];
  xs.forEach((x, i) => {
    const dx = Math.max(0, Math.abs(x) - width / 2 + radius);
    const y = height / 2 - radius + Math.sqrt(Math.max(0, radius ** 2 - dx ** 2));
    positions.push(x, -y, 0, x, y, 0);
    uv.push(x / width + 0.5, 0.5 - y / height, x / width + 0.5, 0.5 + y / height);
    const k = i * 2;
    if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
  });
  const geo = new T.BufferGeometry();
  const pos = new T.Float32BufferAttribute(positions, 3);
  const colors = new T.BufferAttribute(new Float32Array(positions.length), 3);
  geo.setAttribute('position', pos);
  geo.setAttribute('color', colors);
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const bend = (angle: number) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    xs.forEach((x, i) => {
      const t = Math.min(1, Math.abs(x) / 0.04);
      const offset = Math.sign(x) * (gap - 0.003) * Math.sin(t * Math.PI / 2);
      const z = (t < 1 ? 0.02 * (1 + t * t) : Math.abs(x)) * s - (gap - 0.003) * c;
      const shade = 1 - s * (0.09 + Math.sign(x) * 0.075 + 0.31 * Math.exp(-Math.abs(x) * 24));
      for (const j of [2 * i, 2 * i + 1]) {
        pos.setX(j, x * c + offset * s);
        pos.setZ(j, z);
        colors.setXYZ(j, shade, shade, shade);
      }
    });
    pos.needsUpdate = colors.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };
  return { geo, bend };
}

export function buildDuo(frame: T.MeshStandardMaterial, dark: T.Material,
  mark: (back: T.Group, color: T.Color, size: number) => void) {
  const body = new T.Group();
  const leaves = new T.Group();
  body.add(leaves);
  const left = new T.Group(), right = new T.Group();
  leaves.add(left, right);
  const { height: h, depth: d, cornerRadius: r } = spec;
  const rear = -gap - d;
  const glass = metal(0x07080a, 0.15, 0.48);
  const ceramic = metal(frame.color, 0.37, 0.2);
  const hinge = metal(frame.color, 0.4);
  frame.roughness = 0.18;
  const spine = part(leaves, slab(2 * (d + gap), h - 0.038, 0.05, 0.108, 0.04), hinge);
  part(leaves, new T.BoxGeometry(0.085, h - 0.034, 0.021), dark, 0, 0, -0.04);
  for (const side of [-1, 1]) {
    const group = side < 0 ? left : right;
    const x = side * (half + 0.014) / 2;
    part(group, leaf(half - 0.014, h, r, d - 0.014, side), frame, x, 0, -gap - d / 2);
    part(group, leaf(half - 0.047, h - 0.034, r - 0.017, 0.018, side), glass, x, 0, -gap - 0.009);
    part(group, leaf(half - 0.049, h - 0.044, r - 0.022, 0.016, side),
      side < 0 ? glass : ceramic, x, 0, rear + 0.008);
    for (const y of [-1.227, 1.227]) {
      part(group, new T.BoxGeometry(0.018, 0.025, d - 0.029), hinge, side * (half - 0.008), y, -gap - d / 2);
    }
    for (const end of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        disc(group, dark, 0.016, 0.004, side * (0.44 + i * 0.064), end * h / 2, -gap - d / 2)
          .rotation.x = Math.PI / 2;
      }
    }
  }
  for (const y of [0.59, -0.91]) {
    part(right, slab(0.069, 0.413, 0.034, 0.032, 0.013), frame, half, y, -gap - d / 2)
      .rotation.y = Math.PI / 2;
  }
  for (const x of [1.28, 1.63]) {
    part(right, slab(0.294, 0.068, 0.033, 0.032, 0.012), frame, x, h / 2, -gap - d / 2)
      .rotation.x = Math.PI / 2;
  }
  part(right, slab(0.29, 0.082, 0.041, 0.005, 0.002), dark, half / 2, -h / 2, -gap - d / 2)
    .rotation.x = Math.PI / 2;

  const back = new T.Group();
  right.add(back);
  back.rotation.y = Math.PI;
  back.position.set(half / 2, 0, rear);
  mark(back, frame.color, 0.443);
  part(back, slab(2.09, 0.716, 0.339, 0.075, 0.037), ceramic, -0.008, 1.222, 0.036);
  for (const x of [-0.708, -0.092]) {
    disc(back, frame, 0.286, 0.096, x, 1.222, 0.119);
    ring(back, frame, 0.269, 0.017, x, 1.222, 0.165);
    disc(back, glass, 0.257, 0.018, x, 1.222, 0.17);
    ring(back, dark, 0.173, 0.014, x, 1.222, 0.18);
    disc(back, dark, 0.126, 0.012, x, 1.222, 0.18);
    ring(back, metal(0x26395b), 0.105, 0.006, x, 1.222, 0.19);
    disc(back, metal(0x3e5478), 0.034, 0.009, x - 0.031, 1.255, 0.19);
  }
  disc(back, dark, 0.023, 0.009, 0.706, 1.342, 0.074);
  disc(back, metal(0xfff3d5, 0.44, 0.05), 0.093, 0.012, 0.706, 1.13, 0.074);

  const cover = new T.MeshBasicMaterial({ toneMapped: false });
  const outer = displaySize(DUO_COVER);
  part(left, slab(outer.width, outer.height, outer.radius, 0.002, 0.0004), cover,
    -half / 2, 0, rear - 0.001).rotation.y = Math.PI;
  const cx = -half / 2 - (DUO_CAMERA.x - 0.5) * outer.width;
  const cy = (0.5 - DUO_CAMERA.y) * outer.height;
  const pupil = DUO_CAMERA.radius * outer.width;
  disc(left, dark, pupil, 0.004, cx, cy, rear - 0.005).name = 'cover-camera';
  disc(left, metal(0x192641), pupil * 0.55, 0.003, cx, cy, rear - 0.008);
  disc(left, dark, pupil * 0.33, 0.002, cx, cy, rear - 0.01);

  const { geo, bend } = foldingDisplay();
  const screen = new T.MeshBasicMaterial({ toneMapped: false, vertexColors: true });
  part(leaves, geo, screen);
  const reflection = new T.Group();
  leaves.add(reflection);
  const sheen = new T.MeshStandardMaterial({ color: 0x06070c, roughness: 0.27,
    transparent: true, blending: T.AdditiveBlending, opacity: 0.16, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  part(reflection, geo, sheen);
  const outerSheen = part(left, slab(outer.width, outer.height, outer.radius, 0.001, 0.0003),
    sheen, -half / 2, 0, rear - 0.003);
  outerSheen.rotation.y = Math.PI;

  function fold(degrees: number) {
    const angle = (180 - T.MathUtils.clamp(degrees, 0, 180)) * Math.PI / 360;
    const s = Math.sin(angle);
    left.rotation.y = angle;
    right.rotation.y = -angle;
    bend(angle);
    spine.position.z = -0.109 + s * 0.048;
    spine.scale.x = 0.32 + s * 0.68;
    spine.scale.z = 1 + s * 0.06;
    leaves.position.z = -half * s / 2;
    // Rotate the whole assembly toward the cover as the leaves meet.
    body.rotation.y = angle * T.MathUtils.smoothstep(angle, 0.46, Math.PI / 2);
    outerSheen.visible = reflection.visible;
  }
  fold(180);
  return { body, screen, cover, reflection, fold };
}
