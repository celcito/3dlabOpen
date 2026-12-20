export type DraftingToolType = 'ruler' | 'protractor' | 'set_square';

export type ScaleSystem = 'metric' | 'imperial' | 'both';
export type ProtractorSpan = '180' | '360';
export type SetSquareType = '45_45_90' | '30_60_90';
export type MarksStyle = 'raised' | 'engraved';
export type CustomTextStyle = 'raised' | 'cutout';
export type EdgeHolesPlacement = 'edge_a' | 'edge_b' | 'both';

export type StencilShapeType =
  | 'circle'
  | 'oval'
  | 'square'
  | 'rectangle'
  | 'triangle'
  | 'right_triangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'heart'
  | 'arrow'
  | 'cross'
  | 'cloud';

export interface StencilItem {
  id: string;
  shape: StencilShapeType;
  size: number; // mm (outer reference size, e.g. 12 to 32 mm)
  x: number; // mm offset from tool center
  y: number; // mm offset from tool center
  rotation: number; // degrees
}

export interface DraftingToolConfig {
  unit: 'mm' | 'in';
  toolType: DraftingToolType;

  // Common geometry
  thickness: number; // mm (e.g. 2.4 mm)
  cornerRadius: number; // mm (e.g. 2.5 mm)
  bevelEdge: boolean;
  hangingHole: boolean;
  hangingHoleDiameter: number; // mm (e.g. 5.0 mm)

  // Sewing / Binding Edge Holes (Rulers & Set Squares)
  edgeHolesEnabled: boolean;
  edgeHolesPlacement: EdgeHolesPlacement;
  edgeHolesDiameter: number; // mm (e.g. 2.2 sewing, 4.5 binding)
  edgeHolesSpacing: number; // center-to-center pitch in mm (e.g. 8 to 15)
  edgeHolesMargin: number; // distance from outer edge to hole center in mm

  // Ruler specific
  rulerLength: number; // scale length in mm (e.g. 150 mm = 15 cm)
  rulerWidth: number; // total height in mm (e.g. 42 mm)
  scaleSystem: ScaleSystem;

  // Protractor specific
  protractorSpan: ProtractorSpan;
  protractorDiameter: number; // mm (e.g. 120 mm)
  protractorRingWidth: number; // mm (e.g. 24 mm)
  protractorCenterCutout: boolean; // false = solid center ideal for stencils
  protractorHasBaseRuler: boolean; // cm ruler along bottom straight edge (180 deg)

  // Set Square (Esquadro) specific
  setSquareType: SetSquareType;
  setSquareSize: number; // primary leg length in mm (e.g. 135 mm)
  setSquareFrameWidth: number; // frame width when hollow (e.g. 24 mm)
  setSquareCenterCutout: boolean; // false = solid triangle ideal for stencils

  // Graduations & Markings
  marksEnabled: boolean;
  marksStyle: MarksStyle;
  marksDepth: number; // mm (e.g. 0.6 mm)
  showNumbers: boolean;

  // Personalization Text
  customTextEnabled: boolean;
  customText: string;
  customTextSize: number; // mm (e.g. 6.5 mm)
  customTextFont: string; // id do catalogo de fontes ou nome da fonte carregada
  customFontName?: string;
  customFontBase64?: string;
  customTextStyle: CustomTextStyle;
  customTextOffsetX: number; // mm
  customTextOffsetY: number; // mm

  // Stencils
  stencilEnabled: boolean;
  stencils: StencilItem[];

  // Ícone em relevo no começo / fim da régua (módulo de símbolos)
  symbolId: string; // id de SYMBOL_SHAPES ou 'none'
  symbolPosition: 'left' | 'right' | 'both';
  symbolSize: number; // mm

  // Colors (3MF Multicolor)
  bodyColor: string;
  marksColor: string;
  textColor: string;
  syncTextColorWithMarks: boolean;
}

export interface GeneratedDraftingData {
  bodyGeometry: any; // THREE.BufferGeometry
  marksGeometry: any | null; // THREE.BufferGeometry (ticks & numbers)
  textGeometry: any | null; // THREE.BufferGeometry (custom text when raised)
  iconGeometry: any | null; // THREE.BufferGeometry (raised icon on ruler ends)
  combinedGeometry: any; // THREE.BufferGeometry
  dimensions: {
    x: number;
    y: number;
    z: number;
    estimatedWeightGrams: number;
    estimatedPrintTimeMinutes: number;
  };
}
