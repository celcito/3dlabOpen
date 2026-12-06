import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { countBoundaryEdges, isWatertight } from '../../fastener/threads';
import { plateOutlines } from '../fill';
import { buildMold, buildSheet } from '../geometry';
import { polygonArea, resolveOutline, type ThermoformOutline } from '../outlines';
import { DEFAULT_THERMOFORM_CONFIG } from '../presets';
import type { ThermoformConfig } from '../../../types/thermoform';

const square: ThermoformOutline = {
  outer: [[0, 0], [60, 0], [60, 60], [0, 60]],
  holes: [],
};

function cfg(o: Partial<ThermoformConfig> = {}): ThermoformConfig {
  return { ...DEFAULT_THERMOFORM_CONFIG, ...o };
}

const allPoints = (os: ThermoformOutline[]) => os.flatMap((o) => [...o.outer, ...o.holes.flat()]);

describe('thermoform/fill — plateOutlines', () => {
  it('sólido devolve o mesmo contorno', () => {
    const out = plateOutlines(square, 'solid', 6, 1.6, 2);
    expect(out).toHaveLength(1);
    expect(out[0]).toBe(square);
  });

  it('grade: moldura com janela interna + várias barras, tudo dentro do contorno', () => {
    const out = plateOutlines(square, 'grid', 6, 1.6, 2);
    const frame = out.find((o) => o.holes.length === 1)!;
    expect(frame).toBeDefined();
    const xs = frame.holes[0].map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(2, 1);
    expect(Math.max(...xs)).toBeCloseTo(58, 1);
    expect(out.length).toBeGreaterThan(15); // moldura + barras
    for (const [x, y] of allPoints(out)) {
      expect(x).toBeGreaterThanOrEqual(-0.01);
      expect(x).toBeLessThanOrEqual(60.01);
      expect(y).toBeGreaterThanOrEqual(-0.01);
      expect(y).toBeLessThanOrEqual(60.01);
    }
  });

  it('grade com passo maior gera menos barras', () => {
    expect(plateOutlines(square, 'grid', 12, 1.6, 2).length).toBeLessThan(plateOutlines(square, 'grid', 6, 1.6, 2).length);
  });

  it('furos: uma casca com muitos furos redondos dentro da margem', () => {
    const out = plateOutlines(square, 'holes', 6, 1.6, 2);
    expect(out).toHaveLength(1);
    expect(out[0].holes.length).toBeGreaterThan(20);
    for (const [x, y] of out[0].holes.flat()) {
      expect(x).toBeGreaterThanOrEqual(2 - 0.01);
      expect(x).toBeLessThanOrEqual(58 + 0.01);
      expect(y).toBeGreaterThanOrEqual(2 - 0.01);
      expect(y).toBeLessThanOrEqual(58 + 0.01);
    }
    const voided = out[0].holes.reduce((a, h) => a + Math.abs(polygonArea(h)), 0);
    expect(voided).toBeGreaterThan(0.2 * 3600);
    expect(voided).toBeLessThan(0.8 * 3600);
  });

  it('respeita furos já existentes (barras param a ~margem deles)', () => {
    const withHole: ThermoformOutline = { ...square, holes: [[[25, 25], [35, 25], [35, 35], [25, 35]]] };
    const out = plateOutlines(withHole, 'grid', 6, 1.6, 2);
    const bars = out.filter((o) => o.holes.length === 0);
    expect(bars.length).toBeGreaterThan(10);
    for (const [x, y] of bars.flatMap((b) => b.outer)) {
      const dx = Math.max(25 - x, 0, x - 35);
      const dy = Math.max(25 - y, 0, y - 35);
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(1.5);
    }
  });
});

describe('thermoform/fill — geometria do kit', () => {
  it.each(['grid', 'holes'] as const)('molde e folha em %s: todas as cascas fechadas', (fill) => {
    const config = cfg({ moldFill: fill, folhaFill: fill });
    const outline = resolveOutline(config)!;
    for (const g of [...buildMold(outline, config), ...buildSheet(outline, config)]) {
      expect(countBoundaryEdges(g)).toBe(0);
      expect(isWatertight(g)).toBe(true);
    }
  }, 60_000);

  it('grade gera mais cascas que sólido, e sólido mantém laje + domo', () => {
    const solid = cfg({ moldFill: 'solid', folhaFill: 'solid' });
    const grid = cfg({ moldFill: 'grid', folhaFill: 'grid' });
    const o = resolveOutline(solid)!;
    expect(buildMold(o, solid)).toHaveLength(2);
    expect(buildMold(o, grid).length).toBeGreaterThan(2);
    expect(buildSheet(o, solid)).toHaveLength(2);
    expect(buildSheet(o, grid).length).toBeGreaterThan(2);
  }, 60_000);
});

const SQUARE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0 L100 0 L100 100 L0 100 Z"/></svg>';

function volume(g: THREE.BufferGeometry): number {
  const pos = g.getAttribute('position');
  const idx = g.index; // ExtrudeGeometry vem sem índice
  const count = idx ? idx.count : pos.count;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i);
  let sum = 0;
  for (let i = 0; i < count; i += 3) sum += v(i).dot(new THREE.Vector3().crossVectors(v(i + 1), v(i + 2))) / 6;
  return Math.abs(sum);
}

/** Algum triângulo cobre (x,y) visto de cima? */
function covered(geoms: THREE.BufferGeometry[], x: number, y: number): boolean {
  for (const g of geoms) {
    const pos = g.getAttribute('position');
    const idx = g.index;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const n = idx ? idx.getX(i + k) : i + k;
        return [pos.getX(n), pos.getY(n)];
      });
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-9) continue;
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
      const l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
      if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) return true;
    }
  }
  return false;
}

describe('thermoform/domeLattice — molde vazado', () => {
  const base = cfg({ svgPathData: SQUARE_SVG, sizeMm: 60, gridPitch: 6, gridBar: 1.6, domeHeight: 10, baseThickness: 4 });
  const grid = { ...base, moldFill: 'grid' as const };
  const solid = { ...base, moldFill: 'solid' as const };
  const outline = resolveOutline(grid)!;
  const gridMold = buildMold(outline, grid);
  const solidMold = buildMold(outline, solid);

  it('vê-se o chão entre as barras (centro de uma célula não é coberto)', () => {
    const xs = outline.outer.map((p) => p[0]);
    const ys = outline.outer.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    expect(covered(solidMold, cx, cy)).toBe(true);
    expect(covered(gridMold, cx, cy)).toBe(false);
    expect(covered(gridMold, cx + 3, cy)).toBe(true); // sobre uma barra (entre células)
  }, 60_000);

  it('barras sobem seguindo o domo: topo chega a base+domo e a borda fica na altura da laje', () => {
    const box = new THREE.Box3();
    for (const g of gridMold) box.expandByObject(new THREE.Mesh(g));
    expect(box.max.z).toBeCloseTo(grid.baseThickness + grid.domeHeight, 0);
    expect(box.min.z).toBeCloseTo(0, 3);
  });

  it('usa bem menos material que o molde maciço e todas as cascas são fechadas', () => {
    const total = (gs: THREE.BufferGeometry[]) => gs.reduce((a, g) => a + volume(g), 0);
    expect(total(gridMold)).toBeLessThan(0.6 * total(solidMold));
    for (const g of gridMold) {
      expect(countBoundaryEdges(g)).toBe(0);
      expect(isWatertight(g)).toBe(true);
    }
  }, 60_000);
});
