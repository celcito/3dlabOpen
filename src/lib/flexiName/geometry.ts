import * as THREE from 'three';
import { subtract, union } from '../../../lib/csg';
import type {
  FlexiLink,
  FlexiNameConfig,
  GeneratedFlexiName,
} from '../../types/flexiName';
import { blockPaddingMm, layoutBlocks, reliefLayerStepMm } from './layout';
import {
  buildThreeShapes,
  computeEnclosedEmptyMask,
  extractContoursFromImageData,
  punchMask,
  type Point2D,
} from '../pencilTopper/contourExtractor';
import { ensureGoogleFont } from '../fonts/googleFonts';
import { flattenBottomBevel } from '../keychain/bevel';

/** Mesma resolução do Chaveiro com Nome: 1 px = 0,05 mm. */
const pxPerMm = 20;
const mmPerPixel = 1 / pxPerMm;
const MAX_LETTERS = 14;
const MAX_CORNER_RADIUS_MM = 2.4;
const LOOP_OVERLAP_MM = 1.4;

/** Sem espaços nem quebras: cada letra é uma peça. */
export function normalizeName(text: string): string {
  return text.replace(/\s+/g, '').slice(0, MAX_LETTERS);
}

/** Estilo da fonte do canvas, igual ao do Chaveiro com Nome. */
async function resolveFontStyle(config: FlexiNameConfig): Promise<string> {
  const fontPx = Math.max(10, config.letterHeight) * pxPerMm;
  try {
    await ensureGoogleFont(config.fontFamily);
    if (typeof document !== 'undefined' && document.fonts) {
      await document.fonts.load(`${fontPx}px "${config.fontFamily}"`);
      await document.fonts.load(`bold ${fontPx}px "${config.fontFamily}"`);
    }
  } catch {
    // fica a fonte do sistema
  }
  return `${fontPx}px "${config.fontFamily}", sans-serif`;
}

interface LetterCanvas {
  width: number;
  height: number;
  /** X do centro da letra no canvas. */
  originX: number;
  /** Y da linha de base no canvas. */
  baselineY: number;
}

/** Área de desenho de uma letra, com margem para o traço e para os descendentes. */
function letterCanvas(fontPx: number): LetterCanvas {
  const margin = Math.ceil(fontPx * 0.5) + 8;
  return {
    width: Math.ceil(fontPx * 1.5) + margin * 2,
    height: Math.ceil(fontPx * 2) + margin * 2,
    originX: Math.ceil(fontPx * 1.5) / 2 + margin,
    baselineY: margin + fontPx * 1.25,
  };
}

/** Desenha a letra no canvas; `dilationMm` > 0 engorda o traço (camada do contorno). */
function drawLetter(
  ctx: CanvasRenderingContext2D,
  char: string,
  fontStyle: string,
  size: LetterCanvas,
  dilationMm: number
): void {
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.font = fontStyle;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dilationMm > 0.01) {
    ctx.lineWidth = dilationMm * 2 * pxPerMm;
    ctx.strokeText(char, size.originX, size.baselineY);
  }
  ctx.fillText(char, size.originX, size.baselineY);
}

function contoursBox(contours: Point2D[][]): THREE.Box2 {
  const box = new THREE.Box2(
    new THREE.Vector2(Infinity, Infinity),
    new THREE.Vector2(-Infinity, -Infinity)
  );
  for (const contour of contours) {
    for (const point of contour) {
      box.min.x = Math.min(box.min.x, point.x);
      box.min.y = Math.min(box.min.y, point.y);
      box.max.x = Math.max(box.max.x, point.x);
      box.max.y = Math.max(box.max.y, point.y);
    }
  }
  if (!Number.isFinite(box.min.x)) return new THREE.Box2();
  return box;
}

export interface FlexiReliefPlan {
  color: string;
  shapes: THREE.Shape[];
  box: THREE.Box2;
}

export interface FlexiLetterPlan {
  char: string;
  /** Canto esquerdo do bloco (mm). */
  x: number;
  /** Largura do bloco, com a margem em volta da letra (mm). */
  width: number;
  /** Altura do bloco, igual em todas as peças (mm). */
  height: number;
  /** Deslocamento da letra para dentro do bloco (mm). */
  shiftX: number;
  /** Linha de base da letra dentro do bloco (mm). */
  shiftY: number;
  /** Camadas do relevo, da base (mais larga) para o topo. */
  layers: FlexiReliefPlan[];
}

/**
 * Desenha cada letra num canvas, como o Chaveiro com Nome, e devolve as camadas
 * do relevo já posicionadas dentro do bloco da letra.
 */
export function planFlexiLetters(config: FlexiNameConfig, fontStyle: string): FlexiLetterPlan[] {
  const chars = Array.from(normalizeName(config.text));
  if (chars.length === 0) return [];

  const fontPx = Math.max(10, config.letterHeight) * pxPerMm;
  const size = letterCanvas(fontPx);
  const pad = blockPaddingMm(config.pinDiameter);
  const layerCount = Math.min(3, Math.max(1, Math.round(config.nameLayerCount)));
  const step = reliefLayerStepMm(layerCount, config.nameLayerStep, pad);
  const colors = [
    config.reliefColor3 ?? '#632CE5',
    config.reliefColor2 ?? '#F9FAFB',
    config.reliefColor,
  ].slice(3 - layerCount);

  const perChar = chars.map((char) => {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Falha ao inicializar Canvas 2D');

    // Contadores (buracos das letras) vêm da letra sem dilatação.
    drawLetter(ctx, char, fontStyle, size, 0);
    const counterMask = computeEnclosedEmptyMask(
      ctx.getImageData(0, 0, size.width, size.height)
    );

    const layers: FlexiReliefPlan[] = [];
    for (let index = 0; index < layerCount; index++) {
      const dilationMm = step * (layerCount - 1 - index);
      drawLetter(ctx, char, fontStyle, size, dilationMm);
      const imgData = ctx.getImageData(0, 0, size.width, size.height);
      punchMask(imgData, counterMask);
      const contours = extractContoursFromImageData(
        imgData,
        mmPerPixel,
        size.originX,
        size.baselineY,
        0.06,
        { resimplifyMm: 0.02 }
      );
      const shapes = buildThreeShapes(contours.outer, contours.holes);
      layers.push({ color: colors[index], shapes, box: contoursBox(contours.outer) });
    }
    return { char, layers };
  }).filter((item) => item.layers.some((layer) => layer.shapes.length > 0));

  if (perChar.length === 0) return [];

  // Linha de base comum: o bloco tem a altura da letra mais alta e da mais funda.
  let ascent = 0;
  let descent = 0;
  for (const item of perChar) {
    for (const layer of item.layers) {
      ascent = Math.max(ascent, layer.box.max.y);
      descent = Math.max(descent, -layer.box.min.y);
    }
  }
  if (ascent <= 0) ascent = Math.max(1, config.letterHeight);
  const height = ascent + descent + 2 * pad;
  const baseY = pad + descent;

  const widths = perChar.map((item) => {
    const widest = Math.max(...item.layers.map((layer) => layer.box.max.x - layer.box.min.x));
    return Math.max(0.2, widest) + 2 * pad;
  });
  const xs = layoutBlocks(widths, config.jointGap);

  return perChar.map((item, index) => {
    // A camada mais larga (base) fica centrada no bloco.
    const baseBox = item.layers[0].box;
    const centerX = (baseBox.min.x + baseBox.max.x) / 2;
    return {
      char: item.char,
      x: xs[index],
      width: widths[index],
      height,
      shiftX: xs[index] + widths[index] / 2 - centerX,
      shiftY: baseY,
      layers: item.layers,
    };
  });
}

/** Cilindro deitado no eixo X, já na posição final. */
function pegCylinder(radius: number, length: number, fromX: number, y: number, z: number) {
  const geom = new THREE.CylinderGeometry(radius, radius, length, 24);
  geom.rotateZ(Math.PI / 2);
  geom.translate(fromX + length / 2, y, z);
  return geom;
}

/** Bloco da letra: retângulo de cantos redondos, da espessura pedida. */
export function makeBlockGeometry(
  plan: FlexiLetterPlan,
  thickness: number,
  bevelThickness: number
): THREE.BufferGeometry {
  const w = plan.width;
  const h = plan.height;
  const r = Math.max(0.01, Math.min(MAX_CORNER_RADIUS_MM, w / 2 - 0.01, h / 2 - 0.01));
  const shape = new THREE.Shape();
  shape.moveTo(r, 0);
  shape.lineTo(w - r, 0);
  shape.absarc(w - r, r, r, -Math.PI / 2, 0, false);
  shape.lineTo(w, h - r);
  shape.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  shape.lineTo(r, h);
  shape.absarc(r, h - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(0, r);
  shape.absarc(r, r, r, Math.PI, (Math.PI * 3) / 2, false);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness,
    bevelSize: Math.min(0.3, bevelThickness),
    bevelSegments: 4,
    curveSegments: 24,
  });
  // Corpo apoiado na mesa: z mínimo = 0.
  geom.translate(plan.x, 0, bevelThickness);
  return geom;
}

function geometryVolumeMm3(geometry: THREE.BufferGeometry): number {
  const geom = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geom.attributes.position;
  let volume = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
    const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1);
    const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2);
    volume +=
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx);
  }
  return Math.abs(volume / 6);
}

/**
 * Gera as peças finais: um bloco articulado por letra, com a letra em relevo
 * por cima (igual ao Chaveiro com Nome), as dobradiças pino/encaixe e a argola.
 */
export async function generateFlexiNameModel(
  config: FlexiNameConfig
): Promise<GeneratedFlexiName> {
  const fontStyle = await resolveFontStyle(config);
  const plans = planFlexiLetters(config, fontStyle);
  if (plans.length === 0) throw new Error('Escreva o nome do chaveiro.');

  const thickness = Math.max(1.5, config.bodyThickness);
  const reliefThickness = Math.max(0.8, config.reliefThickness);
  const letterHeight = config.letterHeight || 15;
  const blockHeight = plans[0].height;

  // Chanfros iguais aos do Chaveiro com Nome.
  const baseBevelThickness = Math.min(0.4, letterHeight * 0.025);
  const reliefBevelThickness = Math.min(0.3, letterHeight * 0.02);
  const bodyTopZ = thickness + 2 * baseBevelThickness;

  const layers = plans[0].layers.length;
  const layerDepth = reliefThickness / layers;
  const layerBevelThickness = Math.min(reliefBevelThickness, layerDepth * 0.5);
  const layerExtrudeDepth = layerDepth - layerBevelThickness;

  const blocks = plans.map((plan) => makeBlockGeometry(plan, thickness, baseBevelThickness));
  const reliefGeoms = plans.map((plan) =>
    plan.layers.map((layer, layerIndex) => {
      const geom = new THREE.ExtrudeGeometry(layer.shapes, {
        depth: layerExtrudeDepth,
        bevelEnabled: true,
        bevelThickness: layerBevelThickness,
        bevelSize: Math.min(0.25, letterHeight * 0.017),
        bevelSegments: 4,
      });
      flattenBottomBevel(geom);
      geom.translate(plan.shiftX, plan.shiftY, bodyTopZ + layerIndex * layerDepth);
      return geom;
    })
  );

  // Dobradiças: pino no bloco da esquerda, encaixe no da direita.
  const tolerance = Math.max(0.15, config.pinDiameter * 0.08);
  const embed = Math.max(2, config.pinDiameter);
  const jointY = blockHeight / 2;
  const jointZ = (thickness + 2 * baseBevelThickness) / 2;
  for (let i = 0; i < plans.length - 1; i++) {
    const rightEnd = plans[i].x + plans[i].width;
    const pegLength = config.jointGap + 2 * embed;
    const pegStart = rightEnd - embed;
    const peg = pegCylinder(config.pinDiameter / 2, pegLength, pegStart, jointY, jointZ);
    const socket = pegCylinder(
      config.pinDiameter / 2 + tolerance,
      pegLength + tolerance,
      pegStart,
      jointY,
      jointZ
    );
    blocks[i] = union(blocks[i], peg);
    blocks[i + 1] = subtract(blocks[i + 1], socket);
  }

  // Argola na ponta esquerda do primeiro bloco.
  if (config.loopEnabled) {
    const holeR = config.loopHoleDiameter / 2;
    const outerR = holeR + config.loopWallThickness;
    const cx = plans[0].x + LOOP_OVERLAP_MM - outerR;
    const cy = blockHeight / 2;
    const disc = new THREE.CylinderGeometry(outerR, outerR, thickness, 48);
    disc.rotateX(Math.PI / 2);
    disc.translate(cx, cy, thickness / 2 + baseBevelThickness);
    const hole = new THREE.CylinderGeometry(holeR, holeR, thickness + 6, 32);
    hole.rotateX(Math.PI / 2);
    hole.translate(cx, cy, thickness / 2 + baseBevelThickness);
    blocks[0] = subtract(union(blocks[0], disc), hole);
  }

  const everything = [...blocks, ...reliefGeoms.flat()];
  const box = new THREE.Box3();
  for (const geom of everything) {
    geom.computeBoundingBox();
    box.union(geom.boundingBox!);
  }
  const center = new THREE.Vector3();
  box.getCenter(center);
  const minZ = box.min.z;
  for (const geom of everything) geom.translate(-center.x, -center.y, -minZ);

  const totalBox = new THREE.Box3();
  let volumeMm3 = 0;
  for (const geom of everything) {
    geom.computeBoundingBox();
    totalBox.union(geom.boundingBox!);
    volumeMm3 += geometryVolumeMm3(geom);
  }
  const size = new THREE.Vector3();
  totalBox.getSize(size);
  const volumeCm3 = Math.max(0.5, Number((volumeMm3 / 1000).toFixed(1)));
  const weightGrams = Number((volumeCm3 * 1.24).toFixed(1));

  const layerCount = layers;
  const links: FlexiLink[] = plans.map((plan, index) => ({
    name: `Bloco_${index + 1}_${plan.char}`,
    block: blocks[index],
    relief: plan.layers.map((layer, layerIndex) => ({
      name:
        layerIndex === layerCount - 1
          ? `Nome_em_Relevo_${plan.char}`
          : `Camada_${layerIndex + 1}_do_Nome_${plan.char}`,
      geometry: reliefGeoms[index][layerIndex],
      color: layer.color,
    })),
  }));

  return {
    links,
    dimensions: {
      dimX: Number(size.x.toFixed(1)),
      dimY: Number(size.y.toFixed(1)),
      dimZ: Number(size.z.toFixed(1)),
      volumeCm3,
      weightGrams,
      printTimeMinutes: Math.max(12, Math.round(weightGrams * 2.8 + 8)),
    },
  };
}
