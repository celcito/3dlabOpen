import * as THREE from 'three';

/** Abaixo desta borda (mm) a silhueta das letras não dá corpo ao encaixe. */
export const TUBE_OUTLINE_THRESHOLD_MM = 1.5;
/** Parede do tubo em volta do furo (mm). */
export const TUBE_WALL_MM = 1.5;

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
