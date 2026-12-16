// Infer the backdrop from opaque border pixels. Flood from the boundary only,
// so a matching colour surrounded by foreground survives (e.g. a white label).
export function solidMatte(data: Uint8ClampedArray, w: number, h: number, tolerance: number) {
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, (y + 1) * w - 1);
  const bins = new Map<number, number[]>();
  let common = [0, 0, 0, 0];
  for (const i of border) {
    const p = i * 4;
    if (data[p + 3] < 128) continue;
    const key = ((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    for (let c = 0; c < 3; c++) bin[c] += data[p + c];
    bin[3]++;
    bins.set(key, bin);
    if (bin[3] > common[3]) common = bin;
  }
  if (!common[3]) throw Error('图片边缘已透明，可用画笔精修');
  const [r, g, b] = common.map(v => v / common[3]);
  const mask = new Uint8ClampedArray(w * h).fill(255);
  const queue = new Uint32Array(w * h);
  const visited = new Uint8Array(w * h);
  let head = 0, tail = 0;
  const visit = (i: number) => {
    if (visited[i]) return;
    visited[i] = 1;
    const p = i * 4;
    const distance = Math.max(Math.abs(data[p] - r), Math.abs(data[p + 1] - g), Math.abs(data[p + 2] - b));
    if (!data[p + 3] || distance <= tolerance) {
      mask[i] = 0;
      queue[tail++] = i;
    } else if (distance < tolerance + 22) {
      mask[i] = 255 * (distance - tolerance) / 22;
    }
  };
  border.forEach(visit);
  while (head < tail) {
    const i = queue[head++];
    if (i >= w) visit(i - w);
    if (i + w < w * h) visit(i + w);
    if (i % w) visit(i - 1);
    if (i % w !== w - 1) visit(i + 1);
  }
  if (tail === w * h) throw Error('没有分离出主体，请调低容差或使用 AI 抠图');
  if (!tail) throw Error('未找到相近背景，请提高容差或使用 AI 抠图');
  return mask;
}
