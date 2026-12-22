import * as THREE from 'three';
import { GeneratedDraftingData } from '../types/drafting';
import type { GeneratedInterlockData } from '../types/interlock';
import type { GeneratedLampData } from '../types/lamp';
import type { GeneratedPuzzleData } from '../types/puzzle';

export interface FilamentPreset {
  id: string;
  name: string;
  density: number; // in g/cm³
  color: string;
}

export const FILAMENT_PRESETS: FilamentPreset[] = [
  { id: 'pla', name: 'PLA', density: 1.24, color: '#10B981' },
  { id: 'petg', name: 'PETG', density: 1.27, color: '#F59E0B' },
  { id: 'abs', name: 'ABS / ASA', density: 1.04, color: '#6366F1' },
  { id: 'tpu', name: 'TPU', density: 1.21, color: '#EC4899' },
  { id: 'custom', name: 'Personalizado', density: 1.24, color: '#38BDF8' },
];

/**
 * Calculates the exact signed volume of a THREE.BufferGeometry in mm³.
 * Uses the divergence theorem (sum of signed tetrahedra with origin).
 * Handles both indexed and non-indexed geometries.
 */
export function calculateGeometryVolumeMm3(geometry: THREE.BufferGeometry): number {
  if (!geometry) return 0;

  const position = geometry.getAttribute('position');
  if (!position || position.count === 0) return 0;

  let totalVolume = 0;
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  const index = geometry.getIndex();
  if (index) {
    const count = index.count;
    for (let i = 0; i < count; i += 3) {
      const i1 = index.getX(i);
      const i2 = index.getX(i + 1);
      const i3 = index.getX(i + 2);

      p1.fromBufferAttribute(position, i1);
      p2.fromBufferAttribute(position, i2);
      p3.fromBufferAttribute(position, i3);

      cross.crossVectors(p2, p3);
      totalVolume += p1.dot(cross) / 6.0;
    }
  } else {
    const count = position.count;
    for (let i = 0; i < count; i += 3) {
      p1.fromBufferAttribute(position, i);
      p2.fromBufferAttribute(position, i + 1);
      p3.fromBufferAttribute(position, i + 2);

      cross.crossVectors(p2, p3);
      totalVolume += p1.dot(cross) / 6.0;
    }
  }

  const absVolume = Math.abs(totalVolume);

  // Fallback check against bounding box if geometry was non-manifold
  if (!isFinite(absVolume) || absVolume === 0) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (box) {
      const size = new THREE.Vector3().subVectors(box.max, box.min);
      const boxVol = Math.max(0, size.x * size.y * size.z);
      return boxVol * 0.35; // typical fill ratio
    }
  }

  return absVolume;
}

/**
 * Calculates volume in cm³ (1 cm³ = 1,000 mm³).
 */
export function calculateGeometryVolumeCm3(geometry: THREE.BufferGeometry): number {
  return calculateGeometryVolumeMm3(geometry) / 1000.0;
}

/**
 * Computes the total solid volume in cm³ for the Drafting Tool (Ruler, Protractor, Set Square).
 */
export function calculateDraftingModelVolumeCm3(draftingData: GeneratedDraftingData | null): number {
  if (!draftingData) return 0;

  if (draftingData.combinedGeometry) {
    const vol = calculateGeometryVolumeCm3(draftingData.combinedGeometry);
    if (vol > 0) return vol;
  }

  let totalCm3 = 0;
  if (draftingData.bodyGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(draftingData.bodyGeometry);
  }
  if (draftingData.marksGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(draftingData.marksGeometry);
  }
  if (draftingData.textGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(draftingData.textGeometry);
  }

  if (totalCm3 <= 0 && draftingData.dimensions) {
    const d = draftingData.dimensions;
    totalCm3 = ((d.x * d.y * d.z) / 1000.0) * 0.5;
  }

  return Math.max(0, totalCm3);
}

/**
 * Computes the total solid volume in cm³ for the Letra com Nome Intertravado.
 */
export function calculateInterlockModelVolumeCm3(interlockData: GeneratedInterlockData | null): number {
  if (!interlockData) return 0;

  let totalCm3 = 0;
  if (interlockData.initialGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(interlockData.initialGeometry);
  }
  if (interlockData.nameGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(interlockData.nameGeometry);
  }

  if (totalCm3 <= 0 && interlockData.dimensions) {
    const d = interlockData.dimensions;
    totalCm3 = ((d.x * d.y * d.z) / 1000.0) * 0.28;
  }

  return Math.max(0, totalCm3);
}

/**
 * Computes the total solid volume in cm³ for the SVG Projection Lamp.
 */
export function calculateLampModelVolumeCm3(lampData: GeneratedLampData | null): number {
  if (!lampData) return 0;

  if (lampData.combinedGeometry) {
    const vol = calculateGeometryVolumeCm3(lampData.combinedGeometry);
    if (vol > 0) return vol;
  }

  let totalCm3 = 0;
  if (lampData.housingGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(lampData.housingGeometry);
  }
  if (lampData.baseGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(lampData.baseGeometry);
  }
  if (lampData.diffuserGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(lampData.diffuserGeometry);
  }

  if (totalCm3 <= 0 && lampData.dimensions) {
    const d = lampData.dimensions;
    totalCm3 = ((d.width * d.depth * d.height) / 1000.0) * 0.12;
  }

  return Math.max(0, totalCm3);
}

/**
 * Computes the total solid volume in cm³ for the Sliding Puzzle.
 */
export function calculatePuzzleModelVolumeCm3(puzzleData: GeneratedPuzzleData | null): number {
  if (!puzzleData) return 0;

  if (puzzleData.combinedGeometry) {
    const vol = calculateGeometryVolumeCm3(puzzleData.combinedGeometry);
    if (vol > 0) return vol;
  }

  let totalCm3 = 0;
  if (puzzleData.frameGeometry) totalCm3 += calculateGeometryVolumeCm3(puzzleData.frameGeometry);
  if (puzzleData.mergedTilesBaseGeometry) {
    totalCm3 += calculateGeometryVolumeCm3(puzzleData.mergedTilesBaseGeometry);
  }
  for (const part of puzzleData.colorMeshParts) {
    totalCm3 += calculateGeometryVolumeCm3(part.geometry);
  }

  if (totalCm3 <= 0 && puzzleData.dimensions) {
    const d = puzzleData.dimensions;
    totalCm3 = ((d.outerWidth * d.outerDepth * d.totalHeight) / 1000.0) * 0.48;
  }

  return Math.max(0, totalCm3);
}

/**
 * Calculates estimated printed weight in grams and length in meters based on:
 * - Solid volume (cm³)
 * - Density (g/cm³)
 * - Infill percent (e.g. 20 for 20%)
 */
export function estimateFilamentConsumption(
  solidVolumeCm3: number,
  densityGPerCm3: number,
  infillPercent: number = 20
) {
  // In FDM printing:
  // Shells, walls, bottom & top solid layers take approximately 25% of total volume as 100% solid.
  // The remaining 75% volume receives the configured infill percentage.
  // At 100% infill, effectiveRatio = 1.0. At 20% infill, effectiveRatio = 0.25 + (0.75 * 0.20) = 0.40.
  const clampedInfill = Math.min(100, Math.max(0, infillPercent));
  const infillRatio = clampedInfill / 100.0;
  const effectiveVolumeRatio = clampedInfill >= 99 ? 1.0 : 0.25 + 0.75 * infillRatio;

  const effectiveVolumeCm3 = solidVolumeCm3 * effectiveVolumeRatio;
  const weightGrams = effectiveVolumeCm3 * densityGPerCm3;

  // 1.75mm standard filament has cross-sectional area: PI * (1.75/2)^2 = ~2.405 mm²
  // 1 meter = 1000 mm => volume per meter = 2.405 * 1000 = 2405 mm³ = 2.405 cm³
  const lengthMeters = effectiveVolumeCm3 / 2.405;

  return {
    solidVolumeCm3: Number(solidVolumeCm3.toFixed(2)),
    effectiveVolumeCm3: Number(effectiveVolumeCm3.toFixed(2)),
    weightGrams: Number(weightGrams.toFixed(1)),
    lengthMeters: Number(lengthMeters.toFixed(2)),
  };
}
