import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Download, RotateCcw, Smartphone, Tablet, Upload } from 'lucide-react';

type DeviceId =
  | 'iphone-16-pro'
  | 'iphone-15'
  | 'iphone-se'
  | 'ipad-pro'
  | 'android-flagship';

interface DeviceSpec {
  id: DeviceId;
  name: string;
  category: 'apple' | 'android';
  width: number;
  height: number;
  depth: number;
  cornerRadius: number;
  bezel: number;
  screenCornerRadius: number;
  cutout: 'dynamic-island' | 'notch' | 'punch-hole' | 'classic' | 'none';
  cameraStyle: 'triple-pro' | 'dual' | 'single' | 'android-bar';
}

const DEVICES: DeviceSpec[] = [
  {
    id: 'iphone-16-pro',
    name: 'iPhone 16 Pro',
    category: 'apple',
    width: 2.15,
    height: 4.42,
    depth: 0.24,
    cornerRadius: 0.34,
    bezel: 0.07,
    screenCornerRadius: 0.28,
    cutout: 'dynamic-island',
    cameraStyle: 'triple-pro',
  },
  {
    id: 'iphone-15',
    name: 'iPhone 15 / 14',
    category: 'apple',
    width: 2.12,
    height: 4.35,
    depth: 0.23,
    cornerRadius: 0.32,
    bezel: 0.09,
    screenCornerRadius: 0.25,
    cutout: 'notch',
    cameraStyle: 'dual',
  },
  {
    id: 'iphone-se',
    name: 'iPhone SE',
    category: 'apple',
    width: 1.98,
    height: 4.05,
    depth: 0.22,
    cornerRadius: 0.28,
    bezel: 0.14,
    screenCornerRadius: 0.04,
    cutout: 'classic',
    cameraStyle: 'single',
  },
  {
    id: 'ipad-pro',
    name: 'iPad Pro',
    category: 'apple',
    width: 4.2,
    height: 5.5,
    depth: 0.18,
    cornerRadius: 0.24,
    bezel: 0.16,
    screenCornerRadius: 0.14,
    cutout: 'none',
    cameraStyle: 'single',
  },
  {
    id: 'android-flagship',
    name: 'Android 旗舰',
    category: 'android',
    width: 2.18,
    height: 4.55,
    depth: 0.24,
    cornerRadius: 0.22,
    bezel: 0.075,
    screenCornerRadius: 0.17,
    cutout: 'punch-hole',
    cameraStyle: 'android-bar',
  },
];

const FRAME_COLORS = [
  { id: 'titanium', label: '原色钛', hex: '#b6afa4' },
  { id: 'space-black', label: '深空黑', hex: '#262523' },
  { id: 'silver', label: '星光银', hex: '#e6e2dc' },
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
  const x = -w / 2;
  const y = -h / 2;
  const radius = Math.min(r, w / 2, h / 2);

  shape.moveTo(x + radius, y);
  shape.lineTo(x + w - radius, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + radius);
  shape.lineTo(x + w, y + h - radius);
  shape.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  shape.lineTo(x + radius, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function createNormalizedScreenGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 24);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    uv.setXY(i, (px + w / 2) / w, (py + h / 2) / h);
  }
  uv.needsUpdate = true;
  return geo;
}

function createPlaceholderTexture(deviceName: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1440;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 720, 1440);
  grad.addColorStop(0, '#f3f0ec');
  grad.addColorStop(1, '#e2dacf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 720, 1440);

  ctx.fillStyle = '#645034';
  ctx.font = '600 44px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(deviceName, 360, 660);

  ctx.fillStyle = '#92897d';
  ctx.font = '400 28px Inter, sans-serif';
  ctx.fillText('上传你的界面截图', 360, 720);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const MockupStudio: React.FC = () => {
  const [deviceId, setDeviceId] = useState<DeviceId>('iphone-16-pro');
  const [frameColor, setFrameColor] = useState<string>('#b6afa4');
  const [bgId, setBgId] = useState<string>('paper');
  const [customBg, setCustomBg] = useState<string>('#e9e3db');
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('cover');
  const [userImg, setUserImg] = useState<HTMLImageElement | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const deviceGroupRef = useRef<THREE.Group | null>(null);
  const screenMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const activeDevice = DEVICES.find((d) => d.id === deviceId) ?? DEVICES[0];

  const loadScreenImage = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUserImg(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  // Build fitted texture matching screen aspect ratio
  const buildScreenTexture = useCallback(
    (img: HTMLImageElement, spec: DeviceSpec, mode: 'cover' | 'contain'): THREE.CanvasTexture => {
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

      const scale =
        mode === 'cover'
          ? Math.max(targetW / img.width, targetH / img.height)
          : Math.min(targetW / img.width, targetH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (targetW - dw) / 2;
      const dy = (targetH - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    },
    []
  );

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      36,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(2.4, 0.8, 7.6);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.5;
    controls.maxDistance = 14;
    controlsRef.current = controls;

    // Studio lighting
    const ambient = new THREE.AmbientLight(0xffffff, 1.3);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(5, 7, 6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef2ff, 1.1);
    fillLight.position.set(-6, 2, 4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.4);
    rimLight.position.set(0, -4, -6);
    scene.add(rimLight);

    const group = new THREE.Group();
    scene.add(group);
    deviceGroupRef.current = group;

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

  // Rebuild 3D device mesh when device or frame color changes
  useEffect(() => {
    const group = deviceGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }

    const spec = activeDevice;
    const frameMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(frameColor),
      metalness: 0.78,
      roughness: 0.28,
    });
    const darkGlassMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      metalness: 0.2,
      roughness: 0.12,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(frameColor).multiplyScalar(0.92),
      metalness: 0.45,
      roughness: 0.4,
    });

    // Metallic body
    const bodyShape = createRoundedRectShape(spec.width, spec.height, spec.cornerRadius);
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: spec.depth,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 4,
      curveSegments: 20,
    });
    bodyGeo.translate(0, 0, -spec.depth / 2);
    const bodyMesh = new THREE.Mesh(bodyGeo, frameMat);
    group.add(bodyMesh);

    // Front glass bezel plate
    const frontGeo = new THREE.ShapeGeometry(
      createRoundedRectShape(spec.width - 0.03, spec.height - 0.03, spec.cornerRadius - 0.015),
      20
    );
    const frontMesh = new THREE.Mesh(frontGeo, darkGlassMat);
    frontMesh.position.z = spec.depth / 2 + 0.026;
    group.add(frontMesh);

    // Screen plane
    const screenW = spec.width - spec.bezel * 2;
    const screenH =
      spec.cutout === 'classic' ? spec.height - spec.bezel * 3.6 : spec.height - spec.bezel * 2;
    const screenGeo = createNormalizedScreenGeometry(screenW, screenH, spec.screenCornerRadius);
    const tex = userImg
      ? buildScreenTexture(userImg, spec, fitMode)
      : createPlaceholderTexture(spec.name);
    const screenMat = new THREE.MeshBasicMaterial({ map: tex });
    screenMatRef.current = screenMat;
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.z = spec.depth / 2 + 0.029;
    group.add(screenMesh);

    // Front camera cutout
    const cutoutMat = new THREE.MeshBasicMaterial({ color: 0x090909 });
    if (spec.cutout === 'dynamic-island') {
      const islandGeo = new THREE.ShapeGeometry(createRoundedRectShape(0.46, 0.13, 0.065), 16);
      const island = new THREE.Mesh(islandGeo, cutoutMat);
      island.position.set(0, screenH / 2 - 0.14, spec.depth / 2 + 0.032);
      group.add(island);
    } else if (spec.cutout === 'notch') {
      const notchGeo = new THREE.ShapeGeometry(createRoundedRectShape(0.75, 0.15, 0.06), 12);
      const notch = new THREE.Mesh(notchGeo, cutoutMat);
      notch.position.set(0, screenH / 2 - 0.05, spec.depth / 2 + 0.032);
      group.add(notch);
    } else if (spec.cutout === 'punch-hole') {
      const holeGeo = new THREE.CircleGeometry(0.055, 20);
      const hole = new THREE.Mesh(holeGeo, cutoutMat);
      hole.position.set(0, screenH / 2 - 0.14, spec.depth / 2 + 0.032);
      group.add(hole);
    } else if (spec.cutout === 'classic') {
      const homeGeo = new THREE.RingGeometry(0.11, 0.135, 32);
      const home = new THREE.Mesh(
        homeGeo,
        new THREE.MeshBasicMaterial({ color: 0x555555 })
      );
      home.position.set(0, -spec.height / 2 + 0.19, spec.depth / 2 + 0.031);
      group.add(home);
    }

    // Back plate & camera module
    const backGeo = new THREE.ShapeGeometry(
      createRoundedRectShape(spec.width - 0.04, spec.height - 0.04, spec.cornerRadius - 0.02),
      20
    );
    const backMesh = new THREE.Mesh(backGeo, backMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -spec.depth / 2 - 0.026;
    group.add(backMesh);

    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x111115,
      metalness: 0.9,
      roughness: 0.1,
    });

    if (spec.cameraStyle === 'triple-pro' || spec.cameraStyle === 'dual') {
      const bumpSize = spec.cameraStyle === 'triple-pro' ? 0.84 : 0.72;
      const bumpGeo = new THREE.ExtrudeGeometry(
        createRoundedRectShape(bumpSize, bumpSize, 0.16),
        { depth: 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3 }
      );
      const bump = new THREE.Mesh(bumpGeo, backMat);
      bump.rotation.y = Math.PI;
      bump.position.set(
        spec.width / 2 - bumpSize / 2 - 0.16,
        spec.height / 2 - bumpSize / 2 - 0.16,
        -spec.depth / 2 - 0.02
      );
      group.add(bump);

      const lensPositions =
        spec.cameraStyle === 'triple-pro'
          ? [
              [0.19, 0.19],
              [0.19, -0.19],
              [-0.19, 0],
            ]
          : [
              [0.16, 0.16],
              [-0.16, -0.16],
            ];
      for (const [lx, ly] of lensPositions) {
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 24), lensMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(
          spec.width / 2 - bumpSize / 2 - 0.16 + lx,
          spec.height / 2 - bumpSize / 2 - 0.16 + ly,
          -spec.depth / 2 - 0.09
        );
        group.add(lens);
      }
    } else if (spec.cameraStyle === 'android-bar') {
      const barW = spec.width - 0.24;
      const barGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(barW, 0.42, 0.12), {
        depth: 0.07,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      const bar = new THREE.Mesh(barGeo, darkGlassMat);
      bar.rotation.y = Math.PI;
      bar.position.set(0, spec.height / 2 - 0.68, -spec.depth / 2 - 0.02);
      group.add(bar);
    }

    // Adjust camera distance nicely for iPad vs Phone
    if (cameraRef.current && controlsRef.current) {
      const dist = spec.id === 'ipad-pro' ? 9.5 : 7.6;
      cameraRef.current.position.set(2.1, 0.6, dist);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [activeDevice, frameColor, userImg, fitMode, buildScreenTexture]);

  const setPresetAngle = (x: number, y: number, z: number) => {
    if (!cameraRef.current || !controlsRef.current) return;
    const scale = activeDevice.id === 'ipad-pro' ? 1.25 : 1;
    cameraRef.current.position.set(x * scale, y * scale, z * scale);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  };

  const handleExport = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;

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
    outCanvas.toBlob((blob) => {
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
            <span className="text-[#92897d] hidden sm:inline">拖拽画面 360° 旋转 · 滚轮缩放</span>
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
              onClick={() => setPresetAngle(-3.8, 1.2, 6.4)}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] transition"
            >
              左侧
            </button>
            <button
              onClick={() => setPresetAngle(3.2, 0.9, -6.8)}
              className="px-2.5 py-1.5 rounded-lg border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] transition"
            >
              背面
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
          className={`flex-1 min-h-[520px] w-full cursor-grab active:cursor-grabbing ${
            bgId === 'transparent' ? 'bg-checkerboard' : ''
          }`}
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
            {DEVICES.map((d) => (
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
                  {d.id === 'ipad-pro' ? (
                    <Tablet className="w-3.5 h-3.5 text-[#645034]" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 text-[#645034]" />
                  )}
                  {d.name}
                </span>
                <span className="text-[10px] text-[#92897d]">
                  {d.category === 'apple' ? 'Apple' : 'Android'}
                </span>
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

        <div className="border-t border-[#e2dacf] pt-3">
          <h3 className="text-xs font-semibold text-[#545454] mb-2">画面填充方式</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setFitMode('cover')}
              className={`py-1.5 rounded-lg text-xs border transition ${
                fitMode === 'cover'
                  ? 'border-[#645034] bg-[#f3f0ec] text-[#181614] font-medium'
                  : 'border-[#e2dacf] bg-[#f3f0ec]/60 text-[#545454]'
              }`}
            >
              铺满屏幕
            </button>
            <button
              onClick={() => setFitMode('contain')}
              className={`py-1.5 rounded-lg text-xs border transition ${
                fitMode === 'contain'
                  ? 'border-[#645034] bg-[#f3f0ec] text-[#181614] font-medium'
                  : 'border-[#e2dacf] bg-[#f3f0ec]/60 text-[#545454]'
              }`}
            >
              完整适应
            </button>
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
          onClick={() => setPresetAngle(2.4, 0.8, 7.2)}
          className="mt-auto w-full py-2 rounded-xl border border-[#e2dacf] bg-[#f3f0ec] hover:bg-[#e9e3db] text-xs text-[#545454] flex items-center justify-center gap-1.5 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          重置 3D 视角
        </button>
      </div>
    </div>
  );
};
