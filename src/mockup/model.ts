import * as T from 'three';
import { displaySize, type DeviceSpec } from './devices';
import { disc, metal, part, ring, slab } from './geometry';
import { buildDuo } from './duo';
import { watch } from './watch';

function polishedMark(back: T.Group, base: T.Color, size: number) {
  const finish = metal(base.clone().multiplyScalar(0.44), 0.16, 0.96);
  const fruit = new T.Shape();
  fruit.moveTo(0, 0.276);
  fruit.bezierCurveTo(-0.13, 0.32, -0.235, 0.37, -0.363, 0.231);
  fruit.bezierCurveTo(-0.546, 0.028, -0.346, -0.427, -0.194, -0.484);
  fruit.bezierCurveTo(-0.127, -0.512, -0.076, -0.448, 0, -0.448);
  fruit.bezierCurveTo(0.081, -0.448, 0.125, -0.509, 0.203, -0.478);
  fruit.bezierCurveTo(0.278, -0.453, 0.36, -0.329, 0.411, -0.193);
  fruit.bezierCurveTo(0.235, -0.125, 0.201, 0.089, 0.38, 0.222);
  fruit.bezierCurveTo(0.293, 0.335, 0.185, 0.358, 0.041, 0.288);
  fruit.closePath();
  const leaf = new T.Shape();
  leaf.moveTo(-0.012, 0.326);
  leaf.bezierCurveTo(-0.015, 0.449, 0.079, 0.54, 0.188, 0.555);
  leaf.bezierCurveTo(0.189, 0.44, 0.109, 0.335, -0.012, 0.326);
  part(back, new T.ShapeGeometry([fruit, leaf], 24), finish, 0, 0, 0.001).scale.setScalar(size);
}

function cameraModule(back: T.Group, spec: DeviceSpec, frame: T.Material, coating: T.Material, dark: T.Material) {
  const pad = spec.id === 'ipad-pro';
  const iphone = spec.id === 'iphone-16-pro';
  const glass = metal(0x090b14, 0.09, 0.45);
  const optical = metal(0x20325c, 0.13, 0.6);
  const lamp = metal(0xffecc6, 0.36, 0.1);

  function lens(x: number, y: number, z: number, r: number) {
    const unit = new T.Group();
    unit.position.set(x, y, z);
    unit.scale.setScalar(r);
    back.add(unit);
    disc(unit, dark, 1.03, 0.08, 0, 0, 0.02);
    disc(unit, frame, 1, 0.32, 0, 0, 0.183);
    ring(unit, frame, 0.953, 0.043, 0, 0, 0.335);
    disc(unit, dark, 0.92, 0.042, 0, 0, 0.341);
    disc(unit, glass, 0.84, 0.025, 0, 0, 0.359);
    ring(unit, dark, 0.556, 0.035, 0, 0, 0.368);
    ring(unit, optical, 0.39, 0.021, 0, 0, 0.373);
    disc(unit, dark, 0.324, 0.01, 0, 0, 0.375);
    const glint = disc(unit, optical, 0.168, 0.01, -0.1, 0.12, 0.384);
    glint.scale.y = 0.63;
    glint.rotation.z = 0.58;
    disc(unit, metal(0x63729b, 0.14), 0.048, 0.009, 0.16, -0.19, 0.384);
    ring(unit, frame, 0.865, 0.009, 0, 0, 0.366);
  }

  if (iphone || pad) {
    const size = pad ? 0.49 : 1.095;
    const x = -spec.width / 2 + size / 2 + (pad ? 0.12 : 0.127);
    const y = spec.height / 2 - size / 2 - (pad ? 0.12 : 0.127);
    const z = pad ? 0.032 : 0.058;
    part(back, slab(size, size, size * 0.235, z + 0.005, z / 2), coating, x, y, z / 2 - 0.0025);
    if (iphone) {
      lens(x - 0.246, y + 0.246, z, 0.219);
      lens(x - 0.246, y - 0.246, z, 0.219);
      lens(x + 0.225, y, z, 0.219);
      disc(back, lamp, 0.092, 0.01, x + 0.225, y + 0.354, z);
      ring(back, frame, 0.094, 0.006, x + 0.225, y + 0.354, z + 0.005);
      disc(back, dark, 0.1, 0.01, x + 0.225, y - 0.354, z);
      disc(back, glass, 0.055, 0.01, x + 0.225, y - 0.354, z + 0.002);
      disc(back, dark, 0.021, 0.012, x + 0.405, y - 0.27, z);
    } else {
      lens(x - 0.089, y + 0.089, z, 0.116);
      disc(back, lamp, 0.051, 0.007, x + 0.105, y + 0.103, z);
      disc(back, glass, 0.068, 0.007, x - 0.089, y - 0.11, z);
      disc(back, dark, 0.012, 0.007, x + 0.105, y - 0.11, z);
      for (const dx of [-0.09, 0, 0.09]) disc(back, frame, 0.029, 0.004, dx, -spec.height / 2 + 0.19, 0);
    }
  } else {
    for (let i = 0; i < 3; i++) lens(-0.703, 1.925 - i * 0.455, 0, 0.187);
    disc(back, lamp, 0.055, 0.01, -0.315, 1.698, 0);
  }
}

function handset(body: T.Group, s: DeviceSpec, frame: T.MeshStandardMaterial, dark: T.Material) {
  const pad = s.id === 'ipad-pro', iphone = s.id === 'iphone-16-pro';
  const { width: w, height: h, cornerRadius: r, depth: d } = s;
  const z = d / 2;
  const edge = pad ? 0.007 : 0.021;
  const finish = metal(frame.color, pad ? 0.39 : 0.48, pad ? 0.72 : 0.18);
  const seal = metal(frame.color.clone().multiplyScalar(0.32), 0.51, 0.15);
  const crystal = metal(0x050507, 0.135, 0.55);

  const chassis = slab(w, h, r, d - edge, edge);
  const shade = [];
  const points = chassis.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const tone = 0.7 + 0.28 * Math.sin(points.getY(i) / h * Math.PI + points.getX(i) * 0.65);
    shade.push(tone, tone, tone);
  }
  chassis.setAttribute('color', new T.Float32BufferAttribute(shade, 3));
  const satin = frame.clone();
  satin.vertexColors = true;
  part(body, chassis, satin);
  const inset = pad ? 0.009 : 0.019;
  part(body, slab(w - inset * 2, h - inset * 2, r - inset, edge, edge / 2),
    crystal, 0, 0, z - edge * 0.5);
  const back = new T.Group();
  back.rotation.y = Math.PI;
  back.position.z = -z;
  body.add(back);
  part(back, slab(w - inset * 2, h - inset * 2, r - inset, edge, edge / 2),
    finish, 0, 0, -edge / 2);
  if (iphone || pad) polishedMark(back, frame.color, pad ? 0.48 : 0.433);
  cameraModule(back, s, frame, finish, dark);

  const key = (side: number, y: number, length: number, flush = false) => {
    const keyWidth = pad ? 0.039 : 0.077;
    const rise = pad ? 0.011 : 0.022;
    const base = new T.Group();
    base.position.set(side * w / 2, y, 0);
    base.rotation.y = side * Math.PI / 2;
    body.add(base);
    part(base, slab(keyWidth + 0.012, length + 0.014, keyWidth / 2, 0.008, 0.003), dark);
    part(base, slab(keyWidth, length, keyWidth * 0.49, rise, rise * 0.36),
      flush ? seal : frame, 0, 0, flush ? 0.006 - rise / 2 : rise / 2);
  };
  if (iphone) {
    key(1, 0.61, 0.475);
    key(1, -1.207, 0.446, true);
    key(-1, 1.348, 0.18);
    key(-1, 0.907, 0.34);
    key(-1, 0.465, 0.34);
  } else if (pad) {
    key(1, 1.833, 0.171);
    key(1, 1.601, 0.171);
    part(body, slab(0.277, 0.039, 0.019, 0.019, 0.006), frame, 1.121, h / 2, 0)
      .rotation.x = -Math.PI / 2;
  } else {
    key(1, 0.82, 0.68);
    key(1, 0.135, 0.33);
  }

  if (!pad) {
    for (const side of [-1, 1]) {
      for (const y of [-1.73, 1.73]) {
        part(body, slab(0.026, 0.028, 0.004, d - edge * 1.75, 0.012), seal, side * (w / 2 - 0.012), y);
      }
    }
  }
  for (const bottom of pad ? [true, false] : [true]) {
    const ports = new T.Group();
    ports.position.y = (bottom ? -1 : 1) * h / 2;
    ports.rotation.x = (bottom ? 1 : -1) * Math.PI / 2;
    body.add(ports);
    if (bottom) {
      const usb = new T.Group();
      usb.scale.setScalar(pad ? 0.49 : 1);
      ports.add(usb);
      part(usb, slab(0.312, 0.108, 0.052, 0.006, 0.002), seal);
      part(usb, slab(0.279, 0.082, 0.041, 0.009, 0.003), dark, 0, 0, 0.002);
      part(usb, slab(0.192, 0.019, 0.009, 0.004, 0.001), frame, 0, 0, 0.007);
      if (iphone) for (const x of [-0.238, 0.238]) {
        disc(usb, seal, 0.023, 0.005, x, 0, 0);
        disc(usb, dark, 0.011, 0.006, x, 0, 0);
      }
    }
    for (const side of [-1, 1]) {
      const count = pad ? 11 : iphone && side === -1 ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const x = side * (pad ? 0.697 + i * 0.049 : 0.35 + i * 0.072);
        disc(ports, dark, pad ? 0.011 : 0.021, 0.004, x, 0, 0);
      }
    }
  }

  const top = displaySize(s).height / 2;
  if (!pad) part(body, slab(0.367, 0.013, 0.006, 0.003, 0.001), dark, 0, h / 2 - 0.033, z);
  if (iphone) part(body, slab(0.576, 0.161, 0.08, 0.002, 0.001), dark, 0, top - 0.137, z + 0.004);
  const x = iphone ? 0.191 : pad ? w / 2 - s.bezel / 2 : 0;
  const y = pad ? 0 : top - (iphone ? 0.137 : 0.107);
  disc(body, dark, pad ? 0.029 : 0.049, 0.003, x, y, z + 0.005);
  disc(body, metal(0x12203c, 0.2, 0.72), pad ? 0.017 : 0.028, 0.002, x, y, z + 0.007);
  disc(body, dark, pad ? 0.009 : 0.015, 0.002, x, y, z + 0.008);
}

export function buildModel(spec: DeviceSpec, frameColor: string, bandColor: string) {
  const body = new T.Group();
  const isWatch = spec.id === 'apple-watch';
  const frame = metal(frameColor, isWatch ? 0.22 : 0.31);
  const dark = new T.MeshBasicMaterial({ color: 0x030305 });
  if (spec.id === 'iphone-duo') {
    return buildDuo(frame, dark, polishedMark);
  }
  if (isWatch) {
    watch(body, spec, frame, dark, bandColor);
    body.position.z = 0.83;
  } else handset(body, spec, frame, dark);

  const { width, height, radius } = displaySize(spec);
  const screen = new T.MeshBasicMaterial({ toneMapped: false });
  const panel = slab(width, height, radius, 0.001, 0.0003);
  part(body, panel, screen, 0, 0, spec.depth / 2 + 0.001);
  const reflection = part(body, panel, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec3 eye;
      varying vec2 coord;
      void main() {
        coord = uv;
        eye = cameraPosition - (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 eye;
      varying vec2 coord;
      void main() {
        vec3 view = normalize(eye);
        float incidence = 1.0 - max(view.z, 0.);
        float stripe = coord.y - 0.55 * coord.x + view.x * 0.72 - view.y * 0.35;
        float key = smoothstep(0.63, 0.68, stripe) * (1. - smoothstep(0.65, 1.18, stripe));
        float amount = 0.048 * key + 0.14 * incidence * incidence;
        gl_FragColor = vec4(0.89, 0.94, 1., amount);
      }
    `,
  }), 0, 0, spec.depth / 2 + 0.002);
  return { body, screen, reflection, cover: undefined, fold: undefined };
}
