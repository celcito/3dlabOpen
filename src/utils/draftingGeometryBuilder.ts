import * as THREE from 'three';
import type { DraftingTextFont as Font } from './fontLoader';
import { DraftingToolConfig, GeneratedDraftingData, StencilItem } from '../types/drafting';
import { createStencilHolePath, getStencilLocalPoints } from './stencilShapes';

/**
 * Safely merges indexed and non-indexed BufferGeometries into a clean non-indexed BufferGeometry
 * with consistent position and normal attributes (required for STL/3MF export and Three.js rendering).
 */
export function safeMergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const valid = geometries.filter(g => {
    const pos = g.getAttribute('position');
    return pos && pos.count > 0;
  });

  if (valid.length === 0) return new THREE.BufferGeometry();

  const nonIndexed = valid.map(g => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.getAttribute('normal')) {
      ni.computeVertexNormals();
    }
    return ni;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const idx = (offset + i) * 3;
      positions[idx] = pos.getX(i);
      positions[idx + 1] = pos.getY(i);
      positions[idx + 2] = pos.getZ(i);

      if (norm) {
        normals[idx] = norm.getX(i);
        normals[idx + 1] = norm.getY(i);
        normals[idx + 2] = norm.getZ(i);
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function shapeSignedArea(pts: THREE.Vector2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a += p1.x * p2.y - p2.x * p1.y;
  }
  return a * 0.5;
}

function getPathBBox(pts: THREE.Vector2[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function boxesOverlap(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
  pad: number = 0.25
): boolean {
  return !(
    a.maxX + pad < b.minX ||
    a.minX - pad > b.maxX ||
    a.maxY + pad < b.minY ||
    a.minY - pad > b.maxY
  );
}

/**
 * Normalizes a closed contour: removes duplicate consecutive points and keeps CCW winding.
 */
function normalizeContour(points: THREE.Vector2[]): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (const p of points) {
    const last = pts[pts.length - 1];
    if (!last || last.distanceToSquared(p) > 1e-8) pts.push(p.clone());
  }
  if (pts.length > 1 && pts[0].distanceToSquared(pts[pts.length - 1]) < 1e-8) {
    pts.pop();
  }
  if (shapeSignedArea(pts) < 0) pts.reverse();
  return pts;
}

/**
 * Moves each vertex of a CCW contour inward by dist.
 */
function insetContour(pts: THREE.Vector2[], dist: number): THREE.Vector2[] {
  const n = pts.length;
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const e1 = new THREE.Vector2().subVectors(curr, prev);
    const e2 = new THREE.Vector2().subVectors(next, curr);
    if (e1.lengthSq() < 1e-10 || e2.lengthSq() < 1e-10) {
      out.push(curr.clone());
      continue;
    }
    e1.normalize();
    e2.normalize();
    const n1 = new THREE.Vector2(-e1.y, e1.x);
    const n2 = new THREE.Vector2(-e2.y, e2.x);
    const denom = 1 + n1.dot(n2);
    if (denom < 1e-4) {
      out.push(curr.clone().addScaledVector(n1, dist));
      continue;
    }
    out.push(
      new THREE.Vector2(curr.x + ((n1.x + n2.x) / denom) * dist, curr.y + ((n1.y + n2.y) / denom) * dist)
    );
  }
  return out;
}

/**
 * Builds the chamfer strip between the full outer contour and the inset contour.
 */
function buildOuterBevelStrip(
  fullPts: THREE.Vector2[],
  insetPts: THREE.Vector2[],
  zFull: number,
  zInset: number,
  isTop: boolean
): THREE.BufferGeometry {
  const n = fullPts.length;
  const positions: number[] = [];
  const pushTri = (a: THREE.Vector2, za: number, b: THREE.Vector2, zb: number, c: THREE.Vector2, zc: number) => {
    positions.push(a.x, a.y, za, b.x, b.y, zb, c.x, c.y, zc);
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const A = fullPts[i];
    const B = fullPts[j];
    const C = insetPts[j];
    const D = insetPts[i];
    if (isTop) {
      pushTri(A, zFull, D, zInset, C, zInset);
      pushTri(A, zFull, C, zInset, B, zFull);
    } else {
      pushTri(A, zFull, B, zFull, C, zInset);
      pushTri(A, zFull, C, zInset, D, zInset);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a two-layer manifold body geometry when engraved marks or recessed text are active.
 * Lower slab (0 -> thickness - depth) is solid; upper slab (thickness - depth -> thickness)
 * punches the engraved ticks/text as holes while keeping letter/number islands intact.
 */
function buildEngravedBodyGeometry(
  baseShape: THREE.Shape,
  thickness: number,
  depth: number,
  recessedShapes: THREE.Shape[],
  bevelEdge: boolean
): THREE.BufferGeometry {
  const safeDepth = Math.min(depth, Math.max(0.3, thickness - 0.6));
  const lowerDepth = Math.max(0.6, thickness - safeDepth);
  const bevelThickness = bevelEdge ? 0.18 : 0;
  const bevelSize = bevelEdge ? 0.12 : 0;

  if (!bevelEdge) {
    const lowerGeom = new THREE.ExtrudeGeometry(baseShape, {
      depth: lowerDepth,
      bevelEnabled: false,
      curveSegments: 24,
    });
    const topShape = new THREE.Shape(baseShape.getPoints(24));
    const existingHoleBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = [];
    for (const h of baseShape.holes) {
      const hPts = h.getPoints(16);
      topShape.holes.push(new THREE.Path(hPts));
      existingHoleBoxes.push(getPathBBox(hPts));
    }
    const islandShapes: THREE.Shape[] = [];
    const addedRecessedBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = [];
    for (const rs of recessedShapes) {
      const pts = rs.getPoints(8);
      if (pts.length < 3) continue;
      const box = getPathBBox(pts);
      if (existingHoleBoxes.some(hb => boxesOverlap(box, hb, 0.2))) continue;
      if (addedRecessedBoxes.some(ab => boxesOverlap(box, ab, 0.05))) continue;
      const holePts = [...pts];
      if (shapeSignedArea(holePts) > 0) holePts.reverse();
      topShape.holes.push(new THREE.Path(holePts));
      addedRecessedBoxes.push(box);
      if (rs.holes && rs.holes.length > 0) {
        for (const inner of rs.holes) {
          const iPts = inner.getPoints(8);
          if (iPts.length < 3) continue;
          if (shapeSignedArea(iPts) < 0) iPts.reverse();
          islandShapes.push(new THREE.Shape(iPts));
        }
      }
    }
    const upperGeom = new THREE.ExtrudeGeometry([topShape, ...islandShapes], {
      depth: safeDepth,
      bevelEnabled: false,
      curveSegments: 16,
    });
    upperGeom.translate(0, 0, lowerDepth);
    return safeMergeGeometries([lowerGeom, upperGeom]);
  }

  const outerPts = normalizeContour(baseShape.getPoints(24));
  const insetOuterPts = insetContour(outerPts, bevelSize);

  // Lower layer: real cutouts (hanging hole, stencils, edge holes) go through both the slab and the bottom cap
  const lowerCapShape = new THREE.Shape(insetOuterPts);
  const lowerMainShape = new THREE.Shape(outerPts);
  const existingHoleBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = [];
  for (const h of baseShape.holes) {
    const hPts = normalizeContour(h.getPoints(16));
    hPts.reverse();
    existingHoleBoxes.push(getPathBBox(hPts));
    lowerCapShape.holes.push(new THREE.Path(hPts));
    lowerMainShape.holes.push(new THREE.Path(hPts));
  }

  // Upper layer: recessed ticks/text as holes, keeping islands intact
  const topShapeFull = new THREE.Shape(outerPts);
  const topShapeInset = new THREE.Shape(insetOuterPts);
  const islandShapes: THREE.Shape[] = [];
  const addedRecessedBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = [];
  for (const rs of recessedShapes) {
    const pts = rs.getPoints(8);
    if (pts.length < 3) continue;
    const box = getPathBBox(pts);
    if (existingHoleBoxes.some(hb => boxesOverlap(box, hb, 0.2))) continue;
    if (addedRecessedBoxes.some(ab => boxesOverlap(box, ab, 0.05))) continue;
    const holePts = normalizeContour(pts);
    holePts.reverse();
    topShapeFull.holes.push(new THREE.Path(holePts));
    topShapeInset.holes.push(new THREE.Path(holePts));
    addedRecessedBoxes.push(box);
    if (rs.holes && rs.holes.length > 0) {
      for (const inner of rs.holes) {
        const iPts = inner.getPoints(8);
        if (iPts.length < 3) continue;
        if (shapeSignedArea(iPts) < 0) iPts.reverse();
        islandShapes.push(new THREE.Shape(iPts));
      }
    }
  }

  // Lower slab body (bottom cap bevel handled separately)
  const lowerMainGeom = new THREE.ExtrudeGeometry(lowerMainShape, {
    depth: Math.max(0.01, lowerDepth - bevelThickness),
    bevelEnabled: false,
    curveSegments: 24,
  });
  lowerMainGeom.translate(0, 0, bevelThickness);
  const lowerCapGeom = new THREE.ExtrudeGeometry(lowerCapShape, {
    depth: bevelThickness,
    bevelEnabled: false,
    curveSegments: 24,
  });

  // Upper slab body with grooved top surface (no bevel on the recessed holes)
  const upperMainGeom = new THREE.ExtrudeGeometry([topShapeFull, ...islandShapes], {
    depth: Math.max(0.01, thickness - bevelThickness - lowerDepth),
    bevelEnabled: false,
    curveSegments: 16,
  });
  upperMainGeom.translate(0, 0, lowerDepth);
  const upperCapGeom = new THREE.ExtrudeGeometry([topShapeInset, ...islandShapes], {
    depth: bevelThickness,
    bevelEnabled: false,
    curveSegments: 16,
  });
  upperCapGeom.translate(0, 0, thickness - bevelThickness);

  // Chamfer strips only on the outer contour
  const bottomStrip = buildOuterBevelStrip(outerPts, insetOuterPts, bevelThickness, 0, false);
  const topStrip = buildOuterBevelStrip(outerPts, insetOuterPts, thickness - bevelThickness, thickness, true);

  return safeMergeGeometries([lowerMainGeom, lowerCapGeom, upperMainGeom, upperCapGeom, bottomStrip, topStrip]);
}

/**
 * Computes the circular fillet of a convex polygon corner: tangent offset along each
 * adjacent edge and the resulting radius. Capped at half the shorter edge so the tip
 * can close fully (semicircle end when radius >= half the edge).
 */
function convexCornerFillet(
  prev: THREE.Vector2,
  curr: THREE.Vector2,
  next: THREE.Vector2,
  radius: number
): { offset: number; radius: number; angle: number; bisector: THREE.Vector2 } {
  const v1 = new THREE.Vector2().subVectors(prev, curr);
  const v2 = new THREE.Vector2().subVectors(next, curr);
  const len1 = v1.length();
  const len2 = v2.length();
  const fallback = { offset: 0, radius: 0, angle: 0, bisector: new THREE.Vector2(0, 0) };
  if (len1 < 0.001 || len2 < 0.001) return fallback;
  v1.normalize();
  v2.normalize();
  const angle = Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1));
  const tanHalf = Math.tan(angle / 2);
  if (tanHalf < 0.001 || angle < 0.001) return fallback;
  const offset = Math.min(radius / tanHalf, Math.min(len1, len2) * 0.5);
  return {
    offset,
    radius: offset * tanHalf,
    angle,
    bisector: new THREE.Vector2().addVectors(v1, v2).normalize(),
  };
}

/**
 * Builds a counter-clockwise rounded polygon THREE.Shape from convex vertices.
 * Corners are true circular arcs, so a large radius closes the tip in a semicircle.
 */
function buildRoundedPolygonShape(vertices: THREE.Vector2[], radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const n = vertices.length;
  if (n < 3) return shape;

  if (radius <= 0.05) {
    shape.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < n; i++) {
      shape.lineTo(vertices[i].x, vertices[i].y);
    }
    shape.closePath();
    return shape;
  }

  for (let i = 0; i < n; i++) {
    const prev = vertices[(i - 1 + n) % n];
    const curr = vertices[i];
    const next = vertices[(i + 1) % n];
    const fillet = convexCornerFillet(prev, curr, next, radius);

    if (fillet.radius <= 0.02) {
      if (i === 0) {
        shape.moveTo(curr.x, curr.y);
      } else {
        shape.lineTo(curr.x, curr.y);
      }
      continue;
    }

    const v1 = new THREE.Vector2().subVectors(prev, curr).normalize();
    const start = new THREE.Vector2().copy(curr).addScaledVector(v1, fillet.offset);
    const center = new THREE.Vector2()
      .copy(curr)
      .addScaledVector(fillet.bisector, fillet.radius / Math.sin(fillet.angle / 2));
    const startAngle = Math.atan2(start.y - center.y, start.x - center.x);

    if (i === 0) {
      shape.moveTo(start.x, start.y);
    } else {
      shape.lineTo(start.x, start.y);
    }
    shape.absarc(center.x, center.y, fillet.radius, startAngle, startAngle + Math.PI - fillet.angle, false);
  }
  shape.closePath();
  return shape;
}

/**
 * Clamps a stencil center so every vertex of the rotated stencil stays inside a rounded rectangle.
 */
function clampStencilToRoundedRect(
  x: number,
  y: number,
  item: { shape: StencilItem['shape']; rotation: number },
  size: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  radius: number
): { x: number; y: number } {
  const localPts = getStencilLocalPoints(item.shape, size);
  const rad = ((item.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pts = localPts.map(
    p => new THREE.Vector2(p.x * cos - p.y * sin, p.x * sin + p.y * cos)
  );
  let hx = 0;
  let hy = 0;
  for (const p of pts) {
    hx = Math.max(hx, Math.abs(p.x));
    hy = Math.max(hy, Math.abs(p.y));
  }
  let cx = THREE.MathUtils.clamp(x, minX + hx, maxX - hx);
  let cy = THREE.MathUtils.clamp(y, minY + hy, maxY - hy);
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (const p of pts) {
      const vx = cx + p.x;
      const vy = cy + p.y;
      const qx = THREE.MathUtils.clamp(vx, minX + radius, maxX - radius);
      const qy = THREE.MathUtils.clamp(vy, minY + radius, maxY - radius);
      const dx = vx - qx;
      const dy = vy - qy;
      const d = Math.hypot(dx, dy);
      if (d > radius && d > 0.001) {
        const push = d - radius;
        cx -= (dx / d) * push;
        cy -= (dy / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return { x: cx, y: cy };
}

/**
 * Creates a clockwise circular hole path.
 */
function createCircularHole(cx: number, cy: number, radius: number): THREE.Path {
  const hole = new THREE.Path();
  hole.absarc(cx, cy, Math.max(0.5, radius), 0, Math.PI * 2, true);
  return hole;
}

/**
 * Creates a rotated rectangular 2D THREE.Shape for tick marks.
 */
function createTickShape(
  cx: number,
  cy: number,
  width: number,
  height: number,
  angleRad: number = 0
): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const corners = [
    new THREE.Vector2(-hw, -hh),
    new THREE.Vector2(hw, -hh),
    new THREE.Vector2(hw, hh),
    new THREE.Vector2(-hw, hh),
  ];

  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const shape = new THREE.Shape();

  corners.forEach((p, idx) => {
    const rx = p.x * cos - p.y * sin + cx;
    const ry = p.x * sin + p.y * cos + cy;
    if (idx === 0) shape.moveTo(rx, ry);
    else shape.lineTo(rx, ry);
  });
  shape.closePath();
  return shape;
}

/**
 * Builds 2D THREE.Shapes for a text string centered at (cx, cy) and optionally rotated.
 */
function buildTextShapesAutoY(
  font: Font,
  text: string,
  fontSize: number,
  cx: number,
  cy: number,
  rotationRad: number = 0
): THREE.Shape[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const path = font.getPath(trimmed, 0, 0, fontSize);
  if (!path || !path.commands || path.commands.length === 0) return [];

  const box = path.getBoundingBox();
  const bx = (box.x1 + box.x2) / 2;
  const by = (box.y1 + box.y2) / 2;

  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);

  // opentype.js getPath() uses screen coordinates (Y down, so cap height is negative Y).
  // Negating (py - by) converts it to Three.js XY plane (Y up) so text reads upright from +Z looking down!
  const mapPt = (px: number, py: number) => {
    const lx = px - bx;
    const ly = -(py - by);
    return {
      x: lx * cos - ly * sin + cx,
      y: lx * sin + ly * cos + cy,
    };
  };

  const shapePath = new THREE.ShapePath();
  for (const cmd of path.commands) {
    switch (cmd.type) {
      case 'M': {
        const p = mapPt(cmd.x, cmd.y);
        shapePath.moveTo(p.x, p.y);
        break;
      }
      case 'L': {
        const p = mapPt(cmd.x, cmd.y);
        shapePath.lineTo(p.x, p.y);
        break;
      }
      case 'Q': {
        const p1 = mapPt(cmd.x1, cmd.y1);
        const p = mapPt(cmd.x, cmd.y);
        shapePath.quadraticCurveTo(p1.x, p1.y, p.x, p.y);
        break;
      }
      case 'C': {
        const p1 = mapPt(cmd.x1, cmd.y1);
        const p2 = mapPt(cmd.x2, cmd.y2);
        const p = mapPt(cmd.x, cmd.y);
        shapePath.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p.x, p.y);
        break;
      }
    }
  }

  return (shapePath as unknown as { toShapes: (isCCW: boolean) => THREE.Shape[] }).toShapes(true);
}

/**
 * Builds centered 2D text shapes, automatically scaling fontSize down if the text width exceeds maxWidthMm.
 */
function buildTextShapesAutoFit(
  font: Font,
  text: string,
  desiredSize: number,
  cx: number,
  cy: number,
  maxWidthMm: number,
  rotationRad: number = 0
): THREE.Shape[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const path = font.getPath(trimmed, 0, 0, desiredSize);
  const box = path.getBoundingBox();
  const w = box.x2 - box.x1;
  let finalSize = desiredSize;
  if (w > maxWidthMm && maxWidthMm > 4) {
    finalSize = Math.max(2.6, desiredSize * (maxWidthMm / w));
  }
  return buildTextShapesAutoY(font, trimmed, finalSize, cx, cy, rotationRad);
}

/**
 * Generates ruler tick shapes along a straight edge.
 */
function buildLinearScaleShapes(
  startX: number,
  lengthMm: number,
  edgeY: number,
  direction: -1 | 1, // -1 means ticks point downward from top edge; +1 means upward from bottom edge
  system: 'metric' | 'imperial',
  showNumbers: boolean,
  font: Font | null,
  edgeInset: number = 0.15
): THREE.Shape[] {
  const shapes: THREE.Shape[] = [];

  if (system === 'metric') {
    const totalMm = Math.floor(lengthMm);
    for (let mm = 0; mm <= totalMm; mm++) {
      const x = startX + mm;
      const isCm = mm % 10 === 0;
      const isHalfCm = !isCm && mm % 5 === 0;

      const tickLen = isCm ? 6.0 : isHalfCm ? 4.2 : 2.5;
      const tickW = isCm ? 0.72 : isHalfCm ? 0.52 : 0.4;
      const cy = edgeY + direction * (tickLen / 2 + edgeInset);

      shapes.push(createTickShape(x, cy, tickW, tickLen, 0));

      if (showNumbers && isCm && font) {
        const numStr = String(mm / 10);
        const numY = edgeY + direction * (edgeInset + 8.85);
        const textShapes = buildTextShapesAutoY(font, numStr, 3.6, x, numY, 0);
        shapes.push(...textShapes);
      }
    }
  } else {
    // Imperial: 1/8 inch = 3.175 mm
    const stepMm = 25.4 / 8;
    const totalEighths = Math.floor(lengthMm / stepMm);
    for (let e = 0; e <= totalEighths; e++) {
      const x = startX + e * stepMm;
      const isInch = e % 8 === 0;
      const isHalf = !isInch && e % 4 === 0;
      const isQuarter = !isInch && !isHalf && e % 2 === 0;

      const tickLen = isInch ? 6.2 : isHalf ? 4.8 : isQuarter ? 3.6 : 2.4;
      const tickW = isInch ? 0.72 : isHalf ? 0.55 : 0.42;
      const cy = edgeY + direction * (tickLen / 2 + edgeInset);

      shapes.push(createTickShape(x, cy, tickW, tickLen, 0));

      if (showNumbers && isInch && font) {
        const numStr = String(e / 8);
        const numY = edgeY + direction * (edgeInset + 9.05);
        const textShapes = buildTextShapesAutoY(font, numStr, 3.6, x, numY, 0);
        shapes.push(...textShapes);
      }
    }
  }

  return shapes;
}

/**
 * Safely clamps stencil (x, y) inside a rectangular area with wall padding.
 */
function clampPointToBox(
  x: number,
  y: number,
  halfW: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): { x: number; y: number } {
  return {
    x: THREE.MathUtils.clamp(x, minX + halfW, maxX - halfW),
    y: THREE.MathUtils.clamp(y, minY + halfW, maxY - halfW),
  };
}

interface PlacedCircle {
  x: number;
  y: number;
  r: number;
}

/**
 * Nudges a stencil center away from any previously placed holes (hanging hole, center pinhole,
 * or earlier stencils) and verifies no overlap remains before committing to bodyShape.holes.
 */
function resolveNonOverlappingCenter(
  sx: number,
  sy: number,
  half: number,
  placed: PlacedCircle[],
  clampFn: (x: number, y: number) => { x: number; y: number },
  minBridge: number = 1.6
): { x: number; y: number } | null {
  let pos = clampFn(sx, sy);

  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const h of placed) {
      const dx = pos.x - h.x;
      const dy = pos.y - h.y;
      const dist = Math.hypot(dx, dy);
      const minDist = h.r + half + minBridge;
      if (dist < minDist) {
        const angle = dist > 0.01 ? Math.atan2(dy, dx) : (pass * Math.PI) / 2;
        const push = minDist - dist + 0.3;
        pos = clampFn(pos.x + Math.cos(angle) * push, pos.y + Math.sin(angle) * push);
        moved = true;
      }
    }
    if (!moved) break;
  }

  for (const h of placed) {
    if (Math.hypot(pos.x - h.x, pos.y - h.y) < h.r + half + 0.8) {
      return null;
    }
  }
  return pos;
}

/**
 * Builds all 3D geometries for the active Drafting Tool (Ruler, Protractor, or Set Square).
 */
export function buildDraftingGeometries(
  config: DraftingToolConfig,
  font: Font | null
): GeneratedDraftingData {
  const thickness = Math.max(1.2, config.thickness);
  // Mesmo limite mostrado no painel, conforme o instrumento e o tamanho
  const cornerRadiusMax =
    config.toolType === 'ruler'
      ? Math.max(8, config.rulerWidth / 2)
      : config.toolType === 'set_square'
        ? Math.max(8, Math.min(40, config.setSquareSize * 0.2))
        : 8;
  const cornerR = Math.max(0, Math.min(config.cornerRadius, cornerRadiusMax));
  const marksDepth = Math.max(0.3, Math.min(1.5, config.marksDepth || 0.6));

  let bodyShape = new THREE.Shape();
  const markShapes: THREE.Shape[] = [];
  let textShapes: THREE.Shape[] = [];

  // Track bounding region for safe text/stencil placement
  let minBodyX = -50;
  let maxBodyX = 50;
  let minBodyY = -20;
  let maxBodyY = 20;

  // =========================================================
  // 1. RULER (RÉGUA PERSONALIZADA)
  // =========================================================
  if (config.toolType === 'ruler') {
    const scaleL = Math.max(40, config.rulerLength);
    const widthH = Math.max(20, config.rulerWidth);

    const holeD = config.edgeHolesEnabled
      ? THREE.MathUtils.clamp(config.edgeHolesDiameter || 2.4, 1.2, 8.0)
      : 0;
    const holeR = holeD / 2;
    const holePitch = Math.max(holeD + 1.8, config.edgeHolesSpacing || 10.0);
    const holeMargin = config.edgeHolesEnabled
      ? Math.max(holeR + 1.4, config.edgeHolesMargin || 4.5)
      : 0;

    const hasBottomHoles =
      config.edgeHolesEnabled &&
      (config.edgeHolesPlacement === 'edge_a' || config.edgeHolesPlacement === 'both');
    const hasLeftHoles =
      config.edgeHolesEnabled &&
      (config.edgeHolesPlacement === 'edge_b' || config.edgeHolesPlacement === 'both');

    const marginLeft = hasLeftHoles ? Math.max(11, holeMargin + holeR + 4.5) : 8;
    const marginRight = config.hangingHole ? 16 : 8;
    const extraBottom =
      hasBottomHoles && config.scaleSystem === 'both' && config.marksEnabled
        ? holeMargin + holeR + 3.5
        : 0;

    minBodyX = -scaleL / 2 - marginLeft;
    maxBodyX = scaleL / 2 + marginRight;
    minBodyY = -widthH / 2 - extraBottom;
    maxBodyY = widthH / 2;

    bodyShape = buildRoundedPolygonShape(
      [
        new THREE.Vector2(minBodyX, minBodyY),
        new THREE.Vector2(maxBodyX, minBodyY),
        new THREE.Vector2(maxBodyX, maxBodyY),
        new THREE.Vector2(minBodyX, maxBodyY),
      ],
      cornerR
    );
    const rulerCornerR = Math.min(
      cornerR,
      (maxBodyX - minBodyX) * 0.5,
      (maxBodyY - minBodyY) * 0.5
    );

    const placedHoles: PlacedCircle[] = [];

    // Hanging hole on right margin
    if (config.hangingHole) {
      const hR = Math.min(config.hangingHoleDiameter / 2, (widthH - 8) / 2, 5);
      const holeX = scaleL / 2 + marginRight * 0.58;
      bodyShape.holes.push(createCircularHole(holeX, 0, hR));
      placedHoles.push({ x: holeX, y: 0, r: hR });
    }

    // Sewing / Binding Edge Holes on Ruler
    if (hasBottomHoles) {
      const hy = minBodyY + holeMargin;
      const xStart = Math.max(
        minBodyX + (hasLeftHoles ? holeMargin + holeR + 3.5 : holeMargin + 2.5),
        minBodyX + rulerCornerR + 0.5,
        -scaleL / 2 + 2
      );
      const xEnd = Math.min(
        maxBodyX - holeMargin - 2.5,
        maxBodyX - rulerCornerR - 0.5,
        scaleL / 2 - 2
      );
      if (xEnd > xStart + holeD) {
        const count = Math.max(2, Math.floor((xEnd - xStart) / holePitch) + 1);
        const span = (count - 1) * holePitch;
        const startX = (xStart + xEnd) / 2 - span / 2;
        for (let i = 0; i < count; i++) {
          const hx = startX + i * holePitch;
          bodyShape.holes.push(createCircularHole(hx, hy, holeR));
          placedHoles.push({ x: hx, y: hy, r: holeR });
        }
      }
    }

    if (hasLeftHoles) {
      const hx = minBodyX + holeMargin;
      const yStart = Math.max(
        minBodyY + (hasBottomHoles ? holeMargin + holeR + 3.5 : holeMargin + 2.0),
        minBodyY + rulerCornerR + 0.5
      );
      const yEnd = Math.min(maxBodyY - holeMargin - 2.0, maxBodyY - rulerCornerR - 0.5);
      if (yEnd > yStart + holeD) {
        const count = Math.max(2, Math.floor((yEnd - yStart) / holePitch) + 1);
        const span = (count - 1) * holePitch;
        const startY = (yStart + yEnd) / 2 - span / 2;
        for (let i = 0; i < count; i++) {
          const hy = startY + i * holePitch;
          bodyShape.holes.push(createCircularHole(hx, hy, holeR));
          placedHoles.push({ x: hx, y: hy, r: holeR });
        }
      }
    }

    // Stencils on Ruler
    if (config.stencilEnabled && config.stencils.length > 0) {
      const safeRight = config.hangingHole ? scaleL / 2 + 2 : maxBodyX - 2.5;
      const safeLeft = hasLeftHoles ? minBodyX + holeMargin + holeR + 2.5 : minBodyX + 2.5;
      const safeTop = maxBodyY - 2.5;
      const safeBot = hasBottomHoles ? minBodyY + holeMargin + holeR + 2.5 : minBodyY + 2.5;

      for (const item of config.stencils) {
        const maxAllowSize = Math.max(6, safeTop - safeBot - 3);
        const clampedSize = Math.min(item.size, maxAllowSize);
        const half = clampedSize * 0.56;
        const resolved = resolveNonOverlappingCenter(
          item.x,
          item.y,
          half,
          placedHoles,
          (x, y) => {
            const boxed = clampPointToBox(x, y, half, safeLeft, safeRight, safeBot, safeTop);
            return clampStencilToRoundedRect(
              boxed.x,
              boxed.y,
              item,
              clampedSize,
              minBodyX,
              maxBodyX,
              minBodyY,
              maxBodyY,
              rulerCornerR
            );
          }
        );
        if (resolved) {
          placedHoles.push({ x: resolved.x, y: resolved.y, r: half });
          bodyShape.holes.push(
            createStencilHolePath({ ...item, size: clampedSize }, resolved.x, resolved.y)
          );
        }
      }
    }

    // Graduations
    const rulerInset = config.marksStyle === 'engraved' ? 0.55 : 0.15;
    if (config.marksEnabled) {
      const startX = -scaleL / 2;
      const scaleBotEdge = -widthH / 2;
      if (config.scaleSystem === 'metric') {
        markShapes.push(
          ...buildLinearScaleShapes(startX, scaleL, maxBodyY, -1, 'metric', config.showNumbers, font, rulerInset)
        );
      } else if (config.scaleSystem === 'imperial') {
        markShapes.push(
          ...buildLinearScaleShapes(startX, scaleL, maxBodyY, -1, 'imperial', config.showNumbers, font, rulerInset)
        );
      } else {
        // Dual scale: metric top, imperial bottom (above any bottom binding lip)
        markShapes.push(
          ...buildLinearScaleShapes(startX, scaleL, maxBodyY, -1, 'metric', config.showNumbers, font, rulerInset)
        );
        markShapes.push(
          ...buildLinearScaleShapes(startX, scaleL, scaleBotEdge, 1, 'imperial', config.showNumbers, font, rulerInset)
        );
      }
    }

    // Custom text (offset 0,0 = ideal position for active ruler scale layout)
    if (config.customTextEnabled && config.customText.trim() && font) {
      const hasStencils = config.stencilEnabled && config.stencils.length > 0;
      const bottomHoleClear = hasBottomHoles ? holeMargin + holeR + 2.2 : 0;
      const defaultX =
        config.scaleSystem === 'both' && hasStencils ? -scaleL / 2 + 18 : 0;
      const defaultY =
        config.scaleSystem === 'both' ? 0 : minBodyY + bottomHoleClear + 4.8;
      const tx = THREE.MathUtils.clamp(
        defaultX + (config.customTextOffsetX || 0),
        minBodyX + 12,
        maxBodyX - 18
      );
      const ty = THREE.MathUtils.clamp(
        defaultY + (config.customTextOffsetY || 0),
        minBodyY + bottomHoleClear + 3.5,
        maxBodyY - 5.5
      );
      const maxTextW = config.scaleSystem === 'both' && hasStencils ? 30 : scaleL - 16;
      textShapes = buildTextShapesAutoFit(
        font,
        config.customText,
        config.customTextSize || 5.5,
        tx,
        ty,
        maxTextW,
        0
      );
    }
  }

  // =========================================================
  // 2. PROTRACTOR (TRANSFERIDOR 180° / 360°)
  // =========================================================
  else if (config.toolType === 'protractor') {
    const R = Math.max(35, config.protractorDiameter / 2);
    const ringW = Math.min(config.protractorRingWidth, R - 10);
    const hasCustomText = Boolean(config.customTextEnabled && config.customText.trim() && font);

    if (config.protractorSpan === '180') {
      const baseBarH = config.protractorHasBaseRuler ? 13 : 12;
      const rBot = Math.min(cornerR, baseBarH * 0.5);

      // Build 180° protractor body (semicircle + lower baseline bar, rounded bottom tips)
      bodyShape.moveTo(-R + rBot, -baseBarH);
      bodyShape.lineTo(R - rBot, -baseBarH);
      if (rBot > 0.05) {
        bodyShape.absarc(R - rBot, -baseBarH + rBot, rBot, -Math.PI * 0.5, 0, false);
      } else {
        bodyShape.lineTo(R, -baseBarH);
      }
      bodyShape.lineTo(R, 0);
      bodyShape.absarc(0, 0, R, 0, Math.PI, false);
      bodyShape.lineTo(-R, -baseBarH + rBot);
      if (rBot > 0.05) {
        bodyShape.absarc(-R + rBot, -baseBarH + rBot, rBot, Math.PI, Math.PI * 1.5, false);
      } else {
        bodyShape.lineTo(-R, -baseBarH);
      }
      bodyShape.closePath();

      const placedHoles: PlacedCircle[] = [];

      // Center alignment pinhole at (0, 0)
      bodyShape.holes.push(createCircularHole(0, 0, 0.9));
      placedHoles.push({ x: 0, y: 0, r: 2.8 }); // Includes crosshair clearance

      // Hanging hole on lower-left corner if enabled
      if (config.hangingHole) {
        const holeR = Math.min(config.hangingHoleDiameter / 2, baseBarH * 0.32, 3.2);
        const hx = -R + 7.5;
        const hy = -baseBarH / 2;
        bodyShape.holes.push(createCircularHole(hx, hy, holeR));
        placedHoles.push({ x: hx, y: hy, r: holeR });
      }

      // Open D-window cutout (when center cutout is enabled and not filled with stencils)
      const hasStencils = config.stencilEnabled && config.stencils.length > 0;
      const rIn = R - ringW;
      const cutBaseY = hasCustomText && config.protractorHasBaseRuler ? 12.2 : 4.5;
      if (config.protractorCenterCutout && !hasStencils && rIn > cutBaseY + 4) {
        const startAngle = Math.asin(cutBaseY / rIn);
        const endAngle = Math.PI - startAngle;
        const xStart = Math.cos(startAngle) * rIn;
        const xEnd = Math.cos(endAngle) * rIn;

        // Clockwise D-hole
        const dHole = new THREE.Path();
        dHole.moveTo(xEnd, cutBaseY);
        dHole.absarc(0, 0, rIn, endAngle, startAngle, true);
        dHole.lineTo(xStart, cutBaseY);
        dHole.closePath();
        bodyShape.holes.push(dHole);
      }

      // Stencils inside 180° protractor
      if (hasStencils) {
        const rInnerTextGuard = hasCustomText && config.protractorHasBaseRuler ? 13.5 : 4.0;
        const clamp180 = (x: number, y: number, half: number) => {
          const maxSafeR = Math.max(4, R - (config.marksEnabled ? 14.5 : 4.5) - half);
          let sx = x;
          let sy = Math.max(half + 3.0, y);
          // Avoid bottom-center custom text area when base ruler pushes text above baseline
          if (hasCustomText && config.protractorHasBaseRuler && sy < rInnerTextGuard + half && Math.abs(sx) < 22) {
            sy = rInnerTextGuard + half;
          }
          const dist = Math.hypot(sx, sy);
          if (dist > maxSafeR && dist > 0.001) {
            sx = (sx / dist) * maxSafeR;
            sy = Math.max(half + 3.0, (sy / dist) * maxSafeR);
          }
          return { x: sx, y: sy };
        };

        for (const item of config.stencils) {
          const maxSize = Math.max(6, R * 0.36);
          const clampedSize = Math.min(item.size, maxSize);
          const half = clampedSize * 0.56;
          const resolved = resolveNonOverlappingCenter(
            item.x,
            item.y,
            half,
            placedHoles,
            (x, y) => clamp180(x, y, half)
          );
          if (resolved) {
            placedHoles.push({ x: resolved.x, y: resolved.y, r: half });
            bodyShape.holes.push(
              createStencilHolePath({ ...item, size: clampedSize }, resolved.x, resolved.y)
            );
          }
        }
      }

      // Degree ticks & labels along 0..180
      if (config.marksEnabled) {
        const degStep = R < 44 ? 2 : 1;
        for (let deg = 0; deg <= 180; deg += degStep) {
          const rad = (deg * Math.PI) / 180;
          const is10 = deg % 10 === 0;
          const is5 = !is10 && deg % 5 === 0;

          const tickLen = is10 ? 6.0 : is5 ? 4.2 : 2.4;
          const tickW = is10 ? 0.68 : is5 ? 0.48 : 0.36;
          const rMid = R - 0.6 - tickLen / 2;
          const cx = Math.cos(rad) * rMid;
          const cy = Math.sin(rad) * rMid;

          markShapes.push(createTickShape(cx, cy, tickLen, tickW, rad));

          if (config.showNumbers && is10 && font) {
            const labelStep = R < 52 ? 20 : 10;
            if (deg % labelStep === 0) {
              const rLabel = R - 9.8;
              const lx = Math.cos(rad) * rLabel;
              const ly = Math.sin(rad) * rLabel;
              const rot = rad - Math.PI / 2;
              markShapes.push(...buildTextShapesAutoY(font, String(deg), 3.3, lx, ly, rot));
            }
          }
        }

        // Crosshair tick lines around center pinhole
        markShapes.push(createTickShape(-2.4, 0, 1.8, 0.45, 0));
        markShapes.push(createTickShape(2.4, 0, 1.8, 0.45, 0));
        markShapes.push(createTickShape(0, -2.4, 0.45, 1.8, 0));
        markShapes.push(createTickShape(0, 2.4, 0.45, 1.8, 0));

        // Optional cm ruler along bottom straight edge
        if (config.protractorHasBaseRuler) {
          const rulerSpan = Math.floor((R * 2 - 22) / 10) * 10;
          const baseInset = config.marksStyle === 'engraved' ? 0.55 : 0.15;
          if (rulerSpan >= 20) {
            markShapes.push(
              ...buildLinearScaleShapes(
                -rulerSpan / 2,
                rulerSpan,
                -baseBarH,
                1,
                'metric',
                config.showNumbers,
                font,
                baseInset
              )
            );
          }
        }
      }

      // Custom text on protractor (relative to ideal anchor)
      if (hasCustomText && font) {
        const defaultY = config.protractorHasBaseRuler ? 7.6 : -baseBarH * 0.52;
        const tx = THREE.MathUtils.clamp(config.customTextOffsetX || 0, -R * 0.4, R * 0.4);
        const ty = THREE.MathUtils.clamp(
          defaultY + (config.customTextOffsetY || 0),
          config.protractorHasBaseRuler ? 5.2 : -baseBarH + 3.8,
          R * 0.58
        );
        const maxTextW = config.protractorCenterCutout && !hasStencils ? Math.max(22, rIn * 1.45) : R * 0.85;
        textShapes = buildTextShapesAutoFit(
          font,
          config.customText,
          Math.min(config.customTextSize || 5.0, 5.2),
          tx,
          ty,
          maxTextW,
          0
        );
      }
    } else {
      // 360° Full Circle Protractor
      bodyShape.absarc(0, 0, R, 0, Math.PI * 2, false);

      const placedHoles: PlacedCircle[] = [];
      bodyShape.holes.push(createCircularHole(0, 0, 0.9));
      placedHoles.push({ x: 0, y: 0, r: hasCustomText ? 12.0 : 4.5 });

      const hasStencils = config.stencilEnabled && config.stencils.length > 0;
      const rIn = R - ringW;

      // Open center cutout when no stencils
      if (config.protractorCenterCutout && !hasStencils && rIn > 16) {
        if (hasCustomText) {
          // Two clean upper & lower D-windows leaving a solid horizontal nameplate bridge |y| <= 11.5
          const bridgeHalfH = 11.5;
          if (rIn > bridgeHalfH + 4) {
            const startAngleTop = Math.asin(bridgeHalfH / rIn);
            const endAngleTop = Math.PI - startAngleTop;
            const topD = new THREE.Path();
            topD.moveTo(Math.cos(endAngleTop) * rIn, bridgeHalfH);
            topD.absarc(0, 0, rIn, endAngleTop, startAngleTop, true);
            topD.lineTo(Math.cos(startAngleTop) * rIn, bridgeHalfH);
            topD.closePath();
            bodyShape.holes.push(topD);

            const startAngleBot = Math.PI + startAngleTop;
            const endAngleBot = Math.PI * 2 - startAngleTop;
            const botD = new THREE.Path();
            botD.moveTo(Math.cos(endAngleBot) * rIn, -bridgeHalfH);
            botD.absarc(0, 0, rIn, endAngleBot, startAngleBot, true);
            botD.lineTo(Math.cos(startAngleBot) * rIn, -bridgeHalfH);
            botD.closePath();
            bodyShape.holes.push(botD);
          }
        } else {
          // Classic 4 Quadrant Cutouts with crosshair spokes
          const hubR = 9.0;
          const spokeHalfW = 3.0;
          if (rIn > hubR + 5) {
            for (let q = 0; q < 4; q++) {
              const baseA = q * (Math.PI / 2);
              const aInnerOffset = Math.asin(Math.min(0.9, spokeHalfW / hubR));
              const aOuterOffset = Math.asin(Math.min(0.9, spokeHalfW / rIn));

              const a1 = baseA + aOuterOffset;
              const a2 = baseA + Math.PI / 2 - aOuterOffset;
              const b2 = baseA + Math.PI / 2 - aInnerOffset;
              const b1 = baseA + aInnerOffset;

              if (a2 > a1 + 0.1 && b2 > b1 + 0.1) {
                const hole = new THREE.Path();
                hole.moveTo(Math.cos(a2) * rIn, Math.sin(a2) * rIn);
                hole.absarc(0, 0, rIn, a2, a1, true);
                hole.lineTo(Math.cos(b1) * hubR, Math.sin(b1) * hubR);
                hole.absarc(0, 0, hubR, b1, b2, false);
                hole.closePath();
                bodyShape.holes.push(hole);
              }
            }
          }
        }
      }

      if (config.hangingHole) {
        const holeR = Math.min(config.hangingHoleDiameter / 2, 3.2);
        const hy = -R + 15.5;
        bodyShape.holes.push(createCircularHole(0, hy, holeR));
        placedHoles.push({ x: 0, y: hy, r: holeR });
      }

      if (hasStencils) {
        const rMinCenter = hasCustomText ? 13.5 : 4.5;
        const clamp360 = (x: number, y: number, half: number) => {
          const maxSafeR = Math.max(4, R - (config.marksEnabled ? 14.5 : 4.5) - half);
          let sx = x;
          let sy = y;
          let dist = Math.hypot(sx, sy);
          if (dist < rMinCenter + half) {
            const ang = dist > 0.01 ? Math.atan2(sy, sx) : Math.PI / 2;
            const rTarget = Math.min(maxSafeR, rMinCenter + half + 0.5);
            sx = Math.cos(ang) * rTarget;
            sy = Math.sin(ang) * rTarget;
            dist = rTarget;
          }
          if (dist > maxSafeR && dist > 0.001) {
            sx = (sx / dist) * maxSafeR;
            sy = (sy / dist) * maxSafeR;
          }
          return { x: sx, y: sy };
        };

        for (const item of config.stencils) {
          const maxSize = Math.max(6, R * 0.36);
          const clampedSize = Math.min(item.size, maxSize);
          const half = clampedSize * 0.56;
          const resolved = resolveNonOverlappingCenter(
            item.x,
            item.y,
            half,
            placedHoles,
            (x, y) => clamp360(x, y, half)
          );
          if (resolved) {
            placedHoles.push({ x: resolved.x, y: resolved.y, r: half });
            bodyShape.holes.push(
              createStencilHolePath({ ...item, size: clampedSize }, resolved.x, resolved.y)
            );
          }
        }
      }

      // 360 degree ticks
      if (config.marksEnabled) {
        const degStep = R < 45 ? 2 : 1;
        for (let deg = 0; deg < 360; deg += degStep) {
          const rad = (deg * Math.PI) / 180;
          const is10 = deg % 10 === 0;
          const is5 = !is10 && deg % 5 === 0;

          const tickLen = is10 ? 5.8 : is5 ? 4.0 : 2.3;
          const tickW = is10 ? 0.65 : is5 ? 0.48 : 0.35;
          const rMid = R - 0.6 - tickLen / 2;
          const cx = Math.cos(rad) * rMid;
          const cy = Math.sin(rad) * rMid;

          markShapes.push(createTickShape(cx, cy, tickLen, tickW, rad));

          if (config.showNumbers && font) {
            const labelStep = R < 55 ? 30 : 20;
            if (deg % labelStep === 0) {
              const rLabel = R - 9.8;
              const lx = Math.cos(rad) * rLabel;
              const ly = Math.sin(rad) * rLabel;
              const rot = rad - Math.PI / 2;
              markShapes.push(...buildTextShapesAutoY(font, String(deg), 3.3, lx, ly, rot));
            }
          }
        }
      }

      if (hasCustomText && font) {
        const defaultY = -6.8;
        const tx = THREE.MathUtils.clamp(config.customTextOffsetX || 0, -R * 0.35, R * 0.35);
        const ty = THREE.MathUtils.clamp(
          defaultY + (config.customTextOffsetY || 0),
          -R * 0.45,
          R * 0.45
        );
        const maxTextW = config.protractorCenterCutout && !hasStencils ? Math.max(20, rIn * 1.45) : R * 0.72;
        textShapes = buildTextShapesAutoFit(
          font,
          config.customText,
          Math.min(config.customTextSize || 4.8, 5.0),
          tx,
          ty,
          maxTextW,
          0
        );
      }
    }
  }

  // =========================================================
  // 3. SET SQUARE (ESQUADRO 45° / 30°-60°)
  // =========================================================
  else if (config.toolType === 'set_square') {
    const legV = Math.max(65, config.setSquareSize);
    const legH = config.setSquareType === '45_45_90' ? legV : legV / Math.sqrt(3);

    // Bounding-box centered triangle:
    // A = bottom-left (90 deg), B = bottom-right, C = top-left
    const x0 = -legH / 2;
    const y0 = -legV / 2;
    const A = new THREE.Vector2(x0, y0);
    const B = new THREE.Vector2(x0 + legH, y0);
    const C = new THREE.Vector2(x0, y0 + legV);

    bodyShape = buildRoundedPolygonShape([A, B, C], cornerR);
    const offA = convexCornerFillet(C, A, B, cornerR).offset;
    const offB = convexCornerFillet(A, B, C, cornerR).offset;
    const offC = convexCornerFillet(B, C, A, cornerR).offset;

    const placedHoles: PlacedCircle[] = [];

    // Hanging hole near right-angle corner if enabled
    if (config.hangingHole) {
      const hR = Math.min(config.hangingHoleDiameter / 2, 3.8);
      const hx = x0 + 11;
      const hy = y0 + 11;
      bodyShape.holes.push(createCircularHole(hx, hy, hR));
      placedHoles.push({ x: hx, y: hy, r: hR });
    }

    const holeD = config.edgeHolesEnabled
      ? THREE.MathUtils.clamp(config.edgeHolesDiameter || 2.4, 1.2, 7.0)
      : 0;
    const holeR = holeD / 2;
    const holePitch = Math.max(holeD + 1.8, config.edgeHolesSpacing || 10.0);
    const holeMargin = config.edgeHolesEnabled
      ? Math.max(holeR + 1.4, config.edgeHolesMargin || 4.5)
      : 0;
    const hasVertHoles =
      config.edgeHolesEnabled &&
      (config.edgeHolesPlacement === 'edge_a' || config.edgeHolesPlacement === 'both');
    const hasHypHoles =
      config.edgeHolesEnabled &&
      (config.edgeHolesPlacement === 'edge_b' || config.edgeHolesPlacement === 'both');

    const hasStencils = config.stencilEnabled && config.stencils.length > 0;
    const hasCustomText = Boolean(config.customTextEnabled && config.customText.trim() && font);
    const hyp = Math.hypot(legH, legV);

    // Interior triangle cutout (when hollow mode active and no stencils)
    if (config.setSquareCenterCutout && !hasStencils) {
      const edgeHoleFrameMin = config.edgeHolesEnabled ? holeMargin + holeR + 3.5 : 14;
      const fw = Math.max(
        14,
        config.setSquareFrameWidth,
        hasCustomText && config.marksEnabled ? 22.5 : 14,
        edgeHoleFrameMin
      );
      const inX = x0 + fw;
      const inY = y0 + fw;
      const rhs = legH * legV - fw * hyp;

      const bInX = x0 + (rhs - legH * fw) / legV;
      const cInY = y0 + (rhs - legV * fw) / legH;

      if (bInX > inX + 10 && cInY > inY + 10) {
        // Clockwise hole path: A_in -> C_in -> B_in
        const innerHole = new THREE.Path();
        innerHole.moveTo(inX, inY);
        innerHole.lineTo(inX, cInY);
        innerHole.lineTo(bInX, inY);
        innerHole.closePath();
        bodyShape.holes.push(innerHole);
      }
    }

    // Sewing / Binding Edge Holes on Vertical Leg
    if (hasVertHoles) {
      const hx = x0 + holeMargin;
      const yStart = Math.max(y0 + (config.hangingHole ? 21 : 12), y0 + offA);
      const maxYHyp =
        y0 + (legH * legV - (holeMargin + holeR + 3.0) * hyp - legV * holeMargin) / legH;
      const yEnd = Math.min(
        y0 + legV - (config.marksEnabled && config.showNumbers ? 42 : 24),
        y0 + legV - offC,
        maxYHyp
      );

      if (yEnd > yStart + holeD) {
        const count = Math.max(2, Math.floor((yEnd - yStart) / holePitch) + 1);
        const span = (count - 1) * holePitch;
        const startY = (yStart + yEnd) / 2 - span / 2;
        for (let i = 0; i < count; i++) {
          const hy = startY + i * holePitch;
          bodyShape.holes.push(createCircularHole(hx, hy, holeR));
          placedHoles.push({ x: hx, y: hy, r: holeR });
        }
      }
    }

    // Sewing / Binding Edge Holes along Hypotenuse
    if (hasHypHoles) {
      const tx = -legH / hyp;
      const ty = legV / hyp;
      const nx = -legV / hyp;
      const ny = -legH / hyp;

      const botFloor = (config.marksEnabled ? 12.5 : 5.5) + holeR;
      const sMin = Math.max(12, offB, (botFloor - holeMargin * ny) / ty);
      const leftPad = hasVertHoles ? holeMargin + holeR + 5.0 : holeMargin + 4.0;
      const sMax = Math.min(hyp - 16, hyp - offC, (legH + holeMargin * nx - leftPad) / -tx);

      if (sMax > sMin + holeD) {
        const count = Math.max(2, Math.floor((sMax - sMin) / holePitch) + 1);
        const span = (count - 1) * holePitch;
        const startS = (sMin + sMax) / 2 - span / 2;
        for (let i = 0; i < count; i++) {
          const s = startS + i * holePitch;
          const hx = B.x + holeMargin * nx + s * tx;
          const hy = B.y + holeMargin * ny + s * ty;
          bodyShape.holes.push(createCircularHole(hx, hy, holeR));
          placedHoles.push({ x: hx, y: hy, r: holeR });
        }
      }
    }

    // Stencils inside Set Square
    if (hasStencils) {
      const bottomClear =
        (config.marksEnabled ? (hasCustomText ? 22.0 : 13.0) : hasCustomText ? 14.0 : 5.0) +
        Math.max(offA, offB);
      const leftMarginExtra =
        (hasVertHoles ? Math.max(4.5, holeMargin + holeR + 2.2) : 4.5) + Math.max(offA, offC);
      const hypMarginExtra =
        (hasHypHoles ? Math.max(4.5, holeMargin + holeR + 2.2) : 4.5) + Math.max(offB, offC);

      const clampTri = (x: number, y: number, half: number) => {
        const marginLeft = leftMarginExtra + half;
        const marginHyp = hypMarginExtra + half;
        let sx = Math.max(x0 + marginLeft, x);
        let sy = Math.max(y0 + bottomClear + half, y);

        const maxVal = legH * legV - marginHyp * hyp;
        const curVal = legV * (sx - x0) + legH * (sy - y0);
        if (curVal > maxVal && maxVal > 0) {
          const excess = (curVal - maxVal) / (legV * legV + legH * legH);
          sx = Math.max(x0 + marginLeft, sx - excess * legV);
          sy = Math.max(y0 + bottomClear + half, sy - excess * legH);
        }
        return { x: sx, y: sy };
      };

      for (const item of config.stencils) {
        const maxSize = Math.max(6, Math.min(legH, legV) * 0.28);
        const clampedSize = Math.min(item.size, maxSize);
        const half = clampedSize * 0.56;

        const resolved = resolveNonOverlappingCenter(
          item.x,
          item.y,
          half,
          placedHoles,
          (x, y) => clampTri(x, y, half)
        );

        if (
          resolved &&
          resolved.x >= x0 + half + 3 &&
          resolved.y >= y0 + bottomClear + half - 0.5 &&
          legV * (resolved.x - x0) + legH * (resolved.y - y0) <= legH * legV - (half + 3.5) * hyp + 0.5
        ) {
          placedHoles.push({ x: resolved.x, y: resolved.y, r: half });
          bodyShape.holes.push(
            createStencilHolePath({ ...item, size: clampedSize }, resolved.x, resolved.y)
          );
        }
      }
    }

    // Graduations along horizontal bottom leg
    if (config.marksEnabled) {
      const startMargin = config.hangingHole ? 18 : hasVertHoles ? holeMargin + holeR + 4 : 8;
      const endMargin = config.setSquareType === '45_45_90' ? 18 : 22;
      const availLen = Math.max(20, Math.floor((legH - startMargin - endMargin) / 10) * 10);

      if (availLen >= 20) {
        const sys = config.scaleSystem === 'imperial' ? 'imperial' : 'metric';
        const sqInset = config.marksStyle === 'engraved' ? 0.55 : 0.15;
        markShapes.push(
          ...buildLinearScaleShapes(x0 + startMargin, availLen, y0, 1, sys, config.showNumbers, font, sqInset)
        );
      }

      // Angle badge placed safely down from top vertex so '30°' never touches hypotenuse
      if (config.showNumbers && font) {
        const degText = config.setSquareType === '45_45_90' ? '45°' : '30°';
        markShapes.push(...buildTextShapesAutoY(font, degText, 4.0, x0 + 9.5, y0 + legV - 34, 0));
      }
    }

    // Custom text cleanly centered inside bottom solid strip above ruler scale
    if (hasCustomText && font) {
      const defaultTy = y0 + (config.marksEnabled ? 17.2 : 11.5);
      const ty = THREE.MathUtils.clamp(
        defaultTy + (config.customTextOffsetY || 0),
        y0 + (config.marksEnabled ? 13.5 : 6.0),
        y0 + legV * 0.55
      );
      const leftHolePad = hasVertHoles ? holeMargin + holeR + 3.5 : 7.5;
      const leftSafe = x0 + Math.max(leftHolePad, config.hangingHole && ty - y0 < 18.5 ? 17.5 : 7.5);
      const hypPad = hasHypHoles ? holeMargin + holeR + 4.5 : 8.5;
      const rightSafe = x0 + legH * (1 - (ty - y0) / legV) - hypPad;
      const availSpan = Math.max(12, rightSafe - leftSafe);
      const defaultTx = (leftSafe + rightSafe) / 2;
      const tx = THREE.MathUtils.clamp(
        defaultTx + (config.customTextOffsetX || 0),
        leftSafe + 4,
        Math.max(leftSafe + 4, rightSafe - 4)
      );
      textShapes = buildTextShapesAutoFit(
        font,
        config.customText,
        Math.min(config.customTextSize || 4.8, 5.2),
        tx,
        ty,
        availSpan - 3,
        0
      );
    }
  }

  // =========================================================
  // EXTRUDE BODY, MARKS, AND CUSTOM TEXT
  // =========================================================
  const recessedShapes: THREE.Shape[] = [];
  const raisedMarkShapes = config.marksStyle === 'engraved' ? [] : markShapes;
  const raisedTextShapes = config.customTextStyle === 'cutout' ? [] : textShapes;

  if (config.marksStyle === 'engraved' && markShapes.length > 0) {
    recessedShapes.push(...markShapes);
  }
  if (config.customTextStyle === 'cutout' && textShapes.length > 0) {
    recessedShapes.push(...textShapes);
  }

  let bodyGeometry: THREE.BufferGeometry;
  if (recessedShapes.length > 0) {
    bodyGeometry = buildEngravedBodyGeometry(
      bodyShape,
      thickness,
      marksDepth,
      recessedShapes,
      config.bevelEdge
    );
  } else {
    bodyGeometry = new THREE.ExtrudeGeometry(bodyShape, {
      depth: thickness,
      bevelEnabled: config.bevelEdge,
      bevelThickness: config.bevelEdge ? 0.18 : 0,
      bevelSize: config.bevelEdge ? 0.12 : 0,
      bevelSegments: 1,
      curveSegments: 24,
    });
    bodyGeometry.computeBoundingBox();
    if (bodyGeometry.boundingBox && bodyGeometry.boundingBox.min.z !== 0) {
      bodyGeometry.translate(0, 0, -bodyGeometry.boundingBox.min.z);
    }
  }

  bodyGeometry.computeBoundingBox();
  const actualTopZ = bodyGeometry.boundingBox ? bodyGeometry.boundingBox.max.z : thickness;

  // Build Raised Marks Geometry
  let marksGeometry: THREE.BufferGeometry | null = null;
  if (raisedMarkShapes.length > 0) {
    const rawMarksGeom = new THREE.ExtrudeGeometry(raisedMarkShapes, {
      depth: marksDepth,
      bevelEnabled: false,
      curveSegments: 10,
    });
    rawMarksGeom.translate(0, 0, actualTopZ);
    marksGeometry = rawMarksGeom;
  }

  // Build Raised Custom Text Geometry
  let textGeometry: THREE.BufferGeometry | null = null;
  if (raisedTextShapes.length > 0) {
    const rawTextGeom = new THREE.ExtrudeGeometry(raisedTextShapes, {
      depth: marksDepth,
      bevelEnabled: false,
      curveSegments: 10,
    });
    rawTextGeom.translate(0, 0, actualTopZ);
    textGeometry = rawTextGeom;
  }

  // Normalize all output geometries cleanly
  bodyGeometry = safeMergeGeometries([bodyGeometry]);
  if (marksGeometry) {
    marksGeometry = safeMergeGeometries([marksGeometry]);
  }
  if (textGeometry) {
    textGeometry = safeMergeGeometries([textGeometry]);
  }

  const allParts: THREE.BufferGeometry[] = [bodyGeometry];
  if (marksGeometry) allParts.push(marksGeometry);
  if (textGeometry) allParts.push(textGeometry);

  const combinedGeometry = safeMergeGeometries(allParts);
  combinedGeometry.computeBoundingBox();

  const box = combinedGeometry.boundingBox || new THREE.Box3();
  const dimX = Number((box.max.x - box.min.x).toFixed(1));
  const dimY = Number((box.max.y - box.min.y).toFixed(1));
  const dimZ = Number((box.max.z - box.min.z).toFixed(1));

  // Estimate weight roughly for badge
  const approxVolCm3 = ((dimX * dimY * thickness) / 1000) * 0.65;
  const estimatedWeightGrams = Math.max(3, Math.round(approxVolCm3 * 1.24));
  const estimatedPrintTimeMinutes = Math.round((estimatedWeightGrams / 22) * 60) + 10;

  return {
    bodyGeometry,
    marksGeometry,
    textGeometry,
    combinedGeometry,
    dimensions: {
      x: dimX,
      y: dimY,
      z: dimZ,
      estimatedWeightGrams,
      estimatedPrintTimeMinutes,
    },
  };
}
