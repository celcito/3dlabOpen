import * as THREE from "three";
import { ensureGoogleFont } from "../fonts/googleFonts";
import { buildThreeShapes, extractContoursFromImageData } from "../pencilTopper/contourExtractor";

const pxPerMm = 16;
const mmPerPixel = 1 / pxPerMm;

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

  const spacingPx = Math.max(0, opts.letterSpacingMm) * pxPerMm;
  const offsets: number[] = [];
  let textWidthPx = 0;
  for (let i = 0; i < trimmed.length; i++) {
    offsets.push(textWidthPx);
    textWidthPx += measureCtx.measureText(trimmed[i]).width + spacingPx;
  }
  textWidthPx -= spacingPx;
  if (textWidthPx <= 0) return null;

  const paddingPx = Math.ceil(fontPx * 0.6);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(textWidthPx + paddingPx * 2);
  canvas.height = Math.ceil(fontPx * 1.8 + paddingPx * 2);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.font = fontStyle;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#000000";
  const baselineY = paddingPx + fontPx * 1.25;
  for (let i = 0; i < trimmed.length; i++) {
    ctx.fillText(trimmed[i], paddingPx + offsets[i], baselineY);
  }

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
