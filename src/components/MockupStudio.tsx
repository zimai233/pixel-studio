import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Download, Layers, Maximize2, RotateCcw, Smartphone, Tablet, Upload, Watch, X, ZoomIn, ZoomOut } from 'lucide-react';

type DeviceId =
  | 'iphone-16-pro'
  | 'iphone-duo'
  | 'apple-watch'
  | 'dual-iphones'
  | 'iphone-ipad-combo'
  | 'iphone-15'
  | 'iphone-se'
  | 'ipad-pro'
  | 'android-flagship';

interface DeviceSpec {
  id: DeviceId;
  name: string;
  category: 'apple' | 'android' | 'duo';
  width: number;
  height: number;
  depth: number;
  cornerRadius: number;
  bezel: number;
  screenCornerRadius: number;
  cutout: 'dynamic-island' | 'notch' | 'punch-hole' | 'classic' | 'none';
  cameraStyle: 'triple-pro' | 'dual' | 'single' | 'android-bar';
}

const SINGLE_SPECS: Record<string, DeviceSpec> = {
  'iphone-16-pro': {
    id: 'iphone-16-pro',
    name: 'iPhone 16 Pro',
    category: 'apple',
    width: 2.15,
    height: 4.42,
    depth: 0.23,
    cornerRadius: 0.35,
    bezel: 0.065,
    screenCornerRadius: 0.29,
    cutout: 'dynamic-island',
    cameraStyle: 'triple-pro',
  },
  'iphone-15': {
    id: 'iphone-15',
    name: 'iPhone 15 / 14',
    category: 'apple',
    width: 2.12,
    height: 4.35,
    depth: 0.22,
    cornerRadius: 0.33,
    bezel: 0.085,
    screenCornerRadius: 0.26,
    cutout: 'notch',
    cameraStyle: 'dual',
  },
  'iphone-se': {
    id: 'iphone-se',
    name: 'iPhone SE',
    category: 'apple',
    width: 1.98,
    height: 4.05,
    depth: 0.21,
    cornerRadius: 0.28,
    bezel: 0.14,
    screenCornerRadius: 0.04,
    cutout: 'classic',
    cameraStyle: 'single',
  },
  'ipad-pro': {
    id: 'ipad-pro',
    name: 'iPad Pro',
    category: 'apple',
    width: 4.15,
    height: 5.45,
    depth: 0.16,
    cornerRadius: 0.24,
    bezel: 0.15,
    screenCornerRadius: 0.14,
    cutout: 'none',
    cameraStyle: 'single',
  },
  'android-flagship': {
    id: 'android-flagship',
    name: 'Android 旗舰',
    category: 'android',
    width: 2.18,
    height: 4.55,
    depth: 0.23,
    cornerRadius: 0.22,
    bezel: 0.07,
    screenCornerRadius: 0.17,
    cutout: 'punch-hole',
    cameraStyle: 'android-bar',
  },
};

const DEVICE_MENU: Array<{ id: DeviceId; name: string; tag: string; isDuo?: boolean }> = [
  { id: 'iphone-16-pro', name: 'iPhone 16 Pro', tag: 'Apple' },
  { id: 'iphone-duo', name: 'iPhone Duo (折叠屏)', tag: 'Fold' },
  { id: 'apple-watch', name: 'Apple Watch', tag: 'Watch' },
  { id: 'dual-iphones', name: '双 iPhone 组合', tag: 'Showcase', isDuo: true },
  { id: 'iphone-ipad-combo', name: 'iPhone + iPad 组合', tag: 'Showcase', isDuo: true },
  { id: 'iphone-15', name: 'iPhone 15 / 14', tag: 'Apple' },
  { id: 'iphone-se', name: 'iPhone SE', tag: 'Apple' },
  { id: 'ipad-pro', name: 'iPad Pro', tag: 'Apple' },
  { id: 'android-flagship', name: 'Android 旗舰', tag: 'Android' },
];

const FRAME_COLORS = [
  { id: 'titanium', label: '原色钛', hex: '#aca499' },
  { id: 'space-black', label: '深空黑', hex: '#282726' },
  { id: 'silver', label: '星光银', hex: '#e7e3dd' },
  { id: 'desert', label: '沙漠金', hex: '#cbb092' },
];

const BG_OPTIONS = [
  { id: 'paper', label: '暖纸色', hex: '#f3f0ec' },
  { id: 'transparent', label: '透明', hex: 'transparent' },
  { id: 'white', label: '纯白', hex: '#ffffff' },
  { id: 'dark', label: '深墨', hex: '#181614' },
];

/**
 * Continuous-curvature Apple-style squircle shape (superellipse-blended corners)
 */
function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw * 0.92, hh * 0.92);
  const steps = 16;
  const power = 2.4; // >2 gives continuous G2 curvature transition like Apple squircles

  const addCorner = (cx: number, cy: number, sx: number, sy: number, startAngle: number, endAngle: number) => {
    for (let i = 0; i <= steps; i++) {
      const t = startAngle + ((endAngle - startAngle) * i) / steps;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      const px = cx + sx * rad * Math.sign(cos) * Math.pow(Math.abs(cos), 2 / power);
      const py = cy + sy * rad * Math.sign(sin) * Math.pow(Math.abs(sin), 2 / power);
      if (i === 0 && startAngle === -Math.PI / 2) {
        shape.moveTo(px, py);
      } else {
        shape.lineTo(px, py);
      }
    }
  };

  // Bottom-right -> Top-right -> Top-left -> Bottom-left
  shape.moveTo(-hw + rad, -hh);
  shape.lineTo(hw - rad, -hh);
  addCorner(hw - rad, -hh + rad, 1, 1, -Math.PI / 2, 0);
  shape.lineTo(hw, hh - rad);
  addCorner(hw - rad, hh - rad, 1, 1, 0, Math.PI / 2);
  shape.lineTo(-hw + rad, hh);
  addCorner(-hw + rad, hh - rad, 1, 1, Math.PI / 2, Math.PI);
  shape.lineTo(-hw, -hh + rad);
  addCorner(-hw + rad, -hh + rad, 1, 1, Math.PI, Math.PI * 1.5);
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
  const geo = new THREE.ShapeGeometry(shape, 28);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
  return geo;
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, THREE.Group>();

async function loadNormalizedGltf(
  url: string,
  targetHeight: number,
  screenNodeNames: string[],
  screenTexture: THREE.Texture,
  frameHex?: string
): Promise<THREE.Group> {
  let base = gltfCache.get(url);
  if (!base) {
    const gltf = await gltfLoader.loadAsync(url);
    base = gltf.scene;
    gltfCache.set(url, base);
  }

  const clone = base.clone(true);
  const screenNames = new Set(screenNodeNames.map((n) => n.toLowerCase()));
  let foundScreen = false;

  clone.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const nodeName = child.name.toLowerCase();
    if (screenNames.has(nodeName)) {
      const screenMat = createScreenMaterial(screenTexture);
      child.material = Array.isArray(child.material)
        ? child.material.map(() => screenMat)
        : screenMat;
      foundScreen = true;
    } else if (frameHex) {
      // Optionally tint metallic frame materials subtly while preserving dark glass/lenses
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const nextMats = mats.map((m) => {
        if (m instanceof THREE.MeshStandardMaterial) {
          const c = m.clone();
          if (c.metalness > 0.4 && c.color.r + c.color.g + c.color.b > 0.35) {
            c.color.set(frameHex);
          }
          return c;
        }
        return m;
      });
      child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
    }
  });

  if (!foundScreen) {
    let bestMesh: THREE.Mesh | null = null;
    let bestScore = 0;
    clone.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.computeBoundingBox();
      const box = child.geometry.boundingBox;
      if (!box) return;
      const size = new THREE.Vector3();
      box.getSize(size);
      const area = size.x * size.y + size.x * size.z + size.y * size.z;
      if (area > bestScore) {
        bestScore = area;
        bestMesh = child;
      }
    });
    if (bestMesh) {
      const m = bestMesh as THREE.Mesh;
      const screenMat = createScreenMaterial(screenTexture);
      m.material = Array.isArray(m.material) ? m.material.map(() => screenMat) : screenMat;
    }
  }

  // Normalize scale and center at (0, 0, 0)
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = targetHeight / Math.max(0.001, size.y);
  const wrapper = new THREE.Group();
  clone.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  clone.scale.setScalar(scale);
  wrapper.add(clone);
  return wrapper;
}

function createPlaceholderTexture(deviceName: string, hint: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1440;
  const ctx = canvas.getContext('2d')!;

  // Rich dark editorial studio wallpaper
  const bg = ctx.createLinearGradient(0, 0, 720, 1440);
  bg.addColorStop(0, '#181412');
  bg.addColorStop(0.5, '#261d17');
  bg.addColorStop(1, '#12100e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 1440);

  // Warm ambient glow
  const glow = ctx.createRadialGradient(360, 520, 40, 360, 520, 520);
  glow.addColorStop(0, 'rgba(250, 84, 20, 0.42)');
  glow.addColorStop(0.55, 'rgba(100, 80, 52, 0.22)');
  glow.addColorStop(1, 'rgba(24, 20, 18, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 720, 1440);

  // Subtle lockscreen clock & glass card
  ctx.fillStyle = 'rgba(243, 240, 236, 0.92)';
  ctx.font = '600 132px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('09:41', 360, 340);

  ctx.fillStyle = 'rgba(243, 240, 236, 0.65)';
  ctx.font = '500 30px Inter, sans-serif';
  ctx.fillText(deviceName, 360, 405);

  // Glass prompt card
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

function buildDeviceMesh(
  spec: DeviceSpec,
  frameHex: string,
  screenTexture: THREE.Texture
): THREE.Group {
  const device = new THREE.Group();

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex),
    metalness: 0.88,
    roughness: 0.24,
    clearcoat: 0.2,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.35,
  });

  const backGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.95),
    metalness: 0.15,
    roughness: 0.42,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.1,
  });

  const bezelGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a0a0b,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.2,
  });

  const lensRingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.85),
    metalness: 0.95,
    roughness: 0.14,
    envMapIntensity: 1.5,
  });

  const sapphireMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f19,
    metalness: 0.2,
    roughness: 0.04,
    clearcoat: 1.0,
    ior: 1.77,
    envMapIntensity: 1.8,
  });

  // 1. Metallic Chassis with ultra-smooth chamfered bevel
  const bodyShape = createRoundedRectShape(spec.width, spec.height, spec.cornerRadius);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: spec.depth,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 10,
    curveSegments: 48,
  });
  bodyGeo.translate(0, 0, -spec.depth / 2);
  device.add(new THREE.Mesh(bodyGeo, frameMat));

  // Subtle antenna bands on titanium rail
  const bandLineMat = new THREE.MeshStandardMaterial({
    color: 0x33302c,
    roughness: 0.6,
    metalness: 0.2,
  });
  for (const ay of [spec.height * 0.36, -spec.height * 0.36]) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width + 0.042, 0.018, spec.depth * 0.72),
      bandLineMat
    );
    band.position.y = ay;
    device.add(band);
  }

  // 2. Side Physical Buttons (Power + Volume + Action)
  if (spec.id !== 'ipad-pro') {
    const btnDepth = 0.045;
    const btnThick = 0.032;
    const powerBtn = new THREE.Mesh(
      new THREE.BoxGeometry(btnThick, 0.48, btnDepth),
      frameMat
    );
    powerBtn.position.set(spec.width / 2 + 0.026, 0.45, 0);
    device.add(powerBtn);

    const volUp = new THREE.Mesh(new THREE.BoxGeometry(btnThick, 0.34, btnDepth), frameMat);
    volUp.position.set(-spec.width / 2 - 0.026, 0.72, 0);
    device.add(volUp);

    const volDown = new THREE.Mesh(new THREE.BoxGeometry(btnThick, 0.34, btnDepth), frameMat);
    volDown.position.set(-spec.width / 2 - 0.026, 0.28, 0);
    device.add(volDown);

    const actionBtn = new THREE.Mesh(new THREE.BoxGeometry(btnThick, 0.18, btnDepth), frameMat);
    actionBtn.position.set(-spec.width / 2 - 0.026, 1.12, 0);
    device.add(actionBtn);
  }

  // Bottom USB-C Port
  const portMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6, metalness: 0.5 });
  const usbc = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.09), portMat);
  usbc.position.set(0, -spec.height / 2 - 0.022, 0);
  device.add(usbc);

  // 3. Front OLED Bezel Glass (flush-fit)
  const frontGeo = new THREE.ShapeGeometry(
    createRoundedRectShape(spec.width - 0.018, spec.height - 0.018, spec.cornerRadius - 0.009),
    48
  );
  const frontMesh = new THREE.Mesh(frontGeo, bezelGlassMat);
  frontMesh.position.z = spec.depth / 2 + 0.0225;
  device.add(frontMesh);

  // 4. Lit OLED Screen with Clearcoat Glass Reflections
  const screenW = spec.width - spec.bezel * 2;
  const screenH =
    spec.cutout === 'classic' ? spec.height - spec.bezel * 3.6 : spec.height - spec.bezel * 2;
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, spec.screenCornerRadius);
  const screenMesh = new THREE.Mesh(screenGeo, createScreenMaterial(screenTexture));
  screenMesh.position.z = spec.depth / 2 + 0.024;
  device.add(screenMesh);

  // 5. Front Camera Cutouts
  const cutoutMat = new THREE.MeshBasicMaterial({ color: 0x060607 });
  if (spec.cutout === 'dynamic-island') {
    const islandGeo = new THREE.ShapeGeometry(createRoundedRectShape(0.46, 0.125, 0.062), 20);
    const island = new THREE.Mesh(islandGeo, cutoutMat);
    island.position.set(0, screenH / 2 - 0.135, spec.depth / 2 + 0.0255);
    device.add(island);

    const frontCam = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 16),
      new THREE.MeshBasicMaterial({ color: 0x162238 })
    );
    frontCam.position.set(0.12, screenH / 2 - 0.135, spec.depth / 2 + 0.026);
    device.add(frontCam);
  } else if (spec.cutout === 'notch') {
    const notchGeo = new THREE.ShapeGeometry(createRoundedRectShape(0.72, 0.14, 0.055), 16);
    const notch = new THREE.Mesh(notchGeo, cutoutMat);
    notch.position.set(0, screenH / 2 - 0.045, spec.depth / 2 + 0.0255);
    device.add(notch);
  } else if (spec.cutout === 'punch-hole') {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.048, 20), cutoutMat);
    hole.position.set(0, screenH / 2 - 0.13, spec.depth / 2 + 0.0255);
    device.add(hole);
  } else if (spec.cutout === 'classic') {
    const home = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.135, 32),
      new THREE.MeshStandardMaterial({ color: 0x666666, metalness: 0.8, roughness: 0.2 })
    );
    home.position.set(0, -spec.height / 2 + 0.18, spec.depth / 2 + 0.024);
    device.add(home);
  }

  // 6. Back Frosted Glass Plate (flush-fit)
  const backGeo = new THREE.ShapeGeometry(
    createRoundedRectShape(spec.width - 0.018, spec.height - 0.018, spec.cornerRadius - 0.009),
    48
  );
  const backMesh = new THREE.Mesh(backGeo, backGlassMat);
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = -spec.depth / 2 - 0.0225;
  device.add(backMesh);

  // 7. Multi-Element Rear Camera Module
  if (spec.cameraStyle === 'triple-pro' || spec.cameraStyle === 'dual') {
    const bumpSize = spec.cameraStyle === 'triple-pro' ? 0.86 : 0.74;
    const bumpGeo = new THREE.ExtrudeGeometry(
      createRoundedRectShape(bumpSize, bumpSize, 0.18),
      { depth: 0.045, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 4 }
    );
    const bump = new THREE.Mesh(bumpGeo, backGlassMat);
    bump.rotation.y = Math.PI;
    const bx = spec.width / 2 - bumpSize / 2 - 0.15;
    const by = spec.height / 2 - bumpSize / 2 - 0.15;
    bump.position.set(bx, by, -spec.depth / 2 - 0.028);
    device.add(bump);

    const lensPositions =
      spec.cameraStyle === 'triple-pro'
        ? [
            [0.2, 0.2],
            [0.2, -0.2],
            [-0.19, 0],
          ]
        : [
            [0.16, 0.16],
            [-0.16, -0.16],
          ];

    for (const [lx, ly] of lensPositions) {
      // Metallic ring
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.045, 32), lensRingMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(bx + lx, by + ly, -spec.depth / 2 - 0.088);
      device.add(ring);

      // Sapphire lens glass
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.132, 0.048, 32), sapphireMat);
      glass.rotation.x = Math.PI / 2;
      glass.position.set(bx + lx, by + ly, -spec.depth / 2 - 0.09);
      device.add(glass);

      // Inner optical sensor reflection
      const iris = new THREE.Mesh(
        new THREE.CircleGeometry(0.055, 24),
        new THREE.MeshStandardMaterial({ color: 0x1e2d4a, metalness: 0.9, roughness: 0.1 })
      );
      iris.rotation.y = Math.PI;
      iris.position.set(bx + lx, by + ly, -spec.depth / 2 - 0.115);
      device.add(iris);
    }

    if (spec.cameraStyle === 'triple-pro') {
      // True Tone Flash + LiDAR
      const flash = new THREE.Mesh(
        new THREE.CircleGeometry(0.065, 20),
        new THREE.MeshStandardMaterial({ color: 0xf6e6c2, roughness: 0.3, metalness: 0.1 })
      );
      flash.rotation.y = Math.PI;
      flash.position.set(bx - 0.19, by + 0.24, -spec.depth / 2 - 0.088);
      device.add(flash);

      const lidar = new THREE.Mesh(
        new THREE.CircleGeometry(0.065, 20),
        new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.2, metalness: 0.4 })
      );
      lidar.rotation.y = Math.PI;
      lidar.position.set(bx - 0.19, by - 0.24, -spec.depth / 2 - 0.088);
      device.add(lidar);
    }
  } else if (spec.cameraStyle === 'android-bar') {
    const barW = spec.width - 0.24;
    const barGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(barW, 0.42, 0.14), {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 3,
    });
    const bar = new THREE.Mesh(barGeo, bezelGlassMat);
    bar.rotation.y = Math.PI;
    bar.position.set(0, spec.height / 2 - 0.65, -spec.depth / 2 - 0.025);
    device.add(bar);

    for (const lx of [-0.45, 0, 0.45]) {
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 24), sapphireMat);
      glass.rotation.x = Math.PI / 2;
      glass.position.set(lx, spec.height / 2 - 0.65, -spec.depth / 2 - 0.082);
      device.add(glass);
    }
  }

  return device;
}

function createBookHalfShape(
  w: number,
  h: number,
  outerR: number,
  spineR: number,
  side: 'left' | 'right'
): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rLeft = side === 'left' ? outerR : spineR;
  const rRight = side === 'right' ? outerR : spineR;

  shape.moveTo(-hw + rLeft, -hh);
  shape.lineTo(hw - rRight, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + rRight);
  shape.lineTo(hw, hh - rRight);
  shape.quadraticCurveTo(hw, hh, hw - rRight, hh);
  shape.lineTo(-hw + rLeft, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - rLeft);
  shape.lineTo(-hw, -hh + rLeft);
  shape.quadraticCurveTo(-hw, -hh, -hw + rLeft, -hh);
  return shape;
}

function createSplitHalfScreenGeometry(
  w: number,
  h: number,
  outerR: number,
  side: 'left' | 'right'
): THREE.ShapeGeometry {
  const shape = createBookHalfShape(w, h, outerR, 0.02, side);
  const geo = new THREE.ShapeGeometry(shape, 36);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const localU = (pos.getX(i) + w / 2) / w;
    const u = side === 'left' ? localU * 0.5 : 0.5 + localU * 0.5;
    const v = (pos.getY(i) + h / 2) / h;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * iPhone Duo — Official Apple proportions:
 * Open: 164.6mm (W) x 117.8mm (H) x 5.2mm (D) -> ~1.40:1 landscape
 * Horizontal pill dual-lens camera plateau on top-left back, outer 5.4" cover display on right back.
 */
function buildFoldableIphoneDuoMesh(
  frameHex: string,
  screenTexture: THREE.Texture,
  foldAngleDeg: number
): THREE.Group {
  const root = new THREE.Group();
  const halfW = 2.63; // Total open width ~5.26
  const h = 3.77; // Ratio 5.26 / 3.77 ≈ 1.40:1
  const d = 0.145; // Ultra-thin 5.2mm profile
  const bezel = 0.08;

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex),
    metalness: 0.9,
    roughness: 0.22,
    clearcoat: 0.2,
    envMapIntensity: 1.4,
  });
  const backMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.96),
    metalness: 0.12,
    roughness: 0.42,
    clearcoat: 0.45,
    envMapIntensity: 1.1,
  });
  const bezelMat = new THREE.MeshPhysicalMaterial({
    color: 0x09090a,
    metalness: 0.1,
    roughness: 0.07,
    clearcoat: 1.0,
    envMapIntensity: 1.25,
  });

  // Central cylindrical titanium spine hinge
  const hinge = new THREE.Mesh(
    new THREE.CylinderGeometry(d * 0.65, d * 0.65, h - 0.06, 28),
    frameMat
  );
  hinge.position.set(0, 0, -0.01);
  root.add(hinge);

  const halfAngle = THREE.MathUtils.degToRad((180 - foldAngleDeg) / 2);

  const makeHalf = (side: 'left' | 'right') => {
    const pivot = new THREE.Group();
    const offset = side === 'left' ? -halfW / 2 - 0.01 : halfW / 2 + 0.01;
    const inner = new THREE.Group();
    inner.position.x = offset;

    // Asymmetric book-style titanium frame (tight spine corner, sweeping outer corner)
    const bodyGeo = new THREE.ExtrudeGeometry(
      createBookHalfShape(halfW, h, 0.36, 0.04, side),
      {
        depth: d,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.016,
        bevelSegments: 8,
        curveSegments: 36,
      }
    );
    bodyGeo.translate(0, 0, -d / 2);
    inner.add(new THREE.Mesh(bodyGeo, frameMat));

    // Inner uninterrupted 7.6" display bezel & screen (under-display FaceTime cam)
    const frontGeo = new THREE.ShapeGeometry(
      createBookHalfShape(halfW - 0.016, h - 0.016, 0.35, 0.03, side),
      36
    );
    const frontMesh = new THREE.Mesh(frontGeo, bezelMat);
    frontMesh.position.z = d / 2 + 0.0185;
    inner.add(frontMesh);

    const screenGeo = createSplitHalfScreenGeometry(
      halfW - bezel,
      h - bezel * 1.8,
      0.29,
      side
    );
    const screenMesh = new THREE.Mesh(screenGeo, createScreenMaterial(screenTexture));
    screenMesh.position.z = d / 2 + 0.02;
    inner.add(screenMesh);

    if (side === 'left') {
      // Back frosted glass on left half
      const backGeo = new THREE.ShapeGeometry(
        createBookHalfShape(halfW - 0.016, h - 0.016, 0.35, 0.03, side),
        36
      );
      const backMesh = new THREE.Mesh(backGeo, backMat);
      backMesh.rotation.y = Math.PI;
      backMesh.position.z = -d / 2 - 0.0185;
      inner.add(backMesh);

      // Horizontal pill-shaped raised camera plateau (48MP Dual Fusion) at top-left back
      const pillW = 1.42;
      const pillH = 0.58;
      const pillGeo = new THREE.ExtrudeGeometry(
        createRoundedRectShape(pillW, pillH, 0.28),
        {
          depth: 0.045,
          bevelEnabled: true,
          bevelThickness: 0.014,
          bevelSize: 0.014,
          bevelSegments: 5,
          curveSegments: 28,
        }
      );
      const pill = new THREE.Mesh(pillGeo, backMat);
      pill.rotation.y = Math.PI;
      const px = -halfW / 2 + pillW / 2 + 0.22;
      const py = h / 2 - pillH / 2 - 0.22;
      pill.position.set(px, py, -d / 2 - 0.019);
      inner.add(pill);

      const ringMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(frameHex).multiplyScalar(0.85),
        metalness: 0.95,
        roughness: 0.14,
      });
      const sapphireMat = new THREE.MeshPhysicalMaterial({
        color: 0x0b0f19,
        metalness: 0.2,
        roughness: 0.04,
        clearcoat: 1.0,
      });

      // Two side-by-side circular lenses
      for (const lx of [0.36, -0.06]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 28), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(px + lx, py, -d / 2 - 0.072);
        inner.add(ring);

        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.048, 28), sapphireMat);
        glass.rotation.x = Math.PI / 2;
        glass.position.set(px + lx, py, -d / 2 - 0.074);
        inner.add(glass);
      }

      // True Tone flash on the right of the lenses (in back view, -X from pill center)
      const flash = new THREE.Mesh(
        new THREE.CircleGeometry(0.065, 20),
        new THREE.MeshStandardMaterial({ color: 0xf6e6c2, roughness: 0.3 })
      );
      flash.rotation.y = Math.PI;
      flash.position.set(px - 0.44, py, -d / 2 - 0.079);
      inner.add(flash);
    } else {
      // Right half back = 5.4" Outer Cover Display
      const coverBezelGeo = new THREE.ShapeGeometry(
        createBookHalfShape(halfW - 0.016, h - 0.016, 0.35, 0.03, side),
        36
      );
      const coverBezel = new THREE.Mesh(coverBezelGeo, bezelMat);
      coverBezel.rotation.y = Math.PI;
      coverBezel.position.z = -d / 2 - 0.0185;
      inner.add(coverBezel);

      const coverScreenGeo = new THREE.ShapeGeometry(
        createBookHalfShape(halfW - bezel * 1.4, h - bezel * 2, 0.29, 0.03, side),
        36
      );
      const pos = coverScreenGeo.attributes.position;
      const uv = coverScreenGeo.attributes.uv;
      const cw = halfW - bezel * 1.4;
      const ch = h - bezel * 2;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + cw / 2) / cw, (pos.getY(i) + ch / 2) / ch);
      }
      uv.needsUpdate = true;

      const coverScreen = new THREE.Mesh(coverScreenGeo, createScreenMaterial(screenTexture));
      coverScreen.rotation.y = Math.PI;
      coverScreen.position.z = -d / 2 - 0.02;
      inner.add(coverScreen);
    }

    pivot.add(inner);
    pivot.rotation.y = side === 'left' ? halfAngle : -halfAngle;
    return pivot;
  };

  root.add(makeHalf('left'));
  root.add(makeHalf('right'));
  return root;
}

/**
 * Curved watch strap profile extruded across band width for realistic wrist-wrap silhouette
 */
function createCurvedStrapGeometry(
  bandWidth: number,
  thickness: number,
  isTop: boolean
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const sign = isTop ? 1 : -1;
  // Side profile in (Z, Y) plane curving smoothly backward around an invisible wrist
  const pts: Array<[number, number]> = [
    [0, 0],
    [0.05, 0.45 * sign],
    [-0.18, 0.98 * sign],
    [-0.65, 1.42 * sign],
    [-1.25, 1.68 * sign],
    [-1.25 - thickness * 0.3, 1.68 * sign - thickness * 0.95 * sign],
    [-0.65, 1.42 * sign - thickness * sign],
    [-0.18 - thickness * 0.7, 0.98 * sign - thickness * 0.5 * sign],
    [-thickness, 0],
  ];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: bandWidth,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 4,
    curveSegments: 24,
  });
  // Rotate so extrusion depth runs along X (band width) and profile lies in Y-Z
  geo.translate(0, 0, -bandWidth / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Apple Watch — Official Series proportions (39.7mm x 46mm x 9.7mm) with curved wrist straps
 */
function buildAppleWatchMesh(frameHex: string, screenTexture: THREE.Texture): THREE.Group {
  const watch = new THREE.Group();
  const w = 1.98;
  const h = 2.3;
  const d = 0.36;

  const caseMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex),
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.3,
    envMapIntensity: 1.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x070708,
    metalness: 0.1,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.4,
  });
  const bandMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.45),
    roughness: 0.68,
    metalness: 0.04,
    clearcoat: 0.08,
  });

  // Rounded Pebble Watch Case
  const caseGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(w, h, 0.46), {
    depth: d,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.075,
    bevelSegments: 12,
    curveSegments: 48,
  });
  caseGeo.translate(0, 0, -d / 2);
  watch.add(new THREE.Mesh(caseGeo, caseMat));

  // Front Curved Bezel Glass + OLED Screen
  const frontGlass = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(w - 0.06, h - 0.06, 0.4), 40),
    glassMat
  );
  frontGlass.position.z = d / 2 + 0.086;
  watch.add(frontGlass);

  const screenGeo = createNormalizedScreenGeometry(w - 0.22, h - 0.22, 0.32);
  const screenMesh = new THREE.Mesh(screenGeo, createScreenMaterial(screenTexture));
  screenMesh.position.z = d / 2 + 0.088;
  watch.add(screenMesh);

  // Knurled Digital Crown with subtle orange accent ring + Flush Side Button
  const crownGroup = new THREE.Group();
  const crownBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.15, 28), caseMat);
  crownBody.rotation.z = Math.PI / 2;
  crownGroup.add(crownBody);
  const crownRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.12, 0.018, 12, 24),
    new THREE.MeshStandardMaterial({ color: 0xfa5414, roughness: 0.35 })
  );
  crownRing.rotation.y = Math.PI / 2;
  crownRing.position.x = 0.076;
  crownGroup.add(crownRing);
  crownGroup.position.set(w / 2 + 0.095, 0.38, 0.02);
  watch.add(crownGroup);

  const sideBtn = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createRoundedRectShape(0.42, 0.11, 0.05), {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 3,
    }),
    caseMat
  );
  sideBtn.rotation.y = Math.PI / 2;
  sideBtn.rotation.z = Math.PI / 2;
  sideBtn.position.set(w / 2 + 0.065, -0.34, 0.02);
  watch.add(sideBtn);

  // Back Optical Heart-Rate Sensor Dome
  const sensorBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.56, 0.07, 36),
    glassMat
  );
  sensorBack.rotation.x = Math.PI / 2;
  sensorBack.position.z = -d / 2 - 0.095;
  watch.add(sensorBack);

  // Curved Top & Bottom Sport Bands wrapping naturally around wrist
  const topStrap = new THREE.Mesh(createCurvedStrapGeometry(1.16, 0.14, true), bandMat);
  topStrap.position.set(0, h / 2 - 0.02, -0.04);
  watch.add(topStrap);

  const bottomStrap = new THREE.Mesh(createCurvedStrapGeometry(1.16, 0.14, false), bandMat);
  bottomStrap.position.set(0, -h / 2 + 0.02, -0.04);
  watch.add(bottomStrap);

  return watch;
}

export const MockupStudio: React.FC = () => {
  const [deviceId, setDeviceId] = useState<DeviceId>('iphone-16-pro');
  const [foldAngle, setFoldAngle] = useState<number>(155);
  const [frameColor, setFrameColor] = useState<string>('#aca499');
  const [bgId, setBgId] = useState<string>('paper');
  const [customBg, setCustomBg] = useState<string>('#e9e3db');
  const [fitMode, setFitMode] = useState<'cover' | 'stretch' | 'contain' | 'tile'>('cover');
  const [imgScale, setImgScale] = useState<number>(1);
  const [imgOffsetX, setImgOffsetX] = useState<number>(0);
  const [imgOffsetY, setImgOffsetY] = useState<number>(0);
  const [userImg1, setUserImg1] = useState<HTMLImageElement | null>(null);
  const [userImg2, setUserImg2] = useState<HTMLImageElement | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootGroupRef = useRef<THREE.Group | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const [flatPreview, setFlatPreview] = useState<{
    url: string;
    width: number;
    height: number;
  } | null>(null);
  const [previewFit, setPreviewFit] = useState<'fill' | 'actual'>('fill');
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [previewPan, setPreviewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isPanningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const isDuo = deviceId === 'dual-iphones' || deviceId === 'iphone-ipad-combo';

  const loadScreenImage = useCallback((file: File, slot: 1 | 2) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (slot === 1) setUserImg1(img);
      else setUserImg2(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  const buildScreenTexture = useCallback(
    (
      img: HTMLImageElement,
      spec: DeviceSpec,
      mode: 'cover' | 'stretch' | 'contain' | 'tile'
    ): THREE.CanvasTexture => {
      const screenW = spec.width - spec.bezel * 2;
      const screenH =
        spec.cutout === 'classic' ? spec.height - spec.bezel * 3.6 : spec.height - spec.bezel * 2;
      const targetW = 1024;
      const targetH = Math.round(targetW * (screenH / screenW));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#181614';
      ctx.fillRect(0, 0, targetW, targetH);

      const ox = (imgOffsetX / 100) * targetW;
      const oy = (imgOffsetY / 100) * targetH;

      if (mode === 'stretch') {
        const dw = targetW * imgScale;
        const dh = targetH * imgScale;
        ctx.drawImage(img, (targetW - dw) / 2 + ox, (targetH - dh) / 2 + oy, dw, dh);
      } else if (mode === 'tile') {
        const tileW = Math.max(32, Math.round((targetW / 2) * imgScale));
        const tileH = Math.max(32, Math.round(tileW * (img.height / img.width)));
        const startX = ((ox % tileW) - tileW) % tileW;
        const startY = ((oy % tileH) - tileH) % tileH;
        for (let y = startY; y < targetH; y += tileH) {
          for (let x = startX; x < targetW; x += tileW) {
            ctx.drawImage(img, x, y, tileW, tileH);
          }
        }
      } else {
        const baseScale =
          mode === 'cover'
            ? Math.max(targetW / img.width, targetH / img.height)
            : Math.min(targetW / img.width, targetH / img.height);
        const s = baseScale * imgScale;
        const dw = img.width * s;
        const dh = img.height * s;
        ctx.drawImage(img, (targetW - dw) / 2 + ox, (targetH - dh) / 2 + oy, dw, dh);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    },
    [imgScale, imgOffsetX, imgOffsetY]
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
    camera.position.set(2.2, 0.7, 7.8);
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

    // Custom Studio Photo-Box Environment Map for crisp titanium edge & glass reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const studioEnvScene = new RoomEnvironment();
    const softboxMat = new THREE.MeshBasicMaterial({ color: 0xfff8ee });
    const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 12), softboxMat);
    leftStrip.position.set(-7, 2, 5);
    leftStrip.lookAt(0, 0, 0);
    studioEnvScene.add(leftStrip);

    const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 12), softboxMat);
    rightStrip.position.set(7, 3, 4);
    rightStrip.lookAt(0, 0, 0);
    studioEnvScene.add(rightStrip);

    const topSoftbox = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), softboxMat);
    topSoftbox.position.set(0, 9, 2);
    topSoftbox.lookAt(0, 0, 0);
    studioEnvScene.add(topSoftbox);

    scene.environment = pmremGenerator.fromScene(studioEnvScene, 0.035).texture;
    studioEnvScene.dispose();
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.5;
    controls.maxDistance = 16;
    controlsRef.current = controls;

    // Soft studio key + rim lights
    const keyLight = new THREE.DirectionalLight(0xfff9f0, 1.35);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef2ff, 0.75);
    fillLight.position.set(-6, 1, 5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.0);
    rimLight.position.set(-3, -2, -6);
    scene.add(rimLight);

    // Subtle grounded contact shadow beneath the device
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

    let cancelled = false;

    const clearRoot = () => {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
    };

    const setupScene = async () => {
      if (deviceId === 'iphone-16-pro' || deviceId === 'iphone-15') {
        const spec = SINGLE_SPECS[deviceId];
        const tex = userImg1
          ? buildScreenTexture(userImg1, spec, fitMode)
          : createPlaceholderTexture(spec.name, '上传你的界面截图');
        try {
          const glbModel = await loadNormalizedGltf(
            './models/iphone-15-pro.glb',
            4.42,
            ['front', 'screen', 'display', 'glass'],
            tex,
            frameColor
          );
          if (cancelled) return;
          clearRoot();
          root.add(glbModel);
        } catch {
          if (cancelled) return;
          clearRoot();
          root.add(buildDeviceMesh(spec, frameColor, tex));
        }
      } else if (deviceId === 'ipad-pro') {
        const spec = SINGLE_SPECS['ipad-pro'];
        const tex = userImg1
          ? buildScreenTexture(userImg1, spec, fitMode)
          : createPlaceholderTexture(spec.name, '上传你的界面截图');
        try {
          const glbModel = await loadNormalizedGltf(
            './models/ipad-pro.glb',
            5.35,
            ['front', 'screen', 'display'],
            tex,
            frameColor
          );
          if (cancelled) return;
          clearRoot();
          root.add(glbModel);
        } catch {
          if (cancelled) return;
          clearRoot();
          root.add(buildDeviceMesh(spec, frameColor, tex));
        }
      } else if (deviceId === 'dual-iphones') {
        const spec = SINGLE_SPECS['iphone-16-pro'];
        const tex1 = userImg1
          ? buildScreenTexture(userImg1, spec, fitMode)
          : createPlaceholderTexture('主屏界面', '上传主屏幕截图');
        const tex2 = (userImg2 ?? userImg1)
          ? buildScreenTexture((userImg2 ?? userImg1)!, spec, fitMode)
          : createPlaceholderTexture('副屏界面', '上传副屏幕截图');

        try {
          const [leftPhone, rightPhone] = await Promise.all([
            loadNormalizedGltf(
              './models/iphone-15-pro.glb',
              4.35,
              ['front', 'screen', 'display', 'glass'],
              tex1,
              frameColor
            ),
            loadNormalizedGltf(
              './models/iphone-15-pro.glb',
              4.35,
              ['front', 'screen', 'display', 'glass'],
              tex2,
              frameColor
            ),
          ]);
          if (cancelled) return;
          clearRoot();
          leftPhone.position.set(-1.18, -0.15, 0.35);
          leftPhone.rotation.set(-0.04, 0.24, 0.06);
          rightPhone.position.set(1.18, 0.18, -0.35);
          rightPhone.rotation.set(0.04, -0.24, -0.05);
          root.add(leftPhone);
          root.add(rightPhone);
        } catch {
          if (cancelled) return;
          clearRoot();
          const lp = buildDeviceMesh(spec, frameColor, tex1);
          lp.position.set(-1.15, -0.15, 0.35);
          lp.rotation.set(-0.04, 0.24, 0.06);
          const rp = buildDeviceMesh(spec, frameColor, tex2);
          rp.position.set(1.15, 0.18, -0.35);
          rp.rotation.set(0.04, -0.24, -0.05);
          root.add(lp);
          root.add(rp);
        }
      } else if (deviceId === 'iphone-ipad-combo') {
        const padSpec = SINGLE_SPECS['ipad-pro'];
        const phoneSpec = SINGLE_SPECS['iphone-16-pro'];
        const padTex = (userImg2 ?? userImg1)
          ? buildScreenTexture((userImg2 ?? userImg1)!, padSpec, fitMode)
          : createPlaceholderTexture('iPad Pro', '上传平板端界面');
        const phoneTex = userImg1
          ? buildScreenTexture(userImg1, phoneSpec, fitMode)
          : createPlaceholderTexture('iPhone 16 Pro', '上传手机端界面');

        try {
          const [pad, phone] = await Promise.all([
            loadNormalizedGltf(
              './models/ipad-pro.glb',
              5.35,
              ['front', 'screen', 'display'],
              padTex,
              frameColor
            ),
            loadNormalizedGltf(
              './models/iphone-15-pro.glb',
              4.35,
              ['front', 'screen', 'display', 'glass'],
              phoneTex,
              frameColor
            ),
          ]);
          if (cancelled) return;
          clearRoot();
          pad.position.set(0.65, 0.15, -0.55);
          pad.rotation.set(0, -0.14, 0);
          phone.position.set(-1.55, -0.45, 0.65);
          phone.rotation.set(-0.04, 0.22, 0.03);
          root.add(pad);
          root.add(phone);
        } catch {
          if (cancelled) return;
          clearRoot();
          const pad = buildDeviceMesh(padSpec, frameColor, padTex);
          pad.position.set(0.65, 0.15, -0.55);
          pad.rotation.set(0, -0.14, 0);
          const phone = buildDeviceMesh(phoneSpec, frameColor, phoneTex);
          phone.position.set(-1.55, -0.45, 0.65);
          phone.rotation.set(-0.04, 0.22, 0.03);
          root.add(pad);
          root.add(phone);
        }
      } else if (deviceId === 'iphone-duo') {
        clearRoot();
        const duoSpec: DeviceSpec = {
          ...SINGLE_SPECS['iphone-16-pro'],
          width: 5.26,
          height: 3.77,
          bezel: 0.08,
        };
        const tex = userImg1
          ? buildScreenTexture(userImg1, duoSpec, fitMode)
          : createPlaceholderTexture('iPhone Duo', '上传折叠屏界面截图');
        root.add(buildFoldableIphoneDuoMesh(frameColor, tex, foldAngle));
      } else if (deviceId === 'apple-watch') {
        clearRoot();
        const watchSpec: DeviceSpec = {
          ...SINGLE_SPECS['iphone-16-pro'],
          width: 1.98,
          height: 2.3,
          bezel: 0.11,
        };
        const tex = userImg1
          ? buildScreenTexture(userImg1, watchSpec, fitMode)
          : createPlaceholderTexture('Apple Watch', '上传表盘 / App 截图');
        root.add(buildAppleWatchMesh(frameColor, tex));
      } else {
        clearRoot();
        const spec = SINGLE_SPECS[deviceId] ?? SINGLE_SPECS['iphone-16-pro'];
        const tex = userImg1
          ? buildScreenTexture(userImg1, spec, fitMode)
          : createPlaceholderTexture(spec.name, '上传你的界面截图');
        root.add(buildDeviceMesh(spec, frameColor, tex));
      }

      if (!cancelled && cameraRef.current && controlsRef.current) {
        const dist =
          deviceId === 'iphone-ipad-combo'
            ? 10.6
            : deviceId === 'ipad-pro' || deviceId === 'dual-iphones' || deviceId === 'iphone-duo'
              ? 9.4
              : 7.6;
        cameraRef.current.position.set(2.0, 0.6, dist);
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
    };

    void setupScene();
    return () => {
      cancelled = true;
    };
  }, [deviceId, frameColor, userImg1, userImg2, fitMode, foldAngle, buildScreenTexture]);

  const setPresetAngle = (x: number, y: number, z: number) => {
    if (!cameraRef.current || !controlsRef.current) return;
    const scale =
      deviceId === 'iphone-ipad-combo'
        ? 1.38
        : deviceId === 'ipad-pro' || deviceId === 'dual-iphones' || deviceId === 'iphone-duo'
          ? 1.22
          : 1;
    cameraRef.current.position.set(x * scale, y * scale, z * scale);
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

  const openFlatPreview = useCallback(() => {
    const snap = renderCurrentSnapshot();
    if (!snap) return;
    snap.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      setFlatPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url, width: snap.width, height: snap.height };
      });
      setPreviewFit('fill');
      setPreviewZoom(1);
      setPreviewPan({ x: 0, y: 0 });
    }, 'image/png');
  }, [renderCurrentSnapshot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && flatPreview) {
        setFlatPreview((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return null;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flatPreview]);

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
              <span>{isDuo ? '上传主屏图' : '上传界面图'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadScreenImage(file, 1);
                }}
              />
            </label>
            {isDuo && (
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-[#f3f0ec] hover:bg-[#e9e3db] border border-[#e2dacf] text-[#181614] font-medium flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5 text-[#fa5414]" />
                <span>上传副屏图</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) loadScreenImage(file, 2);
                  }}
                />
              </label>
            )}
            <span className="text-[#92897d] hidden sm:inline">拖拽旋转 · 点击样机放大平面预览</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPresetAngle(0, 0, 7.6)}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] transition"
            >
              正面
            </button>
            <button
              onClick={() => setPresetAngle(2.2, 0.7, 7.2)}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] transition"
            >
              微倾
            </button>
            <button
              onClick={() => setPresetAngle(-3.6, 1.0, 6.4)}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] transition"
            >
              左侧
            </button>
            <button
              onClick={() => setPresetAngle(3.2, 0.8, -6.8)}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] transition"
            >
              背面
            </button>
            <button
              onClick={openFlatPreview}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#645034] font-medium flex items-center gap-1 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              平面预览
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
              openFlatPreview();
            }
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith('image/')) loadScreenImage(file, 1);
          }}
        />
      </div>

      {/* Right Control Panel */}
      <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 bg-[#efebe6] border border-[#e2dacf] rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-y-auto">
        <div>
          <h3 className="text-xs font-semibold text-[#545454] mb-2">选择设备型号</h3>
          <div className="space-y-1.5">
            {DEVICE_MENU.map((d) => (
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
                  {d.isDuo ? (
                    <Layers className="w-3.5 h-3.5 text-[#fa5414]" />
                  ) : d.id === 'apple-watch' ? (
                    <Watch className="w-3.5 h-3.5 text-[#645034]" />
                  ) : d.id === 'ipad-pro' ? (
                    <Tablet className="w-3.5 h-3.5 text-[#645034]" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 text-[#645034]" />
                  )}
                  {d.name}
                </span>
                <span className="text-[10px] text-[#92897d]">{d.tag}</span>
              </button>
            ))}
          </div>
        </div>

        {deviceId === 'iphone-duo' && (
          <div className="border-t border-[#e2dacf] pt-3">
            <div className="flex justify-between text-xs text-[#545454] mb-1">
              <span className="font-semibold">折叠屏展开角度</span>
              <span className="font-mono text-[#645034]">{foldAngle}°</span>
            </div>
            <input
              type="range"
              min={95}
              max={180}
              value={foldAngle}
              onChange={(e) => setFoldAngle(Number(e.target.value))}
              className="w-full accent-[#645034]"
            />
          </div>
        )}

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
                onClick={() => setFitMode(m.id)}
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
          onClick={() => setPresetAngle(2.2, 0.7, 7.2)}
          className="mt-auto w-full py-2 rounded-xl border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] flex items-center justify-center gap-1.5 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          重置 3D 视角
        </button>
      </div>

      {/* Flat 2D Zoomable Preview Overlay */}
      {flatPreview && (
        <div className="fixed inset-0 z-50 bg-[#f3f0ec]/95 backdrop-blur-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-[#e2dacf] bg-[#efebe6]">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-[#181614]">平面预览</span>
              <span className="px-2.5 py-1 rounded-md bg-[#f3f0ec] border border-[#e2dacf] font-mono text-[#645034]">
                {flatPreview.width} × {flatPreview.height} px
              </span>
              <span className="font-mono text-[#545454]">
                {Math.round(previewZoom * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPreviewZoom((z) => Math.max(0.25, +(z - 0.2).toFixed(2)))}
                title="缩小"
                className="p-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-[#545454]"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPreviewZoom((z) => Math.min(4, +(z + 0.2).toFixed(2)))}
                title="放大"
                className="p-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-[#545454]"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setPreviewFit('fill');
                  setPreviewZoom(1);
                  setPreviewPan({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-xs transition ${
                  previewFit === 'fill' && previewZoom === 1
                    ? 'border-[#645034] bg-[#645034] text-[#f3f0ec]'
                    : 'border-[#e2dacf] bg-[#f3f0ec] text-[#545454] hover:bg-[#e9e3db]'
                }`}
              >
                撑满预览区
              </button>
              <button
                onClick={() => {
                  setPreviewFit('actual');
                  setPreviewZoom(1);
                  setPreviewPan({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-xs transition ${
                  previewFit === 'actual'
                    ? 'border-[#645034] bg-[#645034] text-[#f3f0ec]'
                    : 'border-[#e2dacf] bg-[#f3f0ec] text-[#545454] hover:bg-[#e9e3db]'
                }`}
              >
                1:1 实际尺寸
              </button>
              <a
                href={flatPreview.url}
                download={`mockup-${deviceId}-${flatPreview.width}x${flatPreview.height}.png`}
                className="btn-tactile-dark px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ml-1"
              >
                <Download className="w-3.5 h-3.5" />
                导出 PNG
              </a>
              <button
                onClick={() => {
                  URL.revokeObjectURL(flatPreview.url);
                  setFlatPreview(null);
                }}
                title="关闭 (Esc)"
                className="p-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-[#181614] ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={`flex-1 overflow-hidden flex items-center justify-center p-4 select-none ${
              bgId === 'transparent' ? 'bg-checkerboard' : ''
            }`}
            style={canvasBgStyle}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.15 : -0.15;
              setPreviewZoom((z) => Math.max(0.25, Math.min(4, +(z + delta).toFixed(2))));
            }}
            onMouseDown={(e) => {
              isPanningRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: previewPan.x,
                origY: previewPan.y,
              };
            }}
            onMouseMove={(e) => {
              if (!isPanningRef.current) return;
              setPreviewPan({
                x: isPanningRef.current.origX + (e.clientX - isPanningRef.current.startX),
                y: isPanningRef.current.origY + (e.clientY - isPanningRef.current.startY),
              });
            }}
            onMouseUp={() => {
              isPanningRef.current = null;
            }}
            onMouseLeave={() => {
              isPanningRef.current = null;
            }}
          >
            <img
              src={flatPreview.url}
              alt="样机平面预览"
              draggable={false}
              style={{
                transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom})`,
              }}
              className={`transition-transform duration-75 cursor-grab active:cursor-grabbing ${
                previewFit === 'fill'
                  ? 'w-full h-full object-contain'
                  : 'max-w-none max-h-none'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
