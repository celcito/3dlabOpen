import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import {
  SlidingPuzzleConfig,
  GeneratedPuzzleData,
  PuzzleTileVisual,
  PuzzleColorMeshPart,
} from '../types/puzzle';
import { getEmptySolvedIndex } from './puzzleColorUtils';

function createRoundedRectShape(
  width: number,
  height: number,
  radius: number
): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.4, hh * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  if (r > 0.05) shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  if (r > 0.05) shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  if (r > 0.05) shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  if (r > 0.05) shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function createRoundedRectHolePath(
  width: number,
  height: number,
  radius: number
): THREE.Path {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.35, hh * 0.35);
  const path = new THREE.Path();
  // Clockwise hole inside CCW outer shape
  path.moveTo(-hw + r, -hh);
  if (r > 0.05) path.quadraticCurveTo(-hw, -hh, -hw, -hh + r);
  path.lineTo(-hw, hh - r);
  if (r > 0.05) path.quadraticCurveTo(-hw, hh, -hw + r, hh);
  path.lineTo(hw - r, hh);
  if (r > 0.05) path.quadraticCurveTo(hw, hh, hw, hh - r);
  path.lineTo(hw, -hh + r);
  if (r > 0.05) path.quadraticCurveTo(hw, -hh, hw - r, -hh);
  path.closePath();
  return path;
}

/**
 * Creates a watertight, outward-normal-oriented axis-aligned rectangular frustum
 * (prism whose bottom rectangle [bMinX..bMaxX, bMinY..bMaxY] at z0 connects linearly
 * to top rectangle [tMinX..tMaxX, tMinY..tMaxY] at z1).
 * Perfect for exact 45° self-supporting FDM dovetail rail caps and tile chamfers!
 */
function createFrustumGeometry(
  bMinX: number,
  bMaxX: number,
  bMinY: number,
  bMaxY: number,
  tMinX: number,
  tMaxX: number,
  tMinY: number,
  tMaxY: number,
  z0: number,
  z1: number
): THREE.BufferGeometry {
  // Bottom 4 corners (CCW looking from +Z)
  const v0 = [bMinX, bMinY, z0];
  const v1 = [bMaxX, bMinY, z0];
  const v2 = [bMaxX, bMaxY, z0];
  const v3 = [bMinX, bMaxY, z0];
  // Top 4 corners (CCW looking from +Z)
  const v4 = [tMinX, tMinY, z1];
  const v5 = [tMaxX, tMinY, z1];
  const v6 = [tMaxX, tMaxY, z1];
  const v7 = [tMinX, tMaxY, z1];

  const verts = [v0, v1, v2, v3, v4, v5, v6, v7];
  // 12 triangles with strictly outward winding (verified via right-hand rule):
  const tris: [number, number, number][] = [
    // Bottom face (-Z normal)
    [0, 2, 1],
    [0, 3, 2],
    // Top face (+Z normal)
    [4, 5, 6],
    [4, 6, 7],
    // Front face (-Y normal)
    [0, 1, 5],
    [0, 5, 4],
    // Right face (+X normal)
    [1, 2, 6],
    [1, 6, 5],
    // Back face (+Y normal)
    [2, 3, 7],
    [2, 7, 6],
    // Left face (-X normal)
    [3, 0, 4],
    [3, 4, 7],
  ];

  const positions = new Float32Array(tris.length * 9);
  let ptr = 0;
  for (const [a, b, c] of tris) {
    for (const idx of [a, b, c]) {
      positions[ptr++] = verts[idx][0];
      positions[ptr++] = verts[idx][1];
      positions[ptr++] = verts[idx][2];
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

function createCenteredBox(
  width: number,
  depth: number,
  height: number,
  cx: number,
  cy: number,
  z0: number
): THREE.BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  return createFrustumGeometry(cx - hw, cx + hw, cy - hd, cy + hd, cx - hw, cx + hw, cy - hd, cy + hd, z0, z0 + height);
}

/**
 * Creates the relief number geometry centered on a tile face. The number sits
 * on top of the artwork inlay (embedded 0.05 mm) and rises by `reliefHeight`.
 */
function createNumberGeometry(
  text: string,
  font: Font,
  sizeMm: number,
  faceSizeMm: number,
  reliefHeight: number,
  zTileTopRel: number
): THREE.BufferGeometry | null {
  const raw = new TextGeometry(text, {
    font,
    size: 1,
    depth: reliefHeight,
    curveSegments: 4,
    bevelEnabled: false,
  });
  raw.computeBoundingBox();
  const bbox = raw.boundingBox;
  if (!bbox) {
    raw.dispose();
    return null;
  }
  const w = bbox.max.x - bbox.min.x;
  const h = bbox.max.y - bbox.min.y;
  if (w <= 0 || h <= 0) {
    raw.dispose();
    return null;
  }

  const targetH = Math.min(sizeMm, faceSizeMm * 0.7);
  const scale = Math.min(targetH / h, (faceSizeMm * 0.72) / w);
  raw.translate(-(bbox.min.x + bbox.max.x) / 2, -(bbox.min.y + bbox.max.y) / 2, 0);
  raw.scale(scale, scale, 1);
  raw.translate(0, 0, zTileTopRel + reliefHeight - 0.05);
  return raw;
}

function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = g.index ? g.toNonIndexed() : g.clone();
  for (const attr of Object.keys(nonIdx.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      nonIdx.deleteAttribute(attr);
    }
  }
  if (!nonIdx.getAttribute('normal')) {
    nonIdx.computeVertexNormals();
  }
  return nonIdx;
}

function safeMerge(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geoms
    .filter(g => g && g.getAttribute('position') && g.getAttribute('position').count >= 3)
    .map(normalizeForMerge);

  if (normalized.length === 0) {
    return new THREE.BoxGeometry(1, 1, 1);
  }
  if (normalized.length === 1) {
    normalized[0].computeBoundingBox();
    normalized[0].computeBoundingSphere();
    return normalized[0];
  }

  const merged = mergeGeometries(normalized, false);
  normalized.forEach(g => g.dispose());
  if (!merged) {
    return new THREE.BoxGeometry(1, 1, 1);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export interface PuzzleRailMetrics {
  tileStepMm: number;
  clearanceMm: number;
  rStem: number;
  rCap: number;
  railOverlapMm: number;
  footSizeMm: number;
  neckSizeMm: number;
  faceSizeMm: number;
  zFloorTop: number;
  zFootBottom: number;
  zFootTop: number;
  zCapFlareStart: number;
  zCapFlareEnd: number;
  zCapTop: number;
  zChamferStart: number;
  zTileTop: number;
  wallTopZ: number;
}

/**
 * Computes exact collision-free, print-in-place concealed T-rail metrics
 * that physically trap every sliding tile inside the tray in both X and Y
 * (including center tiles on 3×3, 4×4, and 5×5 boards) so tiles NEVER fall out
 * even when the tray is flipped upside down.
 */
export function computePuzzleRailMetrics(config: SlidingPuzzleConfig): PuzzleRailMetrics {
  const gridSize = config.gridSize;
  const outerSize = Math.max(60, config.puzzleSizeMm);
  const frameBorder = Math.max(4, Math.min(outerSize * 0.16, config.frameBorderMm));
  const innerWellSize = outerSize - frameBorder * 2;
  const S = innerWellSize / gridSize;
  const clearance = Math.max(0.2, Math.min(S * 0.04, config.clearanceMm));

  // Concealed corner dovetail/mushroom rail posts placed at every grid intersection (k*S, m*S)
  const rStem = Number(Math.max(0.85, Math.min(1.25, S * 0.036)).toFixed(3));
  const railOverlap = Number(Math.max(0.95, Math.min(1.5, S * 0.046)).toFixed(3));
  const rCap = Number((rStem + clearance + railOverlap).toFixed(3));

  // Tile horizontal footprints (strictly non-colliding during BOTH X and Y slides):
  const footSizeMm = Math.max(4, S - 2 * (rStem + clearance));
  const neckSizeMm = Math.max(3, S - 2 * (rCap + clearance));
  const faceSizeMm = Math.max(5, S - 2 * clearance);

  // Vertical Z stack (clean 45° self-supporting overhangs, breakaway print-in-place floor gap):
  const baseThickness = Math.max(1.4, config.baseThicknessMm);
  const zFloorTop = baseThickness;
  // Vertical print-in-place gaps must fit at least 2 empty layers (0.2-0.3 mm
  // layer heights), otherwise the tile's first layer bonds to the floor/caps.
  const zGapFloor = Math.max(0.6, Math.min(1.0, clearance * 1.6));
  const zGapRail = Math.max(0.6, Math.min(1.0, clearance * 1.6));

  const footH = Math.max(1.3, Math.min(2.0, config.tileThicknessMm * 0.3));
  const zFootBottom = zFloorTop + zGapFloor;
  const zFootTop = zFootBottom + footH;

  // Rail cap flares out at exact 45° angle from rStem to rCap (zero supports needed!)
  const zCapFlareStart = zFootTop + zGapRail;
  const capFlareH = rCap - rStem;
  const zCapFlareEnd = zCapFlareStart + capFlareH;
  const capTopH = 0.55;
  const zCapTop = zCapFlareEnd + capTopH;

  // Tile upper face flares cleanly above ALL rail caps (hides rails completely from top view!)
  const zChamferStart = zCapTop + zGapRail;
  const faceFlareH = Math.max(1.6, Math.min(2.6, rCap * 0.82));
  const faceTopH = Math.max(1.0, Math.min(2.2, config.tileThicknessMm * 0.28));
  const zTileTop = zChamferStart + faceFlareH + faceTopH;

  const colorHeight = Math.max(0.25, config.colorLayerHeightMm);
  const wallTopZ = zTileTop + colorHeight * 0.4;

  return {
    tileStepMm: S,
    clearanceMm: clearance,
    rStem,
    rCap,
    railOverlapMm: railOverlap,
    footSizeMm,
    neckSizeMm,
    faceSizeMm,
    zFloorTop,
    zFootBottom,
    zFootTop,
    zCapFlareStart,
    zCapFlareEnd,
    zCapTop,
    zChamferStart,
    zTileTop,
    wallTopZ,
  };
}

/**
 * Generates the complete 3D-printable Sliding Puzzle with REAL mechanical captive rails:
 * - Outer tray frame (`frameGeometry`) with floor, walls, AND (N+1)×(N+1) concealed 45° mushroom/dovetail rail posts
 * - Individual interlocking tiles (`tiles`) with lower captive foot + narrow neck + chamfered full-size face
 * - Merged color inlay parts grouped by deduplicated mapped filament (`colorMeshParts`)
 *   sitting embedded 0.05mm into the tile top face for rock-solid multicolor 3MF slicing
 */
export function buildPuzzleGeometries(
  config: SlidingPuzzleConfig,
  numberFont?: Font | null
): GeneratedPuzzleData {
  const gridSize = config.gridSize;
  const showNumbers = !!numberFont && config.numberSizeMm > 0;
  const outerSize = Math.max(60, config.puzzleSizeMm);
  const frameBorder = Math.max(4, Math.min(outerSize * 0.16, config.frameBorderMm));
  const innerWellSize = outerSize - frameBorder * 2;
  const metrics = computePuzzleRailMetrics(config);
  const {
    tileStepMm,
    rStem,
    rCap,
    footSizeMm,
    neckSizeMm,
    faceSizeMm,
    zFloorTop,
    zFootBottom,
    zFootTop,
    zCapFlareStart,
    zCapFlareEnd,
    zCapTop,
    zChamferStart,
    zTileTop,
    wallTopZ,
  } = metrics;

  const colorHeight = Math.max(0.25, config.colorLayerHeightMm);
  const emptySolvedIndex = getEmptySolvedIndex(gridSize, config.emptyCorner);
  const wellMinX = -innerWellSize / 2;
  const wellMaxX = innerWellSize / 2;
  const wellMinY = -innerWellSize / 2;
  const wellMaxY = innerWellSize / 2;

  // 1. Frame tray floor + outer walls
  const frameParts: THREE.BufferGeometry[] = [];
  const cornerR = Math.min(6, frameBorder * 0.65);

  const floorShape = createRoundedRectShape(outerSize, outerSize, cornerR);
  const floorGeom = new THREE.ExtrudeGeometry(floorShape, {
    depth: zFloorTop,
    bevelEnabled: false,
    curveSegments: 8,
  });
  frameParts.push(floorGeom);

  // Degrau de encaixe da moldura externa: crista no perímetro do piso e
  // sulco correspondente na face inferior da moldura, para alinhar na colagem.
  const shellStepH = Math.min(0.8, zFloorTop * 0.45);
  const shellOuterInset = 1.2;
  const shellRimWidth = 1.3;
  const shellFit = 0.15;
  const rimOuterSize = outerSize - 2 * shellOuterInset;
  const rimInnerSize = rimOuterSize - 2 * shellRimWidth;
  const rimRadius = Math.max(0.35, cornerR - shellOuterInset);
  const grooveOuterSize = rimOuterSize + 2 * shellFit;
  const grooveInnerSize = rimInnerSize - 2 * shellFit;
  const grooveRadius = Math.max(0.35, rimRadius + shellFit);

  // Crista no piso (sobe shellStepH acima do piso)
  const rimShape = createRoundedRectShape(rimOuterSize, rimOuterSize, rimRadius);
  rimShape.holes.push(
    createRoundedRectHolePath(rimInnerSize, rimInnerSize, Math.max(0.35, rimRadius - shellRimWidth))
  );
  const rimGeom = new THREE.ExtrudeGeometry(rimShape, {
    depth: shellStepH,
    bevelEnabled: false,
    curveSegments: 8,
  });
  rimGeom.translate(0, 0, zFloorTop);
  frameParts.push(rimGeom);

  // Moldura externa (objeto e prato separados): anel superior + anel externo
  // e anel interno inferiores, que deixam o sulco do degrau na face de baixo
  const shellParts: THREE.BufferGeometry[] = [];
  const wallShape = createRoundedRectShape(outerSize, outerSize, cornerR);
  // Crisp square inner well hole (tiny 0.35mm radius so perimeter tiles match cleanly)
  wallShape.holes.push(createRoundedRectHolePath(innerWellSize, innerWellSize, 0.35));
  const wallGeom = new THREE.ExtrudeGeometry(wallShape, {
    depth: Math.max(2, wallTopZ - zFloorTop - shellStepH),
    bevelEnabled: false,
    curveSegments: 8,
  });
  wallGeom.translate(0, 0, zFloorTop + shellStepH);
  shellParts.push(wallGeom);

  const shellLowerOuterShape = createRoundedRectShape(outerSize, outerSize, cornerR);
  shellLowerOuterShape.holes.push(
    createRoundedRectHolePath(grooveOuterSize, grooveOuterSize, grooveRadius)
  );
  const shellLowerOuterGeom = new THREE.ExtrudeGeometry(shellLowerOuterShape, {
    depth: shellStepH,
    bevelEnabled: false,
    curveSegments: 8,
  });
  shellLowerOuterGeom.translate(0, 0, zFloorTop);
  shellParts.push(shellLowerOuterGeom);

  const shellLowerInnerShape = createRoundedRectShape(grooveInnerSize, grooveInnerSize, grooveRadius);
  shellLowerInnerShape.holes.push(createRoundedRectHolePath(innerWellSize, innerWellSize, 0.35));
  const shellLowerInnerGeom = new THREE.ExtrudeGeometry(shellLowerInnerShape, {
    depth: shellStepH,
    bevelEnabled: false,
    curveSegments: 8,
  });
  shellLowerInnerGeom.translate(0, 0, zFloorTop);
  shellParts.push(shellLowerInnerGeom);

  const shellGeometry = safeMerge(shellParts);
  shellParts.forEach(g => g.dispose());

  // 1B. Concealed grid of (N+1)×(N+1) 45° mushroom/dovetail rail posts anchored to the floor!
  // Clamped to well bounds (with 0.4mm embed into perimeter walls) so outer frame stays spotless.
  const wallEmbed = 0.4;
  for (let row = 0; row <= gridSize; row++) {
    const py = wellMinY + row * tileStepMm;
    for (let col = 0; col <= gridSize; col++) {
      const px = wellMinX + col * tileStepMm;

      // Clamp bounds cleanly against outer walls (with embed into wall where touching perimeter)
      const stemMinX = col === 0 ? wellMinX - wallEmbed : px - rStem;
      const stemMaxX = col === gridSize ? wellMaxX + wallEmbed : px + rStem;
      const stemMinY = row === 0 ? wellMinY - wallEmbed : py - rStem;
      const stemMaxY = row === gridSize ? wellMaxY + wallEmbed : py + rStem;

      const capMinX = col === 0 ? wellMinX - wallEmbed : px - rCap;
      const capMaxX = col === gridSize ? wellMaxX + wallEmbed : px + rCap;
      const capMinY = row === 0 ? wellMinY - wallEmbed : py - rCap;
      const capMaxY = row === gridSize ? wellMaxY + wallEmbed : py + rCap;

      // Lower stem (embedded 0.2mm into tray floor so slicer unions cleanly)
      frameParts.push(
        createFrustumGeometry(
          stemMinX,
          stemMaxX,
          stemMinY,
          stemMaxY,
          stemMinX,
          stemMaxX,
          stemMinY,
          stemMaxY,
          zFloorTop - 0.2,
          zCapFlareStart
        )
      );

      // 45° self-supporting flare from rStem to rCap
      frameParts.push(
        createFrustumGeometry(
          stemMinX,
          stemMaxX,
          stemMinY,
          stemMaxY,
          capMinX,
          capMaxX,
          capMinY,
          capMaxY,
          zCapFlareStart,
          zCapFlareEnd
        )
      );

      // Solid top cap lip
      frameParts.push(
        createFrustumGeometry(
          capMinX,
          capMaxX,
          capMinY,
          capMaxY,
          capMinX,
          capMaxX,
          capMinY,
          capMaxY,
          zCapFlareEnd,
          zCapTop
        )
      );
    }
  }

  const frameGeometry = safeMerge(frameParts);
  frameParts.forEach(g => g.dispose());

  // 2. Map source color index -> assigned filament swatch, deduplicated by hex so
  // multiple image layers mapped to the same filament share ONE color part & AMS slot!
  const filamentById = new Map(config.filamentColors.map(f => [f.id, f]));
  const colorIdxToFilament = config.colorGrid.sourceColors.map((srcHex, idx) => {
    const layer = config.imageColors[idx];
    const fil = layer ? filamentById.get(layer.mappedFilamentId) : undefined;
    if (fil) {
      return {
        id: fil.id,
        name: fil.name,
        hex: fil.hex.trim().toUpperCase(),
      };
    }
    return {
      id: `unmapped_${idx}`,
      name: `Cor ${idx + 1}`,
      hex: srcHex.trim().toUpperCase(),
    };
  });

  // 3. Shared interlocking tile base template (local coordinates, centered at 0,0,
  // bottom sitting at Z = 0 relative to zFootBottom -> shifts smoothly to zFootBottom in world!)
  const zRelFootTop = zFootTop - zFootBottom;
  const zRelChamferStart = zChamferStart - zFootBottom;
  const zRelTileTop = zTileTop - zFootBottom;
  const faceFlareH = Math.max(1.6, Math.min(2.6, rCap * 0.82));
  const zRelFaceFlatStart = zRelChamferStart + faceFlareH;

  const tileBaseParts: THREE.BufferGeometry[] = [
    // Lower captive wide foot (tucked underneath ALL 4 corner rail caps!)
    createCenteredBox(footSizeMm, footSizeMm, zRelFootTop, 0, 0, 0),
    // Narrow neck column sliding freely between the rail caps in X and Y
    createCenteredBox(
      neckSizeMm,
      neckSizeMm,
      zRelChamferStart - zRelFootTop + 0.05,
      0,
      0,
      zRelFootTop - 0.05
    ),
    // Chamfered flare expanding above ALL rail caps to full crisp tile face
    createFrustumGeometry(
      -neckSizeMm / 2,
      neckSizeMm / 2,
      -neckSizeMm / 2,
      neckSizeMm / 2,
      -faceSizeMm / 2,
      faceSizeMm / 2,
      -faceSizeMm / 2,
      faceSizeMm / 2,
      zRelChamferStart,
      zRelFaceFlatStart
    ),
    // Full crisp square top face (hides rails cleanly from top view!)
    createCenteredBox(faceSizeMm, faceSizeMm, zRelTileTop - zRelFaceFlatStart, 0, 0, zRelFaceFlatStart),
  ];

  const tileBaseTemplate = safeMerge(tileBaseParts);
  tileBaseParts.forEach(g => g.dispose());

  // 4. Build individual tiles & merged world-space color inlay meshes (grouped by normalized hex!)
  const res = Math.max(2, config.colorGrid.resolution);
  const insetMargin = Math.min(0.85, faceSizeMm * 0.032);
  const usableFaceSize = faceSizeMm - insetMargin * 2;
  const cellsPerTile = Math.max(2, Math.round(res / gridSize));
  const samplesPerTile = Math.max(cellsPerTile, Math.min(12, Math.ceil(res / gridSize)));
  const pxW = usableFaceSize / samplesPerTile;
  const pxH = usableFaceSize / samplesPerTile;
  const inlayEmbed = 0.08; // Embed slightly into tile top face for airtight multicolor slicing

  const tiles: PuzzleTileVisual[] = [];
  const mergedTileBaseGeoms: THREE.BufferGeometry[] = [];
  const globalColorGeoms = new Map<
    string,
    { filamentId: string; name: string; colorHex: string; geoms: THREE.BufferGeometry[] }
  >();

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const solvedIndex = row * gridSize + col;
      if (solvedIndex === emptySolvedIndex) continue;

      const worldCenterX = wellMinX + (col + 0.5) * tileStepMm;
      // Row 0 is TOP (+Y), Row N-1 is BOTTOM (-Y)
      const worldCenterY = wellMinY + (gridSize - 1 - row + 0.5) * tileStepMm;

      const localBaseGeom = tileBaseTemplate.clone();
      const solvedBaseGeom = localBaseGeom.clone();
      solvedBaseGeom.translate(worldCenterX, worldCenterY, zFootBottom);
      mergedTileBaseGeoms.push(solvedBaseGeom);

      const tileColorGeoms = new Map<string, { filamentId: string; colorHex: string; geoms: THREE.BufferGeometry[] }>();

      for (let sy = 0; sy < samplesPerTile; sy++) {
        const normY = (row + (sy + 0.5) / samplesPerTile) / gridSize;
        const srcY = Math.min(res - 1, Math.max(0, Math.floor(normY * res)));

        let runStart = 0;
        let currentKey = '';
        let currentFilId = '';
        let currentFilName = '';
        let currentFilHex = '';

        const flushRun = (endCol: number) => {
          if (!currentKey || endCol <= runStart) return;
          const runLen = endCol - runStart;
          const rectW = runLen * pxW + 0.03;
          const rectH = pxH + 0.03;
          const cx = -usableFaceSize / 2 + (runStart + runLen / 2) * pxW;
          const cy = usableFaceSize / 2 - (sy + 0.5) * pxH;

          const box = createCenteredBox(
            rectW,
            rectH,
            colorHeight + inlayEmbed,
            cx,
            cy,
            zRelTileTop - inlayEmbed
          );

          let localEntry = tileColorGeoms.get(currentKey);
          if (!localEntry) {
            localEntry = { filamentId: currentFilId, colorHex: currentFilHex, geoms: [] };
            tileColorGeoms.set(currentKey, localEntry);
          }
          localEntry.geoms.push(box);

          const worldBox = box.clone();
          worldBox.translate(worldCenterX, worldCenterY, zFootBottom);
          let globalEntry = globalColorGeoms.get(currentKey);
          if (!globalEntry) {
            globalEntry = {
              filamentId: currentFilId,
              name: currentFilName,
              colorHex: currentFilHex,
              geoms: [],
            };
            globalColorGeoms.set(currentKey, globalEntry);
          }
          globalEntry.geoms.push(worldBox);
        };

        for (let sx = 0; sx < samplesPerTile; sx++) {
          const normX = (col + (sx + 0.5) / samplesPerTile) / gridSize;
          const srcX = Math.min(res - 1, Math.max(0, Math.floor(normX * res)));
          const colorIdx = config.colorGrid.pixels[srcY * res + srcX] ?? 0;
          const fil = colorIdxToFilament[colorIdx] ?? colorIdxToFilament[0];
          const filHex = (fil?.hex ?? '#F8FAFC').trim().toUpperCase();
          const key = filHex; // Group strictly by final printed filament hex!

          if (sx === 0) {
            runStart = 0;
            currentKey = key;
            currentFilId = fil?.id ?? 'default';
            currentFilName = fil?.name ?? 'Cor';
            currentFilHex = filHex;
          } else if (key !== currentKey) {
            flushRun(sx);
            runStart = sx;
            currentKey = key;
            currentFilId = fil?.id ?? 'default';
            currentFilName = fil?.name ?? 'Cor';
            currentFilHex = filHex;
          }
        }
        flushRun(samplesPerTile);
      }

      // Número da peça na ordem de solução (sem contar o espaço vazio), em relevo sobre a arte
      if (showNumbers) {
        const pieceNumber = solvedIndex - (solvedIndex > emptySolvedIndex ? 1 : 0) + 1;
        const numberGeom = createNumberGeometry(
          String(pieceNumber),
          numberFont!,
          config.numberSizeMm,
          faceSizeMm,
          colorHeight,
          zRelTileTop
        );
        if (numberGeom) {
          const numberHex = config.numberColor.trim().toUpperCase();
          let localNumber = tileColorGeoms.get(numberHex);
          if (!localNumber) {
            localNumber = { filamentId: 'numbers', colorHex: numberHex, geoms: [] };
            tileColorGeoms.set(numberHex, localNumber);
          }
          localNumber.geoms.push(numberGeom);

          const worldNumber = numberGeom.clone();
          worldNumber.translate(worldCenterX, worldCenterY, zFootBottom);
          let globalNumber = globalColorGeoms.get(numberHex);
          if (!globalNumber) {
            globalNumber = { filamentId: 'numbers', name: 'Números', colorHex: numberHex, geoms: [] };
            globalColorGeoms.set(numberHex, globalNumber);
          }
          globalNumber.geoms.push(worldNumber);
        }
      }

      const colorParts: PuzzleTileVisual['colorParts'] = [];
      tileColorGeoms.forEach(entry => {
        const merged = safeMerge(entry.geoms);
        entry.geoms.forEach(g => g.dispose());
        colorParts.push({
          filamentId: entry.filamentId,
          colorHex: entry.colorHex,
          geometry: merged,
        });
      });

      tiles.push({
        solvedIndex,
        solvedRow: row,
        solvedCol: col,
        baseGeometry: localBaseGeom,
        colorParts,
      });
    }
  }

  tileBaseTemplate.dispose();

  const mergedTilesBaseGeometry = safeMerge(mergedTileBaseGeoms);
  mergedTileBaseGeoms.forEach(g => g.dispose());

  const colorMeshParts: PuzzleColorMeshPart[] = [];
  globalColorGeoms.forEach(entry => {
    const merged = safeMerge(entry.geoms);
    entry.geoms.forEach(g => g.dispose());
    colorMeshParts.push({
      filamentId: entry.filamentId,
      name: entry.name,
      colorHex: entry.colorHex,
      geometry: merged,
    });
  });

  const allGeomsForCombined = [
    frameGeometry,
    shellGeometry,
    mergedTilesBaseGeometry,
    ...colorMeshParts.map(p => p.geometry),
  ];
  const combinedGeometry = safeMerge(allGeomsForCombined);

  const tileTopRelief = showNumbers ? colorHeight * 2 - 0.05 : colorHeight;
  const totalHeight = Math.max(wallTopZ, zTileTop + tileTopRelief);
  const approxVolCm3 =
    (outerSize * outerSize * zFloorTop +
      (outerSize * outerSize - innerWellSize * innerWellSize) * (wallTopZ - zFloorTop) +
      tiles.length * (faceSizeMm * faceSizeMm * (zTileTop - zFootBottom) * 0.8 + faceSizeMm * faceSizeMm * colorHeight * 0.8)) /
    1000;
  const estimatedWeightGrams = Math.round(approxVolCm3 * 0.52 * 1.24);
  const estimatedPrintTimeMinutes = Math.max(25, Math.round(estimatedWeightGrams * 2.2));

  return {
    frameGeometry,
    shellGeometry,
    tiles,
    mergedTilesBaseGeometry,
    colorMeshParts,
    combinedGeometry,
    dimensions: {
      outerWidth: Number(outerSize.toFixed(1)),
      outerDepth: Number(outerSize.toFixed(1)),
      totalHeight: Number(totalHeight.toFixed(1)),
      tileSize: Number(faceSizeMm.toFixed(1)),
      tileCount: tiles.length,
      innerWellSize: Number(innerWellSize.toFixed(1)),
      estimatedWeightGrams,
      estimatedPrintTimeMinutes,
    },
    tileStepMm,
    wellMinX,
    wellMinY,
    emptySolvedIndex,
    tileOriginZ: zFootBottom,
    railOverlapMm: metrics.railOverlapMm,
  };
}
