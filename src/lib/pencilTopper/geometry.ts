import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION } from 'three-bvh-csg';
import type { PencilTopperConfig, Model3DDimensions } from '../../types/pencilTopper';
import { extractContoursFromImageData, buildThreeShapes, computeEnclosedEmptyMask, punchMask } from './contourExtractor';
import { drawSymbol } from './symbols';
import { autoSymbolGapMm } from './presets';
import { ensureGoogleFont } from '../fonts/googleFonts';
import { flattenBottomBevel } from '../keychain/bevel';
import { csgSubtract, csgUnion } from '../fastener/boolean';
import {
  buildReinforcementTube,
  tubeSpanPx,
  TUBE_END_INSET_MM,
  TUBE_OUTLINE_THRESHOLD_MM,
  TUBE_WALL_MM,
} from './reinforcementTube';

export interface GeneratedPencilTopper {
  baseMesh: THREE.Mesh;
  reliefMesh: THREE.Mesh;
  guideGroup: THREE.Group;
  dimensions: Model3DDimensions;
}

export async function generatePencilTopperModel(
  config: PencilTopperConfig
): Promise<GeneratedPencilTopper> {
  const text = config.text.trim() || 'Milene';
  const effectiveDiameter = Math.max(4.0, config.pencilDiameter + config.clearance);
  const pxPerMm = 20;
  const targetFontHeightPx = Math.max(10, config.letterHeight) * pxPerMm;

  try {
    if (!config.customFontName) await ensureGoogleFont(config.fontFamily);
    if (typeof document !== 'undefined' && document.fonts) {
      await document.fonts.load(`${targetFontHeightPx}px "${config.fontFamily}"`);
      await document.fonts.load(`bold ${targetFontHeightPx}px "${config.fontFamily}"`);
    }
  } catch {
    // fallback
  }

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('Falha ao inicializar Canvas 2D');

  // SEGA LOGO FONT tem um único peso; bold sintético engrossa os traços e fecha os filetes internos do logo.
  const isCursiveOrDisplay = ['Pacifico', 'Lobster', 'Dancing Script', 'Chewy', 'Bangers', 'SEGA LOGO FONT', 'Pricedown'].includes(config.fontFamily);
  const fontScale = Math.min(2, Math.max(0.5, config.fontWeightScale || 1));
  // "Espessura da Fonte" até 1x (padrão incluso) usa o peso regular (traço fino, melhor
  // leitura); acima de 1x, bold. O Google Fonts só carrega 400 e 700 — pesos
  // intermediários seriam sintetizados e o resultado não seria previsível.
  const fontWeight = isCursiveOrDisplay || fontScale <= 1 ? 'normal' : 'bold';
  const fontStyle = `${fontWeight} ${targetFontHeightPx}px "${config.fontFamily}", sans-serif`;
  mctx.font = fontStyle;

  const letterSpacingMm = Math.max(0.0, config.letterSpacing ?? 0);
  const letterSpacingPx = letterSpacingMm * pxPerMm;
  let textWidthPx = 0;
  const charOffsets: number[] = [];

  for (let i = 0; i < text.length; i++) {
    charOffsets.push(textWidthPx);
    const w = mctx.measureText(text[i]).width;
    textWidthPx += w + letterSpacingPx;
  }
  if (text.length > 0) {
    textWidthPx -= letterSpacingPx;
  }

  const textHeightPx = targetFontHeightPx;
  // Borda da base = outlineSize puro; "Espessura da Fonte" engorda só as letras em relevo.
  const outlinePx = Math.max(0.2, config.outlineSize) * pxPerMm;
  // SEGA: os filetes internos do logo têm 0,25–0,65 mm e estão abertos nas pontas —
  // qualquer dilatação os fecha (o punchMask só restaura contadores fechados). Sem dilatação.
  const reliefDilationMm = config.fontFamily === 'SEGA LOGO FONT' ? 0 : (fontScale - 0.5) * 0.4;

  const innerRadiusMm = effectiveDiameter / 2;
  const socketOuterRadiusMm = innerRadiusMm + Math.max(1.5, config.baseWallThickness);
  // Na silhueta o reforço do furo segue a borda da base. Abaixo de 1,5 mm fica o tubo
  // mínimo que segura o lápis: com contorno 0 o furo não pode ficar sem parede.
  const bossOuterRadiusMm =
    config.baseStyle === 'letters'
      ? innerRadiusMm + Math.max(1.5, config.outlineSize)
      : socketOuterRadiusMm;
  const bossOuterRadiusPx = bossOuterRadiusMm * pxPerMm;
  const socketOuterRadiusPx = socketOuterRadiusMm * pxPerMm;

  const baseHeightMm = Math.max(config.socketHeight || 12.5, socketOuterRadiusMm * 2);

  const hasSymbol = !!config.symbolId && config.symbolId !== 'none';
  const symbolPosition = config.symbolPosition || 'right';
  const showSymbolLeft = hasSymbol && (symbolPosition === 'left' || symbolPosition === 'both');
  const showSymbolRight = hasSymbol && (symbolPosition === 'right' || symbolPosition === 'both');
  const symbolCount = (showSymbolLeft ? 1 : 0) + (showSymbolRight ? 1 : 0);
  const symbolSizePx = targetFontHeightPx * 0.85;
  // Espaço letra↔ícone configurável (mm); mesmo valor em início, fim ou ambos.
  const symbolGapMm = Number.isFinite(config.symbolGap)
    ? Math.max(0, config.symbolGap)
    : autoSymbolGapMm(config.letterHeight || 15);
  const symbolGapPx = symbolGapMm * pxPerMm;
  const symbolBlockPx = symbolCount * (symbolGapPx + symbolSizePx);

  const totalContentWidthPx = textWidthPx + symbolBlockPx;

  const paddingPx = Math.ceil(Math.max(outlinePx * 2.5, socketOuterRadiusPx * 2) + 28);
  const canvasWidth = Math.ceil(totalContentWidthPx + paddingPx * 2);
  const canvasHeight = Math.ceil(Math.max(textHeightPx, socketOuterRadiusPx * 2) + paddingPx * 2);

  const drawCanvas = document.createElement('canvas');
  drawCanvas.width = canvasWidth;
  drawCanvas.height = canvasHeight;
  const ctx = drawCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Erro ao inicializar contexto 2D');

  const centerX = canvasWidth / 2;
  const centerY = canvasHeight / 2;
  const contentStartXPx = centerX - totalContentWidthPx / 2;
  const leftBlockPx = showSymbolLeft ? symbolGapPx + symbolSizePx : 0;
  const textStartXPx = contentStartXPx + leftBlockPx;
  const textBaselineY = centerY + textHeightPx * 0.32;
  const symbolLeftXPx = contentStartXPx + symbolSizePx / 2;
  const symbolRightXPx =
    contentStartXPx + leftBlockPx + textWidthPx + symbolGapPx + symbolSizePx / 2;
  const tunnelCenterYPx = textBaselineY - textHeightPx * 0.28;

  const drawSymbols = (targetCtx: CanvasRenderingContext2D, outline = 0) => {
    if (showSymbolLeft) drawSymbol(targetCtx, config.symbolId, symbolLeftXPx, tunnelCenterYPx, symbolSizePx, outline);
    if (showSymbolRight) drawSymbol(targetCtx, config.symbolId, symbolRightXPx, tunnelCenterYPx, symbolSizePx, outline);
  };

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = '#000000';
  ctx.font = fontStyle;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i++) {
    ctx.fillText(text[i], textStartXPx + charOffsets[i], textBaselineY);
  }
  if (hasSymbol) {
    drawSymbols(ctx);
  }
  const counterMask = computeEnclosedEmptyMask(
    ctx.getImageData(0, 0, canvasWidth, canvasHeight)
  );

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  // Contorno da base acompanha o desenho da fonte: quina em bissetriz (paralela ao
  // glifo) em vez de arco, que transformava tudo em "nuvem". miterLimit corta as
  // pontas agudas demais (bevel) para a borda não espetar.
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 3;
  ctx.lineCap = 'round';

  const orientation = config.holeOrientation || 'horizontal';
  // Silhueta quase sem borda: em vez do disco local, um tubo horizontal dá corpo
  // ao encaixe em todo o comprimento do nome.
  const useTube =
    config.baseStyle === 'letters' &&
    orientation === 'horizontal' &&
    config.outlineSize < TUBE_OUTLINE_THRESHOLD_MM;

  // Reforço redondo em volta do furo, centrado no texto (base só com as letras).
  const bossCenterXPx = textStartXPx + textWidthPx / 2;

  if (config.baseStyle === 'pill') {
    // Base em pílula comprida atrás do nome (formato antigo, opcional).
    if (orientation === 'horizontal') {
      const capLeft = contentStartXPx - outlinePx;
      const capRight = contentStartXPx + totalContentWidthPx + outlinePx;
      const capWidth = capRight - capLeft;
      const capHeight = socketOuterRadiusPx * 2;
      const capY = tunnelCenterYPx - capHeight / 2;
      ctx.beginPath();
      ctx.roundRect(capLeft, capY, capWidth, capHeight, socketOuterRadiusPx);
      ctx.fill();
    } else if (orientation === 'vertical') {
      const textCenterX = contentStartXPx + totalContentWidthPx / 2;
      const capTop = centerY - textHeightPx * 0.6;
      const capBottom = centerY + textHeightPx * 0.6;
      const capWidth = socketOuterRadiusPx * 2;
      const capHeight = capBottom - capTop;
      ctx.beginPath();
      ctx.roundRect(textCenterX - capWidth / 2, capTop, capWidth, capHeight, socketOuterRadiusPx);
      ctx.fill();
    } else {
      const textCenterX = contentStartXPx + totalContentWidthPx / 2;
      ctx.beginPath();
      ctx.arc(textCenterX, centerY, socketOuterRadiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (!useTube) {
    // A base é só a silhueta das letras. O reforço evita que o furo parta o nome.
    ctx.beginPath();
    ctx.arc(bossCenterXPx, tunnelCenterYPx, bossOuterRadiusPx, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineWidth = outlinePx * 2;
  ctx.font = fontStyle;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  for (let i = 0; i < text.length; i++) {
    const cx = textStartXPx + charOffsets[i];
    ctx.strokeText(text[i], cx, textBaselineY);
    ctx.fillText(text[i], cx, textBaselineY);
  }

  if (hasSymbol) {
    drawSymbols(ctx, outlinePx);
  }

  const baseImgData = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
  punchMask(baseImgData, counterMask);
  // Os contadores das letras (furos do "e", "o"...) não podem abrir vãos no reforço:
  // com contorno fino o furo da letra cai dentro do tubo e a peça perde sustentação.
  // Volta-se a encher o disco do reforço depois do punch.
  if (config.baseStyle === 'letters' && !useTube) {
    const data = baseImgData.data;
    const r2 = bossOuterRadiusPx * bossOuterRadiusPx;
    const x0 = Math.max(0, Math.floor(bossCenterXPx - bossOuterRadiusPx));
    const x1 = Math.min(canvasWidth - 1, Math.ceil(bossCenterXPx + bossOuterRadiusPx));
    const y0 = Math.max(0, Math.floor(tunnelCenterYPx - bossOuterRadiusPx));
    const y1 = Math.min(canvasHeight - 1, Math.ceil(tunnelCenterYPx + bossOuterRadiusPx));
    for (let y = y0; y <= y1; y++) {
      const dy = y - tunnelCenterYPx;
      for (let x = x0; x <= x1; x++) {
        const dx = x - bossCenterXPx;
        if (dx * dx + dy * dy > r2) continue;
        const i = (y * canvasWidth + x) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
  }
  const mmPerPixel = 1 / pxPerMm;
  const baseContours = extractContoursFromImageData(baseImgData, mmPerPixel, canvasWidth / 2, canvasHeight / 2, 0.07, { resimplifyMm: 0.03 });
  const baseShapes = buildThreeShapes(baseContours.outer, baseContours.holes);

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  // lineWidth 0 é inválido no canvas (mantém o valor anterior da base); sem dilação, só o fill.
  const reliefStroke = reliefDilationMm > 0.01;
  if (reliefStroke) ctx.lineWidth = reliefDilationMm * 2 * pxPerMm;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.font = fontStyle;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  for (let i = 0; i < text.length; i++) {
    const cx = textStartXPx + charOffsets[i];
    if (reliefStroke) ctx.strokeText(text[i], cx, textBaselineY);
    ctx.fillText(text[i], cx, textBaselineY);
  }

  if (hasSymbol) {
    drawSymbols(ctx, reliefStroke ? reliefDilationMm * pxPerMm : 0);
  }

  const reliefImgData = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
  punchMask(reliefImgData, counterMask);
  const reliefContours = extractContoursFromImageData(reliefImgData, mmPerPixel, canvasWidth / 2, canvasHeight / 2, 0.05, { resimplifyMm: 0.02 });
  const reliefShapes = buildThreeShapes(reliefContours.outer, reliefContours.holes);

  const safeBaseShapes = baseShapes.length > 0 ? baseShapes : reliefShapes;
  const safeReliefShapes = reliefShapes.length > 0 ? reliefShapes : safeBaseShapes;

  const avgLetterHeight = config.letterHeight || 15;
  const bevelScale = Math.min(1.0, avgLetterHeight / 15);

  // O ExtrudeGeometry com bevel ocupa [-bevelThickness, depth + bevelThickness] em Z.
  const baseBevelThickness = Math.min(0.4, avgLetterHeight * 0.025);

  const baseExtrudeGeom = new THREE.ExtrudeGeometry(safeBaseShapes, {
    depth: baseHeightMm,
    bevelEnabled: true,
    bevelThickness: baseBevelThickness,
    bevelSize: Math.min(0.3, avgLetterHeight * 0.02),
    bevelSegments: 4,
  });

  baseExtrudeGeom.computeBoundingBox();
  const bbBaseInit = baseExtrudeGeom.boundingBox || new THREE.Box3();
  // Na silhueta, o furo fica centrado no reforço redondo (centro do texto).
  const centerMmX =
    config.baseStyle === 'pill' || useTube
      ? (bbBaseInit.min.x + bbBaseInit.max.x) / 2
      : (bossCenterXPx - canvasWidth / 2) * mmPerPixel;
  const centerTunnelMmY = -(tunnelCenterYPx - canvasHeight / 2) * mmPerPixel;
  const totalLengthMm = bbBaseInit.max.x - bbBaseInit.min.x;
  const totalHeightMm = bbBaseInit.max.y - bbBaseInit.min.y;

  const holeRadius = innerRadiusMm;
  const holeSegs = config.holeShape === 'hexagonal' ? 6 : 32;

  let holeGeom: THREE.CylinderGeometry;
  if (orientation === 'horizontal') {
    const holeLength = totalLengthMm + 30;
    holeGeom = new THREE.CylinderGeometry(holeRadius, holeRadius, holeLength, holeSegs);
    holeGeom.rotateZ(Math.PI / 2);
    holeGeom.translate(centerMmX, centerTunnelMmY, baseHeightMm / 2);
  } else if (orientation === 'vertical') {
    const holeHeight = totalHeightMm + 30;
    holeGeom = new THREE.CylinderGeometry(holeRadius, holeRadius, holeHeight, holeSegs);
    holeGeom.translate(centerMmX, centerTunnelMmY, baseHeightMm / 2);
  } else {
    const holeDepth = baseHeightMm + 20;
    holeGeom = new THREE.CylinderGeometry(holeRadius, holeRadius, holeDepth, holeSegs);
    holeGeom.rotateX(Math.PI / 2);
    holeGeom.translate(centerMmX, centerTunnelMmY, baseHeightMm / 2);
  }

  const tubeRadiusMm = innerRadiusMm + TUBE_WALL_MM;
  const tubeSpan = useTube
    ? tubeSpanPx(
        baseImgData.data,
        canvasWidth,
        tunnelCenterYPx - tubeRadiusMm * pxPerMm,
        tunnelCenterYPx + tubeRadiusMm * pxPerMm,
        TUBE_END_INSET_MM * pxPerMm
      )
    : null;
  const tubeGeom = useTube
    ? buildReinforcementTube({
        startX: tubeSpan ? (tubeSpan.start - canvasWidth / 2) * mmPerPixel : bbBaseInit.min.x,
        endX: tubeSpan ? (tubeSpan.end - canvasWidth / 2) * mmPerPixel : bbBaseInit.max.x,
        centerY: centerTunnelMmY,
        centerZ: baseHeightMm / 2,
        outerRadius: tubeRadiusMm,
        bedZ: -baseBevelThickness,
      })
    : null;

  let finalBaseGeom: THREE.BufferGeometry | null = null;
  if (tubeGeom) {
    // Manifold primeiro (malha fechada); se a silhueta não for 2-manifold, cai no BVH-CSG.
    try {
      const joined = await csgUnion(baseExtrudeGeom, tubeGeom);
      finalBaseGeom = (await csgSubtract(joined.geometry, holeGeom)).geometry;
    } catch (err) {
      console.warn('Manifold indisponível para o tubo:', err);
    }
  }
  if (!finalBaseGeom) {
    try {
      const evaluator = new Evaluator();
      let body = new Brush(baseExtrudeGeom);
      body.updateMatrixWorld();
      if (tubeGeom) {
        const tubeBrush = new Brush(tubeGeom);
        tubeBrush.updateMatrixWorld();
        body = evaluator.evaluate(body, tubeBrush, ADDITION);
      }
      const holeBrush = new Brush(holeGeom);
      holeBrush.updateMatrixWorld();
      finalBaseGeom = evaluator.evaluate(body, holeBrush, SUBTRACTION).geometry;
      finalBaseGeom.computeVertexNormals();
    } catch (csgErr) {
      console.warn('Fallback CSG:', csgErr);
      finalBaseGeom = baseExtrudeGeom;
    }
  }

  // Relevo com fundo reto, começando exatamente no topo da base (sem a parte enterrada
  // que sobrepunha as duas cores). O topo continua em baseHeightMm + baseBevelThickness
  // + reliefThickness, como antes — por isso a profundidade desconta o bevel da base.
  const baseTopZ = baseHeightMm + 2 * baseBevelThickness;
  const reliefGeom = new THREE.ExtrudeGeometry(safeReliefShapes, {
    depth: Math.max(0.2, Math.max(0.8, config.reliefThickness) - baseBevelThickness),
    bevelEnabled: true,
    bevelThickness: Math.min(0.3, avgLetterHeight * 0.02),
    bevelSize: Math.min(0.25, avgLetterHeight * 0.017),
    bevelSegments: 4,
  });
  flattenBottomBevel(reliefGeom);
  reliefGeom.translate(0, 0, baseTopZ);

  finalBaseGeom.computeBoundingBox();
  const bbFinal = finalBaseGeom.boundingBox || new THREE.Box3();
  const midX = (bbFinal.min.x + bbFinal.max.x) / 2;
  const midY = (bbFinal.min.y + bbFinal.max.y) / 2;

  // Base apoiada na mesa: z mínimo = 0 (o bevel inferior ficava abaixo da mesa).
  finalBaseGeom.translate(-midX, -midY, baseBevelThickness);
  reliefGeom.translate(-midX, -midY, 0);

  finalBaseGeom.computeBoundingBox();
  reliefGeom.computeBoundingBox();

  const finalBbBase = finalBaseGeom.boundingBox || new THREE.Box3();
  const finalBbRelief = reliefGeom.boundingBox || new THREE.Box3();
  const totalBox = finalBbBase.clone().union(finalBbRelief);

  const size = new THREE.Vector3();
  totalBox.getSize(size);

  const dimX = Number(size.x.toFixed(1));
  const dimY = Number(size.y.toFixed(1));
  const dimZ = Number(size.z.toFixed(1));

  const estimatedVolCm3 = Number(
    (
      (dimX * dimY * 0.45 * baseHeightMm -
        Math.PI * Math.pow(innerRadiusMm, 2) * dimX +
        dimX * dimY * 0.25 * config.reliefThickness) /
      1000
    ).toFixed(1)
  );
  const safeVol = Math.max(2.0, estimatedVolCm3);
  const weightGrams = Number((safeVol * 1.24).toFixed(1));
  const printTimeMinutes = Math.max(12, Math.round(weightGrams * 2.8 + 8));

  const dimensions: Model3DDimensions = {
    dimX,
    dimY,
    dimZ,
    volumeCm3: safeVol,
    weightGrams,
    printTimeMinutes,
  };

  const baseMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.baseColor),
    roughness: 0.35,
    metalness: 0.08,
  });

  const reliefMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.reliefColor),
    roughness: 0.28,
    metalness: 0.12,
  });

  const baseMesh = new THREE.Mesh(finalBaseGeom, baseMaterial);
  baseMesh.name = '1_Corpo_da_Base';
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;

  const reliefMesh = new THREE.Mesh(reliefGeom, reliefMaterial);
  reliefMesh.name = '2_Letras_em_Relevo';
  reliefMesh.castShadow = true;
  reliefMesh.receiveShadow = true;

  const guideGroup = new THREE.Group();
  guideGroup.name = 'Guia_Vazia';

  return {
    baseMesh,
    reliefMesh,
    guideGroup,
    dimensions,
  };
}
