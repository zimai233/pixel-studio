import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const LUCIDE_ICONS_DIR = path.join(ROOT, 'node_modules', 'lucide-react', 'dist', 'esm', 'icons');
const PS_ICONS_DIR = path.join(ROOT, 'public', 'ps-editor', 'images', 'icons');

/** Mapping from miniPaint PS editor icon filename to official Lucide icon slug. */
const ICON_MAP = {
  'select.svg': 'mouse-pointer-2',
  'selection.svg': 'square-dashed',
  'brush.svg': 'paintbrush',
  'pencil.svg': 'pencil',
  'pick_color.svg': 'pipette',
  'erase.svg': 'eraser',
  'magic_erase.svg': 'wand-sparkles',
  'fill.svg': 'paint-bucket',
  'blur.svg': 'droplet',
  'sharpen.svg': 'triangle',
  'desaturate.svg': 'contrast',
  'bulge_pinch.svg': 'expand',
  'clone.svg': 'stamp',
  'crop.svg': 'crop',
  'shape.svg': 'shapes',
  'text.svg': 'type',
  'media.svg': 'image',
  'animation.svg': 'film',
  'bold.svg': 'bold',
  'italic.svg': 'italic',
  'underline.svg': 'underline',
  'strikethrough.svg': 'strikethrough',
  'undo.svg': 'undo-2',
  'delete.svg': 'trash-2',
  'remove.svg': 'x',
  'refresh.svg': 'refresh-cw',
  'menu.svg': 'menu',
  'arrow-down.svg': 'chevron-down',
  'view.svg': 'eye',
  'blend.svg': 'blend',
  'external-link.svg': 'external-link',
};

const SVG_ATTR_MAP = {
  strokeWidth: 'stroke-width',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  fillRule: 'fill-rule',
  clipRule: 'clip-rule',
};

function escapeAttr(val) {
  return String(val).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function toKebabAttr(name) {
  if (SVG_ATTR_MAP[name]) return SVG_ATTR_MAP[name];
  return name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function renderIconSvg(iconNodes) {
  const children = iconNodes
    .map(([tag, attrs]) => {
      const attrParts = Object.entries(attrs || {})
        .filter(([k]) => k !== 'key')
        .map(([k, v]) => `${toKebabAttr(k)}="${escapeAttr(v)}"`);
      return `  <${tag} ${attrParts.join(' ')} />`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">\n${children}\n</svg>\n`;
}

await fs.mkdir(PS_ICONS_DIR, { recursive: true });

let count = 0;
for (const [targetFile, lucideName] of Object.entries(ICON_MAP)) {
  const modPath = path.join(LUCIDE_ICONS_DIR, `${lucideName}.js`);
  const mod = await import(pathToFileURL(modPath).href);
  if (!Array.isArray(mod.__iconNode)) {
    throw new Error(`Missing __iconNode in ${modPath}`);
  }
  const svg = renderIconSvg(mod.__iconNode);
  await fs.writeFile(path.join(PS_ICONS_DIR, targetFile), svg, 'utf8');
  count += 1;
}

console.log(`Synced ${count} Lucide SVG icons to ${PS_ICONS_DIR}`);
