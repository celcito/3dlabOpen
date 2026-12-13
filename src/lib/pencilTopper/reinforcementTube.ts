import * as THREE from 'three';

/** Abaixo desta borda (mm) a silhueta das letras não dá corpo ao encaixe. */
export const TUBE_OUTLINE_THRESHOLD_MM = 1.5;
/** Parede do tubo em volta do furo (mm). */
export const TUBE_WALL_MM = 1.5;

/** Quanto cada ponta do tubo entra no traço da primeira e da última letra (mm). */
export const TUBE_END_INSET_MM = 1;

/**
 * Pontas do tubo em pixels, medidas na silhueta só na faixa de altura que o tubo
 * ocupa. A mediana ignora caudas e arabescos (como a entrada do "M"), que fariam
 * o tubo sobrar para fora da letra. Devolve null se a faixa estiver vazia.
 */
export function tubeSpanPx(
  rgba: Uint8ClampedArray,
  width: number,
  yTop: number,
  yBottom: number,
  insetPx: number
): { start: number; end: number } | null {
  const height = rgba.length / 4 / width;
  const firsts: number[] = [];
  const lasts: number[] = [];
  for (let y = Math.max(0, Math.floor(yTop)); y <= Math.min(height - 1, Math.ceil(yBottom)); y++) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] <= 128) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first < 0) continue;
    firsts.push(first);
    lasts.push(last + 1);
  }
  if (firsts.length === 0) return null;
  const median = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const start = median(firsts) + insetPx;
  const end = median(lasts) - insetPx;
  return end > start ? { start, end } : null;
}

export interface ReinforcementTubeParams {
  startX: number;
  endX: number;
  centerY: number;
  centerZ: number;
  outerRadius: number;
  /** Z da face apoiada na mesa. */
  bedZ: number;
}

/**
 * Tubo maciço deitado ao longo de X (o furo é subtraído depois). A parte de baixo
 * desce em chanfro até à mesa, para imprimir sem suportes nos vãos entre letras.
 */
export function buildReinforcementTube(p: ReinforcementTubeParams): THREE.BufferGeometry {
  const r = p.outerRadius;
  const drop = Math.max(r, p.centerZ - p.bedZ);
  // Chanfros a 45° tangentes ao círculo; mínimo de 1 mm de meia-largura na mesa.
  const footHalf = THREE.MathUtils.clamp(r * Math.SQRT2 - drop, 1, r);
  const tangent = r * Math.SQRT1_2;

  // Perfil no plano (u = Y, v = Z), com a origem no eixo do furo.
  const profile = new THREE.Shape();
  profile.moveTo(-footHalf, -drop);
  profile.lineTo(footHalf, -drop);
  profile.lineTo(tangent, -tangent);
  const segments = 48;
  const sweep = Math.PI * 1.5;
  for (let i = 1; i <= segments; i++) {
    const a = -Math.PI / 4 + (sweep * i) / segments;
    profile.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  profile.closePath();

  const geometry = new THREE.ExtrudeGeometry(profile, {
    depth: p.endX - p.startX,
    bevelEnabled: false,
  });
  // Extrusão em Z → X; o (u, v) do perfil passa a (Y, Z).
  geometry.applyMatrix4(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(1, 0, 0)
    )
  );
  geometry.translate(p.startX, p.centerY, p.centerZ);
  return geometry;
}
