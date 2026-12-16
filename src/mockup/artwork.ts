import * as T from 'three';
import { displaySize, type DeviceSpec } from './devices';

function dial(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#020408';
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2);
  c.scale(w / 1000, w / 1000);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const gradient = c.createRadialGradient(-175, -230, 0, 0, 0, 505);
  gradient.addColorStop(0, '#1b3f5f');
  gradient.addColorStop(0.75, '#0b2035');
  gradient.addColorStop(1, '#061522');
  c.fillStyle = gradient;
  c.beginPath();
  c.arc(0, 0, 495, 0, 2 * Math.PI);
  c.fill();
  for (let i = 0; i < 60; i++) {
    c.save();
    c.rotate(i * Math.PI / 30);
    const major = i % 5 === 0;
    c.fillStyle = major ? '#f1f7ff' : '#7499b5';
    c.fillRect(major ? -7 : -3, -477, major ? 14 : 6, major ? 48 : 21);
    c.restore();
  }
  c.font = '600 100px Arial';
  c.fillStyle = 'white';
  c.fillText('12', 0, -345);
  c.fillText('9', -358, 5);
  c.fillText('3', 358, 5);
  c.font = 'bold 46px Arial';
  c.fillStyle = '#ff7f35';
  c.fillText('MON', 0, -205);
  c.fillStyle = '#fff';
  c.fillText('16', 0, -148);
  c.lineCap = 'round';
  ['#ff395c', '#b4f736', '#28dcff'].forEach((color, i) => {
    c.lineWidth = 20;
    for (const full of [true, false]) {
      c.strokeStyle = full ? color + '32' : color;
      c.beginPath();
      c.arc(0, 259, 104 - i * 26, -Math.PI / 2, Math.PI * (full ? 1.5 : 1.13 - 0.175 * i));
      c.stroke();
    }
  });
  function hand(angle: number, length: number, size: number, color: string, tail: number) {
    c.save();
    c.rotate(angle);
    c.shadowColor = '#000a';
    c.shadowBlur = 11;
    c.strokeStyle = color;
    c.lineWidth = size;
    c.beginPath();
    c.moveTo(0, tail);
    c.lineTo(0, -length);
    c.stroke();
    c.restore();
  }
  hand(-0.96, 270, 42, '#fff', 13);
  hand(0.943, 405, 27, '#fff', 14);
  hand(2.21, 454, 7, '#ff7722', 94);
  c.fillStyle = '#ff7722';
  c.beginPath();
  c.arc(0, 0, 21, 0, Math.PI * 2);
  c.fill();
}

function wallpaper(c: CanvasRenderingContext2D, w: number, h: number, android: boolean) {
  const base = c.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#070d21');
  base.addColorStop(0.48, android ? '#176c72' : '#344d88');
  base.addColorStop(1, '#060a16');
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  // A family of tilted glass orbits with a narrow highlight along each edge.
  const blue = ['#030719', '#0e1845', '#476ecc', '#b9e6ff', '#f2ffff'];
  const warm = ['#130f29', '#542345', '#de6f56', '#ffbf87', '#fff1d3'];
  const teal = ['#030e23', '#0d3244', '#128181', '#73dfc1', '#eafff1'];
  const orbit = (x: number, y: number, a: number, b: number, rot: number, colors: string[]) => {
    c.save();
    c.translate(w * x, h * y);
    c.rotate(rot);
    c.scale(w * a, h * b);
    const gradient = c.createRadialGradient(-0.26, 0, 0.02, 0, 0, 1);
    [0, 0.59, 0.88, 0.985, 1].forEach((stop, i) => gradient.addColorStop(stop, colors[i]));
    c.fillStyle = gradient;
    c.beginPath();
    c.arc(0, 0, 1, 0, 2 * Math.PI);
    c.fill();
    c.restore();
  };
  orbit(0.05, w / h > 0.6 ? 0.74 : 0.67, 0.65, 0.35, -0.9, android ? teal : blue);
  orbit(1.1, w / h > 0.6 ? 0.685 : 0.54, 0.72, 0.36, 0.52, warm);
  orbit(0.32, 0.99, 0.52, 0.45, 0.83, android ? teal : blue);
  orbit(1.26, 1.02, 0.64, 0.4, 0.6, android ? blue : warm);
  c.textAlign = 'center';
  c.fillStyle = '#ffffffee';
  const unit = Math.min(w, h * 0.54);
  c.font = '500 ' + Math.round(unit * 0.045) + 'px Arial';
  c.fillText('6月16日  星期一', w / 2, h * 0.135);
  c.font = '600 ' + Math.round(unit * 0.208) + 'px Arial';
  c.fillText('9:41', w / 2, h * 0.239);
  c.beginPath();
  c.roundRect(w / 2 - unit * 0.163, h - unit * 0.043, unit * 0.326, unit * 0.012, unit * 0.006);
  c.fill();
}

function dusk(c: CanvasRenderingContext2D, w: number, h: number) {
  c.save();
  c.scale(w, h);
  const sky = c.createLinearGradient(0, 0, 0, 0.8);
  sky.addColorStop(0, '#132446');
  sky.addColorStop(0.39, '#666ba1');
  sky.addColorStop(0.67, '#f8abb1');
  sky.addColorStop(0.88, '#ffd2a8');
  c.fillStyle = sky;
  c.fillRect(0, 0, 1, 1);
  c.fillStyle = '#fff1cf';
  c.beginPath();
  c.ellipse(0.72, 0.45, 0.08 * h / w, 0.08, 0, 0, Math.PI * 2);
  c.fill();
  for (let j = 0; j < 7; j++) {
    const slope = (j % 2 ? 1 : -1) * 0.24;
    const grad = c.createLinearGradient(0, 0.33 + j * 0.086, 0, 0.73 + j * 0.087);
    grad.addColorStop(0, ['#c77f91','#955f86','#684f80','#404476','#293664','#14264c','#08152a'][j]);
    grad.addColorStop(1, j < 4 ? '#f3b7b7' : '#344880');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(0, 1);
    for (let i = 0; i <= 1024; i++) {
      const x = i / 1024;
      let y = 0.49 + j * 0.076 + (x - 0.5) * slope;
      for (let k = 1; k < 10; k++) y += Math.sin(x * 3 * 2 ** k + j * k * 14) * 0.11 / 2 ** k;
      c.lineTo(x, y);
    }
    c.lineTo(1, 1);
    c.fill();
  }
  c.restore();
  c.textAlign = 'center';
  c.fillStyle = '#ffffffed';
  c.font = '600 ' + Math.round(h * 0.125) + 'px Arial';
  c.fillText('9:41', w / 2, h * 0.228);
}

export function placeholder(spec: DeviceSpec) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 1024;
  const h = canvas.height = Math.round(w / displaySize(spec).aspect);
  const c = canvas.getContext('2d')!;
  if (spec.id === 'apple-watch') dial(c, w, h);
  else if (spec.id === 'iphone-duo') dusk(c, w, h);
  else wallpaper(c, w, h, spec.id === 'android-flagship');
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
