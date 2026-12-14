import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { subtract, union } from '../../../lib/csg';
import type { FlexiNameConfig, GeneratedFlexiName } from '../../types/flexiName';
import { blockPaddingMm, layoutBlocks, reliefDepthMm } from './layout';

const FONT_URL = '/roboto-three.json';
const MAX_LETTERS = 14;
const MAX_CORNER_RADIUS_MM = 2.4;
const LOOP_OVERLAP_MM = 1.4;
/** Quanto a letra entra no bloco, para o relevo ficar numa só peça (mm). */
const RELIEF_EMBED_MM = 0.6;

let fontPromise: Promise<Font> | null = null;

/** Carrega (uma vez) a fonte usada nas letras. */
export function loadFlexiNameFont(): Promise<Font> {
  if (!fontPromise) {
    fontPromise = new Promise<Font>((resolve, reject) => {
      new FontLoader().load(
        FONT_URL,
        resolve,
        undefined,
        () => reject(new Error('Falha ao carregar a fonte das letras'))
      );
    });
  }
  return fontPromise;
}

/** Sem espaços nem quebras: cada letra é uma peça. */
export function normalizeName(text: string): string {
  return text.replace(/\s+/g, '').slice(0, MAX_LETTERS);
}

/** Escala que faz a altura das maiúsculas ser `letterHeight` mm. */
function letterScale(font: Font, letterHeight: number): number {
  const probe = new TextGeometry('H', {
    font,
    size: 1,
    depth: 0.01,
    curveSegments: 4,
    bevelEnabled: false,
  });
  probe.computeBoundingBox();
  const bb = probe.boundingBox;
  const height = bb ? bb.max.y - bb.min.y : 0.71;
  probe.dispose();
  return letterHeight / (height > 1e-3 ? height : 0.71);
}

interface Ink {
  geometry: THREE.BufferGeometry;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Letra extrudida com a linha de base em y = 0. */
function makeInk(char: string, font: Font, scale: number, depth: number): Ink {
  const geometry = new TextGeometry(char, {
    font,
    size: scale,
    depth,
    curveSegments: 8,
    bevelEnabled: false,
  });
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  return { geometry, minX: bb.min.x, maxX: bb.max.x, minY: bb.min.y, maxY: bb.max.y };
}

export interface FlexiBlockPlan {
  char: string;
  /** Canto esquerdo do bloco (mm). */
  x: number;
  /** Largura do bloco, com a margem em volta da letra (mm). */
  width: number;
  /** Altura do bloco, igual em todas as peças (mm). */
  height: number;
  /** Letra em relevo por cima do bloco, pronta para a prévia. */
  letter: THREE.BufferGeometry;
}

/**
 * Distribui as letras em blocos do mesmo tamanho.
 * A letra fica sempre dentro do bloco: a margem em volta é igual dos dois lados.
 */
export function planFlexiLinks(config: FlexiNameConfig, font: Font): FlexiBlockPlan[] {
  const chars = Array.from(normalizeName(config.text));
  if (chars.length === 0) return [];

  const scale = letterScale(font, config.letterHeight);
  const pad = blockPaddingMm(config.pinDiameter);
  const thickness = config.bodyThickness;
  const relief = reliefDepthMm(thickness);
  const inks = chars.map((char) => ({ char, ink: makeInk(char, font, scale, relief) }));

  // Linha de base comum: a letra mais alta e a mais funda cabem no bloco.
  const ascent = Math.max(config.letterHeight, ...inks.map((item) => item.ink.maxY));
  const descent = Math.max(0, ...inks.map((item) => -item.ink.minY));
  const height = ascent + descent + 2 * pad;
  const baselineY = pad + descent;

  const widths = inks.map(
    (item) => Math.max(0.2, item.ink.maxX - item.ink.minX) + 2 * pad
  );
  const xs = layoutBlocks(widths, config.jointGap);

  return inks.map((item, index) => {
    const left = xs[index] + pad - item.ink.minX;
    // A letra nasce dentro do bloco e sai para fora: o relevo fica ligado à peça.
    const letter = makeInk(item.char, font, scale, relief + RELIEF_EMBED_MM).geometry;
    letter.translate(left, baselineY, thickness - RELIEF_EMBED_MM);
    return {
      char: item.char,
      x: xs[index],
      width: widths[index],
      height,
      letter,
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
export function makeBlockGeometry(plan: FlexiBlockPlan, thickness: number): THREE.BufferGeometry {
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
    bevelEnabled: false,
    curveSegments: 24,
  });
  geom.translate(plan.x, 0, 0);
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
 * Gera as peças finais: um bloco por letra, com a letra em relevo no topo,
 * as dobradiças pino/encaixe e a argola opcional.
 */
export async function generateFlexiNameModel(
  config: FlexiNameConfig,
  fontOverride?: Font
): Promise<GeneratedFlexiName> {
  const font = fontOverride ?? (await loadFlexiNameFont());
  const plans = planFlexiLinks(config, font);
  if (plans.length === 0) throw new Error('Escreva o nome do chaveiro.');

  const thickness = config.bodyThickness;
  const blockHeight = plans[0].height;
  const solids = plans.map((plan) =>
    union(makeBlockGeometry(plan, thickness), plan.letter)
  );

  // Dobradiças: pino no bloco da esquerda, encaixe no da direita.
  const tolerance = Math.max(0.15, config.pinDiameter * 0.08);
  const embed = Math.max(2, config.pinDiameter);
  const jointY = blockHeight / 2;
  for (let i = 0; i < plans.length - 1; i++) {
    const rightEnd = plans[i].x + plans[i].width;
    const pegLength = config.jointGap + 2 * embed;
    const pegStart = rightEnd - embed;
    const peg = pegCylinder(
      config.pinDiameter / 2,
      pegLength,
      pegStart,
      jointY,
      thickness / 2
    );
    const socket = pegCylinder(
      config.pinDiameter / 2 + tolerance,
      pegLength + tolerance,
      pegStart,
      jointY,
      thickness / 2
    );
    solids[i] = union(solids[i], peg);
    solids[i + 1] = subtract(solids[i + 1], socket);
  }

  // Argola na ponta esquerda do primeiro bloco.
  if (config.loopEnabled) {
    const holeR = config.loopHoleDiameter / 2;
    const outerR = holeR + config.loopWallThickness;
    const cx = plans[0].x + LOOP_OVERLAP_MM - outerR;
    const cy = blockHeight / 2;
    const disc = new THREE.CylinderGeometry(outerR, outerR, thickness, 48);
    disc.rotateX(Math.PI / 2);
    disc.translate(cx, cy, thickness / 2);
    const hole = new THREE.CylinderGeometry(holeR, holeR, thickness + 6, 32);
    hole.rotateX(Math.PI / 2);
    hole.translate(cx, cy, thickness / 2);
    solids[0] = subtract(union(solids[0], disc), hole);
  }

  const box = new THREE.Box3();
  for (const geom of solids) {
    geom.computeBoundingBox();
    box.union(geom.boundingBox!);
  }
  const centerX = (box.min.x + box.max.x) / 2;
  const minZ = box.min.z;
  for (const geom of solids) geom.translate(-centerX, 0, -minZ);

  const totalBox = new THREE.Box3();
  let volumeMm3 = 0;
  for (const geom of solids) {
    geom.computeBoundingBox();
    totalBox.union(geom.boundingBox!);
    volumeMm3 += geometryVolumeMm3(geom);
  }
  const size = new THREE.Vector3();
  totalBox.getSize(size);
  const volumeCm3 = Math.max(0.5, Number((volumeMm3 / 1000).toFixed(1)));
  const weightGrams = Number((volumeCm3 * 1.24).toFixed(1));

  return {
    links: plans.map((plan, index) => ({
      name: `Letra_${index + 1}_${plan.char}`,
      geometry: solids[index],
    })),
    dimensions: {
      dimX: Number(size.x.toFixed(1)),
      dimY: Number(size.y.toFixed(1)),
      dimZ: Number(size.z.toFixed(1)),
      volumeCm3,
      weightGrams,
      printTimeMinutes: Math.max(10, Math.round(weightGrams * 2.8 + 8)),
    },
  };
}
