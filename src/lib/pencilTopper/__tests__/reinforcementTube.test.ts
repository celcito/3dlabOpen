import { describe, it, expect } from 'vitest';
import { buildReinforcementTube, tubeSpanPx } from '../reinforcementTube';
import { countBoundaryEdges, signedVolume } from '../../fastener/threads';

describe('tubo de reforço (ponteira)', () => {
  const tube = buildReinforcementTube({
    startX: -20,
    endX: 30,
    centerY: 2,
    centerZ: 6.25,
    outerRadius: 5.25,
    bedZ: -0.375,
  });
  tube.computeBoundingBox();
  const box = tube.boundingBox!;

  it('corre na horizontal (eixo X) em todo o comprimento', () => {
    expect(box.min.x).toBeCloseTo(-20, 4);
    expect(box.max.x).toBeCloseTo(30, 4);
    expect(box.max.y - box.min.y).toBeCloseTo(10.5, 1);
  });

  it('assenta na mesa', () => {
    expect(box.min.z).toBeCloseTo(-0.375, 4);
  });

  it('é uma malha fechada com volume positivo', () => {
    expect(countBoundaryEdges(tube)).toBe(0);
    expect(signedVolume(tube)).toBeGreaterThan(0);
  });
});

describe('pontas do tubo', () => {
  it('ignoram uma cauda fina que sai da primeira letra', () => {
    const width = 40;
    const data = new Uint8ClampedArray(width * 10 * 4);
    const fill = (x0: number, x1: number, y: number) => {
      for (let x = x0; x < x1; x++) data[(y * width + x) * 4 + 3] = 255;
    };
    for (let y = 0; y < 10; y++) fill(10, 30, y);
    fill(2, 10, 1);

    expect(tubeSpanPx(data, width, 0, 9, 2)).toEqual({ start: 12, end: 28 });
  });

  it('devolve null sem nada na faixa', () => {
    expect(tubeSpanPx(new Uint8ClampedArray(400), 10, 0, 9, 1)).toBeNull();
  });
});
