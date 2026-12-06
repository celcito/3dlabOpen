import { describe, expect, it } from 'vitest';
import { countBoundaryEdges, isWatertight } from '../../fastener/threads';
import { generateThermoformKit } from '../geometry';
import { bboxOfRings, outlineFromSvgMarkup } from '../outlines';
import { DEFAULT_THERMOFORM_CONFIG } from '../presets';
import { imageDataToSvg } from '../textRaster';

/** ImageData sintético (jsdom não traz canvas): retângulos opacos num fundo transparente. */
function bitmap(w: number, h: number, rects: [number, number, number, number][], holes: [number, number, number, number][] = []) {
  const data = new Uint8ClampedArray(w * h * 4);
  const fill = (x0: number, y0: number, x1: number, y1: number, a: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * w + x) * 4 + 3] = a;
  };
  rects.forEach(([x0, y0, x1, y1]) => fill(x0, y0, x1, y1, 255));
  holes.forEach(([x0, y0, x1, y1]) => fill(x0, y0, x1, y1, 0));
  return { width: w, height: h, data } as unknown as ImageData;
}

describe('thermoform/textRaster — imageDataToSvg', () => {
  it('máscara vazia não gera forma', () => {
    expect(imageDataToSvg(bitmap(40, 40, []))).toBeNull();
  });

  it('conta peças desconexas', () => {
    const two = bitmap(120, 60, [[10, 10, 40, 50], [70, 10, 100, 50]]);
    expect(imageDataToSvg(two)!.outerCount).toBe(2);
    const one = bitmap(120, 60, [[10, 10, 100, 50]]);
    expect(imageDataToSvg(one)!.outerCount).toBe(1);
  });

  it('mantém o miolo vazado (furo) como contorno extra', () => {
    const ring = bitmap(80, 80, [[10, 10, 70, 70]], [[30, 30, 50, 50]]);
    const res = imageDataToSvg(ring)!;
    expect(res.outerCount).toBe(1);
    expect((res.svg.match(/M /g) ?? []).length).toBe(2);
  });

  it('não espelha: um T fica com a barra larga em cima depois do pipeline do kit', () => {
    const t = bitmap(100, 100, [[10, 10, 90, 30], [40, 30, 60, 90]]);
    const outline = outlineFromSvgMarkup(imageDataToSvg(t)!.svg, 80)!;
    const box = bboxOfRings([outline.outer]);
    const mid = (box.minY + box.maxY) / 2;
    const width = (pts: number[][]) => Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
    const top = outline.outer.filter((p) => p[1] > mid + 2);
    const bottom = outline.outer.filter((p) => p[1] < mid - 2);
    expect(width(top)).toBeGreaterThan(width(bottom) * 1.5);
  });

  it('kit gerado a partir do SVG do texto tem cascas fechadas', () => {
    const t = bitmap(160, 100, [[10, 10, 150, 40], [60, 40, 100, 90]]);
    const svg = imageDataToSvg(t)!.svg;
    const kit = generateThermoformKit({ ...DEFAULT_THERMOFORM_CONFIG, svgPathData: svg, sizeMm: 80 });
    expect(kit).not.toBeNull();
    for (const part of kit!.parts)
      for (const g of part.geoms) {
        expect(countBoundaryEdges(g), part.id).toBe(0);
        expect(isWatertight(g), part.id).toBe(true);
      }
  }, 120_000);
});
