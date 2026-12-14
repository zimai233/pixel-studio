import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  Check,
  Download,
  Grid3x3,
  Lock,
  Maximize2,
  RotateCcw,
  Smartphone,
  Unlock,
  Upload,
} from 'lucide-react';

type DeviceId = 'iphone-16-pro' | 'android-flagship';

interface DeviceSpec {
  id: DeviceId;
  name: string;
  tag: string;
  width: number;
  height: number;
  depth: number;
  cornerRadius: number;
  bezel: number;
  screenCornerRadius: number;
}

const DEVICE_SPECS: Record<DeviceId, DeviceSpec> = {
  'iphone-16-pro': {
    id: 'iphone-16-pro',
    name: 'iPhone 16 Pro',
    tag: 'Apple',
    width: 2.15,
    height: 4.5,
    depth: 0.24,
    cornerRadius: 0.34,
    bezel: 0.052,
    screenCornerRadius: 0.29,
  },
  'android-flagship': {
    id: 'android-flagship',
    name: 'Android 旗舰',
    tag: 'Android',
    width: 2.2,
    height: 4.62,
    depth: 0.23,
    cornerRadius: 0.14,
    bezel: 0.05,
    screenCornerRadius: 0.1,
  },
};

const FRAME_COLORS = [
  { id: 'titanium', label: '原色钛', hex: '#aba398' },
  { id: 'space-black', label: '深空黑', hex: '#282726' },
  { id: 'silver', label: '星光银', hex: '#e6e2dc' },
  { id: 'desert', label: '沙漠金', hex: '#cbb092' },
];

const BG_OPTIONS = [
  { id: 'paper', label: '暖纸色', hex: '#f3f0ec' },
  { id: 'transparent', label: '透明', hex: 'transparent' },
  { id: 'white', label: '纯白', hex: '#ffffff' },
  { id: 'dark', label: '深墨', hex: '#181614' },
];

const UI_POSES: Array<{ id: string; label: string; pos: [number, number, number] }> = [
  { id: 'front', label: '正视', pos: [0, 0, 9.2] },
  { id: 'tilt-right', label: '微倾', pos: [2.6, 0.7, 8.6] },
  { id: 'tilt-left', label: '左倾', pos: [-2.6, 0.7, 8.6] },
  { id: 'top-angle', label: '俯视', pos: [1.6, 2.8, 8.2] },
  { id: 'low-angle', label: '仰视', pos: [-1.8, -1.6, 8.4] },
];

let cachedBrushedMaps: { roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null = null;

/**
 * Generates subtle procedural brushed-metal roughness & bump textures once.
 */
function getBrushedMetalMaps(): { roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  if (cachedBrushedMaps) return cachedBrushedMaps;

  const size = 256;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Base mid-high gray (roughness multiplier ~0.78-0.95 of material.roughness)
  rCtx.fillStyle = 'rgb(212, 212, 212)';
  rCtx.fillRect(0, 0, size, size);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random brushed hairlines
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 1400; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 18 + rand() * 80;
    const vR = Math.floor(175 + rand() * 70);
    const vB = Math.floor(108 + rand() * 40);
    const alpha = 0.08 + rand() * 0.14;

    rCtx.strokeStyle = `rgba(${vR},${vR},${vR},${alpha})`;
    rCtx.lineWidth = 0.6 + rand() * 0.8;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + len, y);
    rCtx.stroke();

    bCtx.strokeStyle = `rgba(${vB},${vB},${vB},${alpha})`;
    bCtx.lineWidth = 0.6 + rand() * 0.8;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + len, y);
    bCtx.stroke();
  }

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1.5, 1.5);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 1.5);

  cachedBrushedMaps = { roughnessMap, bumpMap };
  return cachedBrushedMaps;
}

/**
 * High-resolution continuous-curvature squircle (48 segments per corner)
 */
function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw * 0.92, hh * 0.92);
  const steps = 48;
  const power = 2.5;

  const addCorner = (
    cx: number,
    cy: number,
    startAngle: number,
    endAngle: number
  ) => {
    for (let i = 0; i <= steps; i++) {
      const t = startAngle + ((endAngle - startAngle) * i) / steps;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      const px = cx + rad * Math.sign(cos) * Math.pow(Math.abs(cos), 2 / power);
      const py = cy + rad * Math.sign(sin) * Math.pow(Math.abs(sin), 2 / power);
      shape.lineTo(px, py);
    }
  };

  shape.moveTo(-hw + rad, -hh);
  shape.lineTo(hw - rad, -hh);
  addCorner(hw - rad, -hh + rad, -Math.PI / 2, 0);
  shape.lineTo(hw, hh - rad);
  addCorner(hw - rad, hh - rad, 0, Math.PI / 2);
  shape.lineTo(-hw + rad, hh);
  addCorner(-hw + rad, hh - rad, Math.PI / 2, Math.PI);
  shape.lineTo(-hw, -hh + rad);
  addCorner(-hw + rad, -hh + rad, Math.PI, Math.PI * 1.5);
  shape.closePath();

  return shape;
}

function createScreenMaterial(screenTexture: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: screenTexture,
    toneMapped: false,
  });
}

function createContactShadowMesh(width: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0, 'rgba(24, 22, 20, 0.38)');
  grad.addColorStop(0.5, 'rgba(24, 22, 20, 0.14)');
  grad.addColorStop(1, 'rgba(24, 22, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  const geo = new THREE.PlaneGeometry(width, width * 0.55);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function createNormalizedScreenGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
  return geo;
}

function createPlaceholderTexture(deviceName: string, hint: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1440;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 720, 1440);
  bg.addColorStop(0, '#181412');
  bg.addColorStop(0.5, '#261d17');
  bg.addColorStop(1, '#12100e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 1440);

  const glow = ctx.createRadialGradient(360, 520, 40, 360, 520, 520);
  glow.addColorStop(0, 'rgba(250, 84, 20, 0.42)');
  glow.addColorStop(0.55, 'rgba(100, 80, 52, 0.22)');
  glow.addColorStop(1, 'rgba(24, 20, 18, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 720, 1440);

  ctx.fillStyle = 'rgba(243, 240, 236, 0.92)';
  ctx.font = '600 132px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('09:41', 360, 340);

  ctx.fillStyle = 'rgba(243, 240, 236, 0.65)';
  ctx.font = '500 30px Inter, sans-serif';
  ctx.fillText(deviceName, 360, 405);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(110, 960, 500, 130, 36);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f3f0ec';
  ctx.font = '500 28px Inter, sans-serif';
  ctx.fillText(hint, 360, 1036);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCameraLensAssembly(
  outerR: number,
  ringMat: THREE.Material,
  darkRimMat: THREE.Material,
  sapphireMat: THREE.Material
): THREE.Group {
  const lens = new THREE.Group();

  // Chamfered metallic outer ring (LatheGeometry)
  const pts = [
    new THREE.Vector2(outerR * 0.72, 0),
    new THREE.Vector2(outerR, 0),
    new THREE.Vector2(outerR, 0.032),
    new THREE.Vector2(outerR * 0.9, 0.048),
    new THREE.Vector2(outerR * 0.74, 0.048),
    new THREE.Vector2(outerR * 0.74, 0.015),
  ];
  const ringGeo = new THREE.LatheGeometry(pts, 48);
  ringGeo.rotateX(-Math.PI / 2);
  lens.add(new THREE.Mesh(ringGeo, ringMat));

  // Inner dark anodized housing
  const innerHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR * 0.74, outerR * 0.74, 0.036, 40),
    darkRimMat
  );
  innerHousing.rotation.x = Math.PI / 2;
  innerHousing.position.z = -0.022;
  lens.add(innerHousing);

  // Sapphire glass disc
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR * 0.68, outerR * 0.68, 0.01, 40),
    sapphireMat
  );
  glass.rotation.x = Math.PI / 2;
  glass.position.z = -0.04;
  lens.add(glass);

  // Subtle coated optical aperture iris
  const iris = new THREE.Mesh(
    new THREE.CircleGeometry(outerR * 0.34, 32),
    new THREE.MeshStandardMaterial({
      color: 0x182644,
      metalness: 0.85,
      roughness: 0.12,
    })
  );
  iris.rotation.y = Math.PI;
  iris.position.z = -0.046;
  lens.add(iris);

  return lens;
}

/**
 * Smooth rounded pill-shaped side button with chamfered bevels
 */
function createPillButton(
  length: number,
  thickness: number,
  protrusion: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = createRoundedRectShape(thickness, length, thickness * 0.48);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: protrusion,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 4,
    curveSegments: 1,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-protrusion / 2, 0, 0);
  return new THREE.Mesh(geo, mat);
}

/**
 * Detailed bottom USB-C port (pill bezel + recessed cavity + inner tongue) + speaker holes
 */
function createBottomPortAssembly(isIphone: boolean, rimMat: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.8 });
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0x44423e, metalness: 0.7, roughness: 0.3 });

  // Outer chamfered USB-C pill rim
  const rimShape = createRoundedRectShape(0.32, 0.095, 0.046);
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 3,
    curveSegments: 1,
  });
  rimGeo.rotateX(Math.PI / 2);
  grp.add(new THREE.Mesh(rimGeo, rimMat));

  // Dark inner cavity
  const cavityShape = createRoundedRectShape(0.28, 0.072, 0.035);
  const cavityMesh = new THREE.Mesh(new THREE.ShapeGeometry(cavityShape, 1), darkMat);
  cavityMesh.rotation.x = Math.PI / 2;
  cavityMesh.position.y = -0.014;
  grp.add(cavityMesh);

  // Inner USB-C contact tongue
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.008, 0.022), tongueMat);
  tongue.position.y = -0.015;
  grp.add(tongue);

  // Flanking speaker holes
  const holeGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.006, 16);
  const leftCount = isIphone ? 3 : 4;
  const rightCount = isIphone ? 5 : 4;

  for (let i = 0; i < leftCount; i++) {
    const hole = new THREE.Mesh(holeGeo, darkMat);
    hole.position.set(-0.36 - i * 0.068, -0.004, 0);
    grp.add(hole);
  }
  for (let i = 0; i < rightCount; i++) {
    const hole = new THREE.Mesh(holeGeo, darkMat);
    hole.position.set(0.36 + i * 0.068, -0.004, 0);
    grp.add(hole);
  }

  if (isIphone) {
    // Two tiny pentalobe screws flanking USB-C
    const screwGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.004, 16);
    for (const sx of [-0.23, 0.23]) {
      const screw = new THREE.Mesh(screwGeo, tongueMat);
      screw.position.set(sx, -0.003, 0);
      grp.add(screw);
    }
  }

  return grp;
}

function smoothGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const merged = mergeVertices(geo, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

function buildPhoneMesh(
  spec: DeviceSpec,
  frameHex: string,
  screenTexture: THREE.Texture
): THREE.Group {
  const device = new THREE.Group();
  const isIphone = spec.id === 'iphone-16-pro';

  const brushedMaps = getBrushedMetalMaps();

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex),
    metalness: 0.94,
    roughness: 0.28,
    roughnessMap: brushedMaps.roughnessMap,
    bumpMap: brushedMaps.bumpMap,
    bumpScale: 0.0012,
    anisotropy: 0.5,
    clearcoat: 0,
    envMapIntensity: 1.35,
  });

  const backGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.96),
    metalness: 0.06,
    roughness: 0.48,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
    envMapIntensity: 0.9,
  });

  const bezelGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x09090a,
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.95,
  });

  const lensRingMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.92),
    metalness: 0.96,
    roughness: 0.16,
    anisotropy: 0.4,
    envMapIntensity: 1.45,
  });

  const sapphireMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f18,
    metalness: 0.1,
    roughness: 0.05,
    clearcoat: 1.0,
    ior: 1.77,
    envMapIntensity: 1.2,
  });

  // 1. High-resolution Squircle Metallic Chassis with smooth interpolated bevel normals
  const bevelT = 0.022;
  const bevelS = 0.02;
  const bodyShape = createRoundedRectShape(spec.width, spec.height, spec.cornerRadius);
  const rawBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: spec.depth,
    bevelEnabled: true,
    bevelThickness: bevelT,
    bevelSize: bevelS,
    bevelSegments: 14,
    curveSegments: 1,
  });
  rawBodyGeo.translate(0, 0, -spec.depth / 2);
  device.add(new THREE.Mesh(smoothGeo(rawBodyGeo), frameMat));

  // Subtle antenna bands
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x35322e, roughness: 0.55 });
  for (const ay of [spec.height * 0.36, -spec.height * 0.36]) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width + bevelS * 2 + 0.004, 0.018, spec.depth * 0.72),
      bandMat
    );
    band.position.y = ay;
    device.add(band);
  }

  // Physical Pill-Shaped Side Buttons
  if (isIphone) {
    // Right: Power + Camera Control
    const powerBtn = createPillButton(0.48, 0.052, 0.024, frameMat);
    powerBtn.position.set(spec.width / 2 + bevelS, 0.56, 0);
    device.add(powerBtn);

    const camCtrl = createPillButton(
      0.32,
      0.048,
      0.008,
      new THREE.MeshStandardMaterial({ color: 0x3b3834, metalness: 0.65, roughness: 0.28 })
    );
    camCtrl.position.set(spec.width / 2 + bevelS - 0.002, -0.78, 0);
    device.add(camCtrl);

    // Left: Action + Vol Up + Vol Down + SIM Tray outline
    const actionBtn = createPillButton(0.17, 0.052, 0.024, frameMat);
    actionBtn.position.set(-spec.width / 2 - bevelS, 1.24, 0);
    device.add(actionBtn);

    const volUp = createPillButton(0.34, 0.052, 0.024, frameMat);
    volUp.position.set(-spec.width / 2 - bevelS, 0.8, 0);
    device.add(volUp);

    const volDown = createPillButton(0.34, 0.052, 0.024, frameMat);
    volDown.position.set(-spec.width / 2 - bevelS, 0.36, 0);
    device.add(volDown);

    const simTray = createPillButton(0.46, 0.056, 0.004, bandMat);
    simTray.position.set(-spec.width / 2 - bevelS - 0.001, -0.65, 0);
    device.add(simTray);
  } else {
    // Android: Volume Rocker + Power on right
    const volRocker = createPillButton(0.68, 0.05, 0.024, frameMat);
    volRocker.position.set(spec.width / 2 + bevelS, 0.85, 0);
    device.add(volRocker);

    const powerBtn = createPillButton(0.34, 0.05, 0.024, frameMat);
    powerBtn.position.set(spec.width / 2 + bevelS, 0.18, 0);
    device.add(powerBtn);
  }

  // Bottom USB-C Port & Speaker Grilles
  const bottomAssembly = createBottomPortAssembly(isIphone, frameMat);
  bottomAssembly.position.set(0, -spec.height / 2 - bevelS + 0.002, 0);
  device.add(bottomAssembly);

  // Top Earpiece Speaker Slit
  const earpiece = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(0.36, 0.016, 0.008), 1),
    new THREE.MeshBasicMaterial({ color: 0x050506 })
  );
  earpiece.position.set(0, spec.height / 2 - spec.bezel * 0.52, spec.depth / 2 + bevelT + 0.0065);
  device.add(earpiece);

  // 2. 2.5D Curved Front OLED Bezel Glass & Crisp Screen
  const frontZ = spec.depth / 2 + bevelT - 0.002;
  const rawFrontGeo = new THREE.ExtrudeGeometry(
    createRoundedRectShape(spec.width - 0.022, spec.height - 0.022, spec.cornerRadius - 0.01),
    {
      depth: 0.002,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 6,
      curveSegments: 1,
    }
  );
  const frontMesh = new THREE.Mesh(smoothGeo(rawFrontGeo), bezelGlassMat);
  frontMesh.position.z = frontZ;
  device.add(frontMesh);

  const screenW = spec.width - spec.bezel * 2;
  const screenH = spec.height - spec.bezel * 2;
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, spec.screenCornerRadius);
  const screenMesh = new THREE.Mesh(screenGeo, createScreenMaterial(screenTexture));
  screenMesh.position.z = frontZ + 0.0078;
  device.add(screenMesh);

  // Front Cutouts
  if (isIphone) {
    const island = new THREE.Mesh(
      new THREE.ShapeGeometry(createRoundedRectShape(0.48, 0.13, 0.065), 1),
      new THREE.MeshBasicMaterial({ color: 0x050506 })
    );
    island.position.set(0, screenH / 2 - 0.135, frontZ + 0.009);
    device.add(island);

    const frontCam = new THREE.Mesh(
      new THREE.CircleGeometry(0.03, 20),
      new THREE.MeshBasicMaterial({ color: 0x162440 })
    );
    frontCam.position.set(0.13, screenH / 2 - 0.135, frontZ + 0.0095);
    device.add(frontCam);
  } else {
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(0.048, 28),
      new THREE.MeshBasicMaterial({ color: 0x050506 })
    );
    hole.position.set(0, screenH / 2 - 0.13, frontZ + 0.009);
    device.add(hole);
  }

  // 3. 2.5D Flush Back Frosted Glass
  const backZ = -spec.depth / 2 - bevelT + 0.002;
  const rawBackGeo = new THREE.ExtrudeGeometry(
    createRoundedRectShape(spec.width - 0.022, spec.height - 0.022, spec.cornerRadius - 0.01),
    {
      depth: 0.002,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 6,
      curveSegments: 1,
    }
  );
  const backMesh = new THREE.Mesh(smoothGeo(rawBackGeo), backGlassMat);
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = backZ;
  device.add(backMesh);

  // 4. Rear Camera System (positioned on Top-Left when viewing the Back = +X, +Y in world space)
  if (isIphone) {
    const bumpSize = 0.94;
    const rawBumpGeo = new THREE.ExtrudeGeometry(
      createRoundedRectShape(bumpSize, bumpSize, 0.22),
      {
        depth: 0.04,
        bevelEnabled: true,
        bevelThickness: 0.016,
        bevelSize: 0.016,
        bevelSegments: 10,
        curveSegments: 1,
      }
    );
    const bump = new THREE.Mesh(smoothGeo(rawBumpGeo), backGlassMat);
    bump.rotation.y = Math.PI;
    const bx = spec.width / 2 - bumpSize / 2 - 0.14;
    const by = spec.height / 2 - bumpSize / 2 - 0.14;
    bump.position.set(bx, by, backZ - 0.005);
    device.add(bump);

    const lensZ = backZ - 0.056;
    // Left column (2 lenses, +X side) & Right column (1 lens, -X side)
    const lensCoords: Array<[number, number]> = [
      [bx + 0.21, by + 0.21],
      [bx + 0.21, by - 0.21],
      [bx - 0.2, by],
    ];
    for (const [lx, ly] of lensCoords) {
      const lens = createCameraLensAssembly(0.18, lensRingMat, bezelGlassMat, sapphireMat);
      lens.position.set(lx, ly, lensZ);
      device.add(lens);
    }

    // Flash (top-right of plateau) & LiDAR (bottom-right of plateau)
    const flash = new THREE.Mesh(
      new THREE.CircleGeometry(0.068, 24),
      new THREE.MeshStandardMaterial({ color: 0xf7e7c4, roughness: 0.28 })
    );
    flash.rotation.y = Math.PI;
    flash.position.set(bx - 0.2, by + 0.26, lensZ - 0.004);
    device.add(flash);

    const lidar = new THREE.Mesh(
      new THREE.CircleGeometry(0.068, 24),
      new THREE.MeshStandardMaterial({ color: 0x121215, roughness: 0.2, metalness: 0.3 })
    );
    lidar.rotation.y = Math.PI;
    lidar.position.set(bx - 0.2, by - 0.26, lensZ - 0.004);
    device.add(lidar);
  } else {
    // Android Flagship: Sleek vertical floating triple-lens array at top-left of back (+X, +Y)
    const bx = spec.width / 2 - 0.38;
    const topY = spec.height / 2 - 0.42;
    for (let i = 0; i < 3; i++) {
      const lens = createCameraLensAssembly(0.165, lensRingMat, bezelGlassMat, sapphireMat);
      lens.position.set(bx, topY - i * 0.44, backZ);
      device.add(lens);
    }

    // LED Flash + Laser AF to the right of the lenses (-X side)
    const flash = new THREE.Mesh(
      new THREE.CircleGeometry(0.055, 20),
      new THREE.MeshStandardMaterial({ color: 0xf7e7c4, roughness: 0.3 })
    );
    flash.rotation.y = Math.PI;
    flash.position.set(bx - 0.34, topY - 0.22, backZ - 0.004);
    device.add(flash);
  }

  return device;
}

export const MockupStudio: React.FC = () => {
  const [deviceId, setDeviceId] = useState<DeviceId>('iphone-16-pro');
  const [activePose, setActivePose] = useState<string>('tilt-right');
  const [frameColor, setFrameColor] = useState<string>('#aba398');
  const [bgId, setBgId] = useState<string>('paper');
  const [customBg, setCustomBg] = useState<string>('#e9e3db');
  const [fitMode, setFitMode] = useState<'cover' | 'stretch' | 'contain' | 'tile'>('cover');
  const [imgScale, setImgScale] = useState<number>(1);
  const [imgOffsetX, setImgOffsetX] = useState<number>(0);
  const [imgOffsetY, setImgOffsetY] = useState<number>(0);
  const [userImg, setUserImg] = useState<HTMLImageElement | null>(null);
  const [userImgUrl, setUserImgUrl] = useState<string | null>(null);

  // Normalized screen rect [0..1] inside the visible screen viewport
  const [imgRect, setImgRect] = useState<{ x: number; y: number; w: number; h: number }>({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  });
  const [screenEditorOpen, setScreenEditorOpen] = useState<boolean>(false);
  const [lockAspect, setLockAspect] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapGuides, setSnapGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootGroupRef = useRef<THREE.Group | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const editorFrameRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    type: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    origRect: { x: number; y: number; w: number; h: number };
  } | null>(null);

  const activeSpec = DEVICE_SPECS[deviceId];
  const screenAspect =
    (activeSpec.width - activeSpec.bezel * 2) / (activeSpec.height - activeSpec.bezel * 2);
  const visiblePx =
    deviceId === 'iphone-16-pro'
      ? { w: 1206, h: 2622 }
      : { w: 1220, h: 2712 };

  const computePresetRect = useCallback(
    (img: HTMLImageElement, mode: 'cover' | 'stretch' | 'contain') => {
      if (mode === 'stretch') {
        return { x: 0, y: 0, w: 1, h: 1 };
      }
      const imgAspect = img.width / img.height;
      if (mode === 'cover') {
        if (imgAspect > screenAspect) {
          const w = imgAspect / screenAspect;
          return { x: (1 - w) / 2, y: 0, w, h: 1 };
        } else {
          const h = screenAspect / imgAspect;
          return { x: 0, y: (1 - h) / 2, w: 1, h };
        }
      } else {
        // contain
        if (imgAspect > screenAspect) {
          const h = screenAspect / imgAspect;
          return { x: 0, y: (1 - h) / 2, w: 1, h };
        } else {
          const w = imgAspect / screenAspect;
          return { x: (1 - w) / 2, y: 0, w, h: 1 };
        }
      }
    },
    [screenAspect]
  );

  const loadScreenImage = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        setUserImg(img);
        setUserImgUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setImgRect(computePresetRect(img, 'cover'));
        setFitMode('cover');
        setImgScale(1);
        setImgOffsetX(0);
        setImgOffsetY(0);
      };
      img.src = url;
    },
    [computePresetRect]
  );

  // Unified effective rect shared identically by both 2D Flat Editor and 3D Screen Texture
  const effectiveRect = React.useMemo(() => {
    const cx = imgRect.x + imgRect.w / 2 + imgOffsetX / 100;
    const cy = imgRect.y + imgRect.h / 2 + imgOffsetY / 100;
    const w = imgRect.w * imgScale;
    const h = imgRect.h * imgScale;
    return {
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h,
    };
  }, [imgRect, imgScale, imgOffsetX, imgOffsetY]);

  const buildScreenTexture = useCallback(
    (
      img: HTMLImageElement,
      spec: DeviceSpec,
      mode: 'cover' | 'stretch' | 'contain' | 'tile'
    ): THREE.CanvasTexture => {
      const screenW = spec.width - spec.bezel * 2;
      const screenH = spec.height - spec.bezel * 2;
      const targetW = 1024;
      const targetH = Math.round(targetW * (screenH / screenW));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#141210';
      ctx.fillRect(0, 0, targetW, targetH);

      if (mode === 'tile') {
        const tileW = Math.max(32, Math.round((targetW / 2) * imgScale));
        const tileH = Math.max(32, Math.round(tileW * (img.height / img.width)));
        const ox = (imgOffsetX / 100) * targetW;
        const oy = (imgOffsetY / 100) * targetH;
        const startX = ((ox % tileW) - tileW) % tileW;
        const startY = ((oy % tileH) - tileH) % tileH;
        for (let y = startY; y < targetH; y += tileH) {
          for (let x = startX; x < targetW; x += tileW) {
            ctx.drawImage(img, x, y, tileW, tileH);
          }
        }
      } else {
        const dx = effectiveRect.x * targetW;
        const dy = effectiveRect.y * targetH;
        const dw = effectiveRect.w * targetW;
        const dh = effectiveRect.h * targetH;
        ctx.drawImage(img, dx, dy, dw, dh);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    },
    [effectiveRect, imgScale, imgOffsetX, imgOffsetY]
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(2.8, 0.9, 8.6);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // High-contrast Product Photography Studio Environment (HDR light strips + dark negative fill for authentic metal reflections)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const studioEnvScene = new THREE.Scene();

    const domeGeo = new THREE.SphereGeometry(22, 32, 24);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x262320, side: THREE.BackSide });
    studioEnvScene.add(new THREE.Mesh(domeGeo, domeMat));

    const floorBounce = new THREE.Mesh(
      new THREE.CircleGeometry(18, 32),
      new THREE.MeshBasicMaterial({ color: 0x5c544b, side: THREE.DoubleSide })
    );
    floorBounce.rotation.x = -Math.PI / 2;
    floorBounce.position.set(0, -9, 0);
    studioEnvScene.add(floorBounce);

    const makeHdrPanel = (
      w: number,
      h: number,
      hex: number,
      intensity: number,
      pos: [number, number, number]
    ) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(hex).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(...pos);
      mesh.lookAt(0, 0, 0);
      studioEnvScene.add(mesh);
    };

    // Main overhead softbox strip
    makeHdrPanel(16, 7, 0xfffaf2, 2.5, [0, 11, 3]);
    // Tall left vertical rim strip (sweeping specular sheen on titanium rail)
    makeHdrPanel(3.2, 18, 0xffffff, 2.7, [-9, 1, 5]);
    // Right warm accent rim strip
    makeHdrPanel(2.8, 16, 0xffe8cf, 1.9, [9, 2, 4]);
    // Front-upper soft fill card (subtle glass sheen without washing out darks)
    makeHdrPanel(12, 9, 0xeae3da, 0.72, [0, 3, 12]);
    // Dark negative-fill baffles to carve crisp metallic contrast
    makeHdrPanel(7, 16, 0x100f0e, 1.0, [-10, 0, -4]);
    makeHdrPanel(7, 16, 0x100f0e, 1.0, [10, 0, -4]);

    scene.environment = pmremGenerator.fromScene(studioEnvScene, 0.015).texture;
    studioEnvScene.clear();
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.5;
    controls.maxDistance = 14;
    controlsRef.current = controls;

    // Balanced studio lighting (metal driven by HDR environment; glass/matte driven by soft directional fill)
    const hemi = new THREE.HemisphereLight(0xfffaf2, 0x4a443e, 0.35);
    scene.add(hemi);

    const softKey = new THREE.DirectionalLight(0xfff8ee, 0.65);
    softKey.position.set(4, 7, 6);
    scene.add(softKey);

    const shadowPlane = createContactShadowMesh(5.6);
    shadowPlane.position.y = -2.42;
    scene.add(shadowPlane);

    const group = new THREE.Group();
    scene.add(group);
    rootGroupRef.current = group;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const root = rootGroupRef.current;
    if (!root) return;

    while (root.children.length > 0) {
      root.remove(root.children[0]);
    }

    const spec = DEVICE_SPECS[deviceId];
    const tex = userImg
      ? buildScreenTexture(userImg, spec, fitMode)
      : createPlaceholderTexture(spec.name, '上传你的界面截图');
    root.add(buildPhoneMesh(spec, frameColor, tex));

    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(2.8, 0.9, 8.6);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [deviceId, frameColor, userImg, fitMode, buildScreenTexture]);

  const setPresetAngle = (x: number, y: number, z: number) => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(x, y, z);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  };

  const renderCurrentSnapshot = useCallback((): {
    canvas: HTMLCanvasElement;
    width: number;
    height: number;
  } | null => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return null;

    renderer.render(scene, camera);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = renderer.domElement.width;
    outCanvas.height = renderer.domElement.height;
    const ctx = outCanvas.getContext('2d')!;

    if (bgId !== 'transparent') {
      const color =
        bgId === 'custom'
          ? customBg
          : BG_OPTIONS.find((b) => b.id === bgId)?.hex ?? '#f3f0ec';
      if (color !== 'transparent') {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
      }
    }

    ctx.drawImage(renderer.domElement, 0, 0);
    return { canvas: outCanvas, width: outCanvas.width, height: outCanvas.height };
  }, [bgId, customBg]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && screenEditorOpen) {
        setScreenEditorOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screenEditorOpen]);

  const handleEditorPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const frame = editorFrameRef.current;
    if (!drag || !frame) return;

    const rect = frame.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const o = drag.origRect;

    // Gentle ~9px snap threshold to preview viewport edges and center (hold Alt to bypass)
    const tolX = e.altKey ? 0 : 9 / rect.width;
    const tolY = e.altKey ? 0 : 9 / rect.height;

    const snapAxisMove = (pos: number, size: number, tol: number) => {
      if (tol <= 0) return { val: pos, guides: [] as number[] };
      const candidates = [
        { delta: 0 - pos },
        { delta: 1 - (pos + size) },
        { delta: 0.5 - (pos + size / 2) },
      ];
      let bestDelta: number | null = null;
      for (const c of candidates) {
        if (Math.abs(c.delta) <= tol && (bestDelta === null || Math.abs(c.delta) < Math.abs(bestDelta))) {
          bestDelta = c.delta;
        }
      }
      if (bestDelta === null) return { val: pos, guides: [] as number[] };
      const snapped = pos + bestDelta;
      const guides: number[] = [];
      if (Math.abs(snapped) < 1e-4) guides.push(0);
      if (Math.abs(snapped + size - 1) < 1e-4) guides.push(1);
      if (Math.abs(snapped + size / 2 - 0.5) < 1e-4) guides.push(0.5);
      return { val: snapped, guides };
    };

    const snapEdge = (edge: number, tol: number) => {
      if (tol <= 0) return { val: edge, guide: null as number | null };
      let bestTarget: number | null = null;
      let bestDist = tol;
      for (const t of [0, 0.5, 1]) {
        const d = Math.abs(edge - t);
        if (d <= bestDist) {
          bestDist = d;
          bestTarget = t;
        }
      }
      return bestTarget !== null ? { val: bestTarget, guide: bestTarget } : { val: edge, guide: null };
    };

    if (drag.type === 'move') {
      const sx = snapAxisMove(o.x + dx, o.w, tolX);
      const sy = snapAxisMove(o.y + dy, o.h, tolY);
      setSnapGuides({ x: sx.guides, y: sy.guides });
      setImgRect({ ...o, x: sx.val, y: sy.val });
      return;
    }

    let nx = o.x;
    let ny = o.y;
    let nw = o.w;
    let nh = o.h;
    const guidesX: number[] = [];
    const guidesY: number[] = [];
    const ratio = lockAspect && userImg ? screenAspect / (userImg.width / userImg.height) : null;

    if (drag.type === 'se') {
      const rawW = Math.max(0.1, o.w + dx);
      const sR = snapEdge(o.x + rawW, tolX);
      if (sR.guide !== null && sR.val - o.x >= 0.1) {
        nw = sR.val - o.x;
        guidesX.push(sR.guide);
      } else {
        nw = rawW;
      }
      if (ratio !== null) {
        nh = nw * ratio;
      } else {
        const rawH = Math.max(0.1, o.h + dy);
        const sB = snapEdge(o.y + rawH, tolY);
        if (sB.guide !== null && sB.val - o.y >= 0.1) {
          nh = sB.val - o.y;
          guidesY.push(sB.guide);
        } else {
          nh = rawH;
        }
      }
    } else if (drag.type === 'sw') {
      const right = o.x + o.w;
      const rawW = Math.max(0.1, o.w - dx);
      const sL = snapEdge(right - rawW, tolX);
      if (sL.guide !== null && right - sL.val >= 0.1) {
        nx = sL.val;
        nw = right - nx;
        guidesX.push(sL.guide);
      } else {
        nw = rawW;
        nx = right - nw;
      }
      if (ratio !== null) {
        nh = nw * ratio;
      } else {
        const rawH = Math.max(0.1, o.h + dy);
        const sB = snapEdge(o.y + rawH, tolY);
        if (sB.guide !== null && sB.val - o.y >= 0.1) {
          nh = sB.val - o.y;
          guidesY.push(sB.guide);
        } else {
          nh = rawH;
        }
      }
    } else if (drag.type === 'ne') {
      const bottom = o.y + o.h;
      const rawW = Math.max(0.1, o.w + dx);
      const sR = snapEdge(o.x + rawW, tolX);
      if (sR.guide !== null && sR.val - o.x >= 0.1) {
        nw = sR.val - o.x;
        guidesX.push(sR.guide);
      } else {
        nw = rawW;
      }
      if (ratio !== null) {
        nh = nw * ratio;
        ny = bottom - nh;
      } else {
        const rawH = Math.max(0.1, o.h - dy);
        const sT = snapEdge(bottom - rawH, tolY);
        if (sT.guide !== null && bottom - sT.val >= 0.1) {
          ny = sT.val;
          nh = bottom - ny;
          guidesY.push(sT.guide);
        } else {
          nh = rawH;
          ny = bottom - nh;
        }
      }
    } else if (drag.type === 'nw') {
      const right = o.x + o.w;
      const bottom = o.y + o.h;
      const rawW = Math.max(0.1, o.w - dx);
      const sL = snapEdge(right - rawW, tolX);
      if (sL.guide !== null && right - sL.val >= 0.1) {
        nx = sL.val;
        nw = right - nx;
        guidesX.push(sL.guide);
      } else {
        nw = rawW;
        nx = right - nw;
      }
      if (ratio !== null) {
        nh = nw * ratio;
        ny = bottom - nh;
      } else {
        const rawH = Math.max(0.1, o.h - dy);
        const sT = snapEdge(bottom - rawH, tolY);
        if (sT.guide !== null && bottom - sT.val >= 0.1) {
          ny = sT.val;
          nh = bottom - ny;
          guidesY.push(sT.guide);
        } else {
          nh = rawH;
          ny = bottom - nh;
        }
      }
    }

    setSnapGuides({ x: guidesX, y: guidesY });
    setImgRect({ x: nx, y: ny, w: nw, h: nh });
  };

  const handleExport = () => {
    const snap = renderCurrentSnapshot();
    if (!snap) return;
    snap.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mockup-${deviceId}-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const canvasBgStyle =
    bgId === 'transparent'
      ? undefined
      : {
          backgroundColor:
            bgId === 'custom'
              ? customBg
              : BG_OPTIONS.find((b) => b.id === bgId)?.hex ?? '#f3f0ec',
        };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      {/* 3D Interactive Viewport */}
      <div className="lg:col-span-8 xl:col-span-9 flex flex-col bg-[#efebe6] border border-[#e2dacf] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#e2dacf] bg-[#efebe6]">
          <div className="flex items-center gap-2 text-xs">
            <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-[#f3f0ec] hover:bg-[#e9e3db] border border-[#e2dacf] text-[#181614] font-medium flex items-center gap-1.5 transition">
              <Upload className="w-3.5 h-3.5 text-[#645034]" />
              <span>上传界面图</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadScreenImage(file);
                }}
              />
            </label>
            <span className="text-[#92897d] hidden sm:inline">拖拽旋转 · 点击样机进入屏幕平铺编辑</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {UI_POSES.map((pose) => (
              <button
                key={pose.id}
                onClick={() => {
                  setActivePose(pose.id);
                  setPresetAngle(...pose.pos);
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-xs transition ${
                  activePose === pose.id
                    ? 'border-[#645034] bg-[#645034] text-[#f3f0ec] font-medium'
                    : 'border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-[#545454]'
                }`}
              >
                {pose.label}
              </button>
            ))}
            <button
              onClick={() => setScreenEditorOpen(true)}
              className="px-2.5 py-1.5 rounded-lg border border-[#645034] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#645034] font-medium flex items-center gap-1 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              平铺模式
            </button>
            <button
              onClick={handleExport}
              className="btn-tactile-dark px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ml-1"
            >
              <Download className="w-3.5 h-3.5" />
              导出样机
            </button>
          </div>
        </div>

        <div
          ref={mountRef}
          style={canvasBgStyle}
          className={`flex-1 min-h-[540px] w-full cursor-grab active:cursor-grabbing ${
            bgId === 'transparent' ? 'bg-checkerboard' : ''
          }`}
          onPointerDown={(e) => {
            pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const start = pointerDownPosRef.current;
            pointerDownPosRef.current = null;
            if (!start) return;
            const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
            if (dist < 5) {
              setScreenEditorOpen(true);
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith('image/')) loadScreenImage(file);
          }}
        />
      </div>

      {/* Right Control Panel */}
      <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 bg-[#efebe6] border border-[#e2dacf] rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-y-auto">
        <div>
          <h3 className="text-xs font-semibold text-[#545454] mb-2">选择设备型号</h3>
          <div className="space-y-1.5">
            {Object.values(DEVICE_SPECS).map((d) => (
              <button
                key={d.id}
                onClick={() => setDeviceId(d.id)}
                className={`w-full py-2 px-3 rounded-xl border text-xs flex items-center justify-between transition ${
                  deviceId === d.id
                    ? 'bg-[#f3f0ec] border-[#645034] text-[#181614] font-semibold shadow-2xs'
                    : 'bg-[#f3f0ec]/60 border-[#e2dacf] text-[#545454] hover:bg-[#e9e3db]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-[#645034]" />
                  {d.name}
                </span>
                <span className="text-[10px] text-[#92897d]">{d.tag}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-[#e2dacf] pt-3">
          <h3 className="text-xs font-semibold text-[#545454] mb-2">机身配色</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {FRAME_COLORS.map((c) => (
              <button
                key={c.id}
                onClick={() => setFrameColor(c.hex)}
                className={`py-1.5 px-2.5 rounded-lg text-xs border flex items-center gap-2 transition ${
                  frameColor === c.hex
                    ? 'border-[#645034] bg-[#f3f0ec] text-[#181614] font-medium'
                    : 'border-[#e2dacf] bg-[#f3f0ec]/60 text-[#545454] hover:bg-[#e9e3db]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-[#c9bfb2]"
                  style={{ backgroundColor: c.hex }}
                />
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-[#e2dacf] pt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#545454]">屏幕内容填充</h3>
            {(imgScale !== 1 || imgOffsetX !== 0 || imgOffsetY !== 0) && (
              <button
                onClick={() => {
                  setImgScale(1);
                  setImgOffsetX(0);
                  setImgOffsetY(0);
                }}
                className="text-[11px] text-[#645034] hover:underline"
              >
                重置位置
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'cover', label: '等比铺满' },
                { id: 'stretch', label: '拉伸铺满' },
                { id: 'contain', label: '等比完整' },
                { id: 'tile', label: '平铺重复' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setFitMode(m.id);
                  if (userImg && m.id !== 'tile') {
                    setImgRect(computePresetRect(userImg, m.id));
                  }
                }}
                className={`py-1.5 rounded-lg text-xs border transition ${
                  fitMode === m.id
                    ? 'border-[#645034] bg-[#f3f0ec] text-[#181614] font-medium'
                    : 'border-[#e2dacf] bg-[#f3f0ec]/60 text-[#545454] hover:bg-[#e9e3db]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between text-[11px] text-[#545454] mb-0.5">
                <span>画面缩放</span>
                <span className="font-mono text-[#645034]">{Math.round(imgScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={imgScale}
                onChange={(e) => setImgScale(Number(e.target.value))}
                className="w-full accent-[#645034]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[11px] text-[#545454] mb-0.5">
                  <span>左右</span>
                  <span className="font-mono text-[#645034]">{imgOffsetX}%</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={imgOffsetX}
                  onChange={(e) => setImgOffsetX(Number(e.target.value))}
                  className="w-full accent-[#645034]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-[#545454] mb-0.5">
                  <span>上下</span>
                  <span className="font-mono text-[#645034]">{imgOffsetY}%</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={imgOffsetY}
                  onChange={(e) => setImgOffsetY(Number(e.target.value))}
                  className="w-full accent-[#645034]"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#e2dacf] pt-3">
          <h3 className="text-xs font-semibold text-[#545454] mb-2">导出背景</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_OPTIONS.map((b) => (
              <button
                key={b.id}
                onClick={() => setBgId(b.id)}
                className={`py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition ${
                  bgId === b.id
                    ? 'border-[#645034] bg-[#f3f0ec] text-[#181614] font-medium'
                    : 'border-[#e2dacf] bg-[#f3f0ec]/60 text-[#545454] hover:bg-[#e9e3db]'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-[#c9bfb2]"
                  style={{
                    background:
                      b.id === 'transparent'
                        ? 'repeating-conic-gradient(#d5ccbf 0% 25%, #f3f0ec 0% 50%) 50% / 8px 8px'
                        : b.hex,
                  }}
                />
                {b.label}
              </button>
            ))}
            <label
              onClick={() => setBgId('custom')}
              className={`cursor-pointer py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1 transition ${
                bgId === 'custom'
                  ? 'border-[#645034] bg-[#f3f0ec] text-[#181614] font-medium'
                  : 'border-[#e2dacf] bg-[#f3f0ec]/60 text-[#545454] hover:bg-[#e9e3db]'
              }`}
            >
              <input
                type="color"
                value={customBg}
                onChange={(e) => {
                  setCustomBg(e.target.value);
                  setBgId('custom');
                }}
                className="w-3.5 h-3.5 bg-transparent border-0 p-0 cursor-pointer"
              />
              自选
            </label>
          </div>
        </div>

        <button
          onClick={() => setPresetAngle(2.8, 0.9, 8.6)}
          className="mt-auto w-full py-2 rounded-xl border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] flex items-center justify-center gap-1.5 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          重置 3D 视角
        </button>
      </div>

      {/* Flat 2D Screen Viewport Editor (No 3D phone — edit & stretch image inside visible bounds with 4-corner handles & grid) */}
      {screenEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#f3f0ec]/97 backdrop-blur-sm flex flex-col select-none"
          onPointerMove={handleEditorPointerMove}
          onPointerUp={() => {
            dragStateRef.current = null;
            setSnapGuides({ x: [], y: [] });
          }}
          onPointerCancel={() => {
            dragStateRef.current = null;
            setSnapGuides({ x: [], y: [] });
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-[#e2dacf] bg-[#efebe6]">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-[#181614]">
                {activeSpec.name} · 屏幕可视区域平铺编辑
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#f3f0ec] border border-[#e2dacf] font-mono text-[#645034]">
                可视尺寸 {visiblePx.w} × {visiblePx.h} px
              </span>
              {!userImgUrl && (
                <label className="cursor-pointer px-2.5 py-1 rounded-md bg-[#fa5414] text-white font-medium flex items-center gap-1">
                  <Upload className="w-3 h-3" /> 上传图片
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) loadScreenImage(f);
                    }}
                  />
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setShowGrid((g) => !g)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition ${
                  showGrid
                    ? 'border-[#645034] bg-[#f3f0ec] text-[#645034] font-medium'
                    : 'border-[#e2dacf] bg-[#f3f0ec] text-[#545454]'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                网格
              </button>
              <button
                onClick={() => setLockAspect((l) => !l)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition ${
                  lockAspect
                    ? 'border-[#645034] bg-[#f3f0ec] text-[#645034] font-medium'
                    : 'border-[#e2dacf] bg-[#f3f0ec] text-[#545454]'
                }`}
              >
                {lockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {lockAspect ? '等比锁定' : '自由拉伸'}
              </button>
              <button
                onClick={() => {
                  setImgRect({ x: 0, y: 0, w: 1, h: 1 });
                  setImgScale(1);
                  setImgOffsetX(0);
                  setImgOffsetY(0);
                  setFitMode('stretch');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454]"
              >
                拉伸撑满
              </button>
              {userImg && (
                <>
                  <button
                    onClick={() => {
                      setImgRect(computePresetRect(userImg, 'cover'));
                      setImgScale(1);
                      setImgOffsetX(0);
                      setImgOffsetY(0);
                      setFitMode('cover');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454]"
                  >
                    等比铺满
                  </button>
                  <button
                    onClick={() => {
                      setImgRect(computePresetRect(userImg, 'contain'));
                      setImgScale(1);
                      setImgOffsetX(0);
                      setImgOffsetY(0);
                      setFitMode('contain');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454]"
                  >
                    等比完整
                  </button>
                </>
              )}
              <button
                onClick={() => setScreenEditorOpen(false)}
                className="btn-tactile-dark px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ml-1"
              >
                <Check className="w-3.5 h-3.5" />
                完成并返回样机
              </button>
            </div>
          </div>

          {/* Center Visible Screen Frame (Overflow remains visible at lower opacity for easy handle dragging) */}
          <div className="flex-1 flex items-center justify-center p-10 overflow-hidden">
            <div
              ref={editorFrameRef}
              style={{
                aspectRatio: `${screenAspect}`,
                height: 'min(68vh, 620px)',
              }}
              className="relative"
            >
              {/* 1. Faded overflow preview outside screen bounds */}
              {userImgUrl && (
                <div
                  style={{
                    left: `${effectiveRect.x * 100}%`,
                    top: `${effectiveRect.y * 100}%`,
                    width: `${effectiveRect.w * 100}%`,
                    height: `${effectiveRect.h * 100}%`,
                  }}
                  className="pointer-events-none absolute opacity-30"
                >
                  <img
                    src={userImgUrl}
                    alt=""
                    draggable={false}
                    className="w-full h-full object-fill"
                  />
                </div>
              )}

              {/* 2. Crisp clipped visible screen area */}
              <div
                style={{
                  borderRadius: deviceId === 'iphone-16-pro' ? '36px' : '16px',
                }}
                className="absolute inset-0 bg-[#141210] border-2 border-[#645034] shadow-[0_16px_48px_rgba(24,22,20,0.18)] overflow-hidden"
              >
                {userImgUrl ? (
                  <div
                    style={{
                      left: `${effectiveRect.x * 100}%`,
                      top: `${effectiveRect.y * 100}%`,
                      width: `${effectiveRect.w * 100}%`,
                      height: `${effectiveRect.h * 100}%`,
                    }}
                    className="pointer-events-none absolute"
                  >
                    <img
                      src={userImgUrl}
                      alt="屏幕编辑图片"
                      draggable={false}
                      className="w-full h-full object-fill"
                    />
                  </div>
                ) : (
                  <label className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer text-[#f3f0ec]/70 hover:text-white transition">
                    <Upload className="w-8 h-8 mb-2 text-[#fa5414]" />
                    <span className="text-xs font-medium">点击上传界面图进行平铺拉伸编辑</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) loadScreenImage(f);
                      }}
                    />
                  </label>
                )}

                {/* 3x3 Grid Overlay */}
                {showGrid && (
                  <div className="pointer-events-none absolute inset-0">
                    <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/25" />
                    <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/25" />
                    <div className="absolute top-1/3 left-0 right-0 h-px bg-white/25" />
                    <div className="absolute top-2/3 left-0 right-0 h-px bg-white/25" />
                    <div className="absolute left-1/2 top-0 bottom-0 w-px border-l border-dashed border-[#fa5414]/45" />
                    <div className="absolute top-1/2 left-0 right-0 h-px border-t border-dashed border-[#fa5414]/45" />
                  </div>
                )}

                {/* Front Camera Safe-Area Indicator */}
                {deviceId === 'iphone-16-pro' ? (
                  <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 w-20 h-5 rounded-full bg-black/80 border border-white/20" />
                ) : (
                  <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-black/80 border border-white/20" />
                )}
              </div>

              {/* 3. Unclipped interactive drag box + 4 corner handles */}
              {userImgUrl && (
                <div
                  style={{
                    left: `${effectiveRect.x * 100}%`,
                    top: `${effectiveRect.y * 100}%`,
                    width: `${effectiveRect.w * 100}%`,
                    height: `${effectiveRect.h * 100}%`,
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const base = { ...effectiveRect };
                    setImgRect(base);
                    setImgScale(1);
                    setImgOffsetX(0);
                    setImgOffsetY(0);
                    dragStateRef.current = {
                      type: 'move',
                      startX: e.clientX,
                      startY: e.clientY,
                      origRect: base,
                    };
                  }}
                  className="absolute z-10 cursor-move ring-2 ring-[#fa5414]"
                >
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                    <div
                      key={corner}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const base = { ...effectiveRect };
                        setImgRect(base);
                        setImgScale(1);
                        setImgOffsetX(0);
                        setImgOffsetY(0);
                        dragStateRef.current = {
                          type: corner,
                          startX: e.clientX,
                          startY: e.clientY,
                          origRect: base,
                        };
                      }}
                      className={`absolute w-4 h-4 bg-white border-2 border-[#fa5414] rounded-sm shadow ${
                        corner === 'nw'
                          ? '-top-2 -left-2 cursor-nwse-resize'
                          : corner === 'ne'
                            ? '-top-2 -right-2 cursor-nesw-resize'
                            : corner === 'sw'
                              ? '-bottom-2 -left-2 cursor-nesw-resize'
                              : '-bottom-2 -right-2 cursor-nwse-resize'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* 4. Active Snap Guide Lines */}
              {snapGuides.x.map((gx) => (
                <div
                  key={`gx-${gx}`}
                  style={{ left: `${gx * 100}%` }}
                  className="pointer-events-none absolute top-0 bottom-0 z-20 w-[1.5px] -translate-x-1/2 bg-[#fa5414] shadow-[0_0_8px_rgba(250,84,20,0.85)]"
                />
              ))}
              {snapGuides.y.map((gy) => (
                <div
                  key={`gy-${gy}`}
                  style={{ top: `${gy * 100}%` }}
                  className="pointer-events-none absolute left-0 right-0 z-20 h-[1.5px] -translate-y-1/2 bg-[#fa5414] shadow-[0_0_8px_rgba(250,84,20,0.85)]"
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
