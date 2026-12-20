import * as THREE from 'three';
import { Evaluator, Brush, SUBTRACTION } from 'three-bvh-csg';
import type { DraftingTextFont } from './fontLoader';
import type {
  GeneratedInterlockData,
  InterlockModelConfig,
  InterlockModelDimensions,
} from '../types/interlock';
import { safeMergeGeometries } from './draftingGeometryBuilder';

/**
 * Converte o caminho devolvido por font.getPath (Y para baixo) em shapes do THREE
 * (Y para cima), centrados em (cx, cy), com os buracos das letras reconhecidos.
 */
export function textToShapes(
  font: DraftingTextFont,
  text: string,
  fontSize: number,
  cx: number,
  cy: number
): {
  shapes: THREE.Shape[];
  width: number;
  height: number;
} {
  const trimmed = text.trim();
  if (!trimmed) return { shapes: [], width: 0, height: 0 };

  const path = font.getPath(trimmed, 0, 0, fontSize);
  if (!path || !path.commands || path.commands.length === 0) {
    return { shapes: [], width: 0, height: 0 };
  }

  const box = path.getBoundingBox();
  const bx = (box.x1 + box.x2) / 2;
  const by = (box.y1 + box.y2) / 2;

  const mapPt = (px: number, py: number) => ({
    x: px - bx + cx,
    y: -(py - by) + cy,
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
  return { shapes, width: box.x2 - box.x1, height: box.y2 - box.y1 };
}

function createRoundedRectShape(x: number, y: number, width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const r = Math.min(radius, width / 2, height / 2);

  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);

  return shape;
}

/**
 * Limpa o resultado do CSG para ficar compatível com BufferGeometry, raycaster,
 * STL e exportadores 3MF.
 */
export function cleanCsgGeometry(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  const clean = new THREE.BufferGeometry();
  const pos = geom.getAttribute('position');
  const index = geom.index;

  if (index && pos) {
    const start = geom.drawRange.start || 0;
    const count =
      geom.drawRange.count !== Infinity && geom.drawRange.count > 0
        ? geom.drawRange.count
        : index.count;

    const newPos: number[] = [];
    const newIndices: number[] = [];

    for (let i = 0; i < count; i++) {
      const idx = index.getX(start + i);
      newPos.push(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      newIndices.push(i);
    }

    clean.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
    clean.setIndex(newIndices);
  } else if (pos) {
    const start = geom.drawRange.start || 0;
    const count =
      geom.drawRange.count !== Infinity && geom.drawRange.count > 0
        ? geom.drawRange.count
        : pos.count;

    const newPos: number[] = [];
    for (let i = 0; i < count; i++) {
      newPos.push(pos.getX(start + i), pos.getY(start + i), pos.getZ(start + i));
    }
    clean.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  }

  clean.computeVertexNormals();
  clean.computeBoundingBox();
  return clean;
}

/**
 * Gera a letra inicial e o nome composto com encaixe intertravado.
 */
export function buildInterlockGeometries(
  config: InterlockModelConfig,
  fontInitial: DraftingTextFont,
  fontName: DraftingTextFont
): GeneratedInterlockData {
  const initialChar = (config.initialLetter || 'V').trim().toUpperCase().charAt(0) || 'V';
  const targetInitialHeight = Math.max(20, config.initialSize);
  const initialThick = Math.max(4, config.initialThickness);
  const depth = Math.min(config.encaixeDepth, initialThick - 2);
  const baseThick = initialThick - depth;

  // 1. Letra inicial, altura alvo definida pelo utilizador
  const rawInitialPath = fontInitial.getPath(initialChar, 0, 0, 100);
  const rawInitialBox = rawInitialPath.getBoundingBox();
  const rawInitialH = Math.max(1, rawInitialBox.y2 - rawInitialBox.y1);
  const initialFontSize = 100 * (targetInitialHeight / rawInitialH);
  const initialResult = textToShapes(fontInitial, initialChar, initialFontSize, 0, 0);

  // 2. Nome do encaixe (linha 1 e, opcionalmente, linha 2)
  const nameLine1 = (config.nameLine1 || 'Victor').trim();
  const isCompound = config.isCompoundName && (config.nameLine2 || '').trim().length > 0;
  const nameLine2 = isCompound ? (config.nameLine2 || '').trim() : '';
  const targetNameSize = Math.max(10, config.nameSize);
  const nameThick = Math.max(2, config.nameThickness);

  const rawPath1 = fontName.getPath(nameLine1, 0, 0, 100);
  const rawBox1 = rawPath1.getBoundingBox();
  const rawNameH = Math.max(1, rawBox1.y2 - rawBox1.y1);
  const scaleName = targetNameSize / rawNameH;
  const actualFontSize = 100 * scaleName;

  const w1 = (rawBox1.x2 - rawBox1.x1) * scaleName;
  const h1 = targetNameSize;
  let line2Width = 0;
  let line2Height = 0;
  let lineSpacingOffset = 0;

  if (isCompound) {
    const rawPath2 = fontName.getPath(nameLine2, 0, 0, 100);
    const rawBox2 = rawPath2.getBoundingBox();
    line2Width = (rawBox2.x2 - rawBox2.x1) * scaleName;
    line2Height = (rawBox2.y2 - rawBox2.y1) * scaleName;
    lineSpacingOffset = targetNameSize * config.lineSpacing;
  }

  const totalNameHeight = isCompound ? h1 + lineSpacingOffset : h1;
  const halfTotalH = totalNameHeight / 2;
  const yLine1 = isCompound ? halfTotalH - h1 / 2 : 0;
  const yLine2 = isCompound ? yLine1 - lineSpacingOffset : 0;
  const xLine2 = isCompound ? config.line2OffsetX : 0;

  const line1Result = textToShapes(fontName, nameLine1, actualFontSize, 0, yLine1);
  const line2Result = isCompound
    ? textToShapes(fontName, nameLine2, actualFontSize, xLine2, yLine2)
    : null;

  const allNameShapes = [...line1Result.shapes, ...(line2Result?.shapes ?? [])];

  const minNameX = isCompound ? Math.min(-w1 / 2, xLine2 - line2Width / 2) : -w1 / 2;
  const maxNameX = isCompound ? Math.max(w1 / 2, xLine2 + line2Width / 2) : w1 / 2;
  const minNameY = isCompound ? Math.min(yLine1 - h1 / 2, yLine2 - line2Height / 2) : yLine1 - h1 / 2;
  const maxNameY = isCompound ? Math.max(yLine1 + h1 / 2, yLine2 + line2Height / 2) : yLine1 + h1 / 2;
  const nameW = maxNameX - minNameX;
  const nameH = maxNameY - minNameY;

  // 3. Geometria do nome (apenas a silhueta das letras)
  const lettersGeom = new THREE.ExtrudeGeometry(allNameShapes, {
    depth: nameThick,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.3,
    bevelSegments: 2,
  });

  const nameGeomList: THREE.BufferGeometry[] = [lettersGeom];

  if (config.nameSilhouetteStyle === 'connected') {
    const barHeight = 2.5;
    const barDepth = Math.max(1.5, depth - 0.8);
    const bar1Shape = createRoundedRectShape(-w1 / 2, yLine1 - barHeight / 2, w1, barHeight, 1);
    nameGeomList.push(new THREE.ExtrudeGeometry(bar1Shape, { depth: barDepth, bevelEnabled: false }));

    if (line2Result && w2 > 0) {
      const bar2Shape = createRoundedRectShape(
        xLine2 - line2Width / 2,
        yLine2 - barHeight / 2,
        line2Width,
        barHeight,
        1
      );
      nameGeomList.push(new THREE.ExtrudeGeometry(bar2Shape, { depth: barDepth, bevelEnabled: false }));
    }
  }

  const rawNameGeometry = safeMergeGeometries(nameGeomList);
  rawNameGeometry.computeVertexNormals();

  const assembledNameGeometry = rawNameGeometry.clone();
  assembledNameGeometry.translate(config.posX, config.posY, baseThick);

  // 4. Letra inicial com a cavidade do encaixe
  const initialFullGeom = new THREE.ExtrudeGeometry(initialResult.shapes, {
    depth: initialThick,
    bevelEnabled: true,
    bevelThickness: 0.5,
    bevelSize: 0.4,
    bevelSegments: 2,
  });

  const cutterGeom = new THREE.ExtrudeGeometry(allNameShapes, {
    depth: depth + 3,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: Math.max(0.04, config.tolerance),
    bevelSegments: 1,
  });
  cutterGeom.translate(config.posX, config.posY, baseThick);
  const pocketGeom = cutterGeom.clone();

  let initialGeometry: THREE.BufferGeometry;
  try {
    const evaluator = new Evaluator();
    evaluator.useGroups = false;

    const initialBrush = new Brush(initialFullGeom);
    initialBrush.updateMatrixWorld();

    const cutterBrush = new Brush(cutterGeom);
    cutterBrush.updateMatrixWorld();

    const resultBrush = evaluator.evaluate(initialBrush, cutterBrush, SUBTRACTION);
    initialGeometry = cleanCsgGeometry(resultBrush.geometry);
  } catch (err) {
    console.warn('Erro na subtração CSG, a usar a geometria base:', err);
    initialGeometry = initialFullGeom;
  }

  initialGeometry.computeBoundingBox();
  assembledNameGeometry.computeBoundingBox();

  const initBox = initialGeometry.boundingBox || new THREE.Box3();
  const nameBox = assembledNameGeometry.boundingBox || new THREE.Box3();

  const totalMin = new THREE.Vector3().copy(initBox.min).min(nameBox.min);
  const totalMax = new THREE.Vector3().copy(initBox.max).max(nameBox.max);
  const totalSize = new THREE.Vector3().subVectors(totalMax, totalMin);

  const approxVolumeCm3 = ((totalSize.x * totalSize.y * totalSize.z) / 1000) * 0.28;
  const estimatedWeightGrams = Math.round(approxVolumeCm3 * 1.24);
  const estimatedPrintTimeMinutes = Math.round((estimatedWeightGrams / 22) * 60) + 15;

  const dimensions: InterlockModelDimensions = {
    x: Number(totalSize.x.toFixed(1)),
    y: Number(totalSize.y.toFixed(1)),
    z: Number(totalSize.z.toFixed(1)),
    initialX: Number((initBox.max.x - initBox.min.x).toFixed(1)),
    initialY: Number((initBox.max.y - initBox.min.y).toFixed(1)),
    initialZ: Number((initBox.max.z - initBox.min.z).toFixed(1)),
    nameX: Number((nameBox.max.x - nameBox.min.x).toFixed(1)),
    nameY: Number((nameBox.max.y - nameBox.min.y).toFixed(1)),
    nameZ: Number((nameBox.max.z - nameBox.min.z).toFixed(1)),
    estimatedWeightGrams,
    estimatedPrintTimeMinutes,
  };

  return {
    initialGeometry,
    nameGeometry: rawNameGeometry,
    pocketGeometry: pocketGeom,
    dimensions,
    initialBounds: {
      min: initBox.min,
      max: initBox.max,
      size: new THREE.Vector3().subVectors(initBox.max, initBox.min),
    },
    nameBounds: {
      min: nameBox.min,
      max: nameBox.max,
      size: new THREE.Vector3().subVectors(nameBox.max, nameBox.min),
    },
    pocketBounds: {
      x: config.posX + minNameX - config.tolerance,
      y: config.posY + minNameY - config.tolerance,
      width: nameW + config.tolerance * 2,
      height: nameH + config.tolerance * 2,
      depth,
    },
  };
}
