import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'opentype.js';
import { buildPuzzleGeometries } from '../utils/puzzleGeometryBuilder';
import {
  DEFAULT_FILAMENT_PALETTE,
  PUZZLE_PRESETS,
  PUZZLE_WHITE_HEX,
  getPresetPuzzleData,
} from '../utils/puzzleColorUtils';

const toBuffer = (b: Buffer) =>
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('buildPuzzleGeometries com números', () => {
  it('mantém a face branca de todas as peças na cor exportada', () => {
    const data = getPresetPuzzleData(PUZZLE_PRESETS[0].id, DEFAULT_FILAMENT_PALETTE);
    const model = buildPuzzleGeometries(
      {
        gridSize: 3,
        puzzleSizeMm: 120,
        frameBorderMm: 8,
        tileThicknessMm: 5,
        baseThicknessMm: 2.2,
        colorLayerHeightMm: 0.6,
        clearanceMm: 0.35,
        numberSizeMm: 10,
        numberColor: '#000000',
        tileLabelMode: 'numbers',
        emptyCorner: 'bottom_right',
        baseColor: '#18181B',
        colorGrid: data.colorGrid,
        imageColors: data.imageColors,
        filamentColors: DEFAULT_FILAMENT_PALETTE,
      } as Parameters<typeof buildPuzzleGeometries>[0],
      parse(toBuffer(readFileSync('public/fonts/Poppins.ttf')))
    );

    const white = model.colorMeshParts.find(p => p.colorHex === PUZZLE_WHITE_HEX)!;
    white.geometry.computeBoundingBox();
    const { min, max } = white.geometry.boundingBox!;

    // 8 faces: a união cobre a grade inteira, não só a última peça
    expect(max.x - min.x).toBeGreaterThan(model.tileStepMm * 2);
    expect(max.y - min.y).toBeGreaterThan(model.tileStepMm * 2);
  });
});
