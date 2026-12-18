import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type MeshProjectionAxis = 'front' | 'top' | 'side';
export type MeshCoordConvention = 'z_up' | 'y_up';

function normalizeSingleGeometry(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position') {
      g.deleteAttribute(attr);
    }
  }
  return g;
}

function extractMergedGeometryFromObject(root: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];

  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const cloned = normalizeSingleGeometry(mesh.geometry);
      cloned.applyMatrix4(mesh.matrixWorld);
      if (cloned.getAttribute('position')?.count >= 3) {
        parts.push(cloned);
      } else {
        cloned.dispose();
      }
    }
  });

  if (parts.length === 0) {
    throw new Error('Nenhuma malha 3D válida encontrada no arquivo.');
  }
  if (parts.length === 1) {
    parts[0].computeBoundingBox();
    return parts[0];
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  if (!merged) {
    throw new Error('Falha ao consolidar sub-malhas do modelo 3D.');
  }
  merged.computeBoundingBox();
  return merged;
}

/**
 * Loads an STL, OBJ, or FBX file into a single normalized THREE.BufferGeometry
 * centered at origin, plus a recommended default projection axis and coordinate convention.
 */
export async function load3DMeshFile(file: File): Promise<{
  geometry: THREE.BufferGeometry;
  recommendedAxis: MeshProjectionAxis;
  coordConvention: MeshCoordConvention;
}> {
  const lower = file.name.toLowerCase();
  let geometry: THREE.BufferGeometry;
  let coordConvention: MeshCoordConvention = 'z_up';

  if (lower.endsWith('.stl')) {
    const buffer = await file.arrayBuffer();
    const loader = new STLLoader();
    geometry = normalizeSingleGeometry(loader.parse(buffer));
    coordConvention = 'z_up';
  } else if (lower.endsWith('.obj')) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    geometry = extractMergedGeometryFromObject(group);
    coordConvention = 'y_up';
  } else if (lower.endsWith('.fbx')) {
    const buffer = await file.arrayBuffer();
    const loader = new FBXLoader();
    const group = loader.parse(buffer, '');
    geometry = extractMergedGeometryFromObject(group);
    coordConvention = 'y_up';
  } else {
    throw new Error('Formato 3D não suportado. Envie .STL, .OBJ ou .FBX.');
  }

  geometry.computeBoundingBox();
  const bbox = geometry.boundingBox;
  if (!bbox) {
    throw new Error('Não foi possível calcular as dimensões do modelo 3D.');
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  bbox.getCenter(center);
  bbox.getSize(size);
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeBoundingBox();

  // Heuristic for best initial silhouette axis:
  let recommendedAxis: MeshProjectionAxis = 'front';
  if (coordConvention === 'z_up') {
    if (size.z < Math.min(size.x, size.y) * 0.55) {
      recommendedAxis = 'top';
    } else if (size.x < Math.min(size.y, size.z) * 0.55) {
      recommendedAxis = 'side';
    }
  } else {
    if (size.y < Math.min(size.x, size.z) * 0.55) {
      recommendedAxis = 'top';
    } else if (size.x < Math.min(size.y, size.z) * 0.55) {
      recommendedAxis = 'side';
    }
  }

  return { geometry, recommendedAxis, coordConvention };
}

function polygonArea(pts: Array<[number, number]>): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

function smoothClosedLoop(pts: Array<[number, number]>): Array<[number, number]> {
  const n = pts.length;
  if (n < 5) return pts;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    out.push([
      prev[0] * 0.25 + curr[0] * 0.5 + next[0] * 0.25,
      prev[1] * 0.25 + curr[1] * 0.5 + next[1] * 0.25,
    ]);
  }
  return out;
}

function rdpSegment(
  pts: Array<[number, number]>,
  start: number,
  end: number,
  eps: number,
  keep: Uint8Array
) {
  if (end <= start + 1) return;
  const [ax, ay] = pts[start];
  const [bx, by] = pts[end];
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let maxDistSq = -1;
  let maxIdx = -1;
  for (let i = start + 1; i < end; i++) {
    const [px, py] = pts[i];
    let distSq: number;
    if (lenSq < 1e-8) {
      distSq = (px - ax) * (px - ax) + (py - ay) * (py - ay);
    } else {
      const t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
      const projX = ax + t * dx;
      const projY = ay + t * dy;
      distSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
    }
    if (distSq > maxDistSq) {
      maxDistSq = distSq;
      maxIdx = i;
    }
  }

  if (maxDistSq > eps * eps && maxIdx !== -1) {
    keep[maxIdx] = 1;
    rdpSegment(pts, start, maxIdx, eps, keep);
    rdpSegment(pts, maxIdx, end, eps, keep);
  }
}

function simplifyClosedLoop(pts: Array<[number, number]>, eps: number): Array<[number, number]> {
  const n = pts.length;
  if (n <= 4) return pts;

  // Split closed loop at two farthest points for stable RDP
  let splitIdx = Math.floor(n / 2);
  let bestDist = -1;
  for (let i = 1; i < n; i++) {
    const dx = pts[i][0] - pts[0][0];
    const dy = pts[i][1] - pts[0][1];
    const d = dx * dx + dy * dy;
    if (d > bestDist) {
      bestDist = d;
      splitIdx = i;
    }
  }

  const rotated = [...pts.slice(0, splitIdx + 1)];
  const secondHalf = [...pts.slice(splitIdx), pts[0]];

  const keep1 = new Uint8Array(rotated.length);
  keep1[0] = 1;
  keep1[rotated.length - 1] = 1;
  rdpSegment(rotated, 0, rotated.length - 1, eps, keep1);

  const keep2 = new Uint8Array(secondHalf.length);
  keep2[0] = 1;
  keep2[secondHalf.length - 1] = 1;
  rdpSegment(secondHalf, 0, secondHalf.length - 1, eps, keep2);

  const result: Array<[number, number]> = [];
  for (let i = 0; i < rotated.length - 1; i++) {
    if (keep1[i]) result.push(rotated[i]);
  }
  for (let i = 0; i < secondHalf.length - 1; i++) {
    if (keep2[i]) result.push(secondHalf[i]);
  }

  return result.length >= 3 ? result : pts;
}

/**
 * Projects a centered 3D BufferGeometry along the selected orthographic axis
 * into a crisp, multi-hole SVG stencil silhouette using triangle rasterization
 * + Marching Squares contour extraction + RDP simplification.
 */
export function projectGeometryToSvg(
  geometry: THREE.BufferGeometry,
  axis: MeshProjectionAxis,
  rotate90Steps = 0,
  coordConvention: MeshCoordConvention = 'z_up'
): string {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count < 3) {
    throw new Error('Geometria 3D vazia.');
  }

  const isYUp = coordConvention === 'y_up';

  const projectPoint = (x: number, y: number, z: number): [number, number] => {
    let u = 0;
    let v = 0;
    if (isYUp) {
      if (axis === 'top') {
        u = x;
        v = -z;
      } else if (axis === 'side') {
        u = z;
        v = y;
      } else {
        u = x;
        v = y;
      }
    } else {
      if (axis === 'top') {
        u = x;
        v = y;
      } else if (axis === 'side') {
        u = y;
        v = z;
      } else {
        u = x;
        v = z;
      }
    }

    // Apply user 90-degree rotations in 2D
    const steps = ((rotate90Steps % 4) + 4) % 4;
    for (let s = 0; s < steps; s++) {
      const nu = v;
      const nv = -u;
      u = nu;
      v = nv;
    }
    return [u, v];
  };

  // Measure projected 2D bounds
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  const nVerts = posAttr.count;
  const projU = new Float32Array(nVerts);
  const projV = new Float32Array(nVerts);

  for (let i = 0; i < nVerts; i++) {
    const [u, v] = projectPoint(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
    projU[i] = u;
    projV[i] = v;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  const spanU = Math.max(1e-4, maxU - minU);
  const spanV = Math.max(1e-4, maxV - minV);

  const INNER_SIZE = 184;
  const PAD = 6;
  const W = INNER_SIZE + PAD * 2;
  const H = INNER_SIZE + PAD * 2;

  const scale = INNER_SIZE / Math.max(spanU, spanV);
  const offsetX = PAD + (INNER_SIZE - spanU * scale) * 0.5;
  const offsetY = PAD + (INNER_SIZE - spanV * scale) * 0.5;

  const grid = new Uint8Array(W * H);

  const indexAttr = geometry.getIndex();
  const triCount = indexAttr ? indexAttr.count / 3 : nVerts / 3;

  // Rasterize all projected triangles onto binary grid (Y flipped for SVG Y-down)
  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const x0 = (projU[i0] - minU) * scale + offsetX;
    const y0 = H - 1 - ((projV[i0] - minV) * scale + offsetY);
    const x1 = (projU[i1] - minU) * scale + offsetX;
    const y1 = H - 1 - ((projV[i1] - minV) * scale + offsetY);
    const x2 = (projU[i2] - minU) * scale + offsetX;
    const y2 = H - 1 - ((projV[i2] - minV) * scale + offsetY);

    const minX = Math.max(2, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(W - 3, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(2, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(H - 3, Math.ceil(Math.max(y0, y1, y2)));

    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (Math.abs(area) < 1e-4) {
      // Thin/edge-on triangle still stamps endpoints along bbox
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          grid[py * W + px] = 1;
        }
      }
      continue;
    }

    const sign = area > 0 ? 1 : -1;
    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const cx = px + 0.5;
        const w0 = ((x1 - x0) * (cy - y0) - (y1 - y0) * (cx - x0)) * sign;
        const w1 = ((x2 - x1) * (cy - y1) - (y2 - y1) * (cx - x1)) * sign;
        const w2 = ((x0 - x2) * (cy - y2) - (y0 - y2) * (cx - x2)) * sign;
        if (w0 >= -0.05 && w1 >= -0.05 && w2 >= -0.05) {
          grid[py * W + px] = 1;
        }
      }
    }
  }

  // Marching Squares directed contour segments (doubled integer keys for exact chaining)
  interface EdgeSeg {
    sx: number;
    sy: number;
    ex: number;
    ey: number;
    used: boolean;
  }

  const adj = new Map<number, EdgeSeg[]>();
  const allEdges: EdgeSeg[] = [];
  const keyOf = (gx: number, gy: number) => gx * 2048 + gy;

  const addSeg = (sx: number, sy: number, ex: number, ey: number) => {
    const seg: EdgeSeg = { sx, sy, ex, ey, used: false };
    allEdges.push(seg);
    const k = keyOf(sx, sy);
    let list = adj.get(k);
    if (!list) {
      list = [];
      adj.set(k, list);
    }
    list.push(seg);
  };

  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const tl = grid[y * W + x];
      const tr = grid[y * W + (x + 1)];
      const br = grid[(y + 1) * W + (x + 1)];
      const bl = grid[(y + 1) * W + x];

      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      const tx = 2 * x + 1, ty = 2 * y;
      const rx = 2 * x + 2, ry = 2 * y + 1;
      const bx = 2 * x + 1, by = 2 * y + 2;
      const lx = 2 * x, ly = 2 * y + 1;

      switch (code) {
        case 1: addSeg(bx, by, lx, ly); break;
        case 2: addSeg(rx, ry, bx, by); break;
        case 3: addSeg(rx, ry, lx, ly); break;
        case 4: addSeg(tx, ty, rx, ry); break;
        case 5:
          addSeg(tx, ty, rx, ry);
          addSeg(bx, by, lx, ly);
          break;
        case 6: addSeg(tx, ty, bx, by); break;
        case 7: addSeg(tx, ty, lx, ly); break;
        case 8: addSeg(lx, ly, tx, ty); break;
        case 9: addSeg(bx, by, tx, ty); break;
        case 10:
          addSeg(lx, ly, tx, ty);
          addSeg(rx, ry, bx, by);
          break;
        case 11: addSeg(rx, ry, tx, ty); break;
        case 12: addSeg(lx, ly, rx, ry); break;
        case 13: addSeg(bx, by, rx, ry); break;
        case 14: addSeg(lx, ly, bx, by); break;
      }
    }
  }

  // Chain segments into closed loops
  const loops: Array<Array<[number, number]>> = [];
  for (const startEdge of allEdges) {
    if (startEdge.used) continue;

    const pts: Array<[number, number]> = [];
    let curr: EdgeSeg | undefined = startEdge;
    while (curr && !curr.used) {
      curr.used = true;
      pts.push([curr.sx * 0.5, curr.sy * 0.5]);
      const nextList = adj.get(keyOf(curr.ex, curr.ey));
      curr = nextList ? nextList.find(e => !e.used) : undefined;
    }

    if (pts.length >= 6) {
      const area = Math.abs(polygonArea(pts));
      if (area >= 12) {
        const smoothed = smoothClosedLoop(pts);
        const simplified = simplifyClosedLoop(smoothed, 0.55);
        if (simplified.length >= 3) {
          loops.push(simplified);
        }
      }
    }
  }

  if (loops.length === 0) {
    throw new Error('Não foi possível extrair uma silhueta fechada desta vista 3D.');
  }

  const pathData = loops
    .map(loop => {
      const cmds = loop.map((p, idx) => {
        const xStr = p[0].toFixed(1);
        const yStr = p[1].toFixed(1);
        return idx === 0 ? `M ${xStr} ${yStr}` : `L ${xStr} ${yStr}`;
      });
      return `${cmds.join(' ')} Z`;
    })
    .join(' ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <path fill="#111827" fill-rule="evenodd" d="${pathData}" />
</svg>`;
}
