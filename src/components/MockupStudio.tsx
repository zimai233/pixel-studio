import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Download,
  Maximize2,
  RotateCcw,
  Smartphone,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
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
    height: 4.42,
    depth: 0.23,
    cornerRadius: 0.35,
    bezel: 0.065,
    screenCornerRadius: 0.29,
  },
  'android-flagship': {
    id: 'android-flagship',
    name: 'Android 旗舰',
    tag: 'Android',
    width: 2.18,
    height: 4.58,
    depth: 0.22,
    cornerRadius: 0.2,
    bezel: 0.058,
    screenCornerRadius: 0.15,
  },
};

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

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw * 0.92, hh * 0.92);
  const steps = 16;
  const power = 2.4;

  const addCorner = (
    cx: number,
    cy: number,
    sx: number,
    sy: number,
    startAngle: number,
    endAngle: number
  ) => {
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
  const geo = new THREE.ShapeGeometry(shape, 32);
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

function buildAndroidFlagshipMesh(
  spec: DeviceSpec,
  frameHex: string,
  screenTexture: THREE.Texture
): THREE.Group {
  const device = new THREE.Group();

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex),
    metalness: 0.9,
    roughness: 0.22,
    clearcoat: 0.2,
    envMapIntensity: 1.35,
  });

  const backGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(frameHex).multiplyScalar(0.92),
    metalness: 0.15,
    roughness: 0.38,
    clearcoat: 0.5,
    envMapIntensity: 1.1,
  });

  const bezelGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x080809,
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    envMapIntensity: 1.25,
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

  // 1. Sleek Aluminum/Titanium Chassis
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

  // Antenna bands
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x33302c, roughness: 0.6 });
  for (const ay of [spec.height * 0.36, -spec.height * 0.36]) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width + 0.042, 0.018, spec.depth * 0.72),
      bandMat
    );
    band.position.y = ay;
    device.add(band);
  }

  // Right-side Volume Rocker + Power Button (Android flagship layout)
  const volRocker = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.68, 0.045), frameMat);
  volRocker.position.set(spec.width / 2 + 0.026, 0.85, 0);
  device.add(volRocker);

  const powerBtn = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.045), frameMat);
  powerBtn.position.set(spec.width / 2 + 0.026, 0.18, 0);
  device.add(powerBtn);

  // Bottom USB-C Port
  const usbc = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.03, 0.09),
    new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6, metalness: 0.5 })
  );
  usbc.position.set(0, -spec.height / 2 - 0.022, 0);
  device.add(usbc);

  // 2. Front Edge-to-Edge OLED Bezel + Screen
  const frontGeo = new THREE.ShapeGeometry(
    createRoundedRectShape(spec.width - 0.018, spec.height - 0.018, spec.cornerRadius - 0.009),
    48
  );
  const frontMesh = new THREE.Mesh(frontGeo, bezelGlassMat);
  frontMesh.position.z = spec.depth / 2 + 0.0225;
  device.add(frontMesh);

  const screenW = spec.width - spec.bezel * 2;
  const screenH = spec.height - spec.bezel * 2;
  const screenGeo = createNormalizedScreenGeometry(screenW, screenH, spec.screenCornerRadius);
  const screenMesh = new THREE.Mesh(screenGeo, createScreenMaterial(screenTexture));
  screenMesh.position.z = spec.depth / 2 + 0.024;
  device.add(screenMesh);

  // Centered Punch-Hole Selfie Camera
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.048, 24),
    new THREE.MeshBasicMaterial({ color: 0x050506 })
  );
  hole.position.set(0, screenH / 2 - 0.13, spec.depth / 2 + 0.0255);
  device.add(hole);

  // 3. Back Frosted Glass + Horizontal Flagship Camera Bar
  const backGeo = new THREE.ShapeGeometry(
    createRoundedRectShape(spec.width - 0.018, spec.height - 0.018, spec.cornerRadius - 0.009),
    48
  );
  const backMesh = new THREE.Mesh(backGeo, backGlassMat);
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = -spec.depth / 2 - 0.0225;
  device.add(backMesh);

  const barW = spec.width - 0.24;
  const barGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(barW, 0.5, 0.24), {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 5,
    curveSegments: 28,
  });
  const bar = new THREE.Mesh(barGeo, bezelGlassMat);
  bar.rotation.y = Math.PI;
  bar.position.set(0, spec.height / 2 - 0.68, -spec.depth / 2 - 0.023);
  device.add(bar);

  for (const lx of [-0.48, 0, 0.48]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.04, 28), lensRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(lx, spec.height / 2 - 0.68, -spec.depth / 2 - 0.088);
    device.add(ring);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.044, 28), sapphireMat);
    glass.rotation.x = Math.PI / 2;
    glass.position.set(lx, spec.height / 2 - 0.68, -spec.depth / 2 - 0.09);
    device.add(glass);

    const iris = new THREE.Mesh(
      new THREE.CircleGeometry(0.045, 20),
      new THREE.MeshStandardMaterial({ color: 0x1e2d4a, metalness: 0.9, roughness: 0.1 })
    );
    iris.rotation.y = Math.PI;
    iris.position.set(lx, spec.height / 2 - 0.68, -spec.depth / 2 - 0.114);
    device.add(iris);
  }

  return device;
}

export const MockupStudio: React.FC = () => {
  const [deviceId, setDeviceId] = useState<DeviceId>('iphone-16-pro');
  const [frameColor, setFrameColor] = useState<string>('#aca499');
  const [bgId, setBgId] = useState<string>('paper');
  const [customBg, setCustomBg] = useState<string>('#e9e3db');
  const [fitMode, setFitMode] = useState<'cover' | 'stretch' | 'contain' | 'tile'>('cover');
  const [imgScale, setImgScale] = useState<number>(1);
  const [imgOffsetX, setImgOffsetX] = useState<number>(0);
  const [imgOffsetY, setImgOffsetY] = useState<number>(0);
  const [userImg, setUserImg] = useState<HTMLImageElement | null>(null);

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
  const isPanningRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const loadScreenImage = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUserImg(img);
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
      const screenH = spec.height - spec.bezel * 2;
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
    camera.position.set(2.4, 0.8, 7.4);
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

    scene.environment = pmremGenerator.fromScene(studioEnvScene, 0.035).texture;
    studioEnvScene.dispose();
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.5;
    controls.maxDistance = 14;
    controlsRef.current = controls;

    const keyLight = new THREE.DirectionalLight(0xfff9f0, 1.35);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef2ff, 0.75);
    fillLight.position.set(-6, 1, 5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.0);
    rimLight.position.set(-3, -2, -6);
    scene.add(rimLight);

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
      const spec = DEVICE_SPECS[deviceId];
      const tex = userImg
        ? buildScreenTexture(userImg, spec, fitMode)
        : createPlaceholderTexture(spec.name, '上传你的界面截图');

      if (deviceId === 'iphone-16-pro') {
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
          root.add(buildAndroidFlagshipMesh(spec, frameColor, tex));
        }
      } else {
        clearRoot();
        root.add(buildAndroidFlagshipMesh(spec, frameColor, tex));
      }

      if (!cancelled && cameraRef.current && controlsRef.current) {
        cameraRef.current.position.set(2.4, 0.8, 7.4);
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
    };

    void setupScene();
    return () => {
      cancelled = true;
    };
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
              onClick={() => setPresetAngle(2.4, 0.8, 7.2)}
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
          onClick={() => setPresetAngle(2.4, 0.8, 7.4)}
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
              <span className="font-mono text-[#545454]">{Math.round(previewZoom * 100)}%</span>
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
                previewFit === 'fill' ? 'w-full h-full object-contain' : 'max-w-none max-h-none'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
