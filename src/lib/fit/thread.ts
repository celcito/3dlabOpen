import * as THREE from "three";

export interface FitThreadOptions {
  /** Radius at the bottom of the groove (thread root), mm. */
  baseRadius: number;
  /** Thread height, radial, mm. */
  depth: number;
  /** Thread pitch, mm per turn. */
  pitch: number;
  /** Axial length of the threaded region, mm. */
  length: number;
  /** Radial segments around the part. */
  segments?: number;
  /** Axial rings per turn; more rings make the helix smoother. */
  stepsPerTurn?: number;
}

/**
 * Perfil do filete do encaixe: trapézio com cresta plana, mais grosso que a
 * aresta viva da rosca métrica. A crista plana imprime melhor e a rosca agarra
 * sem lascar. O filete ocupa meia volta por passo, como antes.
 */
export function fitThreadRadiusFactor(t: number): number {
  const tt = ((t % 1) + 1) % 1;
  if (tt < 0.18) return tt / 0.18;
  if (tt < 0.32) return 1;
  if (tt < 0.5) return 1 - (tt - 0.32) / 0.18;
  return 0;
}

/**
 * Radial offset of the helix at one point. Both parts use the same rule, so
 * the lid ridge lands in the container groove. The depth peaks a quarter turn
 * after the start of each turn, over half a pitch.
 */
export function helixOffset(depth: number, pitch: number, angle: number, y: number): number {
  return depth * fitThreadRadiusFactor(y / pitch - angle / (Math.PI * 2));
}

/**
 * Closed thread solid along +Y: a core of `baseRadius` with one helical ridge
 * that reaches `baseRadius + depth`. The caps follow the ring outline, so the
 * solid stays watertight even with a ridge at either end.
 */
export function buildFitThread(opts: FitThreadOptions): THREE.BufferGeometry {
  const { baseRadius, depth, pitch, length } = opts;
  const N = Math.max(16, opts.segments ?? 96);
  const stepsPerTurn = Math.max(12, opts.stepsPerTurn ?? 48);
  const M = Math.max(2, Math.ceil((length / pitch) * stepsPerTurn));

  const pos: number[] = [];
  const idx: number[] = [];

  for (let j = 0; j <= M; j++) {
    const y = (j / M) * length;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = baseRadius + helixOffset(depth, pitch, a, y);
      pos.push(r * Math.cos(a), y, r * Math.sin(a));
    }
  }
  const vid = (i: number, j: number) => j * N + (i % N);

  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const a = vid(i, j);
      const b = vid(i + 1, j);
      const c = vid(i + 1, j + 1);
      const d = vid(i, j + 1);
      idx.push(a, c, b, a, d, c);
    }
  }

  const bottom = pos.length / 3;
  pos.push(0, 0, 0);
  for (let i = 0; i < N; i++) idx.push(bottom, vid(i, 0), vid(i + 1, 0));

  const top = pos.length / 3;
  pos.push(0, length, 0);
  for (let i = 0; i < N; i++) idx.push(top, vid(i + 1, M), vid(i, M));

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}
