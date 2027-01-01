import * as THREE from 'three';

export type PuzzleViewMode = '3d' | 'front' | 'play';
export type PuzzleGridSize = 2 | 3 | 4 | 5 | 6;
export type PuzzleEmptyCorner = 'bottom_right' | 'bottom_left' | 'top_right' | 'top_left';

export interface FilamentSwatch {
  id: string;
  name: string;
  hex: string;
}

export interface VectorizedColorLayer {
  id: string;
  sourceHex: string;
  coveragePercent: number; // % of puzzle face pixels using this color
  mappedFilamentId: string; // ID into config.filamentColors
}

export interface PuzzleColorGrid {
  resolution: number; // e.g. 24 or 32 pixels per puzzle side
  // Flat array [y * resolution + x] storing index into sourceColors (0..K-1), or -1 for base/empty
  pixels: number[];
  sourceColors: string[]; // Hex strings of quantized image colors
  coverages: number[]; // Percentage coverage per color index
}

export interface SlidingPuzzleConfig {
  unit: 'mm' | 'in';

  // Source image / preset
  activePresetId: string;
  isPresetActive: boolean;
  sourceFileName: string;
  sourceImageDataUrl: string | null;

  // Color quantization & vectorized grid
  colorCount: number; // 2 - 6 image colors
  gridResolution: number; // 12-256 pixels across entire puzzle face (default 256)
  imageColors: VectorizedColorLayer[];
  colorGrid: PuzzleColorGrid;

  // Filament palette & base color
  filamentColors: FilamentSwatch[];
  baseColor: string; // Tray frame + tile body backing color

  // Physical 3D print dimensions (mm)
  gridSize: PuzzleGridSize; // 2x2 test, 3x3 classic, 4x4, 5x5, 6x6
  puzzleSizeMm: number; // Overall outer square width/height in mm (80 - 200)
  frameBorderMm: number; // Outer wall border width in mm (5 - 14)
  tileThicknessMm: number; // Height of each sliding tile body (3.5 - 8)
  baseThicknessMm: number; // Tray floor thickness (1.6 - 4.0)
  colorLayerHeightMm: number; // Inlay / top relief color layer thickness (0.4 - 1.2)
  clearanceMm: number; // Sliding gap per side between tiles & rails (0.20 - 0.60)
  numberSizeMm: number; // Height of the number printed on each tile in mm (0 = no numbers)
  tileLabelMode: 'numbers' | 'letters'; // Tile labels: numbers or letters A-Z
  numberColor: string; // Filament hex color for the tile numbers
  numberFontFamily: string; // Font family used for the tile numbers
  numberFontCustomName?: string;
  numberFontCustomBase64?: string;
  emptyCorner: PuzzleEmptyCorner;
  printLayout: 'assembled' | 'print_bed';

  // Preview mode
  viewMode: PuzzleViewMode;
}

export interface PuzzleColorMeshPart {
  filamentId: string;
  name: string;
  colorHex: string;
  geometry: THREE.BufferGeometry; // All tiles combined (for assembled / export)
}

export interface PuzzleTileVisual {
  // Correct solved tile index (0 .. N*N - 1), excluding empty slot
  solvedIndex: number;
  solvedRow: number;
  solvedCol: number;
  // Local geometry centered at (0, 0) in X/Y, sitting on Z = 0..tileThicknessMm
  baseGeometry: THREE.BufferGeometry;
  colorParts: Array<{
    filamentId: string;
    colorHex: string;
    geometry: THREE.BufferGeometry;
  }>;
}

export interface PuzzleDimensions {
  outerWidth: number;
  outerDepth: number;
  totalHeight: number;
  tileSize: number;
  tileCount: number;
  innerWellSize: number;
  estimatedWeightGrams: number;
  estimatedPrintTimeMinutes: number;
}

export interface GeneratedPuzzleData {
  frameGeometry: THREE.BufferGeometry; // Tray floor + recessed rails
  shellGeometry: THREE.BufferGeometry; // Outer frame wall (exported on its own plate)
  tiles: PuzzleTileVisual[]; // Individual tiles (used in 3D/Front/Play animated positions)
  // Merged flat print-bed export helpers
  mergedTilesBaseGeometry: THREE.BufferGeometry;
  colorMeshParts: PuzzleColorMeshPart[];
  combinedGeometry: THREE.BufferGeometry;
  dimensions: PuzzleDimensions;
  tileStepMm: number;
  wellMinX: number;
  wellMinY: number;
  emptySolvedIndex: number;
  tileOriginZ: number;
  railOverlapMm: number;
}
