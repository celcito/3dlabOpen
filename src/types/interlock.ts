import type * as THREE from 'three';
import type { MeasurementUnit } from '../utils/units';

export type InterlockViewMode = 'assembled' | 'exploded' | 'plates';
export type MeasurementUnitAlias = MeasurementUnit;

export interface InterlockModelConfig {
  // Unidade
  unit: MeasurementUnit;

  // Visualização & impressão
  viewMode: InterlockViewMode;
  explodedOffset: number;
  invertPeiPlate2: boolean;

  // Lote
  batchRawInput: string;
  activeBatchIndex: number;

  // Letra inicial
  initialLetter: string;
  initialFontFamily: string;
  initialFontCustomName?: string;
  initialFontBase64?: string;
  initialSize: number;
  initialThickness: number;

  // Nome do encaixe
  nameLine1: string;
  nameLine2: string;
  isCompoundName: boolean;
  nameFontFamily: string;
  nameFontCustomName?: string;
  nameFontBase64?: string;
  nameSize: number;
  lineSpacing: number;
  line2OffsetX: number;
  nameThickness: number;
  nameSilhouetteStyle: 'pure' | 'connected';

  // Posicionamento & encaixe
  posY: number;
  posX: number;
  encaixeDepth: number;
  tolerance: number;

  // Cores
  initialColor: string;
  nameColor: string;
}

export interface InterlockModelDimensions {
  x: number;
  y: number;
  z: number;
  initialX: number;
  initialY: number;
  initialZ: number;
  nameX: number;
  nameY: number;
  nameZ: number;
  estimatedWeightGrams: number;
  estimatedPrintTimeMinutes: number;
}

export interface InterlockColorPreset {
  name: string;
  initialColor: string;
  nameColor: string;
}

export interface InterlockBounds {
  min: THREE.Vector3;
  max: THREE.Vector3;
  size: THREE.Vector3;
}

export interface GeneratedInterlockData {
  initialGeometry: THREE.BufferGeometry;
  nameGeometry: THREE.BufferGeometry;
  pocketGeometry?: THREE.BufferGeometry;
  dimensions: InterlockModelDimensions;
  initialBounds: InterlockBounds;
  nameBounds: InterlockBounds;
  pocketBounds: { x: number; y: number; width: number; height: number; depth: number };
}
