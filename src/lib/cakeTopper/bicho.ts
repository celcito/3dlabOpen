import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import type { PlaquePart } from "./plaque";
import { buildBichoNameGeometry, type BichoNameOptions } from "./bichoText";

/**
 * Peça de bicho do Topo de Bolo: o SVG traz o desenho completo (bicho sentado
 * na plaquinha do nome) já "fatiado" por cor. Cada cor vira uma peça própria,
 * encaixada lado a lado — é o que permite imprimir colorido e manter o nome na
 * placa, sem a placa do app por baixo.
 */
export interface BichoLayer {
  color: string;
  shapes: THREE.Shape[];
}

export interface BichoLayout {
  layers: BichoLayer[];
  /** Largura total da peça (mm) — a altura sai da proporção do desenho. */
  widthMm: number;
  heightMm: number;
  /** Área livre da placa do desenho, onde o nome é encaixado. */
  plate: { widthMm: number; heightMm: number; centerYMm: number };
}

/** Até quanto da altura (fração) a placa pode ocupar na base do desenho. */
const PLATE_MAX_BAND = 0.34;
/** Folga lateral do nome dentro da placa. */
const PLATE_SIDE_MARGIN = 0.94;
/** Abaixo deste encaixe o nome encolhe demais: vale a pena tentar duas linhas. */
const TWO_LINE_FIT = 0.82;

/** Largura da silhueta (todos os contornos) numa linha horizontal `y`. */
function rowWidth(contours: THREE.Vector2[][], y: number): number {
  let min = Infinity;
  let max = -Infinity;
  for (const poly of contours) {
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if ((a.y > y) !== (b.y > y)) {
        const x = a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
        if (x < min) min = x;
        if (x > max) max = x;
      }
    }
  }
  return max > min ? max - min : 0;
}

/**
 * A placa do desenho é a faixa de baixo: ela é mais larga que o bicho e
 * termina onde a silhueta estreita. Medir a silhueta (e não o path de uma cor)
 * funciona mesmo quando a placa tem a mesma cor do bicho, como no leão.
 */
function findPlate(contours: THREE.Vector2[][], heightMm: number): BichoLayout["plate"] {
  const bottom = -heightMm / 2;
  const step = heightMm / 240;
  const baseWidth = rowWidth(contours, bottom + step * 2);
  let plateTop = bottom + heightMm * 0.2;

  for (let y = bottom + step * 2; y <= bottom + heightMm * PLATE_MAX_BAND; y += step) {
    if (rowWidth(contours, y) < baseWidth * 0.93) break;
    plateTop = y;
  }

  const plateHeight = Math.max(step * 2, plateTop - bottom);
  const plateWidth = rowWidth(contours, bottom + plateHeight / 2) * PLATE_SIDE_MARGIN;
  return {
    widthMm: plateWidth,
    heightMm: plateHeight,
    centerYMm: bottom + plateHeight / 2,
  };
}

/**
 * Lê o SVG do bicho em mm, centrado na origem (y para cima).
 * `null` quando o SVG não tem nenhuma forma preenchida.
 */
export function buildBichoLayout(svgMarkup: string, widthMm: number): BichoLayout | null {
  if (!svgMarkup || !svgMarkup.trim() || !(widthMm > 0)) return null;

  let paths: ReturnType<SVGLoader["parse"]>["paths"];
  try {
    paths = new SVGLoader().parse(svgMarkup).paths;
  } catch {
    return null;
  }

  const box = new THREE.Box2();
  const parsed: Array<{ color: string; shapes: THREE.Shape[] }> = [];
  for (const path of paths) {
    const fill = (path.userData as { style?: { fill?: string } } | undefined)?.style?.fill;
    if (!fill || fill === "none") continue;
    const shapes = path.toShapes();
    if (shapes.length === 0) continue;
    for (const shape of shapes) {
      for (const point of shape.getPoints(8)) box.expandByPoint(point);
    }
    parsed.push({ color: fill, shapes });
  }
  if (parsed.length === 0 || box.isEmpty()) return null;

  const size = new THREE.Vector2();
  box.getSize(size);
  const scale = widthMm / (size.x || 1);
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  // SVG é y-para-baixo; a peça (e o export) usam y-para-cima.
  const toMm = (p: THREE.Vector2) => new THREE.Vector2((p.x - cx) * scale, -(p.y - cy) * scale);

  const contours: THREE.Vector2[][] = [];
  const layers: BichoLayer[] = parsed.map(({ color, shapes }) => ({
    color,
    shapes: shapes.map((shape) => {
      const contour = shape.getPoints(10).map(toMm);
      const holes = shape.holes.map((hole) => hole.getPoints(10).map(toMm));
      contours.push(contour, ...holes);
      const out = new THREE.Shape(contour);
      out.holes = holes.map((hole) => new THREE.Path(hole));
      return out;
    }),
  }));

  const heightMm = size.y * scale;
  return { layers, widthMm, heightMm, plate: findPlate(contours, heightMm) };
}

/** Uma part por cor, todas na mesma altura (as cores se encaixam lado a lado). */
export function buildBichoLayerParts(layout: BichoLayout, thicknessMm: number): PlaquePart[] {
  return layout.layers.map((layer, index) => {
    const geometry = new THREE.ExtrudeGeometry(layer.shapes, {
      depth: thicknessMm,
      bevelEnabled: false,
      steps: 1,
    });
    geometry.computeVertexNormals();
    return { geoms: [geometry], name: `cor-${index + 1}`, color: layer.color };
  });
}

/** Fator uniforme (≤ 1) para o nome caber na placa do desenho. */
export function plateFitScale(
  textWidth: number,
  textHeight: number,
  plate: BichoLayout["plate"]
): number {
  if (!(textWidth > 0) || !(textHeight > 0)) return 1;
  return Math.min((plate.widthMm * 0.86) / textWidth, (plate.heightMm * 0.68) / textHeight, 1);
}

/** Divide o nome em duas linhas no espaço mais próximo do meio. */
function splitNameInTwo(text: string): string[] | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;

  let bestBreak = 1;
  let bestDiff = Infinity;
  for (let k = 1; k < words.length; k++) {
    const left = words.slice(0, k).join(" ").length;
    const right = words.slice(k).join(" ").length;
    const diff = Math.abs(left - right);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestBreak = k;
    }
  }
  return [words.slice(0, bestBreak).join(" "), words.slice(bestBreak).join(" ")];
}

/**
 * Nome encaixado na placa do desenho: tenta uma linha e, quando ela precisaria
 * encolher demais, tenta duas e nunca fica com a que deixa a letra menor. A
 * geometria já sai reduzida.
 */
export async function buildBichoNameForPlate(
  text: string,
  opts: BichoNameOptions,
  plate: BichoLayout["plate"]
): Promise<{ geometry: THREE.BufferGeometry; lines: string[]; fit: number } | null> {
  const single = await buildBichoNameGeometry(text, opts);
  if (!single) return null;

  let geometry = single.geometry;
  let lines = [text.trim()];
  let fit = plateFitScale(single.width, single.height, plate);

  const split = splitNameInTwo(text);
  if (split && fit < TWO_LINE_FIT) {
    const doubled = await buildBichoNameGeometry(split.join("\n"), opts);
    if (doubled) {
      const doubledFit = plateFitScale(doubled.width, doubled.height, plate);
      // Na placa larga e baixa as duas opções costumam empatar em tamanho; nesse
      // caso vale a duas linhas (até 1% menor), que usa melhor a área.
      if (doubledFit >= fit * 0.99) {
        geometry.dispose();
        geometry = doubled.geometry;
        lines = split;
        fit = doubledFit;
      } else {
        doubled.geometry.dispose();
      }
    }
  }

  if (fit < 1) geometry.scale(fit, fit, 1);
  return { geometry, lines, fit };
}
