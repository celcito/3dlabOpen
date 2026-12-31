import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import {
  CornerStyle,
  PencilCaseProject,
} from '../../types/pencilCase';
import { PENCIL_CASE_SVG_PRESETS } from './presets';
import { ensureGoogleFont } from '../fonts/googleFonts';
import {
  buildThreeShapes,
  extractContoursFromImageData,
} from '../pencilTopper/contourExtractor';
import { drawSymbol } from '../pencilTopper/symbols';

export interface Point2D {
  x: number;
  y: number;
}

export interface CaseContourResult {
  outerShape: THREE.Shape;
  innerShape: THREE.Shape | null;
  lipOuterShape: THREE.Shape | null;
  lipInnerShape: THREE.Shape | null;
  actualLength: number;
  actualWidth: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  usedFallback: boolean;
}

const INF = 1e20;

/** Fontes com um só peso: o negrito sintético fecharia os filetes internos. */
const CURSIVE_OR_DISPLAY_FONTS = [
  'Pacifico',
  'Lobster',
  'Dancing Script',
  'Chewy',
  'Bangers',
  'SEGA LOGO FONT',
  'Pricedown',
];

/** Mesma regra de peso do Chaveiro com Nome. */
export function getFontWeight(family: string, fontWeightScale: number): string {
  return CURSIVE_OR_DISPLAY_FONTS.includes(family) || fontWeightScale <= 1 ? 'normal' : 'bold';
}

/** Pilha de fontes do canvas, igual à do Chaveiro com Nome. */
export function getFontStack(family: string): string {
  return `"${family || 'Fredoka'}", sans-serif`;
}

/** Carrega a fonte do nome (Google Fonts ou upload) antes de gerar a geometria. */
export async function ensurePencilCaseFonts(name: {
  fontFamily: string;
  customFontName?: string;
  customFontBase64?: string;
}): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    if (name.customFontName && name.customFontBase64) {
      const family = name.customFontName;
      if (!document.fonts.check(`16px "${family}"`)) {
        const binary = window.atob(name.customFontBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const face = new FontFace(family, bytes.buffer);
        await face.load();
        document.fonts.add(face);
      }
    } else if (name.fontFamily) {
      await ensureGoogleFont(name.fontFamily);
    }
    await document.fonts.load(`16px "${name.fontFamily}", sans-serif`);
    await document.fonts.load(`bold 16px "${name.fontFamily}", sans-serif`);
  } catch {
    // fallback para a fonte do sistema
  }
}

// ---------- Vector / Polygon Helpers ----------

function signedArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function ensureOrientation(pts: Point2D[], wantCCW: boolean): Point2D[] {
  const isCCW = signedArea(pts) > 0;
  if (isCCW !== wantCCW) {
    return [...pts].reverse();
  }
  return pts;
}

function dedupeClosePoints(pts: Point2D[], eps = 1e-4): Point2D[] {
  if (pts.length < 3) return pts;
  const out: Point2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push(p);
    }
  }
  if (
    out.length > 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= eps
  ) {
    out.pop();
  }
  return out;
}

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpen(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let idx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpOpen(pts.slice(0, idx + 1), epsilon);
    const right = rdpOpen(pts.slice(idx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function rdpClosed(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length < 6) return pts;
  // Find point farthest from pts[0] to split closed loop cleanly
  let maxDist = -1;
  let splitIdx = Math.floor(pts.length / 2);
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  const part1 = rdpOpen(pts.slice(0, splitIdx + 1), epsilon);
  const part2 = rdpOpen(pts.slice(splitIdx).concat([pts[0]]), epsilon);
  return dedupeClosePoints(part1.slice(0, -1).concat(part2.slice(0, -1)));
}

function chaikinClosed(pts: Point2D[], iterations = 1): Point2D[] {
  let current = pts;
  for (let it = 0; it < iterations; it++) {
    if (current.length < 3 || current.length > 900) break;
    const next: Point2D[] = [];
    const n = current.length;
    for (let i = 0; i < n; i++) {
      const p0 = current[i];
      const p1 = current[(i + 1) % n];
      next.push({
        x: 0.75 * p0.x + 0.25 * p1.x,
        y: 0.75 * p0.y + 0.25 * p1.y,
      });
      next.push({
        x: 0.25 * p0.x + 0.75 * p1.x,
        y: 0.25 * p0.y + 0.75 * p1.y,
      });
    }
    current = next;
  }
  return current;
}

function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function computeBounds(pts: Point2D[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

export function buildShapeFromPoints(points: Point2D[], ccw = true): THREE.Shape {
  const cleaned = ensureOrientation(dedupeClosePoints(points), ccw);
  const shape = new THREE.Shape();
  if (cleaned.length < 3) return shape;
  shape.moveTo(cleaned[0].x, cleaned[0].y);
  for (let i = 1; i < cleaned.length; i++) {
    shape.lineTo(cleaned[i].x, cleaned[i].y);
  }
  shape.closePath();
  return shape;
}

export function buildPathFromPoints(points: Point2D[], cw = true): THREE.Path {
  const cleaned = ensureOrientation(dedupeClosePoints(points), !cw);
  const path = new THREE.Path();
  if (cleaned.length < 3) return path;
  path.moveTo(cleaned[0].x, cleaned[0].y);
  for (let i = 1; i < cleaned.length; i++) {
    path.lineTo(cleaned[i].x, cleaned[i].y);
  }
  path.closePath();
  return path;
}

// ---------- Analytical Parametric Shapes (rounded_rect / pill) ----------

function sampleArc(
  cx: number,
  cy: number,
  r: number,
  startAng: number,
  endAng: number,
  segments = 12
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = startAng + (endAng - startAng) * t;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function buildRectPoints(
  length: number,
  width: number,
  cornerStyle: CornerStyle,
  cornerRadius: number,
  scallopCount: number,
  isPill: boolean
): Point2D[] {
  const hw = Math.max(2, length * 0.5);
  const hh = Math.max(2, width * 0.5);

  if (isPill) {
    const r = Math.min(hh, hw - 0.1);
    if (cornerStyle === 'scallop') {
      return buildScallopRectPoints(length, width, r, scallopCount);
    }
    const pts: Point2D[] = [];
    const segs = 22;
    pts.push(...sampleArc(hw - r, 0, r, -Math.PI * 0.5, Math.PI * 0.5, segs));
    pts.push(...sampleArc(-hw + r, 0, r, Math.PI * 0.5, Math.PI * 1.5, segs));
    return dedupeClosePoints(pts);
  }

  const maxR = Math.min(hw, hh) - 0.2;
  const r = Math.max(0, Math.min(cornerRadius, maxR));

  if (cornerStyle === 'straight' || r <= 0.2) {
    return [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
  }

  if (cornerStyle === 'chamfer') {
    const c = r;
    return dedupeClosePoints([
      { x: -hw + c, y: -hh },
      { x: hw - c, y: -hh },
      { x: hw, y: -hh + c },
      { x: hw, y: hh - c },
      { x: hw - c, y: hh },
      { x: -hw + c, y: hh },
      { x: -hw, y: hh - c },
      { x: -hw, y: -hh + c },
    ]);
  }

  if (cornerStyle === 'scallop') {
    return buildScallopRectPoints(length, width, r, scallopCount);
  }

  // 'round'
  const pts: Point2D[] = [];
  const segs = 12;
  pts.push(...sampleArc(hw - r, -hh + r, r, -Math.PI * 0.5, 0, segs));
  pts.push(...sampleArc(hw - r, hh - r, r, 0, Math.PI * 0.5, segs));
  pts.push(...sampleArc(-hw + r, hh - r, r, Math.PI * 0.5, Math.PI, segs));
  pts.push(...sampleArc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, segs));
  return dedupeClosePoints(pts);
}

function buildScallopRectPoints(
  length: number,
  width: number,
  cornerRadius: number,
  scallopCount: number
): Point2D[] {
  const hw = Math.max(4, length * 0.5);
  const hh = Math.max(4, width * 0.5);
  const r = Math.min(Math.max(4, cornerRadius), Math.min(hw, hh) * 0.85);
  const basePts = buildRectPoints(length, width, 'round', r, scallopCount, false);

  // Resample perimeter densely and push outward along outward normal with smooth cosine wave
  const totalCount = Math.max(2, Math.round(scallopCount));
  const amp = Math.min(4.2, Math.min(hw, hh) * 0.14);
  const n = basePts.length;
  const cumLen: number[] = [0];
  for (let i = 1; i <= n; i++) {
    const a = basePts[i - 1];
    const b = basePts[i % n];
    cumLen.push(cumLen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const perim = cumLen[n];
  // Compute total lobes proportional to aspect ratio
  const longLobes = Math.max(2, totalCount + 2);
  const lobes = longLobes * 2 + Math.max(2, totalCount) * 2;
  const samples = Math.max(120, lobes * 14);
  const out: Point2D[] = [];

  let segIdx = 0;
  for (let s = 0; s < samples; s++) {
    const d = (s / samples) * perim;
    while (segIdx < n - 1 && cumLen[segIdx + 1] < d) segIdx++;
    const segLen = Math.max(1e-6, cumLen[segIdx + 1] - cumLen[segIdx]);
    const t = (d - cumLen[segIdx]) / segLen;
    const a = basePts[segIdx];
    const b = basePts[(segIdx + 1) % n];
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    const tx = (b.x - a.x) / segLen;
    const ty = (b.y - a.y) / segLen;
    // CCW polygon outward normal is (ty, -tx)
    const nx = ty;
    const ny = -tx;
    const wave = Math.abs(Math.sin((s / samples) * Math.PI * lobes)) * amp;
    out.push({ x: px + nx * wave, y: py + ny * wave });
  }
  return chaikinClosed(dedupeClosePoints(out), 1);
}

// ---------- Exact Euclidean Distance Transform (Felzenszwalb-Huttenlocher) ----------

function edt1D(f: Float32Array, n: number, v: Int32Array, z: Float32Array, out: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    out[q] = dx * dx + f[v[k]];
  }
}

function computeSquaredEDT(binary: Uint8Array, w: number, h: number, targetVal: number): Float32Array {
  const maxDim = Math.max(w, h);
  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);
  const grid = new Float32Array(w * h);

  // Transform along columns
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      f[y] = binary[y * w + x] === targetVal ? 0 : INF;
    }
    edt1D(f, h, v, z, d);
    for (let y = 0; y < h; y++) {
      grid[y * w + x] = d[y];
    }
  }

  // Transform along rows
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      f[x] = grid[rowOffset + x];
    }
    edt1D(f, w, v, z, d);
    for (let x = 0; x < w; x++) {
      grid[rowOffset + x] = d[x];
    }
  }
  return grid;
}

/**
 * Signed distance field in pixels:
 *   positive inside the shape, negative outside the shape.
 */
function computeSignedDistanceField(binary: Uint8Array, w: number, h: number): Float32Array {
  const distToFgSq = computeSquaredEDT(binary, w, h, 1); // 0 inside, >0 outside
  const distToBgSq = computeSquaredEDT(binary, w, h, 0); // 0 outside, >0 inside
  const sdf = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (binary[i] === 1) {
      sdf[i] = Math.sqrt(distToBgSq[i]);
    } else {
      sdf[i] = -Math.sqrt(distToFgSq[i]);
    }
  }
  return sdf;
}

// ---------- Marching Squares Contour Extraction ----------

interface Segment {
  a: Point2D;
  b: Point2D;
}

function interpEdge(v1: number, v2: number, level: number): number {
  const diff = v2 - v1;
  if (Math.abs(diff) < 1e-6) return 0.5;
  return Math.max(0.0, Math.min(1.0, (level - v1) / diff));
}

function extractContoursFromField(
  field: Float32Array,
  w: number,
  h: number,
  level: number
): Point2D[][] {
  const segments: Segment[] = [];

  for (let y = 0; y < h - 1; y++) {
    const r0 = y * w;
    const r1 = (y + 1) * w;
    for (let x = 0; x < w - 1; x++) {
      const v0 = field[r0 + x]; // TL
      const v1 = field[r0 + x + 1]; // TR
      const v2 = field[r1 + x + 1]; // BR
      const v3 = field[r1 + x]; // BL

      let idx = 0;
      if (v0 >= level) idx |= 8;
      if (v1 >= level) idx |= 4;
      if (v2 >= level) idx |= 2;
      if (v3 >= level) idx |= 1;

      if (idx === 0 || idx === 15) continue;

      const top = (): Point2D => ({ x: x + interpEdge(v0, v1, level), y });
      const right = (): Point2D => ({ x: x + 1, y: y + interpEdge(v1, v2, level) });
      const bottom = (): Point2D => ({ x: x + interpEdge(v3, v2, level), y: y + 1 });
      const left = (): Point2D => ({ x, y: y + interpEdge(v0, v3, level) });

      // Segments oriented so interior (field >= level) is consistently on one side
      switch (idx) {
        case 1:
          segments.push({ a: left(), b: bottom() });
          break;
        case 2:
          segments.push({ a: bottom(), b: right() });
          break;
        case 3:
          segments.push({ a: left(), b: right() });
          break;
        case 4:
          segments.push({ a: right(), b: top() });
          break;
        case 5: {
          const avg = (v0 + v1 + v2 + v3) * 0.25;
          if (avg >= level) {
            segments.push({ a: left(), b: top() });
            segments.push({ a: right(), b: bottom() });
          } else {
            segments.push({ a: left(), b: bottom() });
            segments.push({ a: right(), b: top() });
          }
          break;
        }
        case 6:
          segments.push({ a: bottom(), b: top() });
          break;
        case 7:
          segments.push({ a: left(), b: top() });
          break;
        case 8:
          segments.push({ a: top(), b: left() });
          break;
        case 9:
          segments.push({ a: top(), b: bottom() });
          break;
        case 10: {
          const avg = (v0 + v1 + v2 + v3) * 0.25;
          if (avg >= level) {
            segments.push({ a: top(), b: right() });
            segments.push({ a: bottom(), b: left() });
          } else {
            segments.push({ a: top(), b: left() });
            segments.push({ a: bottom(), b: right() });
          }
          break;
        }
        case 11:
          segments.push({ a: top(), b: right() });
          break;
        case 12:
          segments.push({ a: right(), b: left() });
          break;
        case 13:
          segments.push({ a: right(), b: bottom() });
          break;
        case 14:
          segments.push({ a: bottom(), b: left() });
          break;
      }
    }
  }

  // Chain segments into closed loops via quantized endpoint map
  const key = (p: Point2D) => `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
  const startMap = new Map<string, number[]>();
  const used = new Uint8Array(segments.length);

  for (let i = 0; i < segments.length; i++) {
    const k = key(segments[i].a);
    const list = startMap.get(k);
    if (list) list.push(i);
    else startMap.set(k, [i]);
  }

  const loops: Point2D[][] = [];
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const loop: Point2D[] = [segments[i].a, segments[i].b];
    let curr = segments[i].b;
    const startKey = key(segments[i].a);

    let safety = segments.length + 5;
    while (safety-- > 0) {
      const ck = key(curr);
      if (ck === startKey) break;
      const candidates = startMap.get(ck);
      let nextIdx = -1;
      if (candidates) {
        for (const c of candidates) {
          if (!used[c]) {
            nextIdx = c;
            break;
          }
        }
      }
      if (nextIdx === -1) break;
      used[nextIdx] = 1;
      curr = segments[nextIdx].b;
      loop.push(curr);
    }

    if (loop.length >= 4) {
      loop.pop(); // remove closing duplicate
      loops.push(loop);
    }
  }

  return loops;
}

/**
 * Keep only contours representing solid outer regions (largest first).
 */
function pickLargestLoop(loops: Point2D[][], minAbsArea = 20): Point2D[] | null {
  let best: Point2D[] | null = null;
  let bestArea = minAbsArea;
  for (const loop of loops) {
    const a = Math.abs(signedArea(loop));
    if (a > bestArea) {
      bestArea = a;
      best = loop;
    }
  }
  return best;
}

/**
 * Convert a closed loop from canvas pixel coords into centered Three.js mm coords (Y flipped).
 */
function pxLoopToMm(
  loop: Point2D[],
  cx: number,
  cy: number,
  mmPerPx: number
): Point2D[] {
  return loop.map((p) => ({
    x: (p.x - cx) * mmPerPx,
    y: -(p.y - cy) * mmPerPx,
  }));
}

function createCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function binaryFromCanvas(canvas: HTMLCanvasElement, threshold = 80): Uint8Array {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const w = canvas.width;
  const h = canvas.height;
  const out = new Uint8Array(w * h);
  if (!ctx) return out;
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) {
    out[i] = data[i * 4 + 3] >= threshold ? 1 : 0;
  }
  return out;
}

function clearBorder(binary: Uint8Array, w: number, h: number) {
  for (let x = 0; x < w; x++) {
    binary[x] = 0;
    binary[(h - 1) * w + x] = 0;
  }
  for (let y = 0; y < h; y++) {
    binary[y * w] = 0;
    binary[y * w + (w - 1)] = 0;
  }
}

/**
 * Draw child name text centered on a 2D canvas, usando a mesma fonte e peso
 * do Chaveiro com Nome (sem contorno sintético que distorce as letras).
 */
function drawNameOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  subtitle: string,
  family: string,
  fontWeightScale: number,
  maxDrawW: number,
  maxDrawH: number,
  color = '#ffffff'
) {
  const main = (text || 'SOFIA').trim() || 'SOFIA';
  const sub = (subtitle || '').trim();
  const fontFamily = getFontStack(family);
  const fontWeight = getFontWeight(family, fontWeightScale);

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Measure and scale main text
  const basePx = 120;
  ctx.font = `${fontWeight} ${basePx}px ${fontFamily}`;
  const mainMetrics = ctx.measureText(main);
  const rawMainW = Math.max(10, mainMetrics.width);
  const mainAscent = mainMetrics.actualBoundingBoxAscent || basePx * 0.72;
  const mainDescent = mainMetrics.actualBoundingBoxDescent || basePx * 0.16;
  const rawMainH = Math.max(20, mainAscent + mainDescent);

  const subRatio = sub ? 0.34 : 0;
  const gapRatio = sub ? 0.16 : 0;
  const totalUnitH = rawMainH * (1 + subRatio + gapRatio);

  const scale = Math.min(maxDrawW / rawMainW, maxDrawH / totalUnitH);
  const mainFontPx = Math.max(16, basePx * scale);
  const subFontPx = Math.max(10, mainFontPx * subRatio);
  const gapPx = mainFontPx * gapRatio;
  const actualMainH = rawMainH * scale;
  const actualSubH = sub ? subFontPx * 0.92 : 0;
  const totalH = actualMainH + (sub ? gapPx + actualSubH : 0);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const mainCenterY = sub ? cy - totalH * 0.5 + actualMainH * 0.5 : cy;
  ctx.font = `${fontWeight} ${mainFontPx}px ${fontFamily}`;
  ctx.fillText(main, cx, mainCenterY);

  if (sub) {
    const subCenterY = cy + totalH * 0.5 - actualSubH * 0.5;
    ctx.font = `${fontWeight} ${subFontPx}px ${fontFamily}`;
    ctx.fillText(sub, cx, subCenterY);
  }

  ctx.restore();
}

/**
 * Draw an SVG string synchronously onto a 2D canvas using Three.js SVGLoader.
 */
function drawSvgOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  svgString: string,
  targetDrawW: number,
  targetDrawH: number,
  rotationDeg: number
): boolean {
  try {
    const loader = new SVGLoader();
    const data = loader.parse(svgString);
    if (!data.paths || data.paths.length === 0) return false;

    const allShapes: { shape: THREE.Shape; isFilled: boolean }[] = [];
    for (const path of data.paths) {
      const shapes = SVGLoader.createShapes(path);
      if (shapes.length > 0) {
        for (const s of shapes) {
          allShapes.push({ shape: s, isFilled: true });
        }
      }
    }
    if (allShapes.length === 0) return false;

    // Collect bounding box of all points after rotation
    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const transform = (pt: THREE.Vector2) => ({
      x: pt.x * cos - pt.y * sin,
      y: pt.x * sin + pt.y * cos,
    });

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const shapePolys = allShapes.map(({ shape }) => {
      const outer = shape.getPoints(28).map(transform);
      for (const p of outer) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const holes = shape.holes.map((hole) => hole.getPoints(20).map(transform));
      return { outer, holes };
    });

    const bw = Math.max(1e-3, maxX - minX);
    const bh = Math.max(1e-3, maxY - minY);
    const scale = Math.min(targetDrawW / bw, targetDrawH / bh);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.save();
    ctx.fillStyle = '#ffffff';

    for (const poly of shapePolys) {
      if (poly.outer.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo(cx + (poly.outer[0].x - midX) * scale, cy + (poly.outer[0].y - midY) * scale);
      for (let i = 1; i < poly.outer.length; i++) {
        ctx.lineTo(
          cx + (poly.outer[i].x - midX) * scale,
          cy + (poly.outer[i].y - midY) * scale
        );
      }
      ctx.closePath();

      for (const hole of poly.holes) {
        if (hole.length < 3) continue;
        ctx.moveTo(cx + (hole[0].x - midX) * scale, cy + (hole[0].y - midY) * scale);
        for (let i = 1; i < hole.length; i++) {
          ctx.lineTo(cx + (hole[i].x - midX) * scale, cy + (hole[i].y - midY) * scale);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
    ctx.restore();
    return true;
  } catch {
    return false;
  }
}

/**
 * Extract smooth outer, inner cavity, and lid-lip contours from a binary SDF canvas.
 */
function buildContoursFromSDF(
  binary: Uint8Array,
  w: number,
  h: number,
  mmPerPx: number,
  outerOffsetMm: number,
  wallThicknessMm: number,
  lidClearanceMm: number,
  simplifyDetail: number
): Omit<CaseContourResult, 'usedFallback'> | null {
  clearBorder(binary, w, h);
  const sdf = computeSignedDistanceField(binary, w, h);

  // For SDF: positive is inside the drawn shape, negative is outside.
  // Level L means all pixels with SDF >= L are inside.
  // Expanding outward by outerOffsetMm corresponds to level = -(outerOffsetMm / mmPerPx).
  const outerLevel = -(outerOffsetMm / mmPerPx);
  const innerLevel = outerLevel + wallThicknessMm / mmPerPx;
  const lipOuterLevel = innerLevel + lidClearanceMm / mmPerPx;
  const lipInnerLevel = lipOuterLevel + Math.max(1.8, wallThicknessMm * 0.72) / mmPerPx;

  const outerLoops = extractContoursFromField(sdf, w, h, outerLevel);
  const outerLoopRaw = pickLargestLoop(outerLoops, 60);
  if (!outerLoopRaw || outerLoopRaw.length < 6) return null;

  const cx = w * 0.5;
  const cy = h * 0.5;
  const epsMm = Math.max(0.28, Math.min(1.4, simplifyDetail * 0.55));

  const smoothLoop = (raw: Point2D[], eps: number): Point2D[] => {
    const mm = pxLoopToMm(raw, cx, cy, mmPerPx);
    const simp = rdpClosed(mm, eps);
    return chaikinClosed(simp, 2);
  };

  const outerMm = smoothLoop(outerLoopRaw, epsMm);
  // Recenter cleanly on its actual bounding box midpoint
  const rawBounds = computeBounds(outerMm);
  const shiftX = (rawBounds.minX + rawBounds.maxX) * 0.5;
  const shiftY = (rawBounds.minY + rawBounds.maxY) * 0.5;
  const recenter = (pts: Point2D[]) => pts.map((p) => ({ x: p.x - shiftX, y: p.y - shiftY }));

  const centeredOuter = recenter(outerMm);
  const bounds = computeBounds(centeredOuter);
  const outerShape = buildShapeFromPoints(centeredOuter, true);

  const buildSingleOffset = (level: number, cw: boolean): THREE.Shape | null => {
    const loops = extractContoursFromField(sdf, w, h, level);
    const largest = pickLargestLoop(loops, 30);
    if (!largest || largest.length < 5) return null;
    const pts = recenter(smoothLoop(largest, epsMm));
    if (pts.length < 4) return null;
    return buildShapeFromPoints(pts, !cw);
  };

  const innerShape = buildSingleOffset(innerLevel, true);
  const lipOuterShape = buildSingleOffset(lipOuterLevel, false);
  const lipInnerShape = buildSingleOffset(lipInnerLevel, true);

  return {
    outerShape,
    innerShape,
    lipOuterShape,
    lipInnerShape,
    actualLength: bounds.maxX - bounds.minX,
    actualWidth: bounds.maxY - bounds.minY,
    bounds,
  };
}

/**
 * Main entry: generate matching outer, inner cavity, and lid lip shapes
 * for any pencil case mode (rounded_rect, pill, name_contour, svg_preset, svg_custom).
 */
export function buildCaseContours(project: PencilCaseProject): CaseContourResult {
  const { shapeMode, cornerStyle, dimensions, name, svg } = project;
  const length = Math.max(80, dimensions.length);
  const width = Math.max(36, dimensions.width);
  const wall = Math.max(1.8, Math.min(8, dimensions.wallThickness));
  const clearance = Math.max(0.15, Math.min(1.2, dimensions.lidClearance));
  const padding = Math.max(4, Math.min(26, dimensions.namePadding));

  // Try SDF-based shapes for name_contour and SVG modes
  if (
    typeof document !== 'undefined' &&
    (shapeMode === 'name_contour' || shapeMode === 'svg_preset' || shapeMode === 'svg_custom')
  ) {
    const resW = shapeMode === 'name_contour' ? 360 : 300;
    const resH = shapeMode === 'name_contour' ? 216 : 180;
    const canvas = createCanvas(resW, resH);

    if (canvas) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.clearRect(0, 0, resW, resH);

        // Work in mm space mapped to canvas with generous margin for outer dilation
        const marginMm = shapeMode === 'name_contour' ? padding + 6 : 10;
        const mmPerPx = Math.max(
          (length + marginMm * 2) / resW,
          (width + marginMm * 2) / resH
        );
        const drawW = (length / mmPerPx) * (shapeMode === 'name_contour' ? 0.86 : 0.94);
        const drawH = (width / mmPerPx) * (shapeMode === 'name_contour' ? 0.74 : 0.92);

        let drawn = false;
        let outerOffsetMm = 0;

        if (shapeMode === 'name_contour') {
          drawNameOnCanvas(
            ctx,
            resW,
            resH,
            name.text,
            name.subtitle,
            name.fontFamily,
            name.fontWeightScale,
            drawW,
            drawH
          );
          drawn = true;
          // Fuse letters into one sturdy silhouette while keeping each letter contour unmistakable
          outerOffsetMm = Math.max(padding, 5.5);
        } else {
          const preset = PENCIL_CASE_SVG_PRESETS.find((p) => p.id === svg.presetId);
          const svgStr =
            shapeMode === 'svg_custom' && svg.customSvg
              ? svg.customSvg
              : preset?.svg ?? PENCIL_CASE_SVG_PRESETS[0].svg;
          drawn = drawSvgOnCanvas(
            ctx,
            resW,
            resH,
            svgStr,
            drawW,
            drawH,
            svg.svgRotationDeg
          );
          // Slight smoothing dilation makes thin custom SVGs sturdy & printable
          outerOffsetMm = shapeMode === 'svg_custom' ? 2.0 : 0.8;
        }

        if (drawn) {
          const binary = binaryFromCanvas(canvas, 70);
          // Apply gentle rounding for cornerStyle on SVG shapes
          const cornerBoost =
            shapeMode === 'name_contour'
              ? 0
              : cornerStyle === 'round'
                ? 1.5
                : cornerStyle === 'scallop'
                  ? 0.6
                  : 0;

          const sdfResult = buildContoursFromSDF(
            binary,
            resW,
            resH,
            mmPerPx,
            outerOffsetMm + cornerBoost,
            wall,
            clearance,
            svg.simplifyDetail
          );

          if (sdfResult) {
            return { ...sdfResult, usedFallback: false };
          }
        }
      }
    }
  }

  // Analytical fallback / parametric shapes (rounded_rect & pill)
  const isPill = shapeMode === 'pill';
  const outerPts = buildRectPoints(
    length,
    width,
    cornerStyle,
    dimensions.cornerRadius,
    dimensions.scallopCount,
    isPill
  );
  const innerR = Math.max(0.5, dimensions.cornerRadius - wall);
  const innerPts = buildRectPoints(
    Math.max(12, length - wall * 2),
    Math.max(10, width - wall * 2),
    cornerStyle === 'scallop' ? 'round' : cornerStyle,
    innerR,
    dimensions.scallopCount,
    isPill
  );
  const lipOuterPts = buildRectPoints(
    Math.max(10, length - (wall + clearance) * 2),
    Math.max(8, width - (wall + clearance) * 2),
    cornerStyle === 'scallop' ? 'round' : cornerStyle,
    Math.max(0.5, dimensions.cornerRadius - wall - clearance),
    dimensions.scallopCount,
    isPill
  );
  const lipThick = Math.max(1.8, wall * 0.72);
  const lipInnerPts = buildRectPoints(
    Math.max(6, length - (wall + clearance + lipThick) * 2),
    Math.max(4, width - (wall + clearance + lipThick) * 2),
    cornerStyle === 'scallop' ? 'round' : cornerStyle,
    Math.max(0.5, dimensions.cornerRadius - wall - clearance - lipThick),
    dimensions.scallopCount,
    isPill
  );

  const bounds = computeBounds(outerPts);
  return {
    outerShape: buildShapeFromPoints(outerPts, true),
    innerShape: buildShapeFromPoints(innerPts, true),
    lipOuterShape: buildShapeFromPoints(lipOuterPts, true),
    lipInnerShape: buildShapeFromPoints(lipInnerPts, true),
    actualLength: bounds.maxX - bounds.minX,
    actualWidth: bounds.maxY - bounds.minY,
    bounds,
    usedFallback:
      shapeMode === 'name_contour' ||
      shapeMode === 'svg_preset' ||
      shapeMode === 'svg_custom',
  };
}

// ---------- High-Resolution 3D Extruded Text With Holes ----------

export function buildTextShapes(
  text: string,
  subtitle: string,
  fontFamily: string,
  maxWidthMm: number,
  maxHeightMm: number,
  fontWeightScale: number
): { shapes: THREE.Shape[]; widthMm: number; heightMm: number } {
  const cleanText = (text || '').trim();
  if (!cleanText || typeof document === 'undefined') {
    return { shapes: [], widthMm: 0, heightMm: 0 };
  }

  // Mesma resolução do Chaveiro com Nome: 20 px por mm.
  const pxPerMm = 20;
  const resW = 1400;
  const resH = 500;
  const canvas = createCanvas(resW, resH);
  if (!canvas) return { shapes: [], widthMm: 0, heightMm: 0 };
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { shapes: [], widthMm: 0, heightMm: 0 };

  ctx.clearRect(0, 0, resW, resH);
  drawNameOnCanvas(
    ctx,
    resW,
    resH,
    cleanText,
    subtitle,
    fontFamily,
    fontWeightScale,
    resW * 0.94,
    resH * 0.88
  );

  const imgData = ctx.getImageData(0, 0, resW, resH);
  const found = extractContoursFromImageData(
    imgData,
    1 / pxPerMm,
    resW / 2,
    resH / 2,
    0.07,
    { resimplifyMm: 0.03, chaikinIterations: 3 }
  );
  if (found.outer.length === 0) {
    return { shapes: [], widthMm: 0, heightMm: 0 };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of found.outer) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }

  const gw = Math.max(1e-3, maxX - minX);
  const gh = Math.max(1e-3, maxY - minY);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  const scale = Math.min(maxWidthMm / gw, maxHeightMm / gh);
  const fit = (pts: Point2D[]) =>
    pts.map((p) => ({ x: (p.x - midX) * scale, y: (p.y - midY) * scale }));

  const shapes = buildThreeShapes(found.outer.map(fit), found.holes.map(fit));
  return {
    shapes,
    widthMm: gw * scale,
    heightMm: gh * scale,
  };
}

/**
 * Ícone do Chaveiro com Nome desenhado no canvas e convertido em contornos,
 * igual às letras. Preserva furos e proporção.
 */
export function buildSymbolIconShapes(
  symbolId: string,
  maxSizeMm: number,
  rotationDeg = 0
): { shapes: THREE.Shape[]; widthMm: number; heightMm: number } {
  if (!symbolId || symbolId === 'none' || typeof document === 'undefined') {
    return { shapes: [], widthMm: 0, heightMm: 0 };
  }
  const pxPerMm = 20;
  const size = 640;
  const canvas = createCanvas(size, size);
  if (!canvas) return { shapes: [], widthMm: 0, heightMm: 0 };
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { shapes: [], widthMm: 0, heightMm: 0 };

  ctx.clearRect(0, 0, size, size);
  drawSymbol(ctx, symbolId, size / 2, size / 2, size * 0.86);

  const found = extractContoursFromImageData(
    ctx.getImageData(0, 0, size, size),
    1 / pxPerMm,
    size / 2,
    size / 2,
    0.07,
    { resimplifyMm: 0.03, chaikinIterations: 3 }
  );
  if (found.outer.length === 0) {
    return { shapes: [], widthMm: 0, heightMm: 0 };
  }

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rotate = (p: Point2D): Point2D => ({
    x: p.x * cos - p.y * sin,
    y: p.x * sin + p.y * cos,
  });
  const rotatedOuter = found.outer.map((poly) => poly.map(rotate));
  const rotatedHoles = found.holes.map((poly) => poly.map(rotate));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of rotatedOuter) {
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }

  const gw = Math.max(1e-3, maxX - minX);
  const gh = Math.max(1e-3, maxY - minY);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  const scale = maxSizeMm / Math.max(gw, gh);
  const fit = (pts: Point2D[]) =>
    pts.map((p) => ({ x: (p.x - midX) * scale, y: (p.y - midY) * scale }));

  const shapes = buildThreeShapes(rotatedOuter.map(fit), rotatedHoles.map(fit));
  return {
    shapes,
    widthMm: gw * scale,
    heightMm: gh * scale,
  };
}

/**
 * Parse an SVG string via SVGLoader and return centered Y-up THREE.Shape[]
 * scaled to fit inside maxSizeMm x maxSizeMm (preserving holes and aspect ratio).
 */
export function buildSvgIconShapes(
  svgString: string,
  maxSizeMm: number,
  rotationDeg = 0
): { shapes: THREE.Shape[]; widthMm: number; heightMm: number } {
  if (!svgString || !svgString.includes('<svg')) {
    return { shapes: [], widthMm: 0, heightMm: 0 };
  }
  try {
    const loader = new SVGLoader();
    const data = loader.parse(svgString);
    if (!data.paths || data.paths.length === 0) {
      return { shapes: [], widthMm: 0, heightMm: 0 };
    }

    const rawShapes: THREE.Shape[] = [];
    for (const path of data.paths) {
      const created = SVGLoader.createShapes(path);
      for (const s of created) {
        rawShapes.push(s);
      }
    }
    if (rawShapes.length === 0) {
      return { shapes: [], widthMm: 0, heightMm: 0 };
    }

    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    // Flip Y from SVG (down) to Three.js XY (up) and apply rotationDeg
    const transform = (pt: THREE.Vector2): Point2D => {
      const sx = pt.x;
      const sy = -pt.y;
      return {
        x: sx * cos - sy * sin,
        y: sx * sin + sy * cos,
      };
    };

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const polys = rawShapes.map((shape) => {
      const outer = shape.getPoints(24).map(transform);
      for (const p of outer) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const holes = shape.holes.map((h) => h.getPoints(18).map(transform));
      return { outer, holes };
    });

    const bw = Math.max(1e-3, maxX - minX);
    const bh = Math.max(1e-3, maxY - minY);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const scale = maxSizeMm / Math.max(bw, bh);

    const shapes: THREE.Shape[] = [];
    for (const poly of polys) {
      if (poly.outer.length < 3) continue;
      const outerPts = poly.outer.map((p) => ({
        x: (p.x - midX) * scale,
        y: (p.y - midY) * scale,
      }));
      const s = buildShapeFromPoints(outerPts, true);
      for (const hole of poly.holes) {
        if (hole.length < 3) continue;
        const holePts = hole.map((p) => ({
          x: (p.x - midX) * scale,
          y: (p.y - midY) * scale,
        }));
        s.holes.push(buildPathFromPoints(holePts, true));
      }
      shapes.push(s);
    }

    return {
      shapes,
      widthMm: bw * scale,
      heightMm: bh * scale,
    };
  } catch {
    return { shapes: [], widthMm: 0, heightMm: 0 };
  }
}
