import { describe, expect, it } from 'vitest';
import {
  blockPaddingMm,
  jointXMm,
  layoutBlocks,
  reliefLayerStepMm,
  totalLengthMm,
} from '../layout';

describe('layouts do chaveiro flexi', () => {
  it('dá margem ao bloco em volta da letra', () => {
    expect(blockPaddingMm(1)).toBeCloseTo(2.5);
    expect(blockPaddingMm(4)).toBeCloseTo(3.2);
    expect(blockPaddingMm(5)).toBeCloseTo(4);
  });

  it('não deixa o contorno extra passar da margem do bloco', () => {
    expect(reliefLayerStepMm(1, 0.6, 3)).toBe(0);
    expect(reliefLayerStepMm(2, 0.6, 3)).toBeCloseTo(0.6);
    expect(reliefLayerStepMm(3, 1.5, 3)).toBeCloseTo(1.2);
  });

  it('desconta o contorno da espessura da fonte no degrau das camadas', () => {
    expect(reliefLayerStepMm(3, 1.5, 3, 0.36)).toBeCloseTo(1.02);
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
