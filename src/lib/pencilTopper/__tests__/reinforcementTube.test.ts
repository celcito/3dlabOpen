import { describe, it, expect } from 'vitest';
import { buildReinforcementTube } from '../reinforcementTube';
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
