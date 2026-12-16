import * as T from 'three';

export const metal = (color: T.ColorRepresentation, roughness = 0.27, metalness = 0.88) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });

export function part(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material,
  x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Each row gives the inset from the outside contour and its height along Z.
// Analytic normals avoid flat spots where long straight edges meet tiny corner triangles.
export function shell(w: number, h: number, r: number, rows: [number, number][], steps = 24) {
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], indices: number[] = [];
  const n = 4 * (steps + 1);
  for (let j = 0; j < rows.length; j++) {
    const [inset, z] = rows[j];
    const [a, az] = rows[Math.max(0, j - 1)];
    const [b, bz] = rows[Math.min(rows.length - 1, j + 1)];
    const slope = Math.atan2(b - a, bz - az);
    const nz = j === 0 ? -1 : j === rows.length - 1 ? 1 : Math.sin(slope);
    const radial = Math.sqrt(1 - nz * nz);
    for (let q = 0; q < 4; q++) {
      const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r);
      const cy = (q < 2 ? 1 : -1) * (h / 2 - r);
      for (let i = 0; i <= steps; i++) {
        const angle = (q + i / steps) * Math.PI / 2;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const x = cx + (r - inset) * dx, y = cy + (r - inset) * dy;
        positions.push(x, y, z);
        normals.push(dx * radial, dy * radial, nz);
        uv.push(0.5 + x / w, 0.5 + y / h);
        const k = q * (steps + 1) + i;
        const p = j * n + k, next = j * n + (k + 1) % n;
        if (j) indices.push(p - n, next - n, p, next - n, next, p);
        if (j === 0) indices.push(rows.length * n, next, p);
        if (j === rows.length - 1) indices.push(rows.length * n + 1, p, next);
      }
    }
  }
  positions.push(0, 0, rows[0][1], 0, 0, rows[rows.length - 1][1]);
  normals.push(0, 0, -1, 0, 0, 1);
  uv.push(0.5, 0.5, 0.5, 0.5);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  return geo;
}

export function slab(w: number, h: number, r: number, depth: number, bevel: number) {
  const b = Math.min(bevel, depth * 0.49, r * 0.95);
  const rows: [number, number][] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 6; i++) {
      const a = (side < 0 ? 6 - i : i) * Math.PI / 12;
      rows.push([b * (1 - Math.cos(a)), side * (depth / 2 - b + b * Math.sin(a))]);
    }
  }
  return shell(w, h, r, rows, w < 0.5 || h < 0.5 ? 10 : 28);
}

export function disc(parent: T.Object3D, mat: T.Material, radius: number, depth: number,
  x: number, y: number, z: number) {
  return part(parent, new T.CylinderGeometry(radius, radius, depth, 64).rotateX(Math.PI / 2),
    mat, x, y, z);
}

export function ring(parent: T.Object3D, mat: T.Material, radius: number, tube: number,
  x: number, y: number, z: number) {
  return part(parent, new T.TorusGeometry(radius, tube, 10, 72), mat, x, y, z);
}

export function disposeModel(group: T.Group) {
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  group.traverse(obj => {
    if (obj instanceof T.Mesh) {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      geometries.add(obj.geometry);
      materials.add(obj.material);
    }
  });
  geometries.forEach(g => g.dispose());
  materials.forEach(m => m.dispose());
}
