import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countBoundaryEdges, isWatertight } from '../../fastener/threads';
import { DEFAULT_THERMOFORM_CONFIG } from '../presets';
import { generateThermoformKit } from '../geometry';
import { bboxOfRings, outlineFromSvgMarkup } from '../outlines';
import { outlineToSvgMarkup } from '../outlineSvg';
import { textToConnectedSvg, type TextFontLike } from '../textOutline';

async function loadRoboto(): Promise<TextFontLike> {
  const ot = await import('opentype.js');
  const buf = readFileSync('public/roboto.ttf');
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return (ot.default ?? ot).parse(ab) as unknown as TextFontLike;
}

describe('thermoform/textOutline', () => {
  it('texto vazio não gera forma', async () => {
    const font = await loadRoboto();
    expect(textToConnectedSvg(font, '   ')).toBeNull();
  });

  it('letras soltas viram um único contorno externo dimensionado em sizeMm', async () => {
    const font = await loadRoboto();
    const svg = textToConnectedSvg(font, 'AMOR');
    expect(svg).not.toBeNull();
    const outline = outlineFromSvgMarkup(svg!, 100);
    expect(outline).not.toBeNull();
    const box = bboxOfRings([outline!.outer]);
    // Se sobrasse só uma letra, a largura seria ~1/4 da altura×4; texto inteiro tem largura ≈ sizeMm.
    expect(Math.max(box.maxX - box.minX, box.maxY - box.minY)).toBeCloseTo(100, 0);
    expect(box.maxX - box.minX).toBeGreaterThan(box.maxY - box.minY);
  });

  it('kit gerado a partir de texto tem cascas fechadas', async () => {
    const font = await loadRoboto();
    const svg = textToConnectedSvg(font, 'Oi')!;
    const kit = generateThermoformKit({ ...DEFAULT_THERMOFORM_CONFIG, svgPathData: svg, sizeMm: 80 });
    expect(kit).not.toBeNull();
    for (const part of kit!.parts) {
      for (const g of part.geoms) {
        expect(countBoundaryEdges(g), part.id).toBe(0);
        expect(isWatertight(g), part.id).toBe(true);
      }
    }
  }, 120_000);
});

describe('thermoform/outlineSvg', () => {
  it('exporta SVG em mm que reimporta com o mesmo tamanho', () => {
    const outline = outlineFromSvgMarkup(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0 L100 0 L100 50 L0 50 Z"/></svg>',
      60
    )!;
    const svg = outlineToSvgMarkup(outline);
    expect(svg).toContain('width="60mm"');
    expect(svg).toContain('height="30mm"');
    const again = outlineFromSvgMarkup(svg.replace('fill="none"', 'fill="#000"'), 60)!;
    const box = bboxOfRings([again.outer]);
    expect(box.maxX - box.minX).toBeCloseTo(60, 1);
  });
});
