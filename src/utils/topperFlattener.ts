import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Evaluator, Brush, ADDITION } from 'three-bvh-csg';
import { createSample3DModel } from './moldGenerator';
import { mergeGeometries } from './model3DLoader';

export type ProjectionAxis =
  | 'front_pos_z'
  | 'back_neg_z'
  | 'standing_neg_y'
  | 'standing_pos_y'
  | 'right_pos_x'
  | 'left_neg_x';

export type FlattenMode = 'proportional' | 'bas_relief' | 'flat_silhouette';
export type BackingMode = 'none' | 'contour' | 'circle' | 'rounded_rect';
export type ScaleMode = 'fit_max_xy' | 'fit_width' | 'original_xy';

export interface TopperFlattenConfig {
  projectionAxis: ProjectionAxis;
  rotationZDeg: number;
  mirrorX: boolean;

  scaleMode: ScaleMode;
  targetSizeMm: number;

  flattenMode: FlattenMode;
  targetThicknessMm: number; // Final thickness in mm (e.g. 5.0 mm)
  flatBackCutRatio: number; // 0.0 (full 3D mesh) to 0.70 (clean planar cut at bottom)
  reliefContrast: number; // 0.6 - 1.8 (monotonic depth curve; 1.0 = exact linear)

  backingMode: BackingMode;
  backingThicknessMm: number; // 1.2 - 3.6 mm
  backingMarginMm: number; // 1.5 - 10 mm

  pickEnabled: boolean;
  pickCount: 1 | 2;
  pickLengthMm: number; // 30 - 110 mm
  pickWidthMm: number; // 5 - 16 mm
  pickThicknessMm: number; // 1.6 - 4.0 mm
  pickOffsetXMm: number;
}

export interface TopperEstimation {
  volumeCm3: number;
  weightGrams: number;
  filamentMeters: number;
  printTimeMinutes: number;
  totalWidthMm: number;
  totalHeightMm: number;
  totalDepthMm: number;
  originalWidthMm: number;
  originalHeightMm: number;
  originalDepthMm: number;
  swapHeightMm: number | null;
  trianglesCount: number;
}

export interface FlattenedTopperResult {
  reliefGeometry: THREE.BufferGeometry;
  backingGeometry: THREE.BufferGeometry | null;
  pickGeometry: THREE.BufferGeometry | null;
  referenceGeometry: THREE.BufferGeometry;
  estimation: TopperEstimation;
}

export type TopperSampleKey = 'crown' | 'bear' | 'star' | 'heart' | 'trophy';

/**
 * Inspects a newly loaded 3D mesh bounding box to pick the most likely upright front-facing axis
 * (e.g. Z-up standing figurines from Bambu Studio / MakerWorld / Thingiverse vs Y-up meshes).
 */
export function detectBestProjectionAxis(geometry: THREE.BufferGeometry): ProjectionAxis {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) return 'front_pos_z';
  const size = new THREE.Vector3();
  box.getSize(size);

  // Typical standing Z-up model: tall in Z, thin in Y -> lay on back so head is +Y and front -Y faces +Z
  if (size.z > size.y * 1.25 && size.y < size.x * 0.92) {
    return 'standing_neg_y';
  }
  // Tall in Z, thin in X -> lay sideways
  if (size.z > size.x * 1.25 && size.x < size.y * 0.92) {
    return 'right_pos_x';
  }
  return 'front_pos_z';
}

/**
 * Generates built-in 3D sample geometries suited for testing cake topper flattening
 */
export function createTopperSampleModel(key: TopperSampleKey): THREE.BufferGeometry {
  if (key === 'bear' || key === 'star' || key === 'heart') {
    return createSample3DModel(key);
  }

  if (key === 'crown') {
    const parts: THREE.BufferGeometry[] = [];

    const band = new THREE.CylinderGeometry(24, 21, 10, 28);
    band.translate(0, -10, 0);
    parts.push(band);

    const rim = new THREE.TorusGeometry(22.5, 2.2, 12, 28);
    rim.rotateX(Math.PI / 2);
    rim.translate(0, -14, 0);
    parts.push(rim);

    const spikes = 7;
    for (let i = 0; i < spikes; i++) {
      const angle = (i / spikes) * Math.PI * 2;
      const r = 21.5;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;

      const cone = new THREE.ConeGeometry(5.2, 18, 12);
      cone.translate(x, 3, z);
      parts.push(cone);

      const orb = new THREE.SphereGeometry(3.1, 12, 12);
      orb.translate(x, 12.5, z);
      parts.push(orb);
    }

    const centerGem = new THREE.OctahedronGeometry(5.5, 0);
    centerGem.scale(0.85, 1.25, 0.7);
    centerGem.translate(0, -8, 22);
    parts.push(centerGem);

    const evaluator = new Evaluator();
    evaluator.attributes = ['position', 'normal'];
    let acc = new Brush(parts[0]);
    for (let i = 1; i < parts.length; i++) {
      const b = new Brush(parts[i]);
      acc = evaluator.evaluate(acc, b, ADDITION);
    }

    const result = acc.geometry.clone();
    parts.forEach((p) => p.dispose());
    result.center();
    result.computeVertexNormals();
    return result;
  }

  const cupPts = [
    new THREE.Vector2(0, -24),
    new THREE.Vector2(14, -24),
    new THREE.Vector2(13, -19),
    new THREE.Vector2(5, -17),
    new THREE.Vector2(4, -5),
    new THREE.Vector2(16, 4),
    new THREE.Vector2(20, 22),
    new THREE.Vector2(17, 22),
    new THREE.Vector2(13, 6),
    new THREE.Vector2(0, 2),
  ];
  const cup = new THREE.LatheGeometry(cupPts, 32);

  const handleL = new THREE.TorusGeometry(9, 2.2, 12, 24, Math.PI * 1.15);
  handleL.rotateZ(Math.PI * 0.45);
  handleL.translate(-17, 11, 0);

  const handleR = new THREE.TorusGeometry(9, 2.2, 12, 24, Math.PI * 1.15);
  handleR.rotateY(Math.PI);
  handleR.rotateZ(Math.PI * 0.45);
  handleR.translate(17, 11, 0);

  const merged = mergeGeometries([cup, handleL, handleR]);
  cup.dispose();
  handleL.dispose();
  handleR.dispose();
  merged.center();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Welds duplicate vertices cleanly without modifying triangle coordinates
 */
function createCleanIndexedGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const clean = new THREE.BufferGeometry();
  const nonIdx = source.index ? source.toNonIndexed() : source;
  const posAttr = nonIdx.getAttribute('position');
  clean.setAttribute('position', posAttr.clone());
  if (nonIdx !== source) nonIdx.dispose();

  const triCount = posAttr.count / 3;
  if (triCount <= 350000) {
    try {
      const welded = mergeVertices(clean, 1e-4);
      clean.dispose();
      return welded;
    } catch {
      return clean;
    }
  }
  return clean;
}

function applySmoothCreasedNormals(
  geometry: THREE.BufferGeometry,
  creaseDeg: number = 38
): THREE.BufferGeometry {
  try {
    const creased = toCreasedNormals(geometry, THREE.MathUtils.degToRad(creaseDeg));
    creased.computeBoundingBox();
    return creased;
  } catch {
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    return geometry;
  }
}

/**
 * Orients and scales the raw 3D geometry so the chosen face looks toward +Z
 * and XY matches the desired cake topper size in millimeters.
 */
function orientAndScaleGeometry(
  rawGeometry: THREE.BufferGeometry,
  config: TopperFlattenConfig
): {
  geometry: THREE.BufferGeometry;
  origScaledDims: { width: number; height: number; depth: number };
} {
  const geo = createCleanIndexedGeometry(rawGeometry);
  geo.computeBoundingBox();
  geo.center();

  switch (config.projectionAxis) {
    case 'back_neg_z':
      geo.rotateY(Math.PI);
      break;
    case 'standing_neg_y':
      // Z-up front (-Y): head (+Z) -> +Y, front (-Y) -> +Z
      geo.rotateX(-Math.PI / 2);
      break;
    case 'standing_pos_y':
      // Z-up back (+Y): head (+Z) -> +Y, front (+Y) -> +Z
      geo.rotateX(Math.PI / 2);
      geo.rotateZ(Math.PI);
      break;
    case 'right_pos_x':
      geo.rotateY(-Math.PI / 2);
      break;
    case 'left_neg_x':
      geo.rotateY(Math.PI / 2);
      break;
    case 'front_pos_z':
    default:
      break;
  }

  if (config.rotationZDeg !== 0) {
    geo.rotateZ((config.rotationZDeg * Math.PI) / 180);
  }

  if (config.mirrorX) {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      pos.setX(i, -pos.getX(i));
    }
    pos.needsUpdate = true;
    if (geo.index) {
      const idx = geo.index;
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        idx.setX(i + 1, c);
        idx.setX(i + 2, b);
      }
      idx.needsUpdate = true;
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
        const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
        pos.setXYZ(i + 1, x2, y2, z2);
        pos.setXYZ(i + 2, x1, y1, z1);
      }
    }
  }

  geo.computeBoundingBox();
  geo.center();

  const box = geo.boundingBox!;
  const size = new THREE.Vector3();
  box.getSize(size);

  let scale = 1;
  if (config.scaleMode === 'fit_max_xy') {
    const maxXY = Math.max(size.x, size.y, 0.001);
    scale = config.targetSizeMm / maxXY;
  } else if (config.scaleMode === 'fit_width') {
    scale = config.targetSizeMm / Math.max(size.x, 0.001);
  }

  if (Math.abs(scale - 1) > 1e-5) {
    geo.scale(scale, scale, scale);
  }

  geo.computeBoundingBox();
  const scaledBox = geo.boundingBox!;
  const scaledSize = new THREE.Vector3();
  scaledBox.getSize(scaledSize);

  const cx = (scaledBox.min.x + scaledBox.max.x) / 2;
  const cy = (scaledBox.min.y + scaledBox.max.y) / 2;
  geo.translate(-cx, -cy, -scaledBox.min.z);
  geo.computeBoundingBox();

  return {
    geometry: geo,
    origScaledDims: {
      width: Math.round(scaledSize.x * 10) / 10,
      height: Math.round(scaledSize.y * 10) / 10,
      depth: Math.round(scaledSize.z * 10) / 10,
    },
  };
}

/**
 * Exact Analytic Triangle-Plane Clipping at Z >= zCut with Earcut Flat-Bottom Cap.
 * Preserves 100% of original triangles above zCut with zero pixelation or spikes.
 */
function clipGeometryAtZPlane(
  sourceGeo: THREE.BufferGeometry,
  zCut: number
): THREE.BufferGeometry {
  const pos = sourceGeo.getAttribute('position');
  const idx = sourceGeo.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

  const outPositions: number[] = [];
  const cutEdges: Array<{ ax: number; ay: number; bx: number; by: number }> = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    outPositions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };

  const interpEdge = (
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number
  ): [number, number, number] => {
    const dz = z2 - z1;
    const t = Math.abs(dz) < 1e-9 ? 0.5 : Math.min(1, Math.max(0, (zCut - z1) / dz));
    return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, zCut];
  };

  const eps = 1e-5;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    const verts: Array<[number, number, number]> = [
      [pos.getX(i0), pos.getY(i0), pos.getZ(i0)],
      [pos.getX(i1), pos.getY(i1), pos.getZ(i1)],
      [pos.getX(i2), pos.getY(i2), pos.getZ(i2)],
    ];

    const inside = verts.map((v) => v[2] >= zCut - eps);
    const inCount = (inside[0] ? 1 : 0) + (inside[1] ? 1 : 0) + (inside[2] ? 1 : 0);

    if (inCount === 3) {
      pushTri(
        verts[0][0], verts[0][1], verts[0][2],
        verts[1][0], verts[1][1], verts[1][2],
        verts[2][0], verts[2][1], verts[2][2]
      );
    } else if (inCount === 1) {
      const iIn = inside[0] ? 0 : inside[1] ? 1 : 2;
      const iOut1 = (iIn + 1) % 3;
      const iOut2 = (iIn + 2) % 3;
      const A = verts[iIn];
      const B = verts[iOut1];
      const C = verts[iOut2];
      const P = interpEdge(A[0], A[1], A[2], B[0], B[1], B[2]);
      const Q = interpEdge(A[0], A[1], A[2], C[0], C[1], C[2]);
      pushTri(A[0], A[1], A[2], P[0], P[1], P[2], Q[0], Q[1], Q[2]);
      cutEdges.push({ ax: P[0], ay: P[1], bx: Q[0], by: Q[1] });
    } else if (inCount === 2) {
      const iOut = !inside[0] ? 0 : !inside[1] ? 1 : 2;
      const iIn1 = (iOut + 1) % 3;
      const iIn2 = (iOut + 2) % 3;
      const C = verts[iOut];
      const A = verts[iIn1];
      const B = verts[iIn2];
      const P = interpEdge(A[0], A[1], A[2], C[0], C[1], C[2]);
      const Q = interpEdge(B[0], B[1], B[2], C[0], C[1], C[2]);
      pushTri(A[0], A[1], A[2], B[0], B[1], B[2], Q[0], Q[1], Q[2]);
      pushTri(A[0], A[1], A[2], Q[0], Q[1], Q[2], P[0], P[1], P[2]);
      cutEdges.push({ ax: Q[0], ay: Q[1], bx: P[0], by: P[1] });
    }
  }

  // Stitch cut-plane segments into closed 2D loops and cap with Earcut
  if (cutEdges.length >= 3) {
    const snapKey = (x: number, y: number) => `${Math.round(x * 500)}_${Math.round(y * 500)}`;
    const nextMap = new Map<string, number[]>();
    const edgeCoords: Array<{ ka: string; kb: string; ax: number; ay: number; bx: number; by: number }> = [];

    for (const e of cutEdges) {
      const ka = snapKey(e.ax, e.ay);
      const kb = snapKey(e.bx, e.by);
      if (ka === kb) continue;
      const eIdx = edgeCoords.length;
      edgeCoords.push({ ka, kb, ax: e.ax, ay: e.ay, bx: e.bx, by: e.by });
      if (!nextMap.has(ka)) nextMap.set(ka, []);
      nextMap.get(ka)!.push(eIdx);
    }

    const used = new Uint8Array(edgeCoords.length);
    const outerLoops: Array<{ pts: THREE.Vector2[]; area: number }> = [];
    const holeLoops: Array<{ pts: THREE.Vector2[]; area: number }> = [];

    for (let i = 0; i < edgeCoords.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(edgeCoords[i].ax, edgeCoords[i].ay),
        new THREE.Vector2(edgeCoords[i].bx, edgeCoords[i].by),
      ];
      const startKey = edgeCoords[i].ka;
      let curKey = edgeCoords[i].kb;

      let guard = 0;
      while (curKey !== startKey && guard < edgeCoords.length) {
        guard++;
        const cands = nextMap.get(curKey) || [];
        let found = -1;
        for (const c of cands) {
          if (!used[c]) { found = c; break; }
        }
        if (found === -1) break;
        used[found] = 1;
        pts.push(new THREE.Vector2(edgeCoords[found].bx, edgeCoords[found].by));
        curKey = edgeCoords[found].kb;
      }

      if (curKey === startKey && pts.length >= 3) {
        pts.pop(); // remove duplicate start point
        let area = 0;
        for (let k = 0; k < pts.length; k++) {
          const p1 = pts[k];
          const p2 = pts[(k + 1) % pts.length];
          area += p1.x * p2.y - p2.x * p1.y;
        }
        if (Math.abs(area) > 0.05) {
          if (area > 0) outerLoops.push({ pts, area });
          else holeLoops.push({ pts, area });
        }
      }
    }

    // Point-in-polygon helper to pair holes with their enclosing outer loop
    const pointInPoly = (pt: THREE.Vector2, poly: THREE.Vector2[]): boolean => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y;
        const xj = poly[j].x, yj = poly[j].y;
        const intersect =
          yi > pt.y !== yj > pt.y &&
          pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };

    for (const outer of outerLoops) {
      const assignedHoles: THREE.Vector2[][] = [];
      for (const hole of holeLoops) {
        if (pointInPoly(hole.pts[0], outer.pts)) {
          assignedHoles.push(hole.pts);
        }
      }
      try {
        const allVerts = outer.pts.concat(...assignedHoles);
        const faces = THREE.ShapeUtils.triangulateShape(outer.pts, assignedHoles);
        for (const [f0, f1, f2] of faces) {
          const v0 = allVerts[f0];
          const v1 = allVerts[f1];
          const v2 = allVerts[f2];
          // Reverse winding for -Z bottom cap normal
          pushTri(v0.x, v0.y, zCut, v2.x, v2.y, zCut, v1.x, v1.y, zCut);
        }
      } catch {
        // Fallback: skip cap if self-intersecting non-manifold STL loop
      }
    }
  }

  if (outPositions.length < 9) {
    return sourceGeo.clone();
  }

  const clipped = new THREE.BufferGeometry();
  clipped.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  return createCleanIndexedGeometry(clipped);
}

/**
 * Mode 1 (Default): Exact Proportional Mesh Flattening with Optional Clean Planar Cut.
 * Preserves 100% of original triangles, edges, curves, and fine details without raster artifacts.
 */
function buildProportionalFlattenedGeometry(
  referenceGeo: THREE.BufferGeometry,
  config: TopperFlattenConfig,
  baseLiftZ: number
): THREE.BufferGeometry {
  referenceGeo.computeBoundingBox();
  const box = referenceGeo.boundingBox!;
  const origDepth = Math.max(0.01, box.max.z - box.min.z);

  let geo: THREE.BufferGeometry;
  if (config.flatBackCutRatio > 0.01) {
    const zCut = box.min.z + origDepth * Math.min(0.75, config.flatBackCutRatio);
    geo = clipGeometryAtZPlane(referenceGeo, zCut);
  } else {
    geo = referenceGeo.clone();
  }

  geo.computeBoundingBox();
  const curBox = geo.boundingBox!;
  const minZ = curBox.min.z;
  const maxZ = curBox.max.z;
  const span = Math.max(0.001, maxZ - minZ);
  const pos = geo.getAttribute('position');

  const gamma = 1 / Math.max(0.45, config.reliefContrast);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getZ(i) - minZ) / span));
    const tCurved = Math.abs(gamma - 1) < 0.02 ? t : Math.pow(t, gamma);
    pos.setZ(i, baseLiftZ + tCurved * config.targetThicknessMm);
  }
  pos.needsUpdate = true;

  return applySmoothCreasedNormals(geo, 38);
}

/**
 * Mode 2: High-Resolution 2.5D Bas-Relief Projection (Zero Overhangs).
 * Fixed: 400-grid resolution, NO halo/unsharp-mask spikes, smooth vertex normals on top surface.
 */
function buildBasReliefGeometry(
  referenceGeo: THREE.BufferGeometry,
  config: TopperFlattenConfig,
  baseLiftZ: number
): THREE.BufferGeometry {
  referenceGeo.computeBoundingBox();
  const box = referenceGeo.boundingBox!;
  const spanX = Math.max(1, box.max.x - box.min.x);
  const spanY = Math.max(1, box.max.y - box.min.y);

  const targetMaxCells = 380;
  const cellSize = Math.max(spanX, spanY) / targetMaxCells;
  const w = Math.max(32, Math.ceil(spanX / cellSize) + 4);
  const h = Math.max(32, Math.ceil(spanY / cellSize) + 4);
  const originX = box.min.x - cellSize * 2;
  const originY = box.min.y - cellSize * 2;

  const nCells = w * h;
  const zTop = new Float32Array(nCells).fill(-Infinity);
  const covered = new Uint8Array(nCells);

  const pos = referenceGeo.getAttribute('position');
  const idxAttr = referenceGeo.index;
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(pos.count / 3);

  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

    const ax = (pos.getX(i0) - originX) / cellSize;
    const ay = (pos.getY(i0) - originY) / cellSize;
    const az = pos.getZ(i0);

    const bx = (pos.getX(i1) - originX) / cellSize;
    const by = (pos.getY(i1) - originY) / cellSize;
    const bz = pos.getZ(i1);

    const cx = (pos.getX(i2) - originX) / cellSize;
    const cy = (pos.getY(i2) - originY) / cellSize;
    const cz = pos.getZ(i2);

    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-7) continue;

    const minIx = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxIx = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minIy = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxIy = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    const invArea = 1 / area;

    for (let gy = minIy; gy <= maxIy; gy++) {
      for (let gx = minIx; gx <= maxIx; gx++) {
        const l0 = ((bx - gx) * (cy - gy) - (by - gy) * (cx - gx)) * invArea;
        const l1 = ((cx - gx) * (ay - gy) - (cy - gy) * (ax - gx)) * invArea;
        const l2 = 1 - l0 - l1;
        if (l0 >= -0.005 && l1 >= -0.005 && l2 >= -0.005) {
          const zVal = l0 * az + l1 * bz + l2 * cz;
          const cell = gy * w + gx;
          if (!covered[cell] || zVal > zTop[cell]) {
            covered[cell] = 1;
            zTop[cell] = zVal;
          }
        }
      }
    }
  }

  const coveredValues: number[] = [];
  for (let i = 0; i < nCells; i++) {
    if (covered[i]) coveredValues.push(zTop[i]);
  }
  if (coveredValues.length < 9) {
    return buildProportionalFlattenedGeometry(referenceGeo, config, baseLiftZ);
  }
  coveredValues.sort((a, b) => a - b);
  const zLow = coveredValues[Math.floor(coveredValues.length * 0.01)];
  const zHigh = coveredValues[coveredValues.length - 1];
  const zRange = Math.max(0.01, zHigh - zLow);

  const minThicknessMm = Math.min(config.targetThicknessMm * 0.35, 0.8);
  const reliefSpanMm = Math.max(0.2, config.targetThicknessMm - minThicknessMm);
  const gamma = 1 / Math.max(0.45, config.reliefContrast);

  const zFinal = new Float32Array(nCells);
  for (let i = 0; i < nCells; i++) {
    if (!covered[i]) continue;
    const hNorm = Math.min(1, Math.max(0, (zTop[i] - zLow) / zRange));
    const hCurved = Math.pow(hNorm, gamma);
    zFinal[i] = baseLiftZ + minThicknessMm + hCurved * reliefSpanMm;
  }

  // Smooth boundary XY slightly for clean perimeter
  const vx = new Float32Array(nCells);
  const vy = new Float32Array(nCells);
  const isBoundary = new Uint8Array(nCells);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      vx[idx] = originX + x * cellSize;
      vy[idx] = originY + y * cellSize;
      if (covered[idx]) {
        const up = y < h - 1 && covered[idx + w];
        const dn = y > 0 && covered[idx - w];
        const lf = x > 0 && covered[idx - 1];
        const rt = x < w - 1 && covered[idx + 1];
        if (!up || !dn || !lf || !rt) isBoundary[idx] = 1;
      }
    }
  }

  const vxNext = new Float32Array(vx);
  const vyNext = new Float32Array(vy);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (!isBoundary[idx]) continue;
        let sx = 0, sy = 0, cnt = 0;
        for (const n of [idx - 1, idx + 1, idx - w, idx + w]) {
          if (isBoundary[n]) { sx += vx[n]; sy += vy[n]; cnt++; }
        }
        if (cnt >= 2) {
          vxNext[idx] = vx[idx] * 0.5 + (sx / cnt) * 0.5;
          vyNext[idx] = vy[idx] * 0.5 + (sy / cnt) * 0.5;
        }
      }
    }
    vx.set(vxNext);
    vy.set(vyNext);
  }

  const topVertIdx = new Int32Array(nCells).fill(-1);
  const botVertIdx = new Int32Array(nCells).fill(-1);
  const positions: number[] = [];

  const getTopVert = (cell: number): number => {
    if (topVertIdx[cell] !== -1) return topVertIdx[cell];
    const id = positions.length / 3;
    topVertIdx[cell] = id;
    positions.push(vx[cell], vy[cell], zFinal[cell]);
    return id;
  };
  const getBotVert = (cell: number): number => {
    if (botVertIdx[cell] !== -1) return botVertIdx[cell];
    const id = positions.length / 3;
    botVertIdx[cell] = id;
    positions.push(vx[cell], vy[cell], baseLiftZ);
    return id;
  };

  const topTriangles: Array<[number, number, number]> = [];
  const indices: number[] = [];
  const emitTopTri = (c0: number, c1: number, c2: number) => {
    topTriangles.push([c0, c1, c2]);
    indices.push(getTopVert(c0), getTopVert(c1), getTopVert(c2));
    indices.push(getBotVert(c0), getBotVert(c2), getBotVert(c1));
  };

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const c00 = y * w + x;
      const c10 = y * w + (x + 1);
      const c11 = (y + 1) * w + (x + 1);
      const c01 = (y + 1) * w + x;
      const count = covered[c00] + covered[c10] + covered[c11] + covered[c01];
      if (count === 4) {
        const diagA = Math.abs(zFinal[c00] - zFinal[c11]);
        const diagB = Math.abs(zFinal[c10] - zFinal[c01]);
        if (diagA <= diagB) {
          emitTopTri(c00, c10, c11);
          emitTopTri(c00, c11, c01);
        } else {
          emitTopTri(c00, c10, c01);
          emitTopTri(c10, c11, c01);
        }
      } else if (count === 3) {
        if (!covered[c00]) emitTopTri(c10, c11, c01);
        else if (!covered[c10]) emitTopTri(c00, c11, c01);
        else if (!covered[c11]) emitTopTri(c00, c10, c01);
        else emitTopTri(c00, c10, c11);
      }
    }
  }

  const directedEdges = new Set<number>();
  const edgeKey = (u: number, v: number) => u * nCells + v;
  for (const [a, b, c] of topTriangles) {
    directedEdges.add(edgeKey(a, b));
    directedEdges.add(edgeKey(b, c));
    directedEdges.add(edgeKey(c, a));
  }
  for (const [a, b, c] of topTriangles) {
    for (const [u, v] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) {
      if (!directedEdges.has(edgeKey(v, u))) {
        const tu = getTopVert(u), tv = getTopVert(v), bu = getBotVert(u), bv = getBotVert(v);
        indices.push(tu, bu, bv);
        indices.push(tu, bv, tv);
      }
    }
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  outGeo.setIndex(indices);
  return applySmoothCreasedNormals(outGeo, 52);
}

/**
 * Exact 1D Squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher, O(n))
 */
function edt1D(f: Float32Array, n: number): Float32Array {
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;

  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
  return d;
}

function computeDistanceField(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e12;
  const grid = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    grid[i] = mask[i] ? 0 : INF;
  }

  const col = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y] = grid[y * w + x];
    const d = edt1D(col, h);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }

  const row = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const offset = y * w;
    for (let x = 0; x < w; x++) row[x] = grid[offset + x];
    const d = edt1D(row, w);
    for (let x = 0; x < w; x++) grid[offset + x] = Math.sqrt(d[x]);
  }

  return grid;
}

interface RasterSilhouetteData {
  mask: Uint8Array;
  w: number;
  h: number;
  originX: number;
  originY: number;
  cellSize: number;
}

function rasterizeGeometryXY(
  geometry: THREE.BufferGeometry,
  paddingMm: number,
  resolution: number = 240
): RasterSilhouetteData {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const spanX = Math.max(1, box.max.x - box.min.x);
  const spanY = Math.max(1, box.max.y - box.min.y);
  const margin = Math.max(4, paddingMm + 4);
  const totalSpan = Math.max(spanX, spanY) + margin * 2;
  const cellSize = totalSpan / resolution;

  const w = Math.ceil((spanX + margin * 2) / cellSize) + 4;
  const h = Math.ceil((spanY + margin * 2) / cellSize) + 4;
  const originX = box.min.x - margin - cellSize * 2;
  const originY = box.min.y - margin - cellSize * 2;

  const mask = new Uint8Array(w * h);
  const pos = geometry.getAttribute('position');
  const idxAttr = geometry.index;
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(pos.count / 3);

  const markCell = (gx: number, gy: number) => {
    if (gx >= 0 && gx < w && gy >= 0 && gy < h) {
      mask[gy * w + gx] = 1;
    }
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

    const ax = (pos.getX(i0) - originX) / cellSize;
    const ay = (pos.getY(i0) - originY) / cellSize;
    const bx = (pos.getX(i1) - originX) / cellSize;
    const by = (pos.getY(i1) - originY) / cellSize;
    const cx = (pos.getX(i2) - originX) / cellSize;
    const cy = (pos.getY(i2) - originY) / cellSize;

    markCell(Math.round(ax), Math.round(ay));
    markCell(Math.round(bx), Math.round(by));
    markCell(Math.round(cx), Math.round(cy));

    const minIx = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxIx = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minIy = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxIy = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));

    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    const sign = area > 0 ? 1 : -1;

    for (let gy = minIy; gy <= maxIy; gy++) {
      const py = gy + 0.5;
      for (let gx = minIx; gx <= maxIx; gx++) {
        const px = gx + 0.5;
        const w0 = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) * sign;
        const w1 = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * sign;
        const w2 = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * sign;
        if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) {
          mask[gy * w + gx] = 1;
        }
      }
    }
  }

  return { mask, w, h, originX, originY, cellSize };
}

function extractSilhouetteShapes(
  geometry: THREE.BufferGeometry,
  offsetMm: number,
  fillInteriorHoles: boolean = true
): THREE.Shape[] {
  const raster = rasterizeGeometryXY(geometry, Math.max(2, offsetMm + 2), 240);
  const { mask, w, h, originX, originY, cellSize } = raster;
  const distField = computeDistanceField(mask, w, h);
  const radiusCells = Math.max(0.45, offsetMm / cellSize);

  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    solid[i] = distField[i] <= radiusCells ? 1 : 0;
  }

  if (fillInteriorHoles) {
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    for (let x = 0; x < w; x++) {
      if (!solid[x]) { visited[x] = 1; queue[tail++] = x; }
      const b = (h - 1) * w + x;
      if (!solid[b]) { visited[b] = 1; queue[tail++] = b; }
    }
    for (let y = 0; y < h; y++) {
      const l = y * w;
      if (!solid[l] && !visited[l]) { visited[l] = 1; queue[tail++] = l; }
      const r = y * w + (w - 1);
      if (!solid[r] && !visited[r]) { visited[r] = 1; queue[tail++] = r; }
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && !solid[idx - 1] && !visited[idx - 1]) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
      if (x < w - 1 && !solid[idx + 1] && !visited[idx + 1]) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      if (y > 0 && !solid[idx - w] && !visited[idx - w]) { visited[idx - w] = 1; queue[tail++] = idx - w; }
      if (y < h - 1 && !solid[idx + w] && !visited[idx + w]) { visited[idx + w] = 1; queue[tail++] = idx + w; }
    }

    for (let i = 0; i < w * h; i++) {
      if (!solid[i] && !visited[i]) solid[i] = 1;
    }
  }

  type Pt = [number, number];
  interface Seg { a: Pt; b: Pt; ka: string; kb: string; }
  const segments: Seg[] = [];

  const interp = (v1: number, v2: number): number => {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-6) return 0.5;
    return Math.min(0.95, Math.max(0.05, (radiusCells - v1) / denom));
  };
  const ptKey = (x: number, y: number) => `${Math.round(x * 100)}_${Math.round(y * 100)}`;

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const i00 = y * w + x;
      const i10 = y * w + (x + 1);
      const i11 = (y + 1) * w + (x + 1);
      const i01 = (y + 1) * w + x;

      const s00 = solid[i00], s10 = solid[i10], s11 = solid[i11], s01 = solid[i01];
      const code = (s00 ? 1 : 0) | (s10 ? 2 : 0) | (s11 ? 4 : 0) | (s01 ? 8 : 0);
      if (code === 0 || code === 15) continue;

      const d00 = fillInteriorHoles && s00 && distField[i00] > radiusCells ? radiusCells * 0.9 : distField[i00];
      const d10 = fillInteriorHoles && s10 && distField[i10] > radiusCells ? radiusCells * 0.9 : distField[i10];
      const d11 = fillInteriorHoles && s11 && distField[i11] > radiusCells ? radiusCells * 0.9 : distField[i11];
      const d01 = fillInteriorHoles && s01 && distField[i01] > radiusCells ? radiusCells * 0.9 : distField[i01];

      const eBottom: Pt = [x + interp(d00, d10), y];
      const eRight: Pt = [x + 1, y + interp(d10, d11)];
      const eTop: Pt = [x + interp(d01, d11), y + 1];
      const eLeft: Pt = [x, y + interp(d00, d01)];

      const pushSeg = (p1: Pt, p2: Pt) => {
        segments.push({ a: p1, b: p2, ka: ptKey(p1[0], p1[1]), kb: ptKey(p2[0], p2[1]) });
      };

      switch (code) {
        case 1: case 14: pushSeg(eLeft, eBottom); break;
        case 2: case 13: pushSeg(eBottom, eRight); break;
        case 3: case 12: pushSeg(eLeft, eRight); break;
        case 4: case 11: pushSeg(eRight, eTop); break;
        case 5: pushSeg(eLeft, eTop); pushSeg(eBottom, eRight); break;
        case 6: case 9: pushSeg(eBottom, eTop); break;
        case 7: case 8: pushSeg(eLeft, eTop); break;
        case 10: pushSeg(eLeft, eBottom); pushSeg(eRight, eTop); break;
      }
    }
  }

  const adj = new Map<string, number[]>();
  segments.forEach((seg, idx) => {
    if (!adj.has(seg.ka)) adj.set(seg.ka, []);
    if (!adj.has(seg.kb)) adj.set(seg.kb, []);
    adj.get(seg.ka)!.push(idx);
    adj.get(seg.kb)!.push(idx);
  });

  const used = new Uint8Array(segments.length);
  const loops: Pt[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const loop: Pt[] = [segments[i].a, segments[i].b];
    let curKey = segments[i].kb;
    const startKey = segments[i].ka;

    let guard = 0;
    while (curKey !== startKey && guard < segments.length) {
      guard++;
      const neighbors = adj.get(curKey) || [];
      let nextIdx = -1;
      for (const nIdx of neighbors) {
        if (!used[nIdx]) { nextIdx = nIdx; break; }
      }
      if (nextIdx === -1) break;
      used[nextIdx] = 1;
      const seg = segments[nextIdx];
      if (seg.ka === curKey) { loop.push(seg.b); curKey = seg.kb; }
      else { loop.push(seg.a); curKey = seg.ka; }
    }

    if (loop.length >= 6) {
      const mmLoop: Pt[] = loop.map(([gx, gy]) => [originX + gx * cellSize, originY + gy * cellSize]);
      const smoothed: Pt[] = [];
      for (let j = 0; j < mmLoop.length; j++) {
        const p0 = mmLoop[j], p1 = mmLoop[(j + 1) % mmLoop.length];
        smoothed.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
        smoothed.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
      }
      const step = Math.max(1, Math.floor(smoothed.length / 260));
      const reduced: Pt[] = [];
      for (let j = 0; j < smoothed.length; j += step) reduced.push(smoothed[j]);
      if (reduced.length >= 4) loops.push(reduced);
    }
  }

  const signedArea = (pts: Pt[]): number => {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      area += x1 * y2 - x2 * y1;
    }
    return area / 2;
  };

  const pointInLoop = (pt: Pt, pts: Pt[]): boolean => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  };

  /** Escreve o laço num contorno; `counterClockwise` decide o sentido. */
  const writeLoop = (path: THREE.Shape | THREE.Path, pts: Pt[], counterClockwise: boolean): void => {
    const ordered = signedArea(pts) > 0 === counterClockwise ? pts : [...pts].reverse();
    path.moveTo(ordered[0][0], ordered[0][1]);
    for (let i = 1; i < ordered.length; i++) path.lineTo(ordered[i][0], ordered[i][1]);
    path.closePath();
  };

  const candidates = loops
    .map((pts) => ({ pts, area: signedArea(pts) }))
    .filter((loop) => Math.abs(loop.area) >= 4)
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  if (candidates.length === 0) return [];

  // A orientação dos laços não distingue contorno de furo (o traçado sai no
  // mesmo sentido nos dois); o aninhamento sim: profundidade ímpar é miolo de
  // anel, letra "O" etc. Antes cada laço virava uma forma própria e esses
  // miolos saíam preenchidos como ilhas sólidas.
  const withDepth = candidates.map((loop) => ({
    ...loop,
    depth: candidates.filter((other) => other !== loop && pointInLoop(loop.pts[0], other.pts)).length,
  }));

  const outers: Array<{ shape: THREE.Shape; pts: Pt[]; depth: number }> = [];
  for (const loop of withDepth) {
    if (loop.depth % 2 === 1) continue;
    const shape = new THREE.Shape();
    writeLoop(shape, loop.pts, true);
    outers.push({ shape, pts: loop.pts, depth: loop.depth });
  }

  for (const hole of withDepth) {
    if (hole.depth % 2 === 0) continue;
    // Pai = contorno imediatamente acima que envolve o furo (outers em ordem decrescente).
    let parent: (typeof outers)[number] | null = null;
    for (const outer of outers) {
      if (outer.depth !== hole.depth - 1) continue;
      if (pointInLoop(hole.pts[0], outer.pts)) parent = outer;
    }
    if (!parent) continue;
    const path = new THREE.Path();
    writeLoop(path, hole.pts, false);
    parent.shape.holes.push(path);
  }

  return outers.map((outer) => outer.shape);
}

function extrudeExactHeight(
  shapes: THREE.Shape[],
  targetHeightMm: number,
  bevelSizeMm: number = 0.25
): THREE.BufferGeometry {
  if (shapes.length === 0) {
    return new THREE.BoxGeometry(20, 20, targetHeightMm);
  }
  const safeBevel = Math.min(bevelSizeMm, targetHeightMm * 0.22);
  const coreDepth = Math.max(0.2, targetHeightMm - safeBevel * 2);

  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: coreDepth,
    bevelEnabled: safeBevel > 0.05,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 2,
    curveSegments: 20,
  });

  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  geo.translate(0, 0, -box.min.z);
  const actualH = Math.max(0.01, box.max.z - box.min.z);
  if (Math.abs(actualH - targetHeightMm) > 0.01) {
    geo.scale(1, 1, targetHeightMm / actualH);
  }
  return applySmoothCreasedNormals(geo, 38);
}

function buildBackingPlateGeometry(
  referenceGeo: THREE.BufferGeometry,
  config: TopperFlattenConfig
): THREE.BufferGeometry | null {
  if (config.backingMode === 'none') return null;

  referenceGeo.computeBoundingBox();
  const box = referenceGeo.boundingBox!;
  const margin = config.backingMarginMm;
  const thickness = config.backingThicknessMm;

  if (config.backingMode === 'contour') {
    const shapes = extractSilhouetteShapes(referenceGeo, margin, true);
    if (shapes.length > 0) {
      return extrudeExactHeight(shapes, thickness, 0.25);
    }
  }

  if (config.backingMode === 'circle') {
    const cx = (box.min.x + box.max.x) / 2;
    const cy = (box.min.y + box.max.y) / 2;
    const pos = referenceGeo.getAttribute('position');
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i) - cx, pos.getY(i) - cy);
      if (r > maxR) maxR = r;
    }
    const radius = Math.max(12, maxR + margin);
    const circle = new THREE.Shape();
    circle.absarc(cx, cy, radius, 0, Math.PI * 2, false);
    return extrudeExactHeight([circle], thickness, 0.3);
  }

  const minX = box.min.x - margin;
  const maxX = box.max.x + margin;
  const minY = box.min.y - margin;
  const maxY = box.max.y + margin;
  const w = maxX - minX;
  const h = maxY - minY;
  const r = Math.min(12, w * 0.2, h * 0.2, margin + 4);

  const rect = new THREE.Shape();
  rect.moveTo(minX + r, minY);
  rect.lineTo(maxX - r, minY);
  rect.quadraticCurveTo(maxX, minY, maxX, minY + r);
  rect.lineTo(maxX, maxY - r);
  rect.quadraticCurveTo(maxX, maxY, maxX - r, maxY);
  rect.lineTo(minX + r, maxY);
  rect.quadraticCurveTo(minX, maxY, minX, maxY - r);
  rect.lineTo(minX, minY + r);
  rect.quadraticCurveTo(minX, minY, minX + r, minY);

  return extrudeExactHeight([rect], thickness, 0.3);
}

function findAnchorYAtX(
  geometry: THREE.BufferGeometry,
  centerX: number,
  halfWidth: number,
  fallbackMinY: number
): number {
  const pos = geometry.getAttribute('position');
  let lowestY = Infinity;
  const xMin = centerX - halfWidth;
  const xMax = centerX + halfWidth;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (x >= xMin && x <= xMax) {
      const y = pos.getY(i);
      if (y < lowestY) lowestY = y;
    }
  }

  return Number.isFinite(lowestY) ? lowestY : fallbackMinY;
}

function buildTopperPickGeometry(
  anchorGeometry: THREE.BufferGeometry,
  config: TopperFlattenConfig
): THREE.BufferGeometry | null {
  if (!config.pickEnabled) return null;

  anchorGeometry.computeBoundingBox();
  const box = anchorGeometry.boundingBox!;
  const sizeX = box.max.x - box.min.x;
  const sizeY = box.max.y - box.min.y;

  const xs: number[] =
    config.pickCount === 2
      ? [config.pickOffsetXMm - Math.max(12, sizeX * 0.22), config.pickOffsetXMm + Math.max(12, sizeX * 0.22)]
      : [config.pickOffsetXMm];

  const halfW = config.pickWidthMm / 2;
  const overlapIntoModel = Math.min(10, Math.max(4, sizeY * 0.14));
  const bottomTipY = box.min.y - config.pickLengthMm;
  const tipHeight = Math.min(10, config.pickLengthMm * 0.22);
  const tipHalfW = Math.max(0.8, halfW * 0.22);

  const shapes: THREE.Shape[] = [];
  for (const cx of xs) {
    const anchorY = findAnchorYAtX(anchorGeometry, cx, halfW * 0.8, box.min.y);
    const topY = Math.min(box.max.y - 2, anchorY + overlapIntoModel);
    const neckY = anchorY;
    const flareHalfW = halfW * 1.32;

    const s = new THREE.Shape();
    s.moveTo(cx - tipHalfW, bottomTipY);
    s.lineTo(cx + tipHalfW, bottomTipY);
    s.lineTo(cx + halfW, bottomTipY + tipHeight);
    s.lineTo(cx + halfW, neckY - 2);
    s.quadraticCurveTo(cx + halfW, neckY + 1, cx + flareHalfW, topY);
    s.lineTo(cx - flareHalfW, topY);
    s.quadraticCurveTo(cx - halfW, neckY + 1, cx - halfW, neckY - 2);
    s.lineTo(cx - halfW, bottomTipY + tipHeight);
    s.closePath();
    shapes.push(s);
  }

  return extrudeExactHeight(shapes, config.pickThicknessMm, 0.2);
}

function flattenOrientedGeometry(
  referenceGeo: THREE.BufferGeometry,
  config: TopperFlattenConfig,
  baseLiftZ: number
): THREE.BufferGeometry {
  if (config.flattenMode === 'flat_silhouette') {
    const shapes = extractSilhouetteShapes(referenceGeo, 0.3, false);
    const extruded = extrudeExactHeight(shapes, config.targetThicknessMm, 0.25);
    if (baseLiftZ > 0) {
      extruded.translate(0, 0, baseLiftZ);
      extruded.computeBoundingBox();
    }
    return extruded;
  }

  if (config.flattenMode === 'bas_relief') {
    return buildBasReliefGeometry(referenceGeo, config, baseLiftZ);
  }

  // Default: 'proportional' (exact original triangles + clean planar cut)
  return buildProportionalFlattenedGeometry(referenceGeo, config, baseLiftZ);
}

function computeGeometryVolumeMm3(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  if (!pos) return 0;
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  let vol = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    vol += a.dot(b.cross(c)) / 6.0;
  }

  const absVol = Math.abs(vol);
  if (absVol > 10) return absVol;

  geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox!.getSize(size);
  return size.x * size.y * size.z * 0.45;
}

/**
 * Main entry point: flattens any 3D model cleanly while preserving original mesh fidelity
 */
export function generateFlattenedTopper(
  rawGeometry: THREE.BufferGeometry,
  config: TopperFlattenConfig
): FlattenedTopperResult {
  const { geometry: orientedGeo, origScaledDims } = orientAndScaleGeometry(rawGeometry, config);

  const backingGeometry = buildBackingPlateGeometry(orientedGeo, config);
  const baseLiftZ =
    backingGeometry !== null ? Math.max(0.2, config.backingThicknessMm - 0.05) : 0;

  const reliefGeometry = flattenOrientedGeometry(orientedGeo, config, baseLiftZ);
  const referenceGeometry = applySmoothCreasedNormals(orientedGeo, 38);
  if (referenceGeometry !== orientedGeo) {
    orientedGeo.dispose();
  }

  const anchorForPick = backingGeometry || reliefGeometry;
  const pickGeometry = buildTopperPickGeometry(anchorForPick, config);

  const combinedBox = new THREE.Box3();
  reliefGeometry.computeBoundingBox();
  combinedBox.union(reliefGeometry.boundingBox!);
  if (backingGeometry) {
    backingGeometry.computeBoundingBox();
    combinedBox.union(backingGeometry.boundingBox!);
  }
  if (pickGeometry) {
    pickGeometry.computeBoundingBox();
    combinedBox.union(pickGeometry.boundingBox!);
  }

  const totalSize = new THREE.Vector3();
  combinedBox.getSize(totalSize);

  const volMm3 =
    computeGeometryVolumeMm3(reliefGeometry) +
    (backingGeometry ? computeGeometryVolumeMm3(backingGeometry) : 0) +
    (pickGeometry ? computeGeometryVolumeMm3(pickGeometry) : 0);

  const volumeCm3 = Math.max(0.5, volMm3 / 1000);
  const effectiveCm3 = volumeCm3 * 0.85;
  const weightGrams = Math.round(effectiveCm3 * 1.24 * 10) / 10;
  const filamentMeters = Math.round((effectiveCm3 / 2.405) * 10) / 10;
  const printTimeMinutes = Math.max(8, Math.round(effectiveCm3 * 2.6 + totalSize.z * 1.5));

  const triCount = (g: THREE.BufferGeometry | null) => {
    if (!g) return 0;
    if (g.index) return Math.floor(g.index.count / 3);
    const p = g.getAttribute('position');
    return p ? Math.floor(p.count / 3) : 0;
  };

  const estimation: TopperEstimation = {
    volumeCm3: Math.round(volumeCm3 * 10) / 10,
    weightGrams,
    filamentMeters,
    printTimeMinutes,
    totalWidthMm: Math.round(totalSize.x * 10) / 10,
    totalHeightMm: Math.round(totalSize.y * 10) / 10,
    totalDepthMm: Math.round(totalSize.z * 10) / 10,
    originalWidthMm: origScaledDims.width,
    originalHeightMm: origScaledDims.height,
    originalDepthMm: origScaledDims.depth,
    swapHeightMm:
      backingGeometry !== null ? Math.round(config.backingThicknessMm * 10) / 10 : null,
    trianglesCount: triCount(reliefGeometry) + triCount(backingGeometry) + triCount(pickGeometry),
  };

  return {
    reliefGeometry,
    backingGeometry,
    pickGeometry,
    referenceGeometry,
    estimation,
  };
}
