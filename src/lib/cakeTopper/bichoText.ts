import * as THREE from "three";
import { ensureGoogleFont } from "../fonts/googleFonts";
import { buildThreeShapes, extractContoursFromImageData } from "../pencilTopper/contourExtractor";

const pxPerMm = 16;
const mmPerPixel = 1 / pxPerMm;
/** Distância entre linhas (múltiplo da altura da fonte) — a placa é baixa, então a linha fica justa. */
const LINE_GAP = 1.0;

/** Fontes de peso único/script: o negrito sintético fecharia os traços finos. */
const SINGLE_WEIGHT_FONTS = [
  "Pacifico",
  "Lobster",
  "Dancing Script",
  "Chewy",
  "Bangers",
  "SEGA LOGO FONT",
];

export interface BichoNameGeometry {
  geometry: THREE.BufferGeometry;
  width: number;
  height: number;
}

export interface BichoNameOptions {
  /** Família CSS (Google Fonts) ou nome da fonte .ttf enviada. */
  fontFamily: string;
  /** Fonte enviada pelo usuário: já registrada em `document.fonts` pelo FontPicker. */
  customFont?: boolean;
  /** Altura da fonte em mm (mesma ideia do "Tamanho da Letra" do chaveiro). */
  heightMm: number;
  /** Espaço extra entre letras (mm). */
  letterSpacingMm: number;
  /** Espessura do relevo (mm) — geometria em z ∈ [0, thickness]. */
  thicknessMm: number;
}

/**
 * Nome do bicho com a fonte do seletor do chaveiro (Google Fonts ou .ttf
 * enviado): rasteriza o texto, extrai os contornos e extruda — o mesmo caminho
 * do nome do chaveiro. Geometria em mm, centrada em XY, z ∈ [0, thickness].
 * `\n` separa linhas (o nome comprido é dividido em duas).
 */
export async function buildBichoNameGeometry(
  text: string,
  opts: BichoNameOptions
): Promise<BichoNameGeometry | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (typeof document === "undefined") return null;

  const fontPx = Math.max(6, opts.heightMm) * pxPerMm;
  try {
    if (!opts.customFont) await ensureGoogleFont(opts.fontFamily);
    if (document.fonts) {
      await document.fonts.load(`${fontPx}px "${opts.fontFamily}"`);
      await document.fonts.load(`bold ${fontPx}px "${opts.fontFamily}"`);
    }
  } catch {
    // Segue com a fonte de fallback do navegador.
  }

  const weight = SINGLE_WEIGHT_FONTS.includes(opts.fontFamily) ? "normal" : "bold";
  const fontStyle = `${weight} ${fontPx}px "${opts.fontFamily}", sans-serif`;

  const measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return null;
  measureCtx.font = fontStyle;

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return null;

  const spacingPx = Math.max(0, opts.letterSpacingMm) * pxPerMm;
  // Cada linha é medida e desenhada com o mesmo espaçamento entre letras.
  const lineLayouts = lines.map((line) => {
    const offsets: number[] = [];
    let width = 0;
    for (let i = 0; i < line.length; i++) {
      offsets.push(width);
      width += measureCtx.measureText(line[i]).width + spacingPx;
    }
    return { line, offsets, width: Math.max(0, width - spacingPx) };
  });
  const textWidthPx = Math.max(...lineLayouts.map((layout) => layout.width));
  if (!(textWidthPx > 0)) return null;

  const paddingPx = Math.ceil(fontPx * 0.6);
  const lineGapPx = fontPx * LINE_GAP;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(textWidthPx + paddingPx * 2);
  canvas.height = Math.ceil(fontPx * 1.8 + lineGapPx * (lines.length - 1) + paddingPx * 2);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.font = fontStyle;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#000000";
  const baselineY = paddingPx + fontPx * 1.25;
  lineLayouts.forEach((layout, index) => {
    const startX = paddingPx + (textWidthPx - layout.width) / 2;
    for (let i = 0; i < layout.line.length; i++) {
      ctx.fillText(layout.line[i], startX + layout.offsets[i], baselineY + index * lineGapPx);
    }
  });

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const contours = extractContoursFromImageData(
    imageData,
    mmPerPixel,
    canvas.width / 2,
    canvas.height / 2,
    0.1
  );
  const shapes = buildThreeShapes(contours.outer, contours.holes);
  if (shapes.length === 0) return null;

  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(0.2, opts.thicknessMm),
    bevelEnabled: false,
    curveSegments: 8,
  });
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty()) return null;

  const width = box.max.x - box.min.x;
  const height = box.max.y - box.min.y;
  geometry.translate(
    -(box.min.x + box.max.x) / 2,
    -(box.min.y + box.max.y) / 2,
    -box.min.z
  );

  return { geometry, width, height };
}
