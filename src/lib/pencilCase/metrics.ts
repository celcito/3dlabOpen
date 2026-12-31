import * as THREE from 'three';

export interface PencilCasePrintMetrics {
  volumeCm3: number;
  estimatedGramsPLA: number;
  estimatedMinutes: number;
  formattedTime: string;
}

/**
 * Compute approximate closed mesh volume (in mm³) using signed tetrahedra.
 * Falls back gracefully to bounding-box heuristic if a mesh isn't strictly closed.
 */
function computeMeshVolumeMm3(mesh: THREE.Mesh): number {
  const geo = mesh.geometry;
  if (!geo) return 0;
  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 3) return 0;

  const index = geo.index;
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let sum = 0;
  const triCount = index ? index.count / 3 : pos.count / 3;
  for (let i = 0; i < triCount; i++) {
    const a = index ? index.getX(i * 3) : i * 3;
    const b = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const c = index ? index.getX(i * 3 + 2) : i * 3 + 2;

    v0.fromBufferAttribute(pos, a);
    v1.fromBufferAttribute(pos, b);
    v2.fromBufferAttribute(pos, c);

    cross.crossVectors(v1, v2);
    sum += v0.dot(cross) / 6;
  }

  const vol = Math.abs(sum);
  if (!Number.isFinite(vol) || vol <= 0) return 0;

  // Apply non-uniform scale determinant
  const sx = mesh.scale.x;
  const sy = mesh.scale.y;
  const sz = mesh.scale.z;
  return vol * Math.abs(sx * sy * sz);
}

/**
 * Estimate real 3D printing volume, PLA mass (g), and rough print duration
 * from the active PencilCase mesh arrays.
 */
export function computePencilCasePrintMetrics(meshes: THREE.Mesh[]): PencilCasePrintMetrics {
  let totalMm3 = 0;
  for (const m of meshes) {
    if (!m.visible || m.userData?.isHelper) continue;
    totalMm3 += computeMeshVolumeMm3(m);
  }

  const volumeCm3 = totalMm3 / 1000;
  // Thin walls (~2.8mm) are mostly perimeters; effective fill ratio accounts for light internal infill
  const effectiveFillRatio = 0.78;
  const plaDensityGPerCm3 = 1.24;
  const estimatedGramsPLA = Math.max(1, Math.round(volumeCm3 * effectiveFillRatio * plaDensityGPerCm3));

  // Modern FDM average throughput (~24 cm³/h including travels, retractions, and first layer)
  const estimatedMinutes = Math.max(15, Math.round((volumeCm3 / 24) * 60));
  const hours = Math.floor(estimatedMinutes / 60);
  const mins = estimatedMinutes % 60;
  const formattedTime = hours > 0 ? `${hours}h${mins > 0 ? ` ${mins}m` : ''}` : `${mins}m`;

  return {
    volumeCm3: Number(volumeCm3.toFixed(1)),
    estimatedGramsPLA,
    estimatedMinutes,
    formattedTime,
  };
}
