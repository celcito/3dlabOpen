import { describe, expect, it } from 'vitest';
import {
  barHeightMm,
  jointXMm,
  layoutLinks,
  linkTabMm,
  totalLengthMm,
} from '../layout';

describe('layouts do chaveiro flexi', () => {
  it('dá à barra altura suficiente para o pino', () => {
    expect(barHeightMm(3.2)).toBeCloseTo(5.2);
    expect(barHeightMm(1)).toBe(5);
    expect(barHeightMm(5)).toBe(7);
  });

  it('dá a cada ponta da barra a largura do pino mais margem', () => {
    expect(linkTabMm(3)).toBeCloseTo(4.4);
  });

  it('espaça as letras pela largura, pelas pontas e pela folga', () => {
    const xs = layoutLinks([10, 6, 8], 4, 0.5);
    expect(xs).toEqual([4, 10 + 8 + 0.5 + 4, 10 + 8 + 0.5 + 6 + 8 + 0.5 + 4]);
  });

  it('põe a dobradiça a meio da folga entre as letras', () => {
    expect(jointXMm(4, 10, 4, 0.5)).toBeCloseTo(18.25);
  });

  it('mede o nome todo, incluindo as pontas e as folgas', () => {
    expect(totalLengthMm([10, 6], 4, 0.5)).toBeCloseTo(32.5);
    expect(totalLengthMm([], 4, 0.5)).toBe(0);
  });
});
