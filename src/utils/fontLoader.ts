import { parse, type Font } from 'opentype.js';
import { ensureGoogleFont } from '../lib/fonts/googleFonts';
import { LOCAL_FONT_FILES } from '../lib/fonts/localFonts';
import { extractContoursFromImageData } from '../lib/pencilTopper/contourExtractor';

export interface FontOption {
  id: string;
  name: string;
  url: string;
}

export const BUILTIN_FONTS: FontOption[] = [
  { id: 'Anton', name: 'Anton (Recomendado)', url: '/fonts/Anton.ttf' },
  { id: 'BebasNeue', name: 'Bebas Neue (Condensado)', url: '/fonts/BebasNeue.ttf' },
  { id: 'Oswald', name: 'Oswald (Moderno)', url: '/fonts/Oswald.ttf' },
  { id: 'Poppins', name: 'Poppins (Geométrico / Redondo)', url: '/fonts/Poppins.ttf' },
];

export interface TextPathLike {
  commands: Array<
    | { type: 'M'; x: number; y: number }
    | { type: 'L'; x: number; y: number }
    | { type: 'Q'; x: number; y: number; x1: number; y1: number }
    | { type: 'C'; x: number; y: number; x1: number; y1: number; x2: number; y2: number }
  >;
  getBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
}

/** Interface mínima de fonte usada pela geometria das réguas. */
export interface DraftingTextFont {
  getPath(text: string, x: number, y: number, fontSize: number): TextPathLike;
}

// In-memory cache for parsed opentype fonts
const fontCache = new Map<string, Font>();

function findBuiltinFont(fontId: string): FontOption | undefined {
  return BUILTIN_FONTS.find(f => f.id === fontId || f.name.startsWith(fontId));
}

/**
 * Load and parse a font by ID or URL.
 */
export async function loadFont(fontId: string, customBuffer?: ArrayBuffer | null): Promise<Font> {
  if (customBuffer) {
    const customKey = `custom_${fontId}`;
    if (fontCache.has(customKey)) {
      return fontCache.get(customKey)!;
    }
    const font = parse(customBuffer);
    fontCache.set(customKey, font);
    return font;
  }

  if (fontCache.has(fontId)) {
    return fontCache.get(fontId)!;
  }

  const localUrl = LOCAL_FONT_FILES[fontId];
  const option = localUrl
    ? { id: fontId, name: fontId, url: localUrl }
    : findBuiltinFont(fontId) || BUILTIN_FONTS[0];
  const response = await fetch(option.url);
  if (!response.ok) {
    throw new Error(`Falha ao carregar fonte ${option.name}`);
  }
  const buffer = await response.arrayBuffer();
  const font = parse(buffer);
  fontCache.set(fontId, font);
  return font;
}

/**
 * Read uploaded font file (TTF / OTF) into an ArrayBuffer.
 */
export async function parseUploadedFontFile(file: File): Promise<{ name: string; buffer: ArrayBuffer; font: Font }> {
  const buffer = await file.arrayBuffer();
  const font = parse(buffer);
  const name = font.names.fontFamily?.en || file.name.replace(/\.[^/.]+$/, '');
  return { name, buffer, font };
}

// ---------------------------------------------------------------------------
// Fonte por contornos (catálogo do chaveiro e fontes carregadas sem binário):
// desenha o texto num canvas e extrai os contornos com o mesmo extrator usado
// no chaveiro. Assim qualquer fonte carregada em `document.fonts` funciona.
// ---------------------------------------------------------------------------

const RASTER_PX = 200;
const rasterCache = new Map<string, { points: [number, number][][] }>();

function signedArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return a * 0.5;
}

function rasterizeText(family: string, text: string): { points: [number, number][][] } | null {
  const key = `${family}|${text}`;
  const cached = rasterCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const fontStyle = `normal ${RASTER_PX}px "${family}", sans-serif`;
  ctx.font = fontStyle;
  const textWidthPx = Math.max(1, ctx.measureText(text).width);
  const paddingPx = Math.ceil(RASTER_PX * 0.5);
  const canvasWidth = Math.ceil(textWidthPx + paddingPx * 2);
  const canvasHeight = Math.ceil(RASTER_PX * 1.5 + paddingPx * 2);

  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const drawCtx = canvas.getContext('2d', { willReadFrequently: true });
  if (!drawCtx) return null;
  drawCtx.font = fontStyle;
  drawCtx.textBaseline = 'alphabetic';
  drawCtx.textAlign = 'left';
  drawCtx.fillStyle = '#000';
  drawCtx.fillText(text, paddingPx, paddingPx + RASTER_PX);

  const imageData = drawCtx.getImageData(0, 0, canvasWidth, canvasHeight);
  const contours = extractContoursFromImageData(
    imageData,
    1 / RASTER_PX,
    canvasWidth / 2,
    canvasHeight / 2,
    0.003,
    { chaikin: true, chaikinIterations: 1, resimplifyMm: 0.002, minAreaMm2: 0.00005 }
  );
  if (contours.outer.length === 0) return null;

  // O extrator devolve Y para cima; o getPath do opentype usa Y para baixo.
  // Outer com área positiva e buracos com área negativa (regra nonzero).
  const out: { points: [number, number][][] } = { points: [] };
  for (const poly of contours.outer) {
    if (poly.length < 3) continue;
    let pts: [number, number][] = poly.map(p => [p.x, -p.y]);
    if (signedArea(pts) < 0) pts = pts.reverse();
    out.points.push(pts);
  }
  for (const poly of contours.holes) {
    if (poly.length < 3) continue;
    let pts: [number, number][] = poly.map(p => [p.x, -p.y]);
    if (signedArea(pts) > 0) pts = pts.reverse();
    out.points.push(pts);
  }
  if (out.points.length === 0) return null;

  rasterCache.set(key, out);
  return out;
}

function createRasterFont(family: string): DraftingTextFont {
  return {
    getPath(text: string, x: number, y: number, fontSize: number): TextPathLike {
      const trimmed = text.trim();
      const commands: TextPathLike['commands'] = [];
      const data = trimmed ? rasterizeText(family, trimmed) : null;
      const bbox = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
      if (data) {
        for (const poly of data.points) {
          poly.forEach(([px, py], idx) => {
            const cx = x + px * fontSize;
            const cy = y + py * fontSize;
            if (cx < bbox.x1) bbox.x1 = cx;
            if (cy < bbox.y1) bbox.y1 = cy;
            if (cx > bbox.x2) bbox.x2 = cx;
            if (cy > bbox.y2) bbox.y2 = cy;
            commands.push({ type: idx === 0 ? 'M' : 'L', x: cx, y: cy });
          });
        }
      }
      if (!isFinite(bbox.x1)) {
        return { commands, getBoundingBox: () => ({ x1: x, y1: y, x2: x, y2: y }) };
      }
      return { commands, getBoundingBox: () => bbox };
    },
  };
}

/**
 * Carrega a fonte para a geometria 3D das réguas.
 * - Fontes enviadas por upload: parse direto do binário (contornos exatos).
 * - Fontes locais/builtin: TTF/OTF de `public/fonts`.
 * - Restantes fontes do catálogo (Google Fonts e sistema): contorno por canvas.
 */
export async function loadDraftingFont(
  fontId: string,
  customBuffer?: ArrayBuffer | null,
  customFontName?: string
): Promise<DraftingTextFont | null> {
  if (customBuffer) {
    try {
      const font = await loadFont(customFontName || fontId, customBuffer);
      return font as unknown as DraftingTextFont;
    } catch (err) {
      console.warn('Falha ao ler TTF da fonte carregada, a usar contornos do canvas:', err);
    }
  }

  if (!customFontName) {
    const hasBinary = !!LOCAL_FONT_FILES[fontId] || !!findBuiltinFont(fontId);
    if (hasBinary) {
      try {
        const font = await loadFont(fontId);
        return font as unknown as DraftingTextFont;
      } catch (err) {
        console.warn('Falha ao carregar TTF local, a usar contornos do canvas:', err);
      }
    }
    try {
      await ensureGoogleFont(fontId);
    } catch {
      // segue para o canvas (pode ser fonte do sistema)
    }
  }

  if (typeof document === 'undefined' || !document.fonts) return null;
  const family = customFontName || fontId;
  try {
    await ensureGoogleFont(family);
  } catch {
    // fonte de sistema ou já carregada
  }
  try {
    await document.fonts.load(`normal ${RASTER_PX}px "${family}"`);
  } catch {
    // segue com o que existir
  }
  return createRasterFont(family);
}
