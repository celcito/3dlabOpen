import * as ClipperLib from 'clipper-lib';
import type { ThermoformFillStyle } from '../../types/thermoform';
import { bboxOfRings, polygonArea, type ThermoformOutline } from './outlines';

const SCALE = 1000;
/** Furos cortados pela borda com menos que esta fração da área cheia ficam sólidos (evita lascas). */
const MIN_CELL_RATIO = 0.3;
const CIRCLE_SEGMENTS = 24;
/** Barras da grade entram este tanto (mm) na moldura, como o EMBED casca×casca do resto do kit. */
const BAR_EMBED = 0.4;

const toPath = (ring: number[][]): ClipperLib.Path => {
  const path = ring.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }));
  return ClipperLib.Clipper.Orientation(path) ? path : path.reverse();
};
const toRing = (path: ClipperLib.Path): number[][] => path.map((p) => [p.X / SCALE, p.Y / SCALE]);
const rect = (x0: number, y0: number, x1: number, y1: number): ClipperLib.Path =>
  toPath([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

function offsetPaths(paths: ClipperLib.Path[], deltaMm: number): ClipperLib.Path[] {
  const co = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const out: ClipperLib.Path[] = [];
  co.Execute(out, deltaMm * SCALE);
  return out;
}

function execute<T extends ClipperLib.Path[] | ClipperLib.PolyTree>(
  subject: ClipperLib.Path[],
  clip: ClipperLib.Path[],
  type: ClipperLib.ClipType,
  out: T
): T {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  c.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
  c.Execute(type, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return out;
}

const paths = (subject: ClipperLib.Path[], clip: ClipperLib.Path[], type: ClipperLib.ClipType) =>
  execute(subject, clip, type, [] as ClipperLib.Path[]);

/** Resultado de Clipper → contornos extrudáveis (cada externo com seus furos). */
function toOutlines(subject: ClipperLib.Path[], clip: ClipperLib.Path[], type: ClipperLib.ClipType): ThermoformOutline[] {
  const tree = execute(subject, clip, type, new ClipperLib.PolyTree());
  const out: ThermoformOutline[] = [];
  const walk = (outers: ClipperLib.PolyNode[]) => {
    for (const o of outers) {
      const holes = o.Childs();
      out.push({ outer: toRing(o.Contour()), holes: holes.map((h) => toRing(h.Contour())) });
      for (const h of holes) walk(h.Childs());
    }
  };
  walk(tree.Childs());
  return out;
}

function circlePath(cx: number, cy: number, diameter: number): ClipperLib.Path {
  const r = diameter / 2;
  return toPath(
    Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
      const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    })
  );
}

/**
 * Placa plana do contorno como cascas extrudáveis:
 * - `solid`: o próprio contorno;
 * - `holes`: contorno com furos redondos (uma casca);
 * - `grid`: moldura sólida + barras horizontais/verticais, cada barra uma casca própria
 *   (cascas se sobrepõem `BAR_EMBED` mm, como laje×domo — o fatiador une). Barras como cascas
 *   separadas evitam um polígono com dezenas de furos de bordas alinhadas, que faz a
 *   triangulação das tampas gerar arestas abertas.
 * A moldura de `marginMm` na borda externa e em volta de furos existentes fica sempre sólida.
 */
export function plateOutlines(
  outline: ThermoformOutline,
  style: ThermoformFillStyle,
  pitchMm: number,
  barMm: number,
  marginMm: number
): ThermoformOutline[] {
  if (style === 'solid') return [outline];

  const bar = Math.max(barMm, 0.4);
  const margin = Math.max(marginMm, bar, 0.8);
  const outerPath = toPath(outline.outer);
  const holePaths = outline.holes.map(toPath);

  let voidRegion = offsetPaths([outerPath], -margin);
  if (voidRegion.length === 0) return [outline];
  if (holePaths.length > 0) voidRegion = paths(voidRegion, offsetPaths(holePaths, margin), ClipperLib.ClipType.ctDifference);
  if (voidRegion.length === 0) return [outline];

  const box = bboxOfRings([outline.outer]);
  const cx0 = (box.minX + box.maxX) / 2;
  const cy0 = (box.minY + box.maxY) / 2;

  if (style === 'holes') {
    const cell = Math.max(pitchMm - bar, 1);
    const pitch = cell + bar;
    const nx = Math.ceil((box.maxX - box.minX) / pitch / 2) + 1;
    const ny = Math.ceil((box.maxY - box.minY) / pitch / 2) + 1;
    const circles: ClipperLib.Path[] = [];
    for (let i = -nx; i <= nx; i++)
      for (let j = -ny; j <= ny; j++) circles.push(circlePath(cx0 + i * pitch, cy0 + j * pitch, cell));
    const minArea = ((Math.PI * cell * cell) / 4) * MIN_CELL_RATIO;
    const voids = paths(circles, voidRegion, ClipperLib.ClipType.ctIntersection)
      .map(toRing)
      .filter((r) => r.length >= 3 && Math.abs(polygonArea(r)) >= minArea);
    return [{ outer: outline.outer, holes: [...outline.holes, ...voids] }];
  }

  const layout = gridLayout(outline, pitchMm, barMm, marginMm);
  if (!layout) return [outline];
  const flatBars: ThermoformOutline[] = [];
  const reach = layout.reach.map(toPath);
  for (const line of layout.lines) {
    const half = layout.bar / 2;
    const r =
      line.axis === 'x'
        ? rect(line.pos - half, line.from, line.pos + half, line.to)
        : rect(line.from, line.pos - half, line.to, line.pos + half);
    for (const piece of paths([r], reach, ClipperLib.ClipType.ctIntersection)) {
      const ring = toRing(piece);
      if (ring.length >= 3 && Math.abs(polygonArea(ring)) >= layout.bar * layout.bar) flatBars.push({ outer: ring, holes: [] });
    }
  }
  return [...layout.frame, ...flatBars];
}

/** Barra da grade: linha reta (x = pos ou y = pos) cobrindo [from, to] no outro eixo. */
export interface GridLine {
  axis: 'x' | 'y';
  pos: number;
  from: number;
  to: number;
}

export interface GridLayout {
  /** Moldura sólida (borda externa + em volta de furos existentes). */
  frame: ThermoformOutline[];
  /** Região vazada, expandida `BAR_EMBED` para dentro da moldura (onde as barras podem ir). */
  reach: number[][][];
  lines: GridLine[];
  bar: number;
}

/** Moldura + linhas da grade, sem gerar geometria (usado pela placa plana e pelo domo vazado). */
export function gridLayout(
  outline: ThermoformOutline,
  pitchMm: number,
  barMm: number,
  marginMm: number
): GridLayout | null {
  const bar = Math.max(barMm, 0.4);
  const margin = Math.max(marginMm, bar, 0.8);
  const outerPath = toPath(outline.outer);
  const holePaths = outline.holes.map(toPath);

  let voidRegion = offsetPaths([outerPath], -margin);
  if (voidRegion.length === 0) return null;
  if (holePaths.length > 0) voidRegion = paths(voidRegion, offsetPaths(holePaths, margin), ClipperLib.ClipType.ctDifference);
  if (voidRegion.length === 0) return null;

  const box = bboxOfRings([outline.outer]);
  const cx0 = (box.minX + box.maxX) / 2;
  const cy0 = (box.minY + box.maxY) / 2;
  const solid = holePaths.length > 0 ? paths([outerPath], holePaths, ClipperLib.ClipType.ctDifference) : [outerPath];
  const frame = toOutlines(solid, voidRegion, ClipperLib.ClipType.ctDifference);
  const reach = offsetPaths(voidRegion, BAR_EMBED).map(toRing);
  const pitch = Math.max(pitchMm, bar + 1);
  const nx = Math.ceil((box.maxX - box.minX) / pitch / 2) + 1;
  const ny = Math.ceil((box.maxY - box.minY) / pitch / 2) + 1;
  const lines: GridLine[] = [];
  // Barras ficam entre as células: no meio do passo, simétricas ao centro do contorno.
  for (let k = -nx; k <= nx; k++) lines.push({ axis: 'x', pos: cx0 + (k + 0.5) * pitch, from: box.minY - 1, to: box.maxY + 1 });
  for (let k = -ny; k <= ny; k++) lines.push({ axis: 'y', pos: cy0 + (k + 0.5) * pitch, from: box.minX - 1, to: box.maxX + 1 });
  return { frame, reach, lines, bar };
}
