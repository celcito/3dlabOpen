import { ensureGoogleFont } from '../fonts/googleFonts';
import { extractContoursFromImageData } from '../pencilTopper/contourExtractor';

const FONT_SIZE_PX = 160;
const LINE_HEIGHT = 1.15;
/** Teto da ponte entre letras, como fração do tamanho da fonte. */
const MAX_BRIDGE_RATIO = 0.3;

/** Máscara (alfa) → SVG com todos os contornos; `outerCount` = peças desconexas. */
export function imageDataToSvg(img: ImageData): { svg: string; outerCount: number } | null {
  const { outer, holes } = extractContoursFromImageData(img, 1, 0, 0, 0.6, {
    minContourLength: 8,
    minAreaMm2: 20,
    resimplifyMm: 0.3,
  });
  if (outer.length === 0) return null;
  // O extrator devolve y para cima; SVG é y para baixo.
  const d = [...outer, ...holes]
    .map((ring) => `M ${ring.map((p) => `${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join(' L ')} Z`)
    .join(' ');
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="#000000" fill-rule="evenodd"/></svg>`,
    outerCount: outer.length,
  };
}

/**
 * Texto (qualquer fonte da biblioteca do app: Google Fonts, locais ou enviada) → SVG para
 * `config.svgPathData`. O texto é rasterizado como no chaveiro; as letras ganham uma "ponte"
 * (traço ao redor, em fração do tamanho da fonte) que cresce sozinha até virar uma peça só,
 * porque o kit usa apenas o maior contorno externo. Aceita várias linhas.
 */
export async function textToRasterSvg(text: string, fontFamily: string, bridge = 0.04): Promise<string | null> {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0 || typeof document === 'undefined') return null;

  await ensureGoogleFont(fontFamily);
  const fontCss = `${FONT_SIZE_PX}px "${fontFamily}", sans-serif`;
  try {
    await document.fonts?.load(fontCss);
  } catch {
    // segue com a fonte de fallback
  }

  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = fontCss;
  const textW = Math.max(...lines.map((l) => measure.measureText(l).width));
  const lineH = FONT_SIZE_PX * LINE_HEIGHT;
  const textH = lineH * lines.length;

  const cap = MAX_BRIDGE_RATIO * FONT_SIZE_PX;
  let b = Math.max(0, bridge) * FONT_SIZE_PX;
  for (;;) {
    const pad = Math.ceil(b) + 16;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(textW) + pad * 2;
    canvas.height = Math.ceil(textH) + pad * 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.font = fontCss;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    ctx.lineJoin = 'round';
    ctx.lineWidth = b * 2;
    lines.forEach((line, i) => {
      const x = canvas.width / 2;
      const y = pad + i * lineH + FONT_SIZE_PX * 0.85;
      if (b > 0) ctx.strokeText(line, x, y);
      ctx.fillText(line, x, y);
    });

    const res = imageDataToSvg(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (!res) return null;
    if (res.outerCount <= 1 || b >= cap) return res.svg;
    b = Math.min(cap, Math.max(b * 1.3, 4));
  }
}
