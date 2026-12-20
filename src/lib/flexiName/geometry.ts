import * as THREE from 'three';
import { subtract, union } from '../../../lib/csg';
import type {
  FlexiLink,
  FlexiNameConfig,
  GeneratedFlexiName,
} from '../../types/flexiName';
import { blockPaddingMm, layoutBlocks, reliefLayerStepMm } from './layout';
import { computeJointParts, type FlexiJointParts, type JointBox } from './joint';
import {
  buildThreeShapes,
  computeEnclosedEmptyMask,
  extractContoursFromImageData,
  punchMask,
  type Point2D,
} from '../pencilTopper/contourExtractor';
import { ensureGoogleFont } from '../fonts/googleFonts';
import { flattenBottomBevel } from '../keychain/bevel';
import { drawSymbol } from '../pencilTopper/symbols';

/** Mesma resolução do Chaveiro com Nome: 1 px = 0,05 mm. */
const pxPerMm = 20;
const mmPerPixel = 1 / pxPerMm;
const MAX_LETTERS = 14;
const MAX_CORNER_RADIUS_MM = 2.4;
const LOOP_OVERLAP_MM = 1.4;
const CANVAS_ALPHA_THRESHOLD = 120;
/** Fontes com um só peso: o negrito sintético fecharia os filetes internos. */
const CURSIVE_OR_DISPLAY_FONTS = ['Pacifico', 'Lobster', 'Dancing Script', 'Chewy', 'Bangers', 'SEGA LOGO FONT', 'Pricedown'];

/** Espessura da fonte limitada ao intervalo do controlo (0.5 a 2.0). */
function fontScaleOf(config: FlexiNameConfig): number {
  return Math.min(2, Math.max(0.5, config.fontWeightScale || 1));
}

/** Contorno (mm) que todas as camadas do relevo recebem, igual ao Chaveiro com Nome. */
function reliefDilationMm(config: FlexiNameConfig): number {
  if (config.fontFamily === 'SEGA LOGO FONT') return 0;
  return (fontScaleOf(config) - 0.5) * 0.4;
}

/** Escapa os caracteres especiais de XML nos nomes dos objetos do 3MF. */
function xmlSafe(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Sem espaços nem quebras: cada letra é uma peça. */
export function normalizeName(text: string): string {
  return text.replace(/\s+/g, '').slice(0, MAX_LETTERS);
}

/** Estilo da fonte do canvas, igual ao do Chaveiro com Nome. */
async function resolveFontStyle(config: FlexiNameConfig): Promise<string> {
  const fontPx = Math.max(10, config.letterHeight) * pxPerMm;
  try {
    if (!config.customFontName) await ensureGoogleFont(config.fontFamily);
    if (typeof document !== 'undefined' && document.fonts) {
      await document.fonts.load(`${fontPx}px "${config.fontFamily}"`);
      await document.fonts.load(`bold ${fontPx}px "${config.fontFamily}"`);
    }
  } catch {
    // fica a fonte do sistema
  }
  const weight =
    CURSIVE_OR_DISPLAY_FONTS.includes(config.fontFamily) || fontScaleOf(config) <= 1
      ? 'normal'
      : 'bold';
  return `${weight} ${fontPx}px "${config.fontFamily}", sans-serif`;
}

/** Imagem de ícone personalizado já recortada à silhueta. */
export interface FlexiCustomIcon {
  image: CanvasImageSource;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Falha ao carregar imagem do ícone'));
    img.src = src;
  });
}

/** Recorta a margem transparente para a silhueta ocupar a caixa inteira. */
function trimImageAlpha(img: HTMLImageElement): FlexiCustomIcon {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return { image: img, width: w, height: h };

  const probe = document.createElement('canvas');
  probe.width = w;
  probe.height = h;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  if (!pctx) return { image: img, width: w, height: h };
  pctx.drawImage(img, 0, 0);
  const data = pctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] <= CANVAS_ALPHA_THRESHOLD) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0 || (minX === 0 && minY === 0 && maxX === w - 1 && maxY === h - 1)) {
    return { image: img, width: w, height: h };
  }

  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const dst = document.createElement('canvas');
  dst.width = cw;
  dst.height = ch;
  const dctx = dst.getContext('2d');
  if (!dctx) return { image: img, width: w, height: h };
  dctx.drawImage(img, -minX, -minY);
  return { image: dst, width: cw, height: ch };
}

/** Carrega e recorta o ícone personalizado; devolve null se a imagem falhar. */
async function loadCustomIcon(url: string): Promise<FlexiCustomIcon | null> {
  try {
    return trimImageAlpha(await loadImage(url));
  } catch (err) {
    console.warn('Ícone personalizado indisponível, usando símbolo preset:', err);
    return null;
  }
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

/** Peça a desenhar no canvas: uma letra ou um ícone. */
interface FlexiPiece {
  label: string;
  /** O ícone é centrado no bloco; as letras partem da linha de base comum. */
  isIcon: boolean;
  size: LetterCanvas;
  draw: (ctx: CanvasRenderingContext2D, dilationMm: number) => void;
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
 * Desenha cada letra e cada ícone num canvas, como o Chaveiro com Nome, e
 * devolve as camadas do relevo já posicionadas dentro do bloco de cada peça.
 * O ícone escolhido vira um bloco próprio, na posição pedida.
 */
export function planFlexiLetters(
  config: FlexiNameConfig,
  fontStyle: string,
  customIcon: FlexiCustomIcon | null = null
): FlexiLetterPlan[] {
  const chars = Array.from(normalizeName(config.text));
  if (chars.length === 0) return [];

  const fontPx = Math.max(10, config.letterHeight) * pxPerMm;
  const size = letterCanvas(fontPx);
  const pad = blockPaddingMm(config.tongueWidth);
  const layerCount = Math.min(3, Math.max(1, Math.round(config.nameLayerCount)));
  const baseDilation = reliefDilationMm(config);
  const step = reliefLayerStepMm(layerCount, config.nameLayerStep, pad, baseDilation);
  const colors = [
    config.reliefColor3 ?? '#632CE5',
    config.reliefColor2 ?? '#F9FAFB',
    config.reliefColor,
  ].slice(3 - layerCount);

  // Ícone: personalizado (imagem) ou símbolo preset; cada um é uma peça articulada.
  const symbolPx = fontPx * 0.85;
  const iconSide = Math.ceil(symbolPx * 1.5);
  const iconSize: LetterCanvas = {
    width: iconSide,
    height: iconSide,
    originX: iconSide / 2,
    baselineY: iconSide / 2,
  };
  const hasCustomIcon = !!customIcon;
  const hasPresetSymbol = !hasCustomIcon && !!config.symbolId && config.symbolId !== 'none';
  const hasIcon = hasCustomIcon || hasPresetSymbol;
  const symbolPosition = config.symbolPosition || 'left';
  const showIconLeft = hasIcon && (symbolPosition === 'left' || symbolPosition === 'both');
  const showIconRight = hasIcon && (symbolPosition === 'right' || symbolPosition === 'both');
  const symbolIdRight = config.symbolIdRight || config.symbolId;

  const makeIconPiece = (symbolId: string): FlexiPiece => {
    let drawWidth = symbolPx;
    let drawHeight = symbolPx;
    if (customIcon && customIcon.width > 0 && customIcon.height > 0) {
      const scale = Math.min(symbolPx / customIcon.width, symbolPx / customIcon.height);
      drawWidth = customIcon.width * scale;
      drawHeight = customIcon.height * scale;
    }
    return {
      label: `Icone_${symbolId}`,
      isIcon: true,
      size: iconSize,
      draw: (ctx, dilationMm) => {
        ctx.clearRect(0, 0, iconSize.width, iconSize.height);
        if (customIcon) {
          const dx = iconSize.originX - drawWidth / 2;
          const dy = iconSize.baselineY - drawHeight / 2;
          const outlinePx = dilationMm > 0.01 ? dilationMm * pxPerMm : 0;
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(customIcon.image, dx, dy, drawWidth, drawHeight);
          // Dilatação por deslocamentos circulares: não erode traços finos.
          if (outlinePx > 0) {
            for (let i = 0; i < 16; i++) {
              const angle = (i / 16) * Math.PI * 2;
              ctx.drawImage(
                customIcon.image,
                dx + Math.cos(angle) * outlinePx,
                dy + Math.sin(angle) * outlinePx,
                drawWidth,
                drawHeight
              );
            }
          }
          ctx.restore();
        } else {
          drawSymbol(
            ctx,
            symbolId,
            iconSize.originX,
            iconSize.baselineY,
            symbolPx,
            dilationMm > 0.01 ? dilationMm * pxPerMm : 0
          );
        }
      },
    };
  };

  const pieces: FlexiPiece[] = [];
  if (showIconLeft) pieces.push(makeIconPiece(config.symbolId));
  for (const char of chars) {
    pieces.push({
      label: char,
      isIcon: false,
      size,
      draw: (ctx, dilationMm) => drawLetter(ctx, char, fontStyle, size, dilationMm),
    });
  }
  if (showIconRight) pieces.push(makeIconPiece(symbolIdRight));

  const perPiece = pieces
    .map((piece) => {
      const canvas = document.createElement('canvas');
      canvas.width = piece.size.width;
      canvas.height = piece.size.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Falha ao inicializar Canvas 2D');

      // Contadores (buracos das letras e dos ícones) vêm do desenho sem dilatação.
      piece.draw(ctx, 0);
      const counterMask = computeEnclosedEmptyMask(
        ctx.getImageData(0, 0, piece.size.width, piece.size.height)
      );

      const layers: FlexiReliefPlan[] = [];
      for (let index = 0; index < layerCount; index++) {
        const dilationMm = baseDilation + step * (layerCount - 1 - index);
        piece.draw(ctx, dilationMm);
        const imgData = ctx.getImageData(0, 0, piece.size.width, piece.size.height);
        punchMask(imgData, counterMask);
        const contours = extractContoursFromImageData(
          imgData,
          mmPerPixel,
          piece.size.originX,
          piece.size.baselineY,
          0.06,
          { resimplifyMm: 0.02 }
        );
        const shapes = buildThreeShapes(contours.outer, contours.holes);
        layers.push({ color: colors[index], shapes, box: contoursBox(contours.outer) });
      }
      return { char: piece.label, isIcon: piece.isIcon, layers };
    })
    .filter((item) => item.layers.some((layer) => layer.shapes.length > 0));

  if (perPiece.length === 0) return [];

  // Linha de base comum das letras: o bloco tem a altura da letra mais alta e da mais funda.
  let ascent = 0;
  let descent = 0;
  let iconSpan = 0;
  for (const item of perPiece) {
    for (const layer of item.layers) {
      if (item.isIcon) {
        iconSpan = Math.max(iconSpan, layer.box.max.y - layer.box.min.y);
      } else {
        ascent = Math.max(ascent, layer.box.max.y);
        descent = Math.max(descent, -layer.box.min.y);
      }
    }
  }
  if (ascent <= 0) ascent = Math.max(1, config.letterHeight);
  // Altura: a maior entre as letras e o ícone (com a margem), para o bloco não crescer.
  const lettersSpan = ascent + descent;
  const inner = Math.max(lettersSpan, iconSpan);
  const height = inner + 2 * pad;
  const baseY = pad + (inner - lettersSpan) / 2 + descent;

  const widths = perPiece.map((item) => {
    const widest = Math.max(...item.layers.map((layer) => layer.box.max.x - layer.box.min.x));
    return Math.max(0.2, widest) + 2 * pad;
  });
  const xs = layoutBlocks(widths, config.jointGap);

  return perPiece.map((item, index) => {
    // A camada mais larga (base) fica centrada no bloco.
    const baseBox = item.layers[0].box;
    const centerX = (baseBox.min.x + baseBox.max.x) / 2;
    const centerY = (baseBox.min.y + baseBox.max.y) / 2;
    return {
      char: item.char,
      x: xs[index],
      width: widths[index],
      height,
      shiftX: xs[index] + widths[index] / 2 - centerX,
      shiftY: item.isIcon ? height / 2 - centerY : baseY,
      layers: item.layers,
    };
  });
}

/** Caixa absoluta virada em BufferGeometry para a CSG. */
function jointBox(box: JointBox): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0);
  geom.translate((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2);
  return geom;
}

/**
 * Dedo da junta: perfil em (x, z) — retângulo da raiz até o arco da ponta —
 * extrudado na largura da língua, ocupando a altura total do bloco (z 0..T).
 */
export function coreGeometry(parts: FlexiJointParts): THREE.BufferGeometry {
  const { core, yc } = parts;
  const half = (core.z1 - core.z0) / 2;
  const mid = (core.z0 + core.z1) / 2;
  const shape = new THREE.Shape();
  if (core.tipR >= half) {
    // O arco encontra as faces de topo e base: recorta o retângulo.
    const beta = Math.asin(half / core.tipR);
    const dx = Math.sqrt(core.tipR * core.tipR - half * half);
    shape.moveTo(core.x0, core.z0);
    shape.lineTo(core.tipCx + dx, core.z0);
    shape.absarc(core.tipCx, mid, core.tipR, -beta, beta, false);
    shape.lineTo(core.x0, core.z1);
  } else {
    // Ponta mais estreita que a espessura: arestas verticais + semicírculo.
    shape.moveTo(core.x0, core.z0);
    shape.lineTo(core.tipCx, core.z0);
    shape.lineTo(core.tipCx, mid - core.tipR);
    shape.absarc(core.tipCx, mid, core.tipR, -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(core.tipCx, core.z1);
    shape.lineTo(core.x0, core.z1);
  }
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: core.yHalf * 2,
    bevelEnabled: false,
    curveSegments: 24,
  });
  // Plano (x, z) do desenho vira (x, y, z) do mundo: extrusão em y.
  geom.rotateX(Math.PI / 2);
  geom.translate(0, yc + core.yHalf, 0);
  return geom;
}

/** Asa cilíndrica em Y atrás do lábio: bate no degrau quando puxam a junta. */
export function wingsGeometry(parts: FlexiJointParts): THREE.BufferGeometry {
  const geom = new THREE.CylinderGeometry(parts.wingR, parts.wingR, parts.wingOuter * 2, 32);
  geom.translate(
    parts.wingCx,
    parts.yc,
    (parts.core.z0 + parts.core.z1) / 2
  );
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
 * por cima (igual ao Chaveiro com Nome), as travas por forma e a argola.
 */
export async function generateFlexiNameModel(
  config: FlexiNameConfig
): Promise<GeneratedFlexiName> {
  const fontStyle = await resolveFontStyle(config);
  const customIcon = config.customIconUrl ? await loadCustomIcon(config.customIconUrl) : null;
  const plans = planFlexiLetters(config, fontStyle, customIcon);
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

  // Dobradiças: dedo com asas no bloco da esquerda, fenda aberta na direita.
  for (let i = 0; i < plans.length - 1; i++) {
    const parts = computeJointParts({
      totalThickness: bodyTopZ,
      tongueWidth: config.tongueWidth,
      jointGap: config.jointGap,
      blockHeight,
      rightFace: plans[i].x + plans[i].width,
      femaleWidth: plans[i + 1].width,
    });
    blocks[i] = union(union(blocks[i], coreGeometry(parts)), wingsGeometry(parts));
    blocks[i + 1] = subtract(
      subtract(blocks[i + 1], jointBox(parts.channel)),
      jointBox(parts.cavity)
    );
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
    name: xmlSafe(`Bloco_${index + 1}_${plan.char}`),
    block: blocks[index],
    relief: plan.layers.map((layer, layerIndex) => ({
      name: xmlSafe(
        layerIndex === layerCount - 1
          ? `Nome_em_Relevo_${plan.char}`
          : `Camada_${layerIndex + 1}_do_Nome_${plan.char}`
      ),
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
