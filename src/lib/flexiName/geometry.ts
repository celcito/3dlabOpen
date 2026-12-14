import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { subtract, union } from '../../../lib/csg';
import type { FlexiNameConfig, GeneratedFlexiName } from '../../types/flexiName';
import { barHeightMm, layoutLinks, linkTabMm } from './layout';

const FONT_URL = '/roboto-three.json';
const MAX_LETTERS = 14;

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

function makeLetter(
  char: string,
  font: Font,
  scale: number,
  thickness: number
): { geom: THREE.BufferGeometry; width: number } {
  const geom = new TextGeometry(char, {
    font,
    size: scale,
    depth: thickness,
    curveSegments: 8,
    bevelEnabled: false,
  });
  geom.computeBoundingBox();
  const bb = geom.boundingBox!;
  const width = Math.max(0.2, bb.max.x - bb.min.x);
  // Canto inferior esquerdo da tinta na origem; a barra fica por baixo.
  geom.translate(-bb.min.x, -bb.min.y, 0);
  return { geom, width };
}

export interface FlexiLinkPlan {
  char: string;
  /** Canto esquerdo da barra (mm). */
  x: number;
  /** Comprimento da barra, incluindo as duas pontas (mm). */
  barWidth: number;
  /** Letra já posicionada sobre a barra. */
  letter: THREE.BufferGeometry;
}

/**
 * Distribui as letras numa linha. Devolve o que a prévia e a exportação
 * precisam: a letra pronta e a barra onde a dobradiça entra.
 */
export function planFlexiLinks(config: FlexiNameConfig, font: Font): FlexiLinkPlan[] {
  const chars = Array.from(normalizeName(config.text));
  if (chars.length === 0) return [];

  const scale = letterScale(font, config.letterHeight);
  const barH = barHeightMm(config.pinDiameter);
  const tab = linkTabMm(config.pinDiameter);
  const built = chars.map((char) => ({ char, ...makeLetter(char, font, scale, config.bodyThickness) }));
  const xs = layoutLinks(built.map((item) => item.width), tab, config.jointGap);

  return built.map((item, index) => {
    // A letra assenta em cima da barra.
    item.geom.translate(xs[index], barH, 0);
    return {
      char: item.char,
      x: xs[index] - tab,
      barWidth: item.width + 2 * tab,
      letter: item.geom,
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

/** Barra da letra: fita chata com pontas redondas, da espessura pedida. */
export function makeBarGeometry(
  plan: FlexiLinkPlan,
  barH: number,
  thickness: number
): THREE.BufferGeometry {
  const radius = barH / 2;
  const straight = Math.max(0.01, plan.barWidth / 2 - radius);
  const shape = new THREE.Shape();
  shape.moveTo(-straight, -radius);
  shape.lineTo(straight, -radius);
  shape.absarc(straight, 0, radius, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-straight, radius);
  shape.absarc(-straight, 0, radius, Math.PI / 2, (Math.PI * 3) / 2, false);
  const bar = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 24,
  });
  bar.translate(plan.x + plan.barWidth / 2, barH / 2, 0);
  return bar;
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
 * Gera as peças finais: cada letra com a sua barra, as dobradiças
 * pino/encaixe do Flexi Creator e a argola opcional.
 */
export async function generateFlexiNameModel(
  config: FlexiNameConfig,
  fontOverride?: Font
): Promise<GeneratedFlexiName> {
  const font = fontOverride ?? (await loadFlexiNameFont());
  const plans = planFlexiLinks(config, font);
  if (plans.length === 0) throw new Error('Escreva o nome do chaveiro.');

  const barH = barHeightMm(config.pinDiameter);
  const tab = linkTabMm(config.pinDiameter);
  const thickness = config.bodyThickness;
  const solids = plans.map((plan) => union(plan.letter, makeBarGeometry(plan, barH, thickness)));

  // Dobradiças: pino na letra da esquerda, encaixe na da direita.
  const tolerance = Math.max(0.15, config.pinDiameter * 0.08);
  const embed = tab * 0.8;
  for (let i = 0; i < plans.length - 1; i++) {
    const rightEnd = plans[i].x + plans[i].barWidth;
    const pegStart = rightEnd - config.pinDiameter;
    const pegLength = config.jointGap + config.pinDiameter + embed;
    const peg = pegCylinder(
      config.pinDiameter / 2,
      pegLength,
      pegStart,
      barH / 2,
      thickness / 2
    );
    const socket = pegCylinder(
      config.pinDiameter / 2 + tolerance,
      pegLength + tolerance,
      pegStart,
      barH / 2,
      thickness / 2
    );
    solids[i] = union(solids[i], peg);
    solids[i + 1] = subtract(solids[i + 1], socket);
  }

  // Argola na ponta esquerda da primeira letra.
  if (config.loopEnabled) {
    const holeR = config.loopHoleDiameter / 2;
    const outerR = holeR + config.loopWallThickness;
    const cx = plans[0].x + 1.4 - outerR;
    // Centro na altura que deixa a argola apoiada na mesa, sem saltar para baixo da barra.
    const cy = Math.max(barH / 2, outerR);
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
