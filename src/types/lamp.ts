import * as THREE from 'three';

export type LampShapeType = 'square_box' | 'hex_lantern' | 'octa_column';
export type LampStencilMode = 'cutout' | 'silhouette_shadow';
export type LampActiveFaces = 'front' | 'front_back' | 'all_sides';
export type LampTopMode = 'svg_cutout' | 'solid' | 'open';
export type LampBaseLayout = 'assembled' | 'print_bed';
export type LampLightEffect =
  | 'static'
  | 'rainbow'
  | 'gradient_fade'
  | 'breathe'
  | 'aurora'
  | 'candle'
  | 'party_step';

export interface LampConfig {
  unit: 'mm' | 'in';

  // SVG Source
  svgContent: string;
  svgFileName: string;
  activePresetId: string;
  isPresetActive: boolean;

  // Stencil Projection Behavior
  stencilMode: LampStencilMode;
  svgScalePercent: number; // 45 - 100%
  svgOffsetX: number; // -20 to +20 mm
  svgOffsetY: number; // -20 to +20 mm
  autoBridges: boolean; // Connect floating islands (eyes, details) to frame
  bridgeWidth: number; // 1.4 - 3.5 mm

  // Lamp Enclosure Dimensions
  shapeType: LampShapeType;
  lampWidth: number; // Face-to-face width/diameter in mm (75 - 180)
  lampHeight: number; // Total height in mm (80 - 200)
  wallThickness: number; // Wall thickness in mm (1.8 - 4.0)
  frameMargin: number; // Solid border margin around stencil cutout (6 - 20 mm)
  activeFaces: LampActiveFaces;
  topMode: LampTopMode;

  // Optional Internal Diffuser Shell (White translucent plate behind cutouts)
  diffuserEnabled: boolean;
  diffuserThickness: number; // 0.4 - 1.2 mm

  // Removable LED Puck / Socket Base
  baseEnabled: boolean;
  baseHeight: number; // 5 - 12 mm
  ledHoleDiameter: number; // 0 (solid/velinha) or 14 - 58 mm
  cableSlotEnabled: boolean;
  baseTolerance: number; // 0.15 - 0.40 mm
  baseLayout: LampBaseLayout;

  // Colors & Light Simulation Preview
  housingColor: string;
  baseColor: string;
  diffuserColor: string;
  lightEnabled: boolean;
  lightColor: string;
  lightSecondaryColor: string;
  lightIntensity: number; // 0.5 - 3.0
  lightEffect: LampLightEffect;
  lightEffectSpeed: number; // 0.3 - 3.0
  roomBackdropEnabled: boolean; // Virtual desk + walls to view shadow projection
}

export interface LampDimensions {
  width: number;
  depth: number;
  height: number;
  panelWidth: number;
  panelHeight: number;
  sideCount: number;
  activePanelCount: number;
  floatingIslandsBridged: number;
  estimatedWeightGrams: number;
  estimatedPrintTimeMinutes: number;
}

export interface GeneratedLampData {
  housingGeometry: THREE.BufferGeometry;
  baseGeometry: THREE.BufferGeometry | null;
  diffuserGeometry: THREE.BufferGeometry | null;
  combinedGeometry: THREE.BufferGeometry;
  dimensions: LampDimensions;
  warnings: string[];
}
