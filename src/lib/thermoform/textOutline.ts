import * as ClipperLib from 'clipper-lib';

const SCALE = 1000;
const CURVE_STEPS = 12;
/** Teto da ponte entre letras, como fração do tamanho da fonte. */
const MAX_BRIDGE_RATIO = 0.3;

interface PathCommand {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

interface GlyphLike {
  advanceWidth?: number;
  getPath(x: number, y: number, fontSize: number): { commands: PathCommand[] };
}

/** Subconjunto de `opentype.Font` usado aqui (facilita testar sem mock completo). */
export interface TextFontLike {
  unitsPerEm: number;
  charToGlyph(char: string): GlyphLike;
}

/**
 * Comandos do texto, glifo a glifo (sem GSUB/ligaduras: `font.getPath` do opentype.js
 * lança erro em fontes com lookups não suportados).
 */
function textCommands(font: TextFontLike, text: string, fontSize: number): PathCommand[] {
  const commands: PathCommand[] = [];
  let x = 0;
  for (const ch of Array.from(text)) {
    const glyph = font.charToGlyph(ch);
    commands.push(...glyph.getPath(x, 0, fontSize).commands);
    x += ((glyph.advanceWidth ?? 0) * fontSize) / font.unitsPerEm;
  }
  return commands;
}

function flattenContours(commands: PathCommand[]): ClipperLib.Path[] {
  const contours: ClipperLib.Path[] = [];
  let cur: ClipperLib.Path = [];
  let cx = 0;
  let cy = 0;
  const push = (x: number, y: number) => {
    cur.push({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) });
    cx = x;
    cy = y;
  };
  const close = () => {
    if (cur.length >= 3) contours.push(cur);
    cur = [];
  };

  for (const c of commands) {
    if (c.type === 'M') {
      close();
      push(c.x!, c.y!);
    } else if (c.type === 'L') {
      push(c.x!, c.y!);
    } else if (c.type === 'Q') {
      const [x0, y0] = [cx, cy];
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const u = 1 - t;
        push(u * u * x0 + 2 * u * t * c.x1! + t * t * c.x!, u * u * y0 + 2 * u * t * c.y1! + t * t * c.y!);
      }
    } else if (c.type === 'C') {
      const [x0, y0] = [cx, cy];
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const u = 1 - t;
        push(
          u * u * u * x0 + 3 * u * u * t * c.x1! + 3 * u * t * t * c.x2! + t * t * t * c.x!,
          u * u * u * y0 + 3 * u * u * t * c.y1! + 3 * u * t * t * c.y2! + t * t * t * c.y!
        );
      }
    } else if (c.type === 'Z') {
      close();
    }
  }
  close();
  return contours;
}

function union(paths: ClipperLib.Path[]): ClipperLib.Path[] {
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  const solution: ClipperLib.Path[] = [];
  clipper.Execute(
    ClipperLib.ClipType.ctUnion,
    solution,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero
  );
  return solution;
}

function dilate(paths: ClipperLib.Path[], deltaUnits: number): ClipperLib.Path[] {
  const co = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const out: ClipperLib.Path[] = [];
  co.Execute(out, deltaUnits);
  return out;
}

function countOuters(paths: ClipperLib.Path[]): number {
  return paths.filter((p) => ClipperLib.Clipper.Orientation(p)).length;
}

/**
 * Texto → SVG (um único contorno conectado + furos das letras) para `config.svgPathData`.
 * As letras são unidas e engrossadas por uma "ponte" (mm, relativa à fonte de 100 un) até
 * virarem uma só peça — o pipeline do kit usa apenas o maior contorno externo.
 * `bridge` = ponte mínima (0–1, fração do tamanho da fonte); cresce sozinha se sobrarem letras soltas.
 */
export function textToConnectedSvg(font: TextFontLike, text: string, bridge = 0.04): string | null {
  const FONT_SIZE = 100;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const contours = flattenContours(textCommands(font, trimmed, FONT_SIZE));
  if (contours.length === 0) return null;

  let shape = union(contours);
  let b = Math.max(0, bridge) * FONT_SIZE;
  const cap = MAX_BRIDGE_RATIO * FONT_SIZE;
  for (;;) {
    if (b > 0) shape = dilate(union(contours), b * SCALE);
    if (countOuters(shape) <= 1 || b >= cap) break;
    b = Math.min(cap, Math.max(b * 1.3, 1));
  }
  if (shape.length === 0) return null;

  const d = shape
    .map((p) => `M ${p.map((pt) => `${pt.X / SCALE} ${pt.Y / SCALE}`).join(' L ')} Z`)
    .join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="#000000" fill-rule="evenodd"/></svg>`;
}
