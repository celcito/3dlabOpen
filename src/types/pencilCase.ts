export type CaseShapeMode =
  | 'rounded_rect'
  | 'pill'
  | 'name_contour'
  | 'svg_preset'
  | 'svg_custom';

export type CornerStyle = 'round' | 'chamfer' | 'straight' | 'scallop';

export type LidMode = 'closed' | 'open' | 'exploded' | 'none';

export type LidType = 'snap' | 'slide' | 'hinge';

export type NameFinish = 'emboss' | 'deboss' | 'flush';

export type SvgPresetId = 'cloud' | 'dino' | 'star' | 'heart' | 'rocket' | 'bear';

export interface PencilCaseDimensions {
  length: number;        // X axis in mm (default 196mm)
  width: number;         // Y axis in mm (default 74mm)
  height: number;        // Z axis base tray height in mm (default 32mm)
  wallThickness: number; // mm (default 2.8mm)
  floorThickness: number;// mm (default 2.6mm)
  lidHeight: number;     // mm (default 10mm)
  lidClearance: number;  // clearance in mm (default 0.3mm)
  cornerRadius: number;  // mm (default 14mm)
  bevelSize: number;     // outer chamfer/bevel in mm (default 1.4mm)
  namePadding: number;   // padding around name when using 'name_contour' (default 11mm)
  scallopCount: number;  // lobes per edge when cornerStyle === 'scallop' (default 3)
  compartments: 1 | 2 | 3 | 4;
  dividerPositions: number[]; // normalized 0..1 inside cavity along X axis (sorted, length = compartments - 1)
}

export interface PencilCaseNameSettings {
  text: string;          // e.g. 'SOFIA'
  subtitle: string;      // optional e.g. '1º ANO'
  fontFamily: string;    // fonte do catálogo do Chaveiro com Nome
  customFontName?: string;
  customFontBase64?: string;
  fontWeightScale: number; // 0.5 a 2.0, igual ao Chaveiro com Nome
  fontSize: number;      // scale factor (0.55 to 1.25)
  reliefHeight: number;  // mm (default 1.8mm)
  finish: NameFinish;
  showOnLid: boolean;
  showOnBase: boolean;
  offsetX: number;       // mm relative to lid center
  offsetY: number;       // mm relative to lid center
}

export interface PencilCaseLidIconSettings {
  enabled: boolean;
  symbolId: string;      // ícone do Chaveiro com Nome
  customSvg: string | null;
  customSvgName: string | null;
  offsetX: number;       // mm relative to lid center
  offsetY: number;       // mm relative to lid center
  scale: number;         // 0.4 to 1.6 (relative to 30mm base size)
  rotationDeg: number;   // -180 to 180
  color: string;
  finish: NameFinish;
}

export interface PencilCaseColors {
  baseColor: string;
  lidColor: string;
  nameColor: string;
  dividerColor: string;
}

export interface PencilCaseSvgSettings {
  presetId: SvgPresetId;
  customSvg: string | null;
  customSvgName: string | null;
  simplifyDetail: number; // smoothness / detail
  svgRotationDeg: number; // 0, 90, 180, 270
}

export type LedBayShape = 'round' | 'rect';

export type LedBayPosition = 'left' | 'center' | 'right';

export interface PencilCaseLedBaySettings {
  enabled: boolean;
  shape: LedBayShape;
  length: number;       // diameter when round, X length when rect (mm)
  width: number;        // Y width when rect (mm)
  depth: number;        // cavity height for the LED module (mm)
  clearance: number;    // snap-fit tolerance around LED (mm)
  position: LedBayPosition;
  wireSlot: boolean;    // open channel toward front edge for cable/switch
  previewColor: string; // translucent glow color for 3D preview only
  showPreview: boolean; // show non-exported glowing LED preview inside pocket
}

export type KeychainSide = 'left' | 'right';

export type KeychainPosY = 'back' | 'center' | 'front';

export type KeychainMountHeight = 'bottom' | 'middle' | 'top';

export type KeychainStyle = 'round' | 'teardrop';

export interface PencilCaseKeychainSettings {
  enabled: boolean;
  side: KeychainSide;
  posY: KeychainPosY;
  mountHeight: KeychainMountHeight;
  style: KeychainStyle;
  holeDiameter: number; // inner diameter of keychain hole (mm)
  rimThickness: number; // radial wall thickness around hole (mm)
  thickness: number;    // Z height of keychain lug (mm)
}

export interface PencilCaseProject {
  shapeMode: CaseShapeMode;
  cornerStyle: CornerStyle;
  lidType: LidType;
  lidMode: LidMode;
  dimensions: PencilCaseDimensions;
  name: PencilCaseNameSettings;
  lidIcon: PencilCaseLidIconSettings;
  colors: PencilCaseColors;
  svg: PencilCaseSvgSettings;
  showSideGrips: boolean;
  ledBay?: PencilCaseLedBaySettings;
  keychain?: PencilCaseKeychainSettings;
}

export interface PencilCasePalette {
  id: string;
  label: string;
  baseColor: string;
  lidColor: string;
  nameColor: string;
  dividerColor: string;
}

export interface PencilCaseSvgPreset {
  id: SvgPresetId;
  label: string;
  subtitle: string;
  svg: string;
}

export interface PencilCaseTemplate {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  project: PencilCaseProject;
}

export interface SavedPencilCaseEntry {
  id: string;
  name: string;
  updatedAt: number;
  project: PencilCaseProject;
}
