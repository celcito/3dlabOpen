import * as THREE from 'three';
import type { GridLayout } from './fill';
import type { ThermoformOutline } from './outlines';

/** Passo de amostragem ao longo da barra para achar onde ela entra/sai da região (mm). */
const RUN_STEP = 0.15;
/** Espaçamento entre seções da barra (mm): define a suavidade do topo curvo. */
const STATION_STEP = 0.5;

type Ring = number[][];

function insideRings(rings: Ring[], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Distância (mm) de um ponto à borda do contorno (externa + furos). */
export function distanceToOutline(outline: ThermoformOutline): (x: number, y: number) => number {
  const rings: Ring[] = [outline.outer, ...outline.holes];
  return (x, y) => {
    let best = Infinity;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[j];
        const [bx, by] = ring[i];
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
        const d2 = (x - (ax + t * dx)) ** 2 + (y - (ay + t * dy)) ** 2;
        if (d2 < best) best = d2;
      }
    }
    return Math.sqrt(best);
  };
}

/** Barra de largura `bar` com fundo em z=0 e topo z=topAt(x,y), de `a` a `b` ao longo do eixo. */
function buildBar(
  axis: 'x' | 'y',
  pos: number,
  a: number,
  b: number,
  bar: number,
  topAt: (x: number, y: number) => number
): THREE.BufferGeometry {
  const n = Math.max(1, Math.ceil((b - a) / STATION_STEP));
  const half = bar / 2;
  const positions: number[] = [];
  const point = (t: number, side: number): [number, number] => (axis === 'x' ? [pos + side, t] : [t, pos + side]);
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n;
    const [lx, ly] = point(t, -half);
    const [rx, ry] = point(t, half);
    positions.push(lx, ly, 0, rx, ry, 0, lx, ly, topAt(lx, ly), rx, ry, topAt(rx, ry));
  }
  const BL = 0, BR = 1, TL = 2, TR = 3;
  const v = (i: number, k: number) => i * 4 + k;
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    idx.push(
      v(i, TL), v(i, TR), v(i + 1, TR), v(i, TL), v(i + 1, TR), v(i + 1, TL),
      v(i, BL), v(i + 1, BL), v(i + 1, BR), v(i, BL), v(i + 1, BR), v(i, BR),
      v(i, BL), v(i, TL), v(i + 1, TL), v(i, BL), v(i + 1, TL), v(i + 1, BL),
      v(i, BR), v(i + 1, BR), v(i + 1, TR), v(i, BR), v(i + 1, TR), v(i, TR)
    );
  }
  idx.push(v(0, BL), v(0, BR), v(0, TR), v(0, BL), v(0, TR), v(0, TL));
  idx.push(v(n, BL), v(n, TR), v(n, BR), v(n, BL), v(n, TL), v(n, TR));

  // Orientação: eixo y inverte a mão do referencial; corrige pelo volume com sinal.
  let vol = 0;
  for (let k = 0; k < idx.length; k += 3) {
    const [p, q, r] = [idx[k] * 3, idx[k + 1] * 3, idx[k + 2] * 3];
    vol +=
      (positions[p] * (positions[q + 1] * positions[r + 2] - positions[q + 2] * positions[r + 1]) -
        positions[p + 1] * (positions[q] * positions[r + 2] - positions[q + 2] * positions[r]) +
        positions[p + 2] * (positions[q] * positions[r + 1] - positions[q + 1] * positions[r])) / 6;
  }
  if (vol < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Barras da grade com o topo seguindo `topAt` (perfil do domo): uma "caixa de ovos" vazada.
 * Cada trecho contínuo de cada linha dentro da região vira uma casca; as pontas entram
 * `BAR_EMBED` na moldura (a região `reach` já vem expandida) e o fatiador une as cascas.
 */
export function buildDomedBars(layout: GridLayout, topAt: (x: number, y: number) => number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const minLen = layout.bar * 1.5;
  for (const line of layout.lines) {
    const steps = Math.floor((line.to - line.from) / RUN_STEP);
    let runStart: number | null = null;
    let last = 0;
    const flush = () => {
      if (runStart !== null && last - runStart >= minLen) {
        out.push(buildBar(line.axis, line.pos, runStart, last, layout.bar, topAt));
      }
      runStart = null;
    };
    for (let i = 0; i <= steps; i++) {
      const t = line.from + i * RUN_STEP;
      const [x, y] = line.axis === 'x' ? [line.pos, t] : [t, line.pos];
      if (insideRings(layout.reach, x, y)) {
        if (runStart === null) runStart = t;
        last = t;
      } else flush();
    }
    flush();
  }
  return out;
}
