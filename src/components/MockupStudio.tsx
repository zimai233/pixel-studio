import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DEVICE_SPECS, DUO_CAMERA, DUO_COVER, displaySize, requestedDevice, type DeviceId, type DeviceSpec } from '../mockup/devices';
import { buildModel } from '../mockup/model';
import { BANDS } from '../mockup/watch';
import { disposeModel } from '../mockup/geometry';
import { Timeline } from './Timeline';
import { FigmaColorField } from './FigmaColorField';
import { UiSlider } from './ui/Slider';
import type { CanvasUiTheme } from '../utils/canvasTheme';
import type { Shot } from '../mockup/motion';
import { recordFold } from '../mockup/record';
import { placeholder } from '../mockup/artwork';
import {
  Check,
  Download,
  Grid3x3,
  Lock,
  Maximize2,
  RotateCcw,
  Move, Orbit, Minus, Plus, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, LocateFixed,
  Sparkles,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  computeEffectiveRect,
  computePresetRect,
  computeSnappedMove,
  computeSnappedResize,
  type NormalizedRect,
  type SnapGuides,
} from '../utils/mockupMath';
import type { CanvasApplyPayload } from '../types/canvas';

const FRAME_COLORS = [
  { id: 'titanium', label: '原色钛', hex: '#aba398' },
  { id: 'space-black', label: '深空黑', hex: '#282726' },
  { id: 'silver', label: '星光银', hex: '#e6e2dc' },
  { id: 'desert', label: '沙漠金', hex: '#cbb092' },
];

const BG_OPTIONS = [
  { id: 'studio', label: '雾紫', hex: '#e5f4ff' },
  { id: 'paper', label: '暖纸色', hex: '#f3f0ec' },
  { id: 'transparent', label: '透明', hex: 'transparent' },
  { id: 'white', label: '纯白', hex: '#ffffff' },
  { id: 'dark', label: '深墨', hex: '#181614' },
];

const UI_POSES: Array<{ id: string; label: string; pos: [number, number, number] }> = [
  { id: 'front', label: '正视', pos: [0, 0, 1] },
  { id: 'tilt-right', label: '微倾', pos: [0.48, 0.18, 1] },
  { id: 'tilt-left', label: '左倾', pos: [-0.55, 0.16, 1] },
  { id: 'top-angle', label: '俯视', pos: [0.4, 0.65, 1] },
  { id: 'low-angle', label: '仰视', pos: [-0.36, -0.58, 1] },
  { id: 'rear', label: '背面', pos: [0.46, 0.22, -1] },
];

function fitDistance(spec: DeviceSpec, camera: THREE.PerspectiveCamera) {
  if (spec.id === 'iphone-duo') {
    return Math.max(5.27, 5.94 / camera.aspect) / (2 * Math.tan(camera.fov * Math.PI / 360));
  }
  const height = spec.id === 'apple-watch' ? 5.95 : spec.height * 1.24;
  const width = spec.id === 'apple-watch' ? 5.1 : spec.width * 1.23;
  return Math.max(height, width / camera.aspect) / (2 * Math.tan(camera.fov * Math.PI / 360));
}

function useScreenState(spec: DeviceSpec, invalidate: React.RefObject<() => void>) {
  const [fitMode, setFitMode] = useState<'cover' | 'stretch' | 'contain' | 'tile'>('cover');
  const [imgScale, setImgScale] = useState(1);
  const [imgOffsetX, setImgOffsetX] = useState(0);
  const [imgOffsetY, setImgOffsetY] = useState(0);
  const [userImg, setUserImg] = useState<HTMLImageElement | HTMLVideoElement | null>(null);
  const video = userImg instanceof HTMLVideoElement ? userImg : null;
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [screenBg, setScreenBg] = useState('#141210');
  const [imgRect, setImgRect] = useState<NormalizedRect>({ x: 0, y: 0, w: 1, h: 1 });
  const effectiveRect = React.useMemo(
    () => computeEffectiveRect(imgRect, imgScale, imgOffsetX, imgOffsetY),
    [imgRect, imgScale, imgOffsetX, imgOffsetY]
  );
  const request = useRef(0);
  const currentSpec = useRef(spec);
  currentSpec.current = spec;
  useEffect(() => () => { if (userImg) { if (userImg instanceof HTMLVideoElement) userImg.pause(); URL.revokeObjectURL(userImg.src); } }, [userImg]);
  const loadScreenImage = useCallback((file: File) => {
    const ticket = ++request.current;
    const img = file.type.startsWith('video/') ? document.createElement('video') : new Image();
    setError('');
    const loaded = () => {
      if (img instanceof HTMLVideoElement) {
        img.width = img.videoWidth;
        img.height = img.videoHeight;
      }

      if (ticket !== request.current) return URL.revokeObjectURL(img.src);
      setUserImg(img);
      setName(file.name);
      setImgRect(computePresetRect(img.width, img.height, displaySize(currentSpec.current).aspect, 'cover'));
      setFitMode('cover');
      setImgScale(1);
      setImgOffsetX(0);
      setImgOffsetY(0);
    };
    if (img instanceof HTMLVideoElement) {
      img.muted = true;
      img.playsInline = true;
      img.loop = true;
      img.preload = 'auto';
      img.onloadeddata = loaded;
    } else img.onload = loaded;
    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      if (ticket === request.current) setError('无法读取，请使用 JPG、PNG 或 H.264 MP4');
    };
    img.src = URL.createObjectURL(file);
  }, []);
  const texture = useCallback(() => {
      if (!userImg) return placeholder(spec);
      const img = userImg;
      const mode = fitMode;
      const aspect = 1 / displaySize(spec).aspect;
      const targetW = video ? Math.min(Math.max(720, video.videoWidth), spec.visiblePx.w) : Math.max(1024, spec.visiblePx.w);
      const targetH = Math.round(targetW * aspect);
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d')!;
      const draw = () => {
      ctx.fillStyle = screenBg;
      ctx.fillRect(0, 0, targetW, targetH);
      if (mode === 'tile') {
        const tileW = Math.max(32, Math.round((targetW / 2) * imgScale));
        const tileH = Math.max(32, Math.round(tileW * (img.height / img.width)));
        const ox = (imgOffsetX / 100) * targetW;
        const oy = (imgOffsetY / 100) * targetH;
        for (let y = ((oy % tileH) - tileH) % tileH; y < targetH; y += tileH) {
          for (let x = ((ox % tileW) - tileW) % tileW; x < targetW; x += tileW) {
            ctx.drawImage(img, x, y, tileW, tileH);
          }
        }
      } else {
        ctx.drawImage(img, effectiveRect.x * targetW, effectiveRect.y * targetH,
          effectiveRect.w * targetW, effectiveRect.h * targetH);
      }
      };
      draw();
      const tex = new THREE.CanvasTexture(canvas);
      if (img instanceof HTMLVideoElement) {
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        let raf = 0, last = -1;
        const update = () => {
          if (img.readyState >= 2 && !img.seeking && img.currentTime !== last) {
            last = img.currentTime;
            draw();
            tex.needsUpdate = true;
            invalidate.current();
          }
          if (!img.paused) raf = requestAnimationFrame(update);
        };
        const refresh = () => { cancelAnimationFrame(raf); update(); };
        img.addEventListener('play', refresh);
        img.addEventListener('seeked', refresh);
        tex.addEventListener('dispose', () => {
          cancelAnimationFrame(raf);
          img.removeEventListener('play', refresh);
          img.removeEventListener('seeked', refresh);
        });
        refresh();
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
  }, [userImg, spec, fitMode, effectiveRect, imgScale, imgOffsetX, imgOffsetY, screenBg]);
  return { fitMode, setFitMode, imgScale, setImgScale, imgOffsetX, setImgOffsetX, imgOffsetY, setImgOffsetY,
    userImg, userImgUrl: userImg?.src, screenBg, setScreenBg, imgRect, setImgRect, effectiveRect,
    loadScreenImage, texture, name, video, error, clear: () => { ++request.current; setUserImg(null); setName(''); setError(''); } };
}

export interface MockupStudioProps {
  active?: boolean;
  uiTheme?: CanvasUiTheme;
  externalFile?: { file: File; token: number } | null;
  onApplyToCanvas?: (payload: CanvasApplyPayload) => void;
}

export const MockupStudio: React.FC<MockupStudioProps> = ({ externalFile, active = true, uiTheme = 'light', onApplyToCanvas }) => {
  const [deviceId, setDeviceId] = useState<DeviceId>(() => requestedDevice() ?? 'iphone-16-pro');
  const [bandColor, setBandColor] = useState<string>(BANDS[0][1]);
  const [activePose, setActivePose] = useState<string>('tilt-right');
  const [frameColor, setFrameColor] = useState<string>('#aba398');
  const [bgId, setBgId] = useState<string>('studio');
  const [customBg, setCustomBg] = useState<string>('#e9e3db');
  const duo = deviceId === 'iphone-duo';
  const [degrees, setDegrees] = useState(() => {
    const angle = new URLSearchParams(location.search).get('angle');
    return angle && Number.isFinite(+angle) ? THREE.MathUtils.clamp(+angle, 0, 180) : 144;
  });
  const [recorded, setRecorded] = useState<number | null>(null);
  const [ratio,setRatio] = useState(0);
  const [recordError, setRecordError] = useState('');
  const recorder = useRef<AbortController | null>(null);
  const foldPreview = useRef(()=>{});
  const invalidate = useRef(() => {});
  const [targetCover, setTargetCover] = useState(degrees < 68);
  const outer = duo && targetCover;
  const [duoColor, setDuoColor] = useState('#efede8');
  const activeSpec = DEVICE_SPECS[deviceId];
  const editSpec = outer ? DUO_COVER : activeSpec;
  const innerState = useScreenState(activeSpec, invalidate);
  const outerState = useScreenState(DUO_COVER, invalidate);
  const { fitMode, setFitMode, imgScale, setImgScale, imgOffsetX, setImgOffsetX, imgOffsetY, setImgOffsetY,
    userImg, userImgUrl, screenBg, setScreenBg, imgRect, setImgRect, effectiveRect,
    loadScreenImage } = outer ? outerState : innerState;
  const Preview = userImg instanceof HTMLVideoElement ? 'video' : 'img';
  const [exportScale, setExportScale] = useState<1 | 2 | 3>(2);
  const [glassReflection, setGlassReflection] = useState(true);
  const rectHistoryRef = useRef<NormalizedRect[]>([]);
  const [historyLen, setHistoryLen] = useState<number>(0);
  const [screenEditorOpen, setScreenEditorOpen] = useState<boolean>(false);
  const [lockAspect, setLockAspect] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapGuides, setSnapGuides] = useState<SnapGuides>({ x: [], y: [] });

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootGroupRef = useRef<THREE.Group | null>(null);
  const modelRef = useRef<ReturnType<typeof buildModel> | null>(null);

  const previousDistance = useRef(0);
  const [framing,setFraming] = useState({x:0,y:0});
  const [moving,setMoving] = useState(false);
  const pauseFilm = useRef(()=>{});
  const compose = (dx:number,dy:number,scale=1) => {
    pauseFilm.current();
    const cam = cameraRef.current!;
    const controls = controlsRef.current!;
    const vector = cam.position.clone().sub(controls.target);
    const unit = 2 * vector.length() * Math.tan(THREE.MathUtils.degToRad(cam.fov/2)) * .04;
    if (!dx && !dy && scale===1) controls.target.set(0,0,0);
    else controls.target.add(new THREE.Vector3(-dx,dy,0).applyQuaternion(cam.quaternion).multiplyScalar(unit));
    cam.position.copy(controls.target).add(vector.multiplyScalar(scale));
    controls.update();
    invalidate.current();
  };

  const editorFrameRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    type: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    origRect: NormalizedRect;
  } | null>(null);

  const { aspect: screenAspect, width: screenW, height: screenH, radius } = displaySize(editSpec);
  const visiblePx = editSpec.visiblePx;
  const specRef = useRef(activeSpec);

  const pushRectHistory = useCallback((snapshot: NormalizedRect) => {
    rectHistoryRef.current = [...rectHistoryRef.current.slice(-29), { ...snapshot }];
    setHistoryLen(rectHistoryRef.current.length);
  }, []);

  const undoRect = useCallback(() => {
    const prev = rectHistoryRef.current.pop();
    if (!prev) return;
    setHistoryLen(rectHistoryRef.current.length);
    setImgRect(prev);
    setImgScale(1);
    setImgOffsetX(0);
    setImgOffsetY(0);
  }, [setImgRect, setImgScale, setImgOffsetX, setImgOffsetY]);

  const computePreset = useCallback(
    (img: HTMLImageElement | HTMLVideoElement, mode: 'cover' | 'stretch' | 'contain') =>
      computePresetRect(img.width, img.height, screenAspect, mode),
    [screenAspect]
  );

  const lastToken = useRef<number | null>(null);
  useEffect(() => {
    if (externalFile && lastToken.current !== externalFile.token) {
      lastToken.current = externalFile.token;
      loadScreenImage(externalFile.file);
    }
  }, [externalFile, loadScreenImage]);
  useEffect(() => {
    rectHistoryRef.current = [];
    setHistoryLen(0);
  }, [editSpec, userImg]);

  const angleRef = useRef(degrees);
  angleRef.current = degrees;
  useEffect(() => {
    if (!active || !duo) return;
    const id = setTimeout(() => {
      const url = new URL(location.href);
      url.searchParams.set('device', 'iphone-duo');
      url.searchParams.set('angle', String(Math.round(degrees)));
      history.replaceState(null, '', url);
    }, 200);
    return () => clearTimeout(id);
  }, [degrees, duo, active]);
  const poseFold = (angle: number) => {
    setDegrees(angle);
    setTargetCover(angle < 68);
    setPresetAngle(UI_POSES[angle === 90 ? 0 : 1]);
  };
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      28,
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
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio, 1.5), 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Physically calibrated Three.js RoomEnvironment for smooth, natural satin-metal reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const environment = pmremGenerator.fromScene(roomEnv, 0.025);
    scene.environment = environment.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.5;
    controls.maxDistance = 50;
    controlsRef.current = controls;

    // Balanced studio fill lights
    const hemi = new THREE.HemisphereLight(0xfffaf2, 0x8a8278, 0.45);
    scene.add(hemi);

    const softKey = new THREE.DirectionalLight(0xfff8ee, 0.7);
    softKey.position.set(4, 7, 6);
    scene.add(softKey);

    const rimLight = new THREE.DirectionalLight(0xf6efe6, 0.35);
    rimLight.position.set(-4, 3, -5);
    scene.add(rimLight);

    const group = new THREE.Group();
    scene.add(group);
    rootGroupRef.current = group;

    let animId = 0;
    const redraw = () => {
      if (animId || recorder.current) return;
      animId = requestAnimationFrame(() => {
        animId = 0;
        if (!container.clientWidth) return;
        controls.update();
        renderer.render(scene, camera);
      });
    };
    invalidate.current = redraw;
    controls.addEventListener('change', redraw);
    controls.addEventListener('start', () => { pauseFilm.current();setActivePose(''); });

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h || recorder.current) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const distance = fitDistance(specRef.current, camera);
      const zoom = controls.getDistance() / (previousDistance.current || distance);
      camera.position.sub(controls.target).setLength(distance * zoom).add(controls.target);
      previousDistance.current = distance;
      renderer.setSize(w, h);
      redraw();
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.removeEventListener('change', redraw);
      controls.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const finish = duo ? duoColor : frameColor;
  useEffect(() => {
    const root = rootGroupRef.current!;
    const model = buildModel(activeSpec, finish, bandColor);
    root.add(model.body);
    modelRef.current = model;
    return () => {
      root.remove(model.body);
      disposeModel(model.body);
    };
  }, [activeSpec, finish, bandColor]);

  // Image adjustments only replace the display texture. Keep the geometry and orbit.
  useEffect(() => {
    const model = modelRef.current!;
    const texture = innerState.texture();
    model.screen.map = texture;
    model.screen.needsUpdate = true;
    invalidate.current();
    return () => texture.dispose();
  }, [activeSpec, finish, bandColor, innerState.texture]);

  useEffect(() => {
    const cover = modelRef.current?.cover;
    if (!cover) return;
    const texture = outerState.texture();
    cover.map = texture;
    cover.needsUpdate = true;
    invalidate.current();
    return () => texture.dispose();
  }, [activeSpec, finish, bandColor, outerState.texture]);

  useEffect(() => {
    modelRef.current!.reflection.visible = glassReflection;
    invalidate.current();
  }, [activeSpec, finish, bandColor, glassReflection]);

  useEffect(() => {
    modelRef.current?.fold?.(degrees);
    invalidate.current();
  }, [activeSpec, finish, bandColor, degrees, glassReflection]);

  useEffect(()=>{
    const controls=controlsRef.current!;
    controls.mouseButtons.LEFT = moving ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.touches.ONE = moving ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  },[moving]);

  useEffect(()=>{
    const camera=cameraRef.current!;
    // A normalized film shift keeps the same screen-space position across all shots.
    const aspect=camera.aspect;
    if (framing.x || framing.y)
      camera.setViewOffset(aspect,1,-aspect*framing.x/100,-framing.y/100,aspect,1);
    else camera.clearViewOffset();
    invalidate.current();
  },[framing]);

  const setPresetAngle = useCallback((pose: typeof UI_POSES[number]) => {
    const camera = cameraRef.current!;
    const controls = controlsRef.current!;
    const distance = fitDistance(activeSpec, camera);
    previousDistance.current = distance;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    controls.target.set(0, 0, 0);
    camera.position.set(...pose.pos).setLength(distance);
    controls.update();
    setActivePose(pose.id);
    invalidate.current();
  }, [activeSpec]);

  useEffect(() => {
    specRef.current = activeSpec;
    setPresetAngle(UI_POSES[duo && angleRef.current === 90 ? 0 : 1]);
  }, [duo, activeSpec, setPresetAngle]);

  const selectDevice = (id: DeviceId) => {
    if (deviceId === id) return;
    setDegrees(144);
    setTargetCover(false);
    setDeviceId(id);
    const { userImg, fitMode, setImgRect, setImgScale, setImgOffsetX, setImgOffsetY } = innerState;
    if (userImg && fitMode !== 'tile') {
      const { aspect } = displaySize(DEVICE_SPECS[id]);
      setImgRect(computePresetRect(userImg.width, userImg.height, aspect, fitMode));
      setImgScale(1);
      setImgOffsetX(0);
      setImgOffsetY(0);
    }
    rectHistoryRef.current = [];
    setHistoryLen(0);
    const url = new URL(window.location.href);
    url.searchParams.set('device', id);
    url.searchParams.delete('angle');
    window.history.replaceState(null, '', url);
  };

  const renderCurrentSnapshot = useCallback(
    (scale = 1): {
      canvas: HTMLCanvasElement;
      width: number;
      height: number;
    } | null => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const container = mountRef.current;
      if (!renderer || !scene || !camera || !container) return null;

      const origW = container.clientWidth;
      const origH = Math.max(1, container.clientHeight);
      const origRatio = renderer.getPixelRatio();

      if (scale !== origRatio) {
        renderer.setPixelRatio(1);
        renderer.setSize(origW * scale, origH * scale, false);
      }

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

      if (scale !== origRatio) {
        renderer.setPixelRatio(origRatio);
        renderer.setSize(origW, origH, false);
        invalidate.current();
      }

      return { canvas: outCanvas, width: outCanvas.width, height: outCanvas.height };
    },
    [bgId, customBg]
  );

  useEffect(() => {
    if (!screenEditorOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScreenEditorOpen(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoRect();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx =
          e.key === 'ArrowLeft'
            ? -step / visiblePx.w
            : e.key === 'ArrowRight'
              ? step / visiblePx.w
              : 0;
        const dy =
          e.key === 'ArrowUp'
            ? -step / visiblePx.h
            : e.key === 'ArrowDown'
              ? step / visiblePx.h
              : 0;
        setImgRect((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screenEditorOpen, undoRect, visiblePx]);

  const handleEditorPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const frame = editorFrameRef.current;
    if (!drag || !frame) return;

    const rect = frame.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const tolX = e.altKey ? 0 : 9 / rect.width;
    const tolY = e.altKey ? 0 : 9 / rect.height;

    if (drag.type === 'move') {
      const snapped = computeSnappedMove(drag.origRect, dx, dy, tolX, tolY);
      setSnapGuides(snapped.guides);
      setImgRect(snapped.rect);
      return;
    }

    const ratio = lockAspect && userImg ? screenAspect / (userImg.width / userImg.height) : null;
    const snapped = computeSnappedResize(drag.type, drag.origRect, dx, dy, tolX, tolY, ratio);
    setSnapGuides(snapped.guides);
    setImgRect(snapped.rect);
  };

  useEffect(() => {

    return () => recorder.current?.abort();
  }, [active]);

  const capture = (t:number):Shot => {
    const cam = cameraRef.current!;
    const target = controlsRef.current!.target;
    const dir = cam.position.clone().sub(target);
    return { t, yaw: THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z)),
      pitch: THREE.MathUtils.radToDeg(Math.asin(dir.y / dir.length())),
      zoom: fitDistance(activeSpec,cam) / dir.length(), x: target.x, y: target.y, z: target.z, fold: degrees };
  };
  const apply = (shot:Shot) => {
    const cam = cameraRef.current!;
    const controls = controlsRef.current!;
    const distance = fitDistance(activeSpec,cam)/shot.zoom;
    controls.target.set(shot.x,shot.y,shot.z);
    cam.position.setFromSphericalCoords(distance, THREE.MathUtils.degToRad(90-shot.pitch),
      THREE.MathUtils.degToRad(shot.yaw)).add(controls.target);
    cam.lookAt(controls.target);
    if (duo) {
      modelRef.current?.fold?.(shot.fold);
      if (!recorder.current) setDegrees(shot.fold);
    }
    setActivePose('');
    invalidate.current();
  };

  const saveAnimation = async (duration=5.4, movie?: (t:number)=>void) => {
    const model = modelRef.current;
    if (!model || (!model.fold && !movie) || recorder.current) return;
    const previous = capture(0);
    const controls = controlsRef.current!;
    controls.enabled = false;
    const controller = new AbortController();
    recorder.current = controller;
    setRecordError('');
    setRecorded(0);
    const cancel = () => { if (document.hidden) controller.abort(); };
    document.addEventListener('visibilitychange', cancel);
    try {
      await recordFold(rendererRef.current!, sceneRef.current!, cameraRef.current!, movie ?? model.fold!,
        canvasBgStyle?.backgroundColor ?? '#f3f0ec', setRecorded, controller.signal, duration, !!movie,
        [innerState.video, duo ? outerState.video : null].filter((v):v is HTMLVideoElement=>!!v),ratio);
    } catch {
      if (!controller.signal.aborted) setRecordError('录制失败，请换用支持视频录制的浏览器重试。');
    } finally {
      document.removeEventListener('visibilitychange', cancel);
      recorder.current = null;
      setRecorded(null);
      controls.enabled = true;
      apply(previous);
      invalidate.current();
    }
  };

  const handleExport = () => {
    const snap = renderCurrentSnapshot(exportScale);
    if (!snap) return;
    snap.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mockup-${deviceId}-${exportScale}x-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const handleSendToCanvas = () => {
    if (!onApplyToCanvas) return;
    const snap = renderCurrentSnapshot(exportScale);
    if (!snap) return;
    snap.canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `mockup-${deviceId}-${exportScale}x-${Date.now()}.png`, {
        type: 'image/png',
      });
      onApplyToCanvas({
        file,
        mode: 'new',
        tag: '3D 样机',
        title: `${activeSpec.name} 样机`,
      });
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
    <div className={`grid grid-cols-1 lg:grid-cols-12 gap-4 h-full ${uiTheme === 'dark' ? 'canvas-dark' : ''}`}>
      {recorded !== null && <div className="fixed inset-0 z-50 bg-black/5 flex items-end justify-center pb-12">
        <div role="status" className="flex gap-4 text-sm items-center bg-[#e5f4ff] shadow-lg rounded-xl px-5 py-3">
          正在导出视频 {recorded}% · 请保持页面可见
          <button className="studio-option" onClick={()=>recorder.current?.abort()}>取消</button>
        </div>
      </div>}
      {/* 3D Interactive Viewport */}
      <div className="lg:col-span-8 xl:col-span-9 min-w-0 lg:sticky lg:top-[72px] self-start h-[92svh] min-h-[730px] lg:min-h-[670px] lg:h-[calc(100svh-96px)] flex flex-col bg-[#ffffff] border border-[#e6e6e6] rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#e6e6e6] bg-[#ffffff]">
          <div className="sources flex flex-wrap items-center gap-2 text-xs">
            <select aria-label="选择设备型号" className="studio-option font-semibold" value={deviceId} onChange={e=>selectDevice(e.target.value as DeviceId)}>
              {Object.values(DEVICE_SPECS).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            {(duo ? [innerState, outerState] : [innerState]).map((state,i) => {
              const label = duo ? (i ? '外屏' : '内屏') : '屏幕';
              const select = () => { pauseFilm.current(); if (duo) poseFold(i ? 0 : 180); };
              const upload = (file?: File) => {
                if (!file) return;
                select();
                state.loadScreenImage(file);
              };
              return <div key={label} className="media-slot" data-active={Boolean(i) === outer}
                onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); upload(e.dataTransfer.files[0]);}}>
                <button onClick={select} aria-label={'编辑'+label} title={'编辑'+label}>{label}</button>
                <label title={state.name || '选择图片或视频'}>
                  <Upload size={13}/><span>{state.name || '上传素材'}</span>
                  <input type="file" aria-label={'上传'+label} accept="image/*,video/*" className="hidden"
                    onChange={e=>{upload(e.target.files?.[0]); e.target.value='';}}/>
                </label>
                {state.name && <button aria-label={'清除'+label} onClick={state.clear} className="inline-flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>}
                {state.error && <span role="alert">{state.error}</span>}
              </div>;
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setScreenEditorOpen(true)}
              className="px-2.5 py-1.5 rounded-lg border border-[#0d99ff] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-xs text-[#007be5] font-medium flex items-center gap-1 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              编辑屏幕
            </button>
            <div className="flex items-center gap-1 ml-1 bg-[#f5f5f5] border border-[#e6e6e6] rounded-lg p-0.5">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setExportScale(s)}
                  title={`导出 ${s}x 分辨率`}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono transition ${
                    exportScale === s
                      ? 'bg-[#0d99ff] text-white font-semibold'
                      : 'text-[#444444] hover:bg-[#e5f4ff]'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
            {onApplyToCanvas && (
              <button
                onClick={handleSendToCanvas}
                className="btn-tactile-primary px-3 py-1.5 rounded-lg text-xs font-semibold"
              >
                放回画布
              </button>
            )}
            <button
              onClick={handleExport}
              className="btn-tactile-dark px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              导出 PNG
            </button>
          </div>
        </div>

        {duo && (
          <div className="flex flex-wrap gap-2 items-center px-4 py-2.5 bg-[#f5f5f5] border-b border-[#e6e6e6] text-xs">
            {([['内屏', 180], ['半开', 90], ['外屏', 0]] as const).map(([label, value]) => (
              <button key={label} onClick={() => {pauseFilm.current();poseFold(value)}} aria-pressed={Math.round(degrees) === value}
                className="px-3 py-1.5 rounded-lg border border-[#e6e6e6] aria-pressed:bg-[#0d99ff] aria-pressed:text-white">{label}</button>
            ))}
            <button className="studio-option" onClick={()=>foldPreview.current()} title="以当前视角创建开合关键帧">开合动画</button>
            <label className="flex gap-2 items-center flex-1 min-w-48 sm:ml-2">
              开合角度
              <div className="flex-1 min-w-0">
                <UiSlider
                  min={0}
                  max={180}
                  value={Math.round(degrees)}
                  uiTheme={uiTheme}
                  ariaLabel="开合角度"
                  onChange={(v) => {
                    pauseFilm.current();
                    setDegrees(v);
                    setTargetCover(v < 68);
                  }}
                />
              </div>
              <span className="tabular-nums text-right w-9">{Math.round(degrees)}°</span>
            </label>
          </div>
        )}
        {recordError && <span role="alert" className="text-rose-700">{recordError}</span>}
        <div className="flex-1 min-h-[225px] grid place-items-center overflow-hidden bg-[#f5f5f5]" style={{containerType:'size'}}>
        <div
          ref={mountRef}
          style={{...canvasBgStyle,
            width:ratio ? 'min(100cqw, '+100*ratio+'cqh)' : '100%',
            height:ratio ? 'min(100cqh, '+100/ratio+'cqw)' : '100%'}}
          className={`min-h-0 min-w-0 overflow-hidden cursor-grab active:cursor-grabbing ${
            bgId === 'transparent' ? 'bg-checkerboard' : ''
          }`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && /^(image|video)\//.test(file.type)) loadScreenImage(file);
          }}
        />
        </div>
        <div className="compose">
          <select aria-label="预设视角" value={activePose} onChange={e=>{pauseFilm.current();setPresetAngle(UI_POSES.find(p=>p.id===e.target.value)!)}}>
            <option value="" disabled>自定义视角</option>
            {UI_POSES.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <button aria-pressed={!moving} onClick={()=>setMoving(false)}><Orbit size={15}/>旋转</button>
          <button aria-pressed={moving} onClick={()=>setMoving(true)}><Move size={15}/>移动</button>
          <i/>
          {([['向左',ArrowLeft,-1,0],['向右',ArrowRight,1,0],['向上',ArrowUp,0,-1],['向下',ArrowDown,0,1],['居中',LocateFixed,0,0]] as const)
            .map(([label,Icon,x,y])=><button key={label} title={'模型'+label} aria-label={'模型'+label} onClick={()=>compose(x,y)}><Icon size={16}/></button>)}
          <i/>
          <button title="缩小模型" onClick={()=>compose(0,0,1.1)}><Minus size={16}/></button>
          <button title="放大模型" onClick={()=>compose(0,0,1/1.1)}><Plus size={16}/></button>
        </div>
        <Timeline pauseFilm={pauseFilm} ratio={ratio} setRatio={setRatio} key={deviceId} duo={duo} active={active && !screenEditorOpen}
          videos={[innerState.video, duo ? outerState.video : null].filter((v): v is HTMLVideoElement => !!v)}
          capture={capture} apply={apply} exportFilm={saveAnimation} foldPreview={foldPreview}/>
      </div>

      {/* Right Control Panel */}
      <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 bg-[#ffffff] border border-[#e6e6e6] rounded-xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] overflow-y-auto">
        <div className="guide">
          <h2>制作样机</h2>
          <ol><li>选择设备，上传图片或视频</li><li>切换旋转或移动，拖动模型构图</li><li>导出 PNG，或在时间轴制作视频</li></ol>
        </div>
        <div className="border-t border-[#e6e6e6] pt-3 text-xs">
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="font-semibold">全片构图</h3>
            <button className="text-[#007be5]" onClick={()=>setFraming({x:0,y:0})}>归零</button>
          </div>
          <p className="mb-3 text-[#6e6e6e]">同时移动所有镜头，保留关键帧之间的动作</p>
          <div className="grid grid-cols-2 gap-4">
            {(['x','y'] as const).map(axis=><div key={axis} className="space-y-1">
              <div className="flex items-center justify-between">
                <span>{axis==='x'?'水平':'垂直'}</span>
                <output className="tabular-nums font-mono">{framing[axis]}%</output>
              </div>
              <UiSlider
                ariaLabel={axis==='x'?'全片水平':'全片垂直'}
                min={-50}
                max={50}
                value={framing[axis]}
                uiTheme={uiTheme}
                onChange={(v)=>setFraming({...framing,[axis]:v})}
              />
            </div>)}
          </div>
        </div>
        <div className="border-t border-[#e6e6e6] pt-3">
          <h3 className="text-xs font-semibold text-[#444444] mb-2">机身配色</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {(duo ? [{ id: 'white', hex: '#efede8', label: '星白色' }, { id: 'night', hex: '#283142', label: '夜空色' }] : FRAME_COLORS).map((c) => (
              <button
                key={c.id}
                onClick={() => (duo ? setDuoColor : setFrameColor)(c.hex)}
                className={`py-1.5 px-2.5 rounded-lg text-xs border flex items-center gap-2 transition ${
                  finish === c.hex
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-[#e6e6e6]"
                  style={{ backgroundColor: c.hex }}
                />
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {deviceId === 'apple-watch' && (
          <div className="border-t border-[#e6e6e6] pt-3">
            <h3 className="text-xs font-semibold text-[#444444] mb-2">运动表带</h3>
            <div className="grid grid-cols-4 gap-2">
              {BANDS.map(([name, color]) => (
                <button key={color} onClick={() => setBandColor(color)} aria-pressed={bandColor === color}
                  className="flex flex-col items-center gap-1 rounded-lg p-1.5 border border-transparent aria-pressed:border-[#0d99ff] aria-pressed:bg-[#f5f5f5] text-[11px] text-[#444444]">
                  <span style={{ background: color }} className="rounded-full w-5 h-5 border border-black/10" />
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-[#e6e6e6] pt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#444444]">{duo ? (outer ? '外屏素材 · 1398 × 2034' : '内屏素材 · 2670 × 1878') : '屏幕内容填充'}</h3>
            {(imgScale !== 1 || imgOffsetX !== 0 || imgOffsetY !== 0) && (
              <button
                onClick={() => {
                  setImgScale(1);
                  setImgOffsetX(0);
                  setImgOffsetY(0);
                }}
                className="text-[11px] text-[#007be5] hover:underline"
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
                    pushRectHistory(imgRect);
                    setImgRect(computePreset(userImg, m.id));
                    setImgScale(1);
                    setImgOffsetX(0);
                    setImgOffsetY(0);
                  }
                }}
                className={`py-1.5 rounded-lg text-xs border transition ${
                  fitMode === m.id
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between text-[11px] text-[#444444] mb-0.5">
                <span>画面缩放</span>
                <span className="font-mono text-[#007be5]">{Math.round(imgScale * 100)}%</span>
              </div>
              <UiSlider
                min={0.5}
                max={2}
                step={0.05}
                value={imgScale}
                onChange={setImgScale}
                uiTheme={uiTheme}
                ariaLabel="画面缩放"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex justify-between text-[11px] text-[#444444] mb-0.5">
                  <span>左右</span>
                  <span className="font-mono text-[#007be5]">{imgOffsetX}%</span>
                </div>
                <UiSlider
                  min={-50}
                  max={50}
                  value={imgOffsetX}
                  onChange={setImgOffsetX}
                  uiTheme={uiTheme}
                  ariaLabel="左右偏移"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-[#444444] mb-0.5">
                  <span>上下</span>
                  <span className="font-mono text-[#007be5]">{imgOffsetY}%</span>
                </div>
                <UiSlider
                  min={-50}
                  max={50}
                  value={imgOffsetY}
                  onChange={setImgOffsetY}
                  uiTheme={uiTheme}
                  ariaLabel="上下偏移"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#e6e6e6] pt-3">
          <h3 className="text-xs font-semibold text-[#444444] mb-2">导出背景</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_OPTIONS.map((b) => (
              <button
                key={b.id}
                onClick={() => setBgId(b.id)}
                className={`py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition ${
                  bgId === b.id
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-[#e6e6e6]"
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
            <button
              type="button"
              onClick={() => setBgId('custom')}
              className={`py-1.5 px-2 rounded-lg text-xs border flex items-center justify-center gap-1.5 transition ${
                bgId === 'custom'
                  ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium'
                  : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-black/15"
                style={{ backgroundColor: customBg }}
              />
              自选
            </button>
          </div>
          {bgId === 'custom' && (
            <div className="pt-2">
              <FigmaColorField
                value={customBg}
                onChange={(hex) => {
                  setCustomBg(hex);
                  setBgId('custom');
                }}
                uiTheme={uiTheme}
                ariaLabel="自定义样机背景"
                popoverTitle="Background"
              />
            </div>
          )}
        </div>

        <button
          onClick={() => setGlassReflection((v) => !v)}
          className={`w-full py-2 px-3 rounded-xl border text-xs flex items-center justify-between transition ${
            glassReflection
              ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#1e1e1e] font-medium'
              : 'border-[#e6e6e6] bg-[#f5f5f5]/60 text-[#444444] hover:bg-[#e5f4ff]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#007be5]" />
            屏幕玻璃微反光
          </span>
          <span className="text-[11px] text-[#6e6e6e]">{glassReflection ? '已开启' : '关闭'}</span>
        </button>

        <button
          onClick={() => {pauseFilm.current();setFraming({x:0,y:0});setPresetAngle(UI_POSES[1])}}
          className="mt-auto w-full py-2 rounded-xl border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-xs text-[#444444] flex items-center justify-center gap-1.5 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          重置视角与构图
        </button>
      </div>

      {/* Flat 2D Screen Viewport Editor (No 3D phone — edit & stretch image inside visible bounds with 4-corner handles & grid) */}
      {screenEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#f5f5f5]/97 backdrop-blur-sm flex flex-col select-none"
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
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-[#e6e6e6] bg-[#ffffff]">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-[#1e1e1e]">
                {editSpec.name} · 屏幕可视区域平铺编辑
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#f5f5f5] border border-[#e6e6e6] font-mono text-[#007be5]">
                可视尺寸 {visiblePx.w} × {visiblePx.h} px
              </span>
              {!userImgUrl && (
                <label className="cursor-pointer px-2.5 py-1 rounded-md bg-[#0d99ff] text-white font-medium flex items-center gap-1">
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
                onClick={undoRect}
                disabled={historyLen === 0}
                title="撤回上一步 (Cmd/Ctrl+Z)"
                className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] disabled:opacity-40 text-xs text-[#444444] flex items-center gap-1"
              >
                <Undo2 className="w-3.5 h-3.5" />
                撤回
              </button>
              <div className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5]">
                <span className="text-[11px] text-[#6e6e6e] mr-0.5">底色</span>
                {(['#141210', '#ffffff', '#f3f0ec'] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setScreenBg(c)}
                    className={`w-4 h-4 rounded-full border ${
                      screenBg === c ? 'ring-2 ring-[#0d99ff] border-white' : 'border-[#e6e6e6]'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                onClick={() => setShowGrid((g) => !g)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition ${
                  showGrid
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#007be5] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5] text-[#444444]'
                }`}
              >
                <Grid3x3 className="w-3.5 h-3.5" />
                网格
              </button>
              <button
                onClick={() => setLockAspect((l) => !l)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition ${
                  lockAspect
                    ? 'border-[#0d99ff] bg-[#f5f5f5] text-[#007be5] font-medium'
                    : 'border-[#e6e6e6] bg-[#f5f5f5] text-[#444444]'
                }`}
              >
                {lockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {lockAspect ? '等比锁定' : '自由拉伸'}
              </button>
              <button
                onClick={() => {
                  pushRectHistory(imgRect);
                  setImgRect({ x: 0, y: 0, w: 1, h: 1 });
                  setImgScale(1);
                  setImgOffsetX(0);
                  setImgOffsetY(0);
                  setFitMode('stretch');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-xs text-[#444444]"
              >
                拉伸撑满
              </button>
              {userImg && (
                <>
                  <button
                    onClick={() => {
                      pushRectHistory(imgRect);
                      setImgRect(computePreset(userImg, 'cover'));
                      setImgScale(1);
                      setImgOffsetX(0);
                      setImgOffsetY(0);
                      setFitMode('cover');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-xs text-[#444444]"
                  >
                    等比铺满
                  </button>
                  <button
                    onClick={() => {
                      pushRectHistory(imgRect);
                      setImgRect(computePreset(userImg, 'contain'));
                      setImgScale(1);
                      setImgOffsetX(0);
                      setImgOffsetY(0);
                      setFitMode('contain');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#e6e6e6] bg-[#f5f5f5] hover:bg-[#e5f4ff] text-xs text-[#444444]"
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
                height: 'min(62vh, 620px, calc((100vw - 80px) / ' + screenAspect + '))',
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
                  <Preview muted playsInline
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
                  borderRadius: (100 * radius / screenW) + '% / ' + (100 * radius / screenH) + '%',
                  backgroundColor: screenBg,
                }}
                className="absolute inset-0 border-2 border-[#0d99ff] shadow-[0_16px_48px_rgba(24,22,20,0.18)] overflow-hidden"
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
                    <Preview muted playsInline
                      src={userImgUrl}
                      alt="屏幕编辑图片"
                      draggable={false}
                      className="w-full h-full object-fill"
                    />
                  </div>
                ) : (
                  <label className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer text-[#1e1e1e]/70 hover:text-white transition">
                    <Upload className="w-8 h-8 mb-2 text-[#007be5]" />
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
                    <div className="absolute left-1/2 top-0 bottom-0 w-px border-l border-dashed border-[#0d99ff]/45" />
                    <div className="absolute top-1/2 left-0 right-0 h-px border-t border-dashed border-[#0d99ff]/45" />
                  </div>
                )}

                {/* Front Camera Safe-Area Indicator */}
                {outer && <div className="absolute -translate-x-1/2 -translate-y-1/2 aspect-square rounded-full bg-black" style={{
                  left: DUO_CAMERA.x * 100 + '%', top: DUO_CAMERA.y * 100 + '%', width: DUO_CAMERA.radius * 200 + '%'
                }}/>}
                {deviceId === 'iphone-16-pro' && (
                  <div className="pointer-events-none absolute top-[1.3%] left-1/2 -translate-x-1/2 w-[28.7%] h-[3.7%] rounded-full bg-black/80" />
                )}
                {deviceId === 'android-flagship' && (
                  <div className="pointer-events-none absolute top-[1.3%] left-1/2 -translate-x-1/2 w-[4.8%] aspect-square rounded-full bg-black/80" />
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
                    pushRectHistory(base);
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
                  className="absolute touch-none z-10 cursor-move ring-2 ring-[#0d99ff]"
                >
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                    <div
                      key={corner}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const base = { ...effectiveRect };
                        pushRectHistory(base);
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
                      className={`absolute w-4 h-4 bg-white border-2 border-[#0d99ff] rounded-sm shadow ${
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
                  className="pointer-events-none absolute top-0 bottom-0 z-20 w-[1.5px] -translate-x-1/2 bg-[#0d99ff] shadow-[0_0_8px_rgba(250,84,20,0.85)]"
                />
              ))}
              {snapGuides.y.map((gy) => (
                <div
                  key={`gy-${gy}`}
                  style={{ top: `${gy * 100}%` }}
                  className="pointer-events-none absolute left-0 right-0 z-20 h-[1.5px] -translate-y-1/2 bg-[#0d99ff] shadow-[0_0_8px_rgba(250,84,20,0.85)]"
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
