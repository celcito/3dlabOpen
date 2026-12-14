import { describe, expect, it } from 'vitest';
import {
  blockPaddingMm,
  jointXMm,
  layoutBlocks,
  reliefDepthMm,
  totalLengthMm,
} from '../layout';

describe('layouts do chaveiro flexi', () => {
  it('dá margem ao bloco em volta da letra', () => {
    expect(blockPaddingMm(1)).toBeCloseTo(2.5);
    expect(blockPaddingMm(5)).toBeCloseTo(4);
  });

  it('dá ao relevo uma altura razoável', () => {
    expect(reliefDepthMm(2)).toBeCloseTo(0.7);
    expect(reliefDepthMm(4)).toBeCloseTo(1.4);
    expect(reliefDepthMm(6)).toBeCloseTo(1.4);
  });

  it('espaça os blocos pela largura e pela folga', () => {
    const xs = layoutBlocks([10, 6, 8], 0.5);
    expect(xs).toEqual([0, 10.5, 17]);
  });

  it('põe a dobradiça a meio da folga entre os blocos', () => {
    expect(jointXMm(4, 10, 0.5)).toBeCloseTo(14.25);
  });

  it('mede o nome todo, incluindo as folgas', () => {
    expect(totalLengthMm([10, 6], 0.5)).toBeCloseTo(16.5);
    expect(totalLengthMm([], 0.5)).toBe(0);
  });
});
