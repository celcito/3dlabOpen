import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DraftingTextFont } from './fontLoader';
import {
  SlidingPuzzleConfig,
  GeneratedPuzzleData,
  PuzzleTileVisual,
  PuzzleColorMeshPart,
} from '../types/puzzle';
import { getEmptySolvedIndex, PUZZLE_WHITE_HEX, resolveNumberColorHex } from './puzzleColorUtils';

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
  font: DraftingTextFont,
  sizeMm: number,
  faceSizeMm: number,
  reliefHeight: number,
  zTileTopRel: number,
  uniformScale?: number | null
): THREE.BufferGeometry | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const path = font.getPath(trimmed, 0, 0, 100);
  if (!path || !path.commands || path.commands.length === 0) return null;

  const box = path.getBoundingBox();
  const w = box.x2 - box.x1;
  const h = box.y2 - box.y1;
  if (w <= 0 || h <= 0) return null;

  const targetH = Math.min(sizeMm, faceSizeMm * 0.7);
  const maxW = faceSizeMm * 0.72;
  // Escala comum a todos os rótulos para números e letras terem o mesmo tamanho
  const baseScale = uniformScale && uniformScale > 0 ? uniformScale : Math.min(targetH / h, maxW / w);
  const scale = Math.min(baseScale, maxW / w);
  const bx = (box.x1 + box.x2) / 2;
  const by = (box.y1 + box.y2) / 2;
  const mapPt = (px: number, py: number) => ({
    x: (px - bx) * scale,
    y: -(py - by) * scale,
  });

  const shapePath = new THREE.ShapePath();
  for (const cmd of path.commands) {
    switch (cmd.type) {
      case 'M': {
        const p = mapPt(cmd.x, cmd.y);
        shapePath.moveTo(p.x, p.y);
        break;
      }
      case 'L': {
        const p = mapPt(cmd.x, cmd.y);
        shapePath.lineTo(p.x, p.y);
        break;
      }
      case 'Q': {
        const p1 = mapPt(cmd.x1, cmd.y1);
        const p = mapPt(cmd.x, cmd.y);
        shapePath.quadraticCurveTo(p1.x, p1.y, p.x, p.y);
        break;
      }
      case 'C': {
        const p1 = mapPt(cmd.x1, cmd.y1);
        const p2 = mapPt(cmd.x2, cmd.y2);
        const p = mapPt(cmd.x, cmd.y);
        shapePath.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p.x, p.y);
        break;
      }
    }
  }
  const shapes = (shapePath as unknown as { toShapes: (isCCW: boolean) => THREE.Shape[] }).toShapes(true);
  if (shapes.length === 0) return null;

  // Sem chanfro: o bevel distorce os traços finos e mistura as normais do topo com as laterais
  const raw = new THREE.ExtrudeGeometry(shapes, {
    depth: reliefHeight,
    curveSegments: 20,
    bevelEnabled: false,
  });
  // Bottom stays embedded 0.05 mm in the white background; top rises reliefHeight above it
  raw.translate(0, 0, zTileTopRel + reliefHeight - 0.05);
  return toCreasedNormals(raw, Math.PI / 3);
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
  clearanceMm: number; // folga horizontal entre superfícies em V
  heightMm: number; // peças e moldura têm a mesma altura, apoiadas na mesa
  vDepthMm: number;
  cornerRadiusMm: number;
  shellWidthMm: number;
  faceSizeMm: number;
}

/**
 * Encaixe lingueta/canal em V: cada peça tem lingueta em +X/+Y e canal em -X/-Y.
 * Não há piso nem pinos, então nada é impresso no ar e as peças deslizam em trilhos contínuos.
 */
export function computePuzzleRailMetrics(config: SlidingPuzzleConfig): PuzzleRailMetrics {
  const outerSize = Math.max(60, config.puzzleSizeMm);
  const frameBorder = Math.max(4, Math.min(outerSize * 0.16, config.frameBorderMm));
  const S = (outerSize - frameBorder * 2) / config.gridSize;
  const clearance = Math.max(0.1, Math.min(0.6, config.clearanceMm));
  const heightMm = Math.max(7, config.tileThicknessMm + 2);
  const vDepthMm = Math.min(2.4, (heightMm / 2 - 0.8) / 1.2, S * 0.17, frameBorder - 2.7);
  return {
    tileStepMm: S,
    clearanceMm: clearance,
    heightMm,
    vDepthMm,
    cornerRadiusMm: 1.5,
    shellWidthMm: Math.min(3, frameBorder - vDepthMm - 1.5),
    faceSizeMm: S - clearance,
  };
}

interface Level {
  z: number;
  half: number; // meia largura do retângulo
  shift: number; // deslocamento em X e Y (perfil em V)
  r: number;
}

/** Contorno de retângulo arredondado, CCW, sempre com o mesmo número de pontos. */
function loop({ z, half, shift, r }: Level): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  corners.forEach(([sx, sy], c) => {
    for (let i = 0; i <= 6; i++) {
      const t = ((c + i / 6) * Math.PI) / 2;
      points.push(new THREE.Vector3(
        shift + sx * (half - r) + r * Math.cos(t),
        shift + sy * (half - r) + r * Math.sin(t),
        z
      ));
    }
  });
  return points;
}

/** Malha estanque: sólido (só outer), anel (inner nos mesmos Z) ou caixa com piso (inner começa acima). */
function loft(outer: Level[], inner?: Level[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const walls = (levels: Level[], flip: boolean) => {
    const loops = levels.map(loop);
    for (let k = 0; k < loops.length - 1; k++) {
      const a = loops[k];
      const b = loops[k + 1];
      a.forEach((_, i) => {
        const j = (i + 1) % a.length;
        if (flip) {
          tri(a[i], b[j], a[j]);
          tri(a[i], b[i], b[j]);
        } else {
          tri(a[i], a[j], b[j]);
          tri(a[i], b[j], b[i]);
        }
      });
    }
    return loops;
  };
  const o = walls(outer, false);
  const n = inner ? walls(inner, true) : null;
  const hasFloor = !!inner && inner[0].z > outer[0].z;
  const caps: Array<[THREE.Vector3[], THREE.Vector3[] | null, boolean]> = [
    [o[0], n && !hasFloor ? n[0] : null, false],
    [o[o.length - 1], n ? n[n.length - 1] : null, true],
  ];
  if (n && hasFloor) caps.push([n[0], null, true]); // face superior do piso
  for (const [a, b, top] of caps) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      const faces = b
        ? [[a[i], a[j], b[j]], [a[i], b[j], b[i]]]
        : i > 0 && j > 0 ? [[a[0], a[i], a[j]]] : [];
      for (const [p, q, r] of faces) {
        if (top) tri(p, q, r);
        else tri(p, r, q);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.computeVertexNormals();
  return geom;
}

/** Alturas e deslocamentos do perfil em V (~50°, imprime sem suporte). */
function vProfile(H: number, D: number): Array<{ z: number; shift: number; end: boolean }> {
  const flat = 0.2;
  const rise = D * 1.2;
  return [
    { z: 0, shift: 0, end: true },
    { z: 0.2, shift: 0, end: false },
    { z: H / 2 - flat - rise, shift: 0, end: false },
    { z: H / 2 - flat, shift: D, end: false },
    { z: H / 2 + flat, shift: D, end: false },
    { z: H / 2 + flat + rise, shift: 0, end: false },
    { z: H - 0.2, shift: 0, end: false },
    { z: H, shift: 0, end: true },
  ];
}

/** Rótulo da peça: número sequencial ou letras A–Z (depois AA, AB...). */
function tileLabelText(pieceIndex: number, mode: SlidingPuzzleConfig['tileLabelMode']): string {
  if (mode === 'numbers') return String(pieceIndex + 1);
  let n = pieceIndex;
  let label = '';
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

/** Escala de fonte única calculada pela maior altura entre todos os rótulos. */
function computeUniformLabelScale(
  labels: string[],
  font: DraftingTextFont,
  sizeMm: number,
  faceSizeMm: number
): number | null {
  let maxH = 0;
  for (const label of labels) {
    const path = font.getPath(label, 0, 0, 100);
    if (!path || !path.commands || path.commands.length === 0) continue;
    const box = path.getBoundingBox();
    maxH = Math.max(maxH, box.y2 - box.y1);
  }
  if (maxH <= 0) return null;
  const targetH = Math.min(sizeMm, faceSizeMm * 0.7);
  return targetH / maxH;
}

/** Gera o puzzle deslizante print-in-place: moldura, peças encaixadas em V e cores. */
export function buildPuzzleGeometries(
  config: SlidingPuzzleConfig,
  numberFont?: DraftingTextFont | null
): GeneratedPuzzleData {
  const gridSize = config.gridSize;
  const showNumbers = !!numberFont && config.numberSizeMm > 0;
  const outerSize = Math.max(60, config.puzzleSizeMm);
  const frameBorder = Math.max(4, Math.min(outerSize * 0.16, config.frameBorderMm));
  const innerWellSize = outerSize - frameBorder * 2;
  const metrics = computePuzzleRailMetrics(config);
  const { tileStepMm, clearanceMm, heightMm, vDepthMm, cornerRadiusMm, shellWidthMm, faceSizeMm } = metrics;

  const colorHeight = Math.max(0.25, config.colorLayerHeightMm);
  const emptySolvedIndex = getEmptySolvedIndex(gridSize, config.emptyCorner);
  const wellMinX = -innerWellSize / 2;
  const wellMinY = -innerWellSize / 2;
  const cornerR = Math.min(6, frameBorder * 0.65);
  const profile = vProfile(heightMm, vDepthMm);

  // 1. Moldura interna sem piso: a cavidade segue o mesmo perfil em V das peças
  const frameHalf = outerSize / 2 - shellWidthMm;
  const flat = (half: number, r: number): Level[] =>
    [0, heightMm].map(z => ({ z, half, shift: 0, r }));
  const frameGeometry = loft(
    flat(frameHalf, Math.max(1, cornerR - shellWidthMm)),
    profile.map(p => ({
      z: p.z,
      half: innerWellSize / 2 + clearanceMm / 2 + (p.end ? 0.2 : 0),
      shift: p.shift,
      r: cornerRadiusMm,
    }))
  );
  // Moldura externa com piso (objeto e prato separados): recebe a moldura interna e as peças.
  // O piso fica abaixo de Z = 0, para as peças apoiarem sobre ele na montagem.
  const floorMm = Math.max(1, config.baseThicknessMm);
  const innerHalf = frameHalf + 0.15;
  const innerR = Math.max(1, cornerR - shellWidthMm);
  const shellGeometry = loft(
    [-floorMm, heightMm].map(z => ({ z, half: outerSize / 2, shift: 0, r: cornerR })),
    [0, heightMm].map(z => ({ z, half: innerHalf, shift: 0, r: innerR }))
  );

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

  // 3. Peça base (coordenadas locais, apoiada em Z = 0)
  const zRelTileTop = heightMm;
  const tileBaseTemplate = loft(
    profile.map(p => ({
      z: p.z,
      half: faceSizeMm / 2 - (p.end ? 0.2 : 0),
      shift: p.shift,
      r: cornerRadiusMm,
    }))
  );

  // 4. Build individual tiles & merged world-space color inlay meshes (grouped by normalized hex!)
  const res = Math.max(2, config.colorGrid.resolution);
  const insetMargin = Math.min(0.85, faceSizeMm * 0.032);
  const usableFaceSize = faceSizeMm - insetMargin * 2;
  const cellsPerTile = Math.max(2, Math.round(res / gridSize));
  const samplesPerTile = Math.max(cellsPerTile, Math.min(12, Math.ceil(res / gridSize)));
  const pxW = usableFaceSize / samplesPerTile;
  const pxH = usableFaceSize / samplesPerTile;
  const inlayEmbed = 0.08; // Embed slightly into tile top face for airtight multicolor slicing
  const labelScale = showNumbers
    ? computeUniformLabelScale(
        Array.from({ length: gridSize * gridSize - 1 }, (_, i) => tileLabelText(i, config.tileLabelMode)),
        numberFont!,
        config.numberSizeMm,
        faceSizeMm
      )
    : null;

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
      solvedBaseGeom.translate(worldCenterX, worldCenterY, 0);
      mergedTileBaseGeoms.push(solvedBaseGeom);

      const tileColorGeoms = new Map<string, { filamentId: string; colorHex: string; geoms: THREE.BufferGeometry[] }>();

      // Com números ligados, o topo da peça é branco liso: a imagem não é aplicada
      if (showNumbers) {
        const bgBox = createCenteredBox(
          usableFaceSize,
          usableFaceSize,
          colorHeight + inlayEmbed,
          0,
          0,
          zRelTileTop - inlayEmbed
        );
        tileColorGeoms.set(PUZZLE_WHITE_HEX, {
          filamentId: 'white_bg',
          colorHex: PUZZLE_WHITE_HEX,
          geoms: [bgBox],
        });
        const worldBg = bgBox.clone();
        worldBg.translate(worldCenterX, worldCenterY, 0);
        let globalBg = globalColorGeoms.get(PUZZLE_WHITE_HEX);
        if (!globalBg) {
          globalBg = { filamentId: 'white_bg', name: 'PLA Branco', colorHex: PUZZLE_WHITE_HEX, geoms: [] };
          globalColorGeoms.set(PUZZLE_WHITE_HEX, globalBg);
        }
        globalBg.geoms.push(worldBg);
      }

      for (let sy = 0; !showNumbers && sy < samplesPerTile; sy++) {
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
          worldBox.translate(worldCenterX, worldCenterY, 0);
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

      // Rótulo da peça na ordem de solução (sem contar o espaço vazio), em relevo sobre a arte
      if (showNumbers) {
        const pieceIndex = solvedIndex - (solvedIndex > emptySolvedIndex ? 1 : 0);
        const label = tileLabelText(pieceIndex, config.tileLabelMode);
        const numberGeom = createNumberGeometry(
          label,
          numberFont!,
          config.numberSizeMm,
          faceSizeMm,
          colorHeight,
          zRelTileTop,
          labelScale
        );
        if (numberGeom) {
          const numberHex = resolveNumberColorHex(config.numberColor, config.baseColor);
          let localNumber = tileColorGeoms.get(numberHex);
          if (!localNumber) {
            localNumber = { filamentId: 'numbers', colorHex: numberHex, geoms: [] };
            tileColorGeoms.set(numberHex, localNumber);
          }
          localNumber.geoms.push(numberGeom);

          const worldNumber = numberGeom.clone();
          worldNumber.translate(worldCenterX, worldCenterY, 0);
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

  // No STL único a caixa vai ao lado, na mesa: sobreposta, o piso fundiria com as peças
  const shellBeside = shellGeometry.clone().translate(outerSize + 10, 0, floorMm);
  const allGeomsForCombined = [
    frameGeometry,
    shellBeside,
    mergedTilesBaseGeometry,
    ...colorMeshParts.map(p => p.geometry),
  ];
  const combinedGeometry = safeMerge(allGeomsForCombined);
  shellBeside.dispose();

  const tileTopRelief = showNumbers ? colorHeight * 2 - 0.05 : colorHeight;
  const totalHeight = floorMm + heightMm + tileTopRelief;
  const approxVolCm3 =
    (outerSize * outerSize * floorMm +
      (outerSize * outerSize - innerWellSize * innerWellSize) * heightMm +
      tiles.length * faceSizeMm * faceSizeMm * (heightMm + colorHeight) * 0.8) /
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
    tileOriginZ: 0,
    railOverlapMm: vDepthMm - clearanceMm,
  };
}
