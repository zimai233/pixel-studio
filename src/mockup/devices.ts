// Cover-camera position and radius as fractions of the visible display.
export const DUO_CAMERA = { x: 0.928, y: 0.051, radius: 0.024 };

export const DUO_COVER = {
  id: 'iphone-duo', name: 'iPhone Duo 外屏', tag: '5.4″',
  width: 2.469, height: 3.534, depth: 0.156, cornerRadius: 0.356,
  bezel: 0.082, visiblePx: { w: 1398, h: 2034 },
} as const;

export const DEVICE_SPECS = {
  'iphone-duo': {
    id: 'iphone-duo', name: 'iPhone Duo', tag: '双屏折叠',
    width: 4.938, height: 3.534, depth: 0.156, cornerRadius: 0.356,
    bezel: 0.096, visiblePx: { w: 2670, h: 1878 },
  },
  'iphone-16-pro': {
    id: 'iphone-16-pro', name: 'iPhone 16 Pro', tag: 'Apple',
    width: 2.115, height: 4.5, depth: 0.244, cornerRadius: 0.375,
    bezel: 0.052, visiblePx: { w: 1206, h: 2622 },
  },
  'android-flagship': {
    id: 'android-flagship', name: 'Android 旗舰', tag: 'Android',
    width: 2.13, height: 4.62, depth: 0.235, cornerRadius: 0.185,
    bezel: 0.043, visiblePx: { w: 1220, h: 2712 },
  },
  'ipad-pro': {
    id: 'ipad-pro', name: 'iPad Pro', tag: 'Tablet',
    width: 3.43, height: 4.45, depth: 0.081, cornerRadius: 0.248,
    bezel: 0.145, visiblePx: { w: 2064, h: 2752 },
  },
  'apple-watch': {
    id: 'apple-watch', name: 'Apple Watch', tag: '46 mm',
    width: 2.38, height: 2.806, depth: 0.595, cornerRadius: 0.68,
    bezel: 0.15, visiblePx: { w: 416, h: 496 },
  },
} as const;

export type DeviceId = keyof typeof DEVICE_SPECS;
export type DeviceSpec = typeof DEVICE_SPECS[DeviceId] | typeof DUO_COVER;

export function requestedDevice(): DeviceId | undefined {
  const id = new URLSearchParams(window.location.search).get('device');
  return id && Object.hasOwn(DEVICE_SPECS, id) ? id as DeviceId : undefined;
}

export function displaySize(s: DeviceSpec) {
  const aspect = s.visiblePx.w / s.visiblePx.h;
  // Nominal active area from Apple's pixel density and 0.03 scene units per mm.
  if (s.id === 'iphone-duo') {
    const mm = 25.4 / (s === DUO_COVER ? 460 : 430);
    const width = s.visiblePx.w * mm * 0.03;
    return { width, height: width / aspect, radius: s.cornerRadius - (s.width-width)/2, aspect };
  }
  const width = Math.min(s.width - 2 * s.bezel, (s.height - 2 * s.bezel) * aspect);
  return { width, height: width / aspect, radius: s.cornerRadius - s.bezel, aspect };
}
