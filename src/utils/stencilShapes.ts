import * as THREE from 'three';
import { DraftingToolConfig, StencilItem, StencilShapeType } from '../types/drafting';

export interface StencilShapeMeta {
  type: StencilShapeType;
  label: string;
  svgPath: string; // normalized to viewBox 0 0 24 24
}

export const STENCIL_SHAPE_CATALOG: StencilShapeMeta[] = [
  {
    type: 'circle',
    label: 'Círculo',
    svgPath: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z',
  },
  {
    type: 'oval',
    label: 'Elipse',
    svgPath: 'M12 5C6.5 5 2 8.1 2 12s4.5 7 10 7 10-3.1 10-7-4.5-7-10-7z',
  },
  {
    type: 'square',
    label: 'Quadrado',
    svgPath: 'M4 4h16v16H4z',
  },
  {
    type: 'rectangle',
    label: 'Retângulo',
    svgPath: 'M2 6h20v12H2z',
  },
  {
    type: 'triangle',
    label: 'Triângulo',
    svgPath: 'M12 3L21 19H3L12 3z',
  },
  {
    type: 'right_triangle',
    label: 'Tri. Reto',
    svgPath: 'M4 4v16h16L4 4z',
  },
  {
    type: 'diamond',
    label: 'Losango',
    svgPath: 'M12 2L21 12L12 22L3 12L12 2z',
  },
  {
    type: 'pentagon',
    label: 'Pentágono',
    svgPath: 'M12 2.5L21 9.2L17.5 20.5H6.5L3 9.2L12 2.5z',
  },
  {
    type: 'hexagon',
    label: 'Hexágono',
    svgPath: 'M12 2.5L20.2 7.25V16.75L12 21.5L3.8 16.75V7.25L12 2.5z',
  },
  {
    type: 'octagon',
    label: 'Octógono',
    svgPath: 'M7.8 2.5h8.4L21.5 7.8v8.4l-5.3 5.3H7.8L2.5 16.2V7.8L7.8 2.5z',
  },
  {
    type: 'star',
    label: 'Estrela',
    svgPath: 'M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5z',
  },
  {
    type: 'heart',
    label: 'Coração',
    svgPath: 'M12 20.5s-7.5-4.8-9.2-9C1.5 8.2 3.8 4.5 7.3 4.5c2 0 3.7 1.1 4.7 2.6 1-1.5 2.7-2.6 4.7-2.6 3.5 0 5.8 3.7 4.5 7-1.7 4.2-9.2 9-9.2 9z',
  },
  {
    type: 'arrow',
    label: 'Seta',
    svgPath: 'M3 9h10V5l8 7-8 7v-4H3V9z',
  },
  {
    type: 'cross',
    label: 'Cruz',
    svgPath: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z',
  },
  {
    type: 'cloud',
    label: 'Nuvem',
    svgPath: 'M6.5 19h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.7 9.5 4.5 4.5 0 0 0 6.5 19z',
  },
];

export interface StencilPresetPack {
  id: string;
  name: string;
  description: string;
  shapes: Array<{ shape: StencilShapeType; size?: number }>;
}

export const STENCIL_PRESET_PACKS: StencilPresetPack[] = [
  {
    id: 'geometric',
    name: 'Geométrico Clássico',
    description: 'Círculo, Triângulo, Quadrado, Pentágono e Hexágono',
    shapes: [
      { shape: 'circle', size: 15 },
      { shape: 'triangle', size: 16 },
      { shape: 'square', size: 15 },
      { shape: 'pentagon', size: 16 },
      { shape: 'hexagon', size: 16 },
    ],
  },
  {
    id: 'creative',
    name: 'Escolar & Criativo',
    description: 'Estrela, Coração, Nuvem, Seta e Círculo',
    shapes: [
      { shape: 'star', size: 17 },
      { shape: 'heart', size: 16 },
      { shape: 'cloud', size: 18 },
      { shape: 'arrow', size: 17 },
      { shape: 'circle', size: 14 },
    ],
  },
  {
    id: 'technical',
    name: 'Desenho Técnico',
    description: 'Círculos progressivos, Elipse, Losango e Hexágono',
    shapes: [
      { shape: 'circle', size: 10 },
      { shape: 'circle', size: 16 },
      { shape: 'oval', size: 18 },
      { shape: 'diamond', size: 16 },
      { shape: 'hexagon', size: 16 },
      { shape: 'cross', size: 14 },
    ],
  },
];

/**
 * Signed area of 2D polygon points. Negative = clockwise, Positive = counter-clockwise.
 */
function signedArea(pts: THREE.Vector2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return area * 0.5;
}

/**
 * Transforms an array of local 2D points (centered at 0,0) with rotation + translation
 * and guarantees clockwise winding for Three.js Shape.holes.
 */
function buildClockwiseHolePath(
  localPoints: THREE.Vector2[],
  cx: number,
  cy: number,
  rotationDeg: number
): THREE.Path {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const transformed = localPoints.map(p => {
    const rx = p.x * cos - p.y * sin + cx;
    const ry = p.x * sin + p.y * cos + cy;
    return new THREE.Vector2(rx, ry);
  });

  // Three.js expects holes to be wound clockwise (negative signed area)
  if (signedArea(transformed) > 0) {
    transformed.reverse();
  }

  const path = new THREE.Path();
  if (transformed.length > 0) {
    path.moveTo(transformed[0].x, transformed[0].y);
    for (let i = 1; i < transformed.length; i++) {
      path.lineTo(transformed[i].x, transformed[i].y);
    }
    path.closePath();
  }
  return path;
}

/**
 * Generates sampled 2D points for a given stencil shape at a target outer diameter/size (in mm).
 */
export function getStencilLocalPoints(shape: StencilShapeType, size: number): THREE.Vector2[] {
  const r = Math.max(2, size / 2);
  const pts: THREE.Vector2[] = [];

  switch (shape) {
    case 'circle': {
      const segs = 36;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
      }
      break;
    }

    case 'oval': {
      const segs = 36;
      const rx = r * 1.15;
      const ry = r * 0.72;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector2(Math.cos(a) * rx, Math.sin(a) * ry));
      }
      break;
    }

    case 'square': {
      const h = r * 0.88;
      pts.push(
        new THREE.Vector2(-h, -h),
        new THREE.Vector2(h, -h),
        new THREE.Vector2(h, h),
        new THREE.Vector2(-h, h)
      );
      break;
    }

    case 'rectangle': {
      const hw = r * 1.15;
      const hh = r * 0.68;
      pts.push(
        new THREE.Vector2(-hw, -hh),
        new THREE.Vector2(hw, -hh),
        new THREE.Vector2(hw, hh),
        new THREE.Vector2(-hw, hh)
      );
      break;
    }

    case 'triangle': {
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3 + Math.PI / 2;
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r - r * 0.12));
      }
      break;
    }

    case 'right_triangle': {
      const h = r * 0.9;
      pts.push(
        new THREE.Vector2(-h, -h),
        new THREE.Vector2(h, -h),
        new THREE.Vector2(-h, h)
      );
      break;
    }

    case 'diamond': {
      const rx = r * 0.8;
      const ry = r * 1.05;
      pts.push(
        new THREE.Vector2(0, -ry),
        new THREE.Vector2(rx, 0),
        new THREE.Vector2(0, ry),
        new THREE.Vector2(-rx, 0)
      );
      break;
    }

    case 'pentagon': {
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5 + Math.PI / 2;
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
      }
      break;
    }

    case 'hexagon': {
      for (let i = 0; i < 6; i++) {
        const a = (i * 2 * Math.PI) / 6 + Math.PI / 2;
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
      }
      break;
    }

    case 'octagon': {
      for (let i = 0; i < 8; i++) {
        const a = (i * 2 * Math.PI) / 8 + Math.PI / 8;
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
      }
      break;
    }

    case 'star': {
      const spikes = 5;
      const outerR = r * 1.05;
      const innerR = outerR * 0.44;
      for (let i = 0; i < spikes * 2; i++) {
        const radius = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / spikes + Math.PI / 2;
        pts.push(new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius));
      }
      break;
    }

    case 'heart': {
      const segs = 40;
      const scale = r / 16.5;
      for (let i = 0; i < segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y =
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t);
        pts.push(new THREE.Vector2(x * scale, (y + 1.5) * scale));
      }
      break;
    }

    case 'arrow': {
      const hw = r * 1.1;
      const hh = r * 0.85;
      const shaftH = hh * 0.42;
      const headStart = hw * 0.12;
      pts.push(
        new THREE.Vector2(-hw, -shaftH),
        new THREE.Vector2(headStart, -shaftH),
        new THREE.Vector2(headStart, -hh),
        new THREE.Vector2(hw, 0),
        new THREE.Vector2(headStart, hh),
        new THREE.Vector2(headStart, shaftH),
        new THREE.Vector2(-hw, shaftH)
      );
      break;
    }

    case 'cross': {
      const outer = r * 0.95;
      const arm = r * 0.34;
      pts.push(
        new THREE.Vector2(-arm, -outer),
        new THREE.Vector2(arm, -outer),
        new THREE.Vector2(arm, -arm),
        new THREE.Vector2(outer, -arm),
        new THREE.Vector2(outer, arm),
        new THREE.Vector2(arm, arm),
        new THREE.Vector2(arm, outer),
        new THREE.Vector2(-arm, outer),
        new THREE.Vector2(-arm, arm),
        new THREE.Vector2(-outer, arm),
        new THREE.Vector2(-outer, -arm),
        new THREE.Vector2(-arm, -arm)
      );
      break;
    }

    case 'cloud': {
      // Smooth parametric cloud silhouette built from overlapping lobe envelope
      const sp = new THREE.Shape();
      const s = r * 0.95;
      sp.moveTo(-s * 0.65, -s * 0.42);
      sp.lineTo(s * 0.65, -s * 0.42);
      sp.absarc(s * 0.62, -s * 0.08, s * 0.34, -Math.PI / 2, Math.PI * 0.45, false);
      sp.absarc(s * 0.14, s * 0.22, s * 0.44, 0.15, Math.PI * 0.88, false);
      sp.absarc(-s * 0.56, -s * 0.02, s * 0.40, Math.PI * 0.65, Math.PI * 1.5, false);
      const sampled = sp.getPoints(36);
      // Remove duplicate last point if closed
      for (let i = 0; i < sampled.length - 1; i++) {
        pts.push(sampled[i]);
      }
      break;
    }
  }

  return pts;
}

/**
 * Creates a THREE.Path hole for a stencil item positioned at (cx, cy).
 */
export function createStencilHolePath(item: StencilItem, cx: number, cy: number): THREE.Path {
  const localPts = getStencilLocalPoints(item.shape, item.size);
  return buildClockwiseHolePath(localPts, cx, cy, item.rotation || 0);
}

/**
 * Automatically distributes stencil shapes neatly inside the active drafting tool's usable area
 * with guaranteed clearance between shapes, graduations, hanging holes, and custom text.
 */
export function autoLayoutStencils(
  items: StencilItem[],
  config: DraftingToolConfig
): StencilItem[] {
  if (items.length === 0) return [];

  const n = items.length;
  const minGap = 2.8;

  if (config.toolType === 'ruler') {
    const hasText = config.customTextEnabled && config.customText.trim().length > 0;
    const isDual = config.scaleSystem === 'both';

    const holeD = config.edgeHolesEnabled ? Math.min(8, Math.max(1.2, config.edgeHolesDiameter || 2.4)) : 0;
    const holeR = holeD / 2;
    const edgeMargin = config.edgeHolesEnabled ? Math.max(holeR + 1.4, config.edgeHolesMargin || 4.5) : 0;
    const hasBottomHoles =
      config.edgeHolesEnabled &&
      (config.edgeHolesPlacement === 'edge_a' || config.edgeHolesPlacement === 'both');
    const bottomHoleOffset = hasBottomHoles ? edgeMargin + holeR + 2.5 : 0;

    // Top ticks+numbers reach ~12mm inward from top edge; bottom ticks (dual) ~12mm from bottom.
    // Bottom text occupies ~9.5mm from bottom edge (or shifts above bottom holes).
    const topLimit = config.rulerWidth / 2 - (config.marksEnabled ? 13.0 : 3.5);
    const botLimit =
      -config.rulerWidth / 2 +
      (isDual && config.marksEnabled
        ? 13.0
        : hasText
        ? bottomHoleOffset + 10.0
        : Math.max(3.5, bottomHoleOffset + 1.5));

    const bandH = Math.max(8, topLimit - botLimit);
    const yCenter = (topLimit + botLimit) / 2;

    // In dual-scale mode with custom text, reserve left 34mm for the text block
    const leftReserve = isDual && hasText ? 34 : 0;
    const usableLeft = -config.rulerLength / 2 + 4 + leftReserve;
    const usableRight = config.rulerLength / 2 - 4;
    const usableSpan = Math.max(20, usableRight - usableLeft);

    const maxByHeight = bandH / 1.12;
    const maxByWidth = (usableSpan - (n - 1) * minGap) / (n * 1.12);
    const targetMax = Math.max(6, Math.min(maxByHeight, maxByWidth));

    const sizes = items.map(it => Number(Math.max(6, Math.min(it.size, targetMax)).toFixed(1)));
    const avgRadius = (sizes[0] || targetMax) * 0.56;
    const effLeft = usableLeft + avgRadius;
    const effRight = usableRight - avgRadius;

    return items.map((item, idx) => {
      const t = n === 1 ? 0.5 : idx / (n - 1);
      const x = n === 1 ? (usableLeft + usableRight) / 2 : effLeft + t * Math.max(0, effRight - effLeft);
      return {
        ...item,
        x: Number(x.toFixed(1)),
        y: Number(yCenter.toFixed(1)),
        size: sizes[idx],
      };
    });
  }

  if (config.toolType === 'protractor') {
    const r = Math.max(35, config.protractorDiameter / 2);
    const rOuterLimit = r - (config.marksEnabled ? 15.0 : 5.0);
    const hasText = config.customTextEnabled && config.customText.trim().length > 0;

    if (config.protractorSpan === '180') {
      const rInnerClear = hasText && config.protractorHasBaseRuler ? 15.5 : 6.0;
      const midR = Math.max(12, (rInnerClear + rOuterLimit) * 0.54);
      const radialAvail = Math.max(8, (rOuterLimit - rInnerClear) * 0.88);

      if (n === 1) {
        const size = Math.max(6, Math.min(items[0].size, radialAvail / 1.12, r * 0.34));
        return [
          {
            ...items[0],
            x: 0,
            y: Number(midR.toFixed(1)),
            size: Number(size.toFixed(1)),
          },
        ];
      }

      // Check single-arc capacity from 158° to 22°
      const arcSpanRad = (136 * Math.PI) / 180;
      const singleStepRad = arcSpanRad / (n - 1);
      const singleChord = 2 * midR * Math.sin(singleStepRad / 2);
      const singleMaxSize = Math.min((singleChord - minGap) / 1.12, radialAvail / 1.12);

      if (n <= 5 || singleMaxSize >= 9.5) {
        const clampedMax = Math.max(6, singleMaxSize);
        return items.map((item, idx) => {
          const angleDeg = 158 - (idx / (n - 1)) * 136;
          const rad = (angleDeg * Math.PI) / 180;
          const sz = Math.max(6, Math.min(item.size, clampedMax));
          return {
            ...item,
            x: Number((Math.cos(rad) * midR).toFixed(1)),
            y: Number((Math.sin(rad) * midR).toFixed(1)),
            size: Number(sz.toFixed(1)),
          };
        });
      }

      // Two concentric arcs for larger stencil counts
      const nOuter = Math.ceil(n * 0.62);
      const nInner = n - nOuter;
      const outerR = rInnerClear + (rOuterLimit - rInnerClear) * 0.72;
      const innerR = rInnerClear + (rOuterLimit - rInnerClear) * 0.25;
      const ringThickness = (outerR - innerR) * 0.82;

      const outerChord =
        nOuter <= 1 ? outerR : 2 * outerR * Math.sin(((140 * Math.PI) / 180) / (2 * (nOuter - 1)));
      const innerChord =
        nInner <= 1 ? innerR : 2 * innerR * Math.sin(((104 * Math.PI) / 180) / (2 * (nInner - 1)));

      const maxSzOuter = Math.max(6, Math.min((outerChord - minGap) / 1.12, ringThickness / 1.12));
      const maxSzInner = Math.max(6, Math.min((innerChord - minGap) / 1.12, ringThickness / 1.12));

      return items.map((item, idx) => {
        if (idx < nOuter) {
          const t = nOuter === 1 ? 0.5 : idx / (nOuter - 1);
          const rad = ((160 - t * 140) * Math.PI) / 180;
          const sz = Math.max(6, Math.min(item.size, maxSzOuter));
          return {
            ...item,
            x: Number((Math.cos(rad) * outerR).toFixed(1)),
            y: Number((Math.sin(rad) * outerR).toFixed(1)),
            size: Number(sz.toFixed(1)),
          };
        } else {
          const i2 = idx - nOuter;
          const t = nInner === 1 ? 0.5 : i2 / (nInner - 1);
          const rad = ((142 - t * 104) * Math.PI) / 180;
          const sz = Math.max(6, Math.min(item.size, maxSzInner));
          return {
            ...item,
            x: Number((Math.cos(rad) * innerR).toFixed(1)),
            y: Number((Math.sin(rad) * innerR).toFixed(1)),
            size: Number(sz.toFixed(1)),
          };
        }
      });
    } else {
      // 360° Protractor
      const rInnerClear = hasText ? 14.5 : 5.5;
      if (n === 1) {
        const ringR = (rInnerClear + rOuterLimit) * 0.52;
        const maxSz = Math.max(6, Math.min((rOuterLimit - rInnerClear) * 0.85, r * 0.34));
        return [
          {
            ...items[0],
            x: 0,
            y: Number(ringR.toFixed(1)),
            size: Number(Math.min(items[0].size, maxSz).toFixed(1)),
          },
        ];
      }

      if (n <= 8) {
        const ringR = (rInnerClear + rOuterLimit) * 0.52;
        const radialBand = (rOuterLimit - rInnerClear) * 0.86;
        const chord = 2 * ringR * Math.sin(Math.PI / n);
        const maxSz = Math.max(6, Math.min((chord - minGap) / 1.12, radialBand / 1.12, 20));
        // Rotate even counts by half step so no stencil lands directly on the bottom hanging hole (-90°)
        const startAngle = n % 2 === 0 ? Math.PI / 2 + Math.PI / n : Math.PI / 2;

        return items.map((item, idx) => {
          const angle = startAngle + (idx / n) * Math.PI * 2;
          const sz = Math.max(6, Math.min(item.size, maxSz));
          return {
            ...item,
            x: Number((Math.cos(angle) * ringR).toFixed(1)),
            y: Number((Math.sin(angle) * ringR).toFixed(1)),
            size: Number(sz.toFixed(1)),
          };
        });
      }

      // 9+ stencils: two concentric rings
      const nOuter = Math.ceil(n * 0.62);
      const nInner = n - nOuter;
      const outerR = rInnerClear + (rOuterLimit - rInnerClear) * 0.72;
      const innerR = rInnerClear + (rOuterLimit - rInnerClear) * 0.25;
      const ringBand = (outerR - innerR) * 0.82;

      const maxSzOuter = Math.max(
        6,
        Math.min((2 * outerR * Math.sin(Math.PI / nOuter) - minGap) / 1.12, ringBand / 1.12)
      );
      const maxSzInner = Math.max(
        6,
        Math.min((2 * innerR * Math.sin(Math.PI / Math.max(2, nInner)) - minGap) / 1.12, ringBand / 1.12)
      );

      return items.map((item, idx) => {
        if (idx < nOuter) {
          const startA = nOuter % 2 === 0 ? Math.PI / 2 + Math.PI / nOuter : Math.PI / 2;
          const angle = startA + (idx / nOuter) * Math.PI * 2;
          return {
            ...item,
            x: Number((Math.cos(angle) * outerR).toFixed(1)),
            y: Number((Math.sin(angle) * outerR).toFixed(1)),
            size: Number(Math.max(6, Math.min(item.size, maxSzOuter)).toFixed(1)),
          };
        } else {
          const i2 = idx - nOuter;
          const startA = nInner % 2 === 0 ? Math.PI / 2 + Math.PI / nInner : Math.PI / 2;
          const angle = startA + (i2 / nInner) * Math.PI * 2;
          return {
            ...item,
            x: Number((Math.cos(angle) * innerR).toFixed(1)),
            y: Number((Math.sin(angle) * innerR).toFixed(1)),
            size: Number(Math.max(6, Math.min(item.size, maxSzInner)).toFixed(1)),
          };
        }
      });
    }
  }

  // Set Square (Esquadro): row-packed inside exact right-triangle safe bounds
  const legV = Math.max(65, config.setSquareSize);
  const legH = config.setSquareType === '45_45_90' ? legV : legV / Math.sqrt(3);
  const hyp = Math.hypot(legH, legV);
  const x0 = -legH / 2;
  const y0 = -legV / 2;

  const hasText = config.customTextEnabled && config.customText.trim().length > 0;
  const bottomClear = config.marksEnabled ? (hasText ? 23.5 : 14.5) : hasText ? 15.0 : 6.0;

  const holeD = config.edgeHolesEnabled ? Math.min(7, Math.max(1.2, config.edgeHolesDiameter || 2.4)) : 0;
  const holeR = holeD / 2;
  const edgeMargin = config.edgeHolesEnabled ? Math.max(holeR + 1.4, config.edgeHolesMargin || 4.5) : 0;
  const hasVertHoles =
    config.edgeHolesEnabled &&
    (config.edgeHolesPlacement === 'edge_a' || config.edgeHolesPlacement === 'both');
  const hasHypHoles =
    config.edgeHolesEnabled &&
    (config.edgeHolesPlacement === 'edge_b' || config.edgeHolesPlacement === 'both');

  const xMin = x0 + (hasVertHoles ? Math.max(6.5, edgeMargin + holeR + 2.8) : 6.5);
  const yMin = y0 + bottomClear;
  const hypInset = hasHypHoles ? Math.max(6.5, edgeMargin + holeR + 2.8) : 6.5;

  // Greedy row packer inside the triangle for a candidate stencil size
  const tryPack = (sz: number): Array<{ x: number; y: number }> | null => {
    const half = sz * 0.56;
    const step = sz * 1.12 + minGap;
    const positions: Array<{ x: number; y: number }> = [];

    const yStart = yMin + half;
    const yEnd = y0 + legV - 14 - half;

    for (let cy = yStart; cy <= yEnd && positions.length < n; cy += step) {
      const xStart = xMin + half;
      const rhsMax = legH * legV - (hypInset + half) * hyp;
      const xEnd = x0 + (rhsMax - legH * (cy - y0)) / legV;

      if (xEnd < xStart) continue;

      const rowWidth = xEnd - xStart;
      const countInRow = Math.floor(rowWidth / step) + 1;
      const usedSpan = (countInRow - 1) * step;
      const rowOffset = (rowWidth - usedSpan) / 2;

      for (let c = 0; c < countInRow && positions.length < n; c++) {
        const cx = xStart + rowOffset + c * step;
        // Double check angle badge clearance near top corner if showNumbers is active
        if (config.marksEnabled && config.showNumbers && cy > y0 + legV - 40 && cx < x0 + 18) {
          continue;
        }
        positions.push({ x: cx, y: cy });
      }
    }

    return positions.length >= n ? positions : null;
  };

  let bestSize = 6;
  let bestPositions: Array<{ x: number; y: number }> | null = null;

  for (let testSz = 22; testSz >= 6; testSz -= 0.5) {
    const packed = tryPack(testSz);
    if (packed) {
      bestSize = testSz;
      bestPositions = packed;
      break;
    }
  }

  if (!bestPositions) {
    bestPositions = tryPack(5.5) || items.map((_, i) => ({ x: x0 + 18 + i * 8, y: yMin + 8 }));
    bestSize = 5.5;
  }

  return items.map((item, idx) => {
    const pos = bestPositions![idx] || bestPositions![bestPositions!.length - 1];
    const finalSz = Math.max(5.5, Math.min(item.size, bestSize));
    return {
      ...item,
      x: Number(pos.x.toFixed(1)),
      y: Number(pos.y.toFixed(1)),
      size: Number(finalSz.toFixed(1)),
    };
  });
}
