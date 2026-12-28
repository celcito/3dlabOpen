import {
  FilamentSwatch,
  PuzzleColorGrid,
  PuzzleEmptyCorner,
  PuzzleGridSize,
  VectorizedColorLayer,
} from '../types/puzzle';

export const DEFAULT_FILAMENT_PALETTE: FilamentSwatch[] = [
  { id: 'fil_white', name: 'PLA Branco', hex: '#F4F4F5' },
  { id: 'fil_black', name: 'PLA Preto', hex: '#18181B' },
  { id: 'fil_red', name: 'PLA Vermelho', hex: '#EF4444' },
  { id: 'fil_amber', name: 'PLA Amarelo Ouro', hex: '#F59E0B' },
  { id: 'fil_blue', name: 'PLA Azul Royal', hex: '#2563EB' },
  { id: 'fil_green', name: 'PLA Verde Esmeralda', hex: '#10B981' },
];

export const EXTRA_FILAMENT_SUGGESTIONS: Array<{ name: string; hex: string }> = [
  { name: 'PLA Laranja', hex: '#F97316' },
  { name: 'PLA Ciano', hex: '#06B6D4' },
  { name: 'PLA Violeta', hex: '#8B5CF6' },
  { name: 'PLA Rosa', hex: '#EC4899' },
  { name: 'PLA Bege', hex: '#D6B89C' },
  { name: 'PLA Cinza', hex: '#6B7280' },
  { name: 'PLA Marrom', hex: '#78350F' },
  { name: 'PLA Turquesa', hex: '#14B8A6' },
];

export interface BambuAmsPalettePreset {
  id: string;
  name: string;
  slotsLabel: string;
  slotCount: 4 | 8;
  recommendedBaseHex: string;
  swatches: FilamentSwatch[];
}

export const BAMBU_AMS_PALETTES: BambuAmsPalettePreset[] = [
  {
    id: 'ams_classic_4',
    name: 'AMS Clássico',
    slotsLabel: '4 cores',
    slotCount: 4,
    recommendedBaseHex: '#18181B',
    swatches: [
      { id: 'bambu_jade_white', name: 'Jade White', hex: '#F4F4F0' },
      { id: 'bambu_black', name: 'PLA Black', hex: '#18181B' },
      { id: 'bambu_red', name: 'PLA Red', hex: '#C12E1F' },
      { id: 'bambu_sunflower', name: 'Sunflower Yellow', hex: '#FEC600' },
    ],
  },
  {
    id: 'ams_matte_pastel_4',
    name: 'Matte Pastel',
    slotsLabel: '4 cores',
    slotCount: 4,
    recommendedBaseHex: '#27272A',
    swatches: [
      { id: 'bambu_ivory', name: 'Ivory White', hex: '#F2EFE9' },
      { id: 'bambu_sakura', name: 'Sakura Pink', hex: '#F2A6B3' },
      { id: 'bambu_ice_blue', name: 'Ice Blue', hex: '#A5D8F3' },
      { id: 'bambu_charcoal', name: 'Matte Charcoal', hex: '#27272A' },
    ],
  },
  {
    id: 'ams_nature_4',
    name: 'Floresta & Ouro',
    slotsLabel: '4 cores',
    slotCount: 4,
    recommendedBaseHex: '#1E293B',
    swatches: [
      { id: 'bambu_forest', name: 'Bambu Green', hex: '#00AE42' },
      { id: 'bambu_orange', name: 'Pumpkin Orange', hex: '#F97316' },
      { id: 'bambu_beige', name: 'Desert Tan', hex: '#D6B89C' },
      { id: 'bambu_slate', name: 'Slate Dark', hex: '#1E293B' },
    ],
  },
  {
    id: 'ams_retro_4',
    name: 'Retro Gamer',
    slotsLabel: '4 cores',
    slotCount: 4,
    recommendedBaseHex: '#0F172A',
    swatches: [
      { id: 'bambu_cobalt', name: 'Cobalt Blue', hex: '#2563EB' },
      { id: 'bambu_magenta', name: 'Magenta', hex: '#EC4899' },
      { id: 'bambu_cyan', name: 'Cyan', hex: '#06B6D4' },
      { id: 'bambu_navy', name: 'Navy Black', hex: '#0F172A' },
    ],
  },
  {
    id: 'ams_dual_8',
    name: 'Dual AMS Pro',
    slotsLabel: '8 cores',
    slotCount: 8,
    recommendedBaseHex: '#18181B',
    swatches: [
      { id: 'bambu8_white', name: 'Jade White', hex: '#F4F4F0' },
      { id: 'bambu8_black', name: 'PLA Black', hex: '#18181B' },
      { id: 'bambu8_red', name: 'PLA Red', hex: '#C12E1F' },
      { id: 'bambu8_yellow', name: 'Sunflower', hex: '#FEC600' },
      { id: 'bambu8_orange', name: 'Orange', hex: '#F97316' },
      { id: 'bambu8_blue', name: 'Cobalt Blue', hex: '#2563EB' },
      { id: 'bambu8_green', name: 'Bambu Green', hex: '#00AE42' },
      { id: 'bambu8_gray', name: 'Ash Gray', hex: '#6B7280' },
    ],
  },
];

/**
 * Counts unique printing filament colors required across mapped top inlays + base color
 * (+ the number color when numbers are enabled).
 */
export function getUsedAmsColors(
  imageColors: VectorizedColorLayer[],
  filaments: FilamentSwatch[],
  baseColor: string,
  numberColor?: string | null
): Array<{ hex: string; name: string; isBase: boolean }> {
  const filMap = new Map(filaments.map(f => [f.id, f]));
  const seen = new Map<string, { hex: string; name: string; isBase: boolean }>();

  const normBase = baseColor.trim().toUpperCase();
  seen.set(normBase, { hex: normBase, name: 'Base Color', isBase: true });

  for (const layer of imageColors) {
    const fil = filMap.get(layer.mappedFilamentId);
    const hex = (fil?.hex || layer.sourceHex).trim().toUpperCase();
    if (!seen.has(hex)) {
      seen.set(hex, { hex, name: fil?.name || hex, isBase: false });
    }
  }

  const normNumber = (numberColor ?? '').trim().toUpperCase();
  if (normNumber && !seen.has(normNumber)) {
    seen.set(normNumber, { hex: normNumber, name: 'Números', isBase: false });
  }

  return Array.from(seen.values());
}

/**
 * Resolves the number color to an existing print color when the chosen color is
 * nearly the same as the base color or a mapped image color. Without this, pure
 * white numbers (#FFFFFF) would add a duplicate AMS slot next to the white of
 * the image (#F4F4F5) and the white background could be remapped away.
 */
export function resolveNumberColorHex(
  numberColor: string,
  imageColors: VectorizedColorLayer[],
  filaments: FilamentSwatch[],
  baseColor: string
): string {
  const norm = numberColor.trim().toUpperCase();
  if (!norm) return norm;
  const filMap = new Map(filaments.map(f => [f.id, f]));
  const used: string[] = [baseColor.trim().toUpperCase()];
  for (const layer of imageColors) {
    const fil = filMap.get(layer.mappedFilamentId);
    const hex = (fil?.hex || layer.sourceHex).trim().toUpperCase();
    if (!used.includes(hex)) used.push(hex);
  }
  let best = norm;
  let bestDist = Infinity;
  for (const hex of used) {
    const d = colorDistance(norm, hex);
    if (d < bestDist) {
      bestDist = d;
      best = hex;
    }
  }
  return bestDist <= 40 ? best : norm;
}

/**
 * Remaps the least-used color layers onto the closest filament among the most-used ones
 * so the total distinct colors (including baseColor) fits within maxSlots (e.g. 4 for 1× AMS).
 */
export function reduceMappingsToMaxColors(
  imageColors: VectorizedColorLayer[],
  filaments: FilamentSwatch[],
  baseColor: string,
  maxSlots = 4
): VectorizedColorLayer[] {
  const filMap = new Map(filaments.map(f => [f.id, f]));
  const normBase = baseColor.trim().toUpperCase();

  // Group coverage by mapped hex
  const hexCoverage = new Map<string, { coverage: number; filId: string }>();
  for (const layer of imageColors) {
    const fil = filMap.get(layer.mappedFilamentId);
    const hex = (fil?.hex || layer.sourceHex).trim().toUpperCase();
    const prev = hexCoverage.get(hex);
    hexCoverage.set(hex, {
      coverage: (prev?.coverage ?? 0) + layer.coveragePercent,
      filId: layer.mappedFilamentId,
    });
  }

  const maxInlayUnique = Math.max(1, maxSlots - (hexCoverage.has(normBase) ? 0 : 1));
  const sortedHexes = Array.from(hexCoverage.entries())
    .sort((a, b) => b[1].coverage - a[1].coverage);

  const allowedEntries = sortedHexes.slice(0, maxInlayUnique);
  if (allowedEntries.length === 0) return imageColors;

  return imageColors.map(layer => {
    const fil = filMap.get(layer.mappedFilamentId);
    const hex = (fil?.hex || layer.sourceHex).trim().toUpperCase();
    if (allowedEntries.some(([allowedHex]) => allowedHex === hex)) {
      return layer;
    }
    // Find closest allowed hex
    let bestFilId = allowedEntries[0][1].filId;
    let bestDist = Infinity;
    for (const [allowedHex, info] of allowedEntries) {
      const d = colorDistance(hex, allowedHex);
      if (d < bestDist) {
        bestDist = d;
        bestFilId = info.filId;
      }
    }
    return { ...layer, mappedFilamentId: bestFilId };
  });
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map(c => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [128, 128, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map(x => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Redmean perceptual RGB color distance (fast, zero-dependency, matches human hue perception well).
 */
export function colorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const rMean = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Finds the closest filament ID in the user's available filament list to a target hex color.
 */
export function findClosestFilamentId(
  targetHex: string,
  filaments: FilamentSwatch[]
): string {
  if (filaments.length === 0) return '';
  let best = filaments[0];
  let bestDist = Infinity;
  for (const fil of filaments) {
    const d = colorDistance(targetHex, fil.hex);
    if (d < bestDist) {
      bestDist = d;
      best = fil;
    }
  }
  return best.id;
}

/**
 * Auto-matches every vectorized image color layer to the closest available filament color.
 */
export function autoMatchColorMappings(
  imageColors: VectorizedColorLayer[],
  filaments: FilamentSwatch[]
): VectorizedColorLayer[] {
  if (filaments.length === 0) return imageColors;
  return imageColors.map(layer => ({
    ...layer,
    mappedFilamentId: findClosestFilamentId(layer.sourceHex, filaments),
  }));
}

export interface PuzzlePresetDef {
  id: string;
  name: string;
  subtitle: string;
  resolution: number;
  palette: string[]; // crisp distinct colors
  // ASCII grid rows (top to bottom) mapping character -> index into palette ('.' = 0)
  rows: string[];
}

function buildPresetGrid(preset: PuzzlePresetDef): PuzzleColorGrid {
  const res = preset.resolution;
  const charMap: Record<string, number> = {
    '0': 0,
    '1': 1,
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
    '.': 0,
  };
  const pixels: number[] = new Array(res * res).fill(0);
  const counts = new Array(preset.palette.length).fill(0);

  for (let y = 0; y < res; y++) {
    const row = preset.rows[y] || '';
    for (let x = 0; x < res; x++) {
      const ch = row[x] || '0';
      const idx = Math.min(preset.palette.length - 1, Math.max(0, charMap[ch] ?? 0));
      pixels[y * res + x] = idx;
      counts[idx]++;
    }
  }

  const total = Math.max(1, res * res);
  const coverages = counts.map(c => Number(((c / total) * 100).toFixed(1)));

  return {
    resolution: res,
    pixels,
    sourceColors: [...preset.palette],
    coverages,
  };
}

export const PUZZLE_PRESETS: PuzzlePresetDef[] = [
  {
    id: 'alpine_sunset',
    name: 'Montanhas & Sol',
    subtitle: 'Paisagem vibrante · 4 cores nítidas',
    resolution: 18,
    palette: ['#1E3A8A', '#F97316', '#FACC15', '#F8FAFC'],
    rows: [
      '000000000000000000',
      '000000022220000000',
      '000000222222000000',
      '000002222222200000',
      '000002222222200000',
      '000000222222000000',
      '000011022220110000',
      '000111100001111000',
      '001133110011331100',
      '011333311113333110',
      '111331111111133111',
      '111111111111111111',
      '111111111111111111',
      '000111111111111000',
      '000000000000000000',
      '022222222222222220',
      '000000000000000000',
      '000000000000000000',
    ],
  },
  {
    id: 'pixel_rocket',
    name: 'Foguete Espacial',
    subtitle: 'Alto contraste · 4 cores limpas',
    resolution: 18,
    palette: ['#0F172A', '#F8FAFC', '#EF4444', '#F59E0B'],
    rows: [
      '000000002200000000',
      '000000022220000000',
      '000000222222000000',
      '000000111111000000',
      '000000111111000000',
      '000000110011000000',
      '000000110011000000',
      '000000111111000000',
      '000000111111000000',
      '000002111111200000',
      '000022111111220000',
      '000222111111222000',
      '002200111111002200',
      '000000222222000000',
      '000000033330000000',
      '000000332233000000',
      '000000032230000000',
      '000000003300000000',
    ],
  },
  {
    id: 'cute_fox_pixel',
    name: 'Raposa Geométrica',
    subtitle: 'Ícone fofo · 4 cores chapadas',
    resolution: 18,
    palette: ['#065F46', '#F97316', '#F8FAFC', '#18181B'],
    rows: [
      '000000000000000000',
      '000110000000011000',
      '000121000000121000',
      '000122100001221000',
      '000111111111111000',
      '001111111111111100',
      '001111111111111100',
      '001111311113111100',
      '001111111111111100',
      '001122111111221100',
      '000222211112222000',
      '000022223322220000',
      '000002223322200000',
      '000000222222000000',
      '000000002200000000',
      '000000000000000000',
      '000000000000000000',
      '000000000000000000',
    ],
  },
  {
    id: 'retro_heart',
    name: 'Coração Arcade',
    subtitle: 'Ótimo para teste 2×2 · 3 cores',
    resolution: 18,
    palette: ['#18181B', '#EF4444', '#F8FAFC'],
    rows: [
      '000000000000000000',
      '000000000000000000',
      '000011110011110000',
      '000111111111111000',
      '001122111111111100',
      '001121111111111100',
      '001111111111111100',
      '001111111111111100',
      '000111111111111000',
      '000011111111110000',
      '000001111111100000',
      '000000111111000000',
      '000000011110000000',
      '000000001100000000',
      '000000000000000000',
      '000000000000000000',
      '000000000000000000',
      '000000000000000000',
    ],
  },
];

export function getPresetPuzzleData(
  presetId: string,
  filaments: FilamentSwatch[]
): { colorGrid: PuzzleColorGrid; imageColors: VectorizedColorLayer[] } {
  const preset = PUZZLE_PRESETS.find(p => p.id === presetId) ?? PUZZLE_PRESETS[0];
  const colorGrid = buildPresetGrid(preset);
  const imageColors: VectorizedColorLayer[] = colorGrid.sourceColors.map((hex, i) => ({
    id: `img_col_${i}`,
    sourceHex: hex,
    coveragePercent: colorGrid.coverages[i],
    mappedFilamentId: findClosestFilamentId(hex, filaments),
  }));
  return { colorGrid, imageColors };
}

/**
 * Quantizes an uploaded raster image (PNG/JPG/WebP/SVG) into a clean discrete pixel grid
 * with K dominant flat colors using deterministic k-means clustering.
 */
export async function vectorizeImageToPuzzleGrid(
  dataUrl: string,
  resolution: number,
  colorCount: number,
  filaments: FilamentSwatch[]
): Promise<{ colorGrid: PuzzleColorGrid; imageColors: VectorizedColorLayer[] }> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Falha ao carregar imagem para o quebra-cabeça.'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível neste navegador.');

  // Fill neutral white behind transparent images
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, resolution, resolution);

  // Center-crop square fit
  const side = Math.min(img.width, img.height);
  const sx = (img.width - side) / 2;
  const sy = (img.height - side) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, resolution, resolution);

  const imgData = ctx.getImageData(0, 0, resolution, resolution).data;
  const sampleRgb: Array<[number, number, number]> = [];
  for (let i = 0; i < imgData.length; i += 4) {
    sampleRgb.push([imgData[i], imgData[i + 1], imgData[i + 2]]);
  }

  const k = Math.max(2, Math.min(6, Math.round(colorCount)));

  // Deterministic spread initialization (farthest-point seeding)
  const centroids: Array<[number, number, number]> = [sampleRgb[0] ? [...sampleRgb[0]] : [128, 128, 128]];
  while (centroids.length < k) {
    let farthestIdx = 0;
    let farthestDist = -1;
    for (let i = 0; i < sampleRgb.length; i++) {
      const [r, g, b] = sampleRgb[i];
      let minDist = Infinity;
      for (const [cr, cg, cb] of centroids) {
        const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
        if (d < minDist) minDist = d;
      }
      if (minDist > farthestDist) {
        farthestDist = minDist;
        farthestIdx = i;
      }
    }
    centroids.push([...sampleRgb[farthestIdx]]);
  }

  const assignments = new Array<number>(sampleRgb.length).fill(0);
  // 10 iterations of k-means converge cleanly on small quantized grids
  for (let iter = 0; iter < 10; iter++) {
    const sumR = new Array(k).fill(0);
    const sumG = new Array(k).fill(0);
    const sumB = new Array(k).fill(0);
    const count = new Array(k).fill(0);

    for (let i = 0; i < sampleRgb.length; i++) {
      const [r, g, b] = sampleRgb[i];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const [cr, cg, cb] = centroids[c];
        const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assignments[i] = best;
      sumR[best] += r;
      sumG[best] += g;
      sumB[best] += b;
      count[best]++;
    }

    for (let c = 0; c < k; c++) {
      if (count[c] > 0) {
        centroids[c] = [sumR[c] / count[c], sumG[c] / count[c], sumB[c] / count[c]];
      }
    }
  }

  // Deduplicate / drop empty clusters & sort by coverage desc
  const rawClusters = centroids
    .map((rgb, idx) => ({
      oldIdx: idx,
      hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
      count: assignments.filter(a => a === idx).length,
    }))
    .filter(c => c.count > 0)
    .sort((a, b) => b.count - a.count);

  const remap = new Map<number, number>();
  rawClusters.forEach((c, newIdx) => remap.set(c.oldIdx, newIdx));

  const pixels = assignments.map(a => remap.get(a) ?? 0);
  const sourceColors = rawClusters.map(c => c.hex);
  const total = Math.max(1, sampleRgb.length);
  const coverages = rawClusters.map(c => Number(((c.count / total) * 100).toFixed(1)));

  const colorGrid: PuzzleColorGrid = {
    resolution,
    pixels,
    sourceColors,
    coverages,
  };

  const imageColors: VectorizedColorLayer[] = sourceColors.map((hex, i) => ({
    id: `img_col_${i}`,
    sourceHex: hex,
    coveragePercent: coverages[i],
    mappedFilamentId: findClosestFilamentId(hex, filaments),
  }));

  return { colorGrid, imageColors };
}

/**
 * Returns the solved cell index (row * gridSize + col) reserved as the empty sliding space.
 */
export function getEmptySolvedIndex(
  gridSize: PuzzleGridSize,
  emptyCorner: PuzzleEmptyCorner
): number {
  switch (emptyCorner) {
    case 'top_left':
      return 0;
    case 'top_right':
      return gridSize - 1;
    case 'bottom_left':
      return (gridSize - 1) * gridSize;
    case 'bottom_right':
    default:
      return gridSize * gridSize - 1;
  }
}

/**
 * Creates a solved board state where board[slotIndex] = solvedTileIndex (or -1 for empty slot).
 */
export function createSolvedBoard(
  gridSize: PuzzleGridSize,
  emptySolvedIndex: number
): number[] {
  const total = gridSize * gridSize;
  const board = new Array<number>(total);
  for (let i = 0; i < total; i++) {
    board[i] = i === emptySolvedIndex ? -1 : i;
  }
  return board;
}

/**
 * Returns a guaranteed-solvable shuffled board by performing valid random slides from the solved state.
 */
export function createShuffledBoard(
  gridSize: PuzzleGridSize,
  emptySolvedIndex: number,
  moves = gridSize * gridSize * 18
): number[] {
  const board = createSolvedBoard(gridSize, emptySolvedIndex);
  let emptyPos = emptySolvedIndex;
  let prevEmptyPos = -1;

  for (let step = 0; step < moves; step++) {
    const r = Math.floor(emptyPos / gridSize);
    const c = emptyPos % gridSize;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push((r - 1) * gridSize + c);
    if (r < gridSize - 1) neighbors.push((r + 1) * gridSize + c);
    if (c > 0) neighbors.push(r * gridSize + (c - 1));
    if (c < gridSize - 1) neighbors.push(r * gridSize + (c + 1));

    const filtered = neighbors.filter(n => n !== prevEmptyPos);
    const pickList = filtered.length > 0 ? filtered : neighbors;
    const nextPos = pickList[Math.floor(Math.random() * pickList.length)];

    board[emptyPos] = board[nextPos];
    board[nextPos] = -1;
    prevEmptyPos = emptyPos;
    emptyPos = nextPos;
  }

  // Ensure it's not accidentally already solved
  if (isBoardSolved(board, emptySolvedIndex)) {
    const r = Math.floor(emptyPos / gridSize);
    const c = emptyPos % gridSize;
    const swapIdx = c > 0 ? r * gridSize + (c - 1) : r * gridSize + (c + 1);
    board[emptyPos] = board[swapIdx];
    board[swapIdx] = -1;
  }

  return board;
}

export function isBoardSolved(board: number[], emptySolvedIndex: number): boolean {
  for (let i = 0; i < board.length; i++) {
    const expected = i === emptySolvedIndex ? -1 : i;
    if (board[i] !== expected) return false;
  }
  return true;
}

/**
 * Generates a 2D preview data URL representing the mapped vectorized image for UI thumbnails.
 */
export function renderMappedPreviewDataUrl(
  colorGrid: PuzzleColorGrid,
  imageColors: VectorizedColorLayer[],
  filaments: FilamentSwatch[],
  emptyCorner: PuzzleEmptyCorner,
  gridSize: PuzzleGridSize
): string {
  const size = 144;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const res = colorGrid.resolution;
  const pxW = size / res;
  const filMap = new Map(filaments.map(f => [f.id, f.hex]));

  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const idx = colorGrid.pixels[y * res + x] ?? 0;
      const layer = imageColors[idx];
      const hex = (layer && filMap.get(layer.mappedFilamentId)) || colorGrid.sourceColors[idx] || '#444';
      ctx.fillStyle = hex;
      ctx.fillRect(Math.floor(x * pxW), Math.floor(y * pxW), Math.ceil(pxW), Math.ceil(pxW));
    }
  }

  // Draw subtle grid lines and empty corner cutout indicator
  const cellW = size / gridSize;
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < gridSize; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cellW, 0);
    ctx.lineTo(i * cellW, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * cellW);
    ctx.lineTo(size, i * cellW);
    ctx.stroke();
  }

  const emptyIdx = getEmptySolvedIndex(gridSize, emptyCorner);
  const er = Math.floor(emptyIdx / gridSize);
  const ec = emptyIdx % gridSize;
  ctx.fillStyle = 'rgba(15,15,20,0.88)';
  ctx.fillRect(ec * cellW + 1, er * cellW + 1, cellW - 2, cellW - 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.setLineDash([3, 3]);
  ctx.strokeRect(ec * cellW + 4, er * cellW + 4, cellW - 8, cellW - 8);

  return canvas.toDataURL('image/png');
}
