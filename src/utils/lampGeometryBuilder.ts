import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LampConfig, GeneratedLampData, LampDimensions } from '../types/lamp';
import { LAMP_SVG_PRESETS } from './lampPresets';
import { calculateGeometryVolumeCm3, estimateFilamentConsumption } from './volumeCalculator';

interface NormalizedSvgShape {
  outer: THREE.Vector2[]; // CCW points
  holes: THREE.Vector2[][]; // CW point arrays
}

function cleanPolygonPoints(pts: THREE.Vector2[], minDist = 0.05): THREE.Vector2[] {
  const cleaned: THREE.Vector2[] = [];
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (
      cleaned.length === 0 ||
      p.distanceTo(cleaned[cleaned.length - 1]) >= minDist
    ) {
      cleaned.push(p.clone());
    }
  }
  if (cleaned.length >= 2 && cleaned[0].distanceTo(cleaned[cleaned.length - 1]) < minDist) {
    cleaned.pop();
  }
  return cleaned;
}

function ensureWinding(pts: THREE.Vector2[], clockwise: boolean): THREE.Vector2[] {
  if (pts.length < 3) return pts;
  const isCw = THREE.ShapeUtils.isClockWise(pts);
  if (isCw !== clockwise) {
    return [...pts].reverse();
  }
  return pts;
}

function getBounds(pts: THREE.Vector2[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function clampPointsToWindow(
  pts: THREE.Vector2[],
  halfW: number,
  halfH: number
): THREE.Vector2[] {
  return pts.map(p =>
    new THREE.Vector2(
      THREE.MathUtils.clamp(p.x, -halfW, halfW),
      THREE.MathUtils.clamp(p.y, -halfH, halfH)
    )
  );
}

/**
 * Clips a polygon to a convex CCW polygon (Sutherland-Hodgman).
 */
function clipPolygonToConvex(
  subject: THREE.Vector2[],
  clip: THREE.Vector2[]
): THREE.Vector2[] {
  if (subject.length < 3 || clip.length < 3) return [];

  let output = subject.map(p => p.clone());

  for (let i = 0; i < clip.length; i++) {
    if (output.length === 0) break;
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const edgeCross = (p: THREE.Vector2) =>
      (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const inside = (p: THREE.Vector2) => edgeCross(p) >= 0;
    const intersect = (p1: THREE.Vector2, p2: THREE.Vector2) => {
      const d1 = edgeCross(p1);
      const d2 = edgeCross(p2);
      const t = d1 / (d1 - d2);
      return new THREE.Vector2(p1.x + (p2.x - p1.x) * t, p1.y + (p2.y - p1.y) * t);
    };

    const input = output;
    output = [];
    let prev = input[input.length - 1];
    let prevInside = inside(prev);
    for (const cur of input) {
      const curInside = inside(cur);
      if (curInside) {
        if (!prevInside) output.push(intersect(prev, cur));
        output.push(cur);
      } else if (prevInside) {
        output.push(intersect(prev, cur));
      }
      prev = cur;
      prevInside = curInside;
    }
  }

  return output;
}

function safeNormalizeAndMerge(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const valid = geoms
    .filter(g => g && g.getAttribute('position') && g.getAttribute('position').count >= 3)
    .map(g => {
      const nonIdx = g.index ? g.toNonIndexed() : g.clone();
      for (const attrName of Object.keys(nonIdx.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal') {
          nonIdx.deleteAttribute(attrName);
        }
      }
      if (!nonIdx.getAttribute('normal')) {
        nonIdx.computeVertexNormals();
      }
      return nonIdx;
    });

  if (valid.length === 0) {
    return new THREE.BoxGeometry(10, 10, 10);
  }
  if (valid.length === 1) {
    valid[0].computeBoundingBox();
    return valid[0];
  }

  const merged = mergeGeometries(valid, false);
  valid.forEach(g => g.dispose());
  if (!merged) {
    return new THREE.BoxGeometry(10, 10, 10);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Parses an SVG string into normalized 2D shapes centered around (offsetX, offsetY)
 * scaled to fit inside (targetW, targetH) in Y-up coordinates.
 */
export function parseSvgToLampShapes(
  svgString: string,
  targetW: number,
  targetH: number,
  scalePercent: number,
  offsetX: number,
  offsetY: number
): NormalizedSvgShape[] {
  if (!svgString || !svgString.trim()) return [];

  const loader = new SVGLoader();
  let svgData;
  try {
    svgData = loader.parse(svgString);
  } catch (err) {
    console.warn('Falha ao interpretar SVG:', err);
    return [];
  }

  if (!svgData.paths || svgData.paths.length === 0) return [];

  const rawShapes: THREE.Shape[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const path of svgData.paths) {
    const shapes = path.toShapes(false);
    if (!shapes || shapes.length === 0) continue;

    for (const s of shapes) {
      const pts = s.getPoints(18);
      if (pts.length < 3) continue;
      rawShapes.push(s);
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }

  if (rawShapes.length === 0 || !Number.isFinite(minX)) return [];

  const rawW = Math.max(1e-3, maxX - minX);
  const rawH = Math.max(1e-3, maxY - minY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const fitScale = Math.min(targetW / rawW, targetH / rawH) * (scalePercent / 100);

  const transformPoint = (p: THREE.Vector2) =>
    new THREE.Vector2(
      (p.x - centerX) * fitScale + offsetX,
      -(p.y - centerY) * fitScale + offsetY
    );

  const normalized: NormalizedSvgShape[] = [];
  for (const s of rawShapes) {
    const outerPts = ensureWinding(
      cleanPolygonPoints(s.getPoints(18).map(transformPoint), 0.12),
      false // CCW outer
    );
    if (outerPts.length < 3) continue;

    const holes: THREE.Vector2[][] = [];
    if (s.holes && s.holes.length > 0) {
      for (const h of s.holes) {
        const hPts = ensureWinding(
          cleanPolygonPoints(h.getPoints(16).map(transformPoint), 0.12),
          true // CW holes
        );
        if (hPts.length >= 3) {
          holes.push(hPts);
        }
      }
    }

    normalized.push({ outer: outerPts, holes });
  }

  return normalized;
}

function makeRoundedRectPath(
  halfW: number,
  halfH: number,
  radius: number,
  clockwise: boolean
): THREE.Path {
  const r = Math.min(radius, halfW * 0.4, halfH * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-halfW + r, -halfH);
  shape.lineTo(halfW - r, -halfH);
  if (r > 0.05) shape.quadraticCurveTo(halfW, -halfH, halfW, -halfH + r);
  shape.lineTo(halfW, halfH - r);
  if (r > 0.05) shape.quadraticCurveTo(halfW, halfH, halfW - r, halfH);
  shape.lineTo(-halfW + r, halfH);
  if (r > 0.05) shape.quadraticCurveTo(-halfW, halfH, -halfW, halfH - r);
  shape.lineTo(-halfW, -halfH + r);
  if (r > 0.05) shape.quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH);

  const pts = ensureWinding(cleanPolygonPoints(shape.getPoints(10), 0.05), clockwise);
  const path = new THREE.Path();
  if (pts.length > 0) {
    path.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      path.lineTo(pts[i].x, pts[i].y);
    }
    path.closePath();
  }
  return path;
}

function makeRectSlab(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  depth: number,
  zOffset = 0
): THREE.BufferGeometry {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const s = new THREE.Shape();
  s.moveTo(minX, minY);
  s.lineTo(maxX, minY);
  s.lineTo(maxX, maxY);
  s.lineTo(minX, maxY);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: false,
    curveSegments: 4,
  });
  if (zOffset !== 0) {
    geom.translate(0, 0, zOffset);
  }
  return geom;
}

function shapeFromPoints(pts: THREE.Vector2[], holes?: THREE.Vector2[][]): THREE.Shape {
  const s = new THREE.Shape();
  if (pts.length < 3) return s;
  s.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    s.lineTo(pts[i].x, pts[i].y);
  }
  s.closePath();

  if (holes) {
    for (const hPts of holes) {
      if (hPts.length < 3) continue;
      const p = new THREE.Path();
      p.moveTo(hPts[0].x, hPts[0].y);
      for (let i = 1; i < hPts.length; i++) {
        p.lineTo(hPts[i].x, hPts[i].y);
      }
      p.closePath();
      s.holes.push(p);
    }
  }
  return s;
}

/**
 * Builds a flat 2D stencil panel extruded along local +Z from [0..wallThickness].
 * Local X in [-panelW/2, +panelW/2], local Y in [-panelH/2, +panelH/2].
 */
function buildFlatPanelGeometry(
  panelW: number,
  panelH: number,
  wallThickness: number,
  frameMargin: number,
  svgShapes: NormalizedSvgShape[],
  config: LampConfig,
  isActiveStencil: boolean,
  bridgeCounter: { count: number }
): THREE.BufferGeometry {
  if (!isActiveStencil || svgShapes.length === 0) {
    return makeRectSlab(-panelW / 2, -panelH / 2, panelW / 2, panelH / 2, wallThickness);
  }

  const winHalfW = Math.max(8, panelW / 2 - frameMargin);
  const winHalfH = Math.max(8, panelH / 2 - frameMargin);
  const bridgeThick = Math.max(0.4, wallThickness - 0.04);
  const bridgeZOffset = (wallThickness - bridgeThick) / 2;

  const parts: THREE.BufferGeometry[] = [];

  if (config.stencilMode === 'cutout') {
    // Panel is solid wall with SVG outer contours punched as holes.
    // Nested SVG holes (like eyes) become solid islands inside the cutout, supported by bridges.
    const panelShape = shapeFromPoints([
      new THREE.Vector2(-panelW / 2, -panelH / 2),
      new THREE.Vector2(panelW / 2, -panelH / 2),
      new THREE.Vector2(panelW / 2, panelH / 2),
      new THREE.Vector2(-panelW / 2, panelH / 2),
    ]);

    for (const svgItem of svgShapes) {
      const clampedOuter = clampPointsToWindow(svgItem.outer, winHalfW, winHalfH);
      const cwHole = ensureWinding(clampedOuter, true);
      if (cwHole.length < 3) continue;

      const holePath = new THREE.Path();
      holePath.moveTo(cwHole[0].x, cwHole[0].y);
      for (let i = 1; i < cwHole.length; i++) {
        holePath.lineTo(cwHole[i].x, cwHole[i].y);
      }
      holePath.closePath();
      panelShape.holes.push(holePath);

      // Re-add nested inner islands (e.g. eyes inside head cutout)
      for (const innerHolePts of svgItem.holes) {
        const clampedIsland = clampPointsToWindow(innerHolePts, winHalfW - 0.8, winHalfH - 0.8);
        const ccwIsland = ensureWinding(clampedIsland, false);
        if (ccwIsland.length < 3) continue;

        try {
          const islandShape = shapeFromPoints(ccwIsland);
          const islandGeom = new THREE.ExtrudeGeometry(islandShape, {
            depth: wallThickness,
            bevelEnabled: false,
            curveSegments: 8,
          });
          parts.push(islandGeom);

          if (config.autoBridges) {
            const bounds = getBounds(ccwIsland);
            const targetEdgeX = bounds.cx <= 0 ? -winHalfW - 1.5 : winHalfW + 1.5;
            const bridge = makeRectSlab(
              bounds.cx,
              bounds.cy - config.bridgeWidth / 2,
              targetEdgeX,
              bounds.cy + config.bridgeWidth / 2,
              bridgeThick,
              bridgeZOffset
            );
            parts.push(bridge);
            bridgeCounter.count += 1;
          }
        } catch {
          // Skip degenerate island
        }
      }
    }

    try {
      const frameGeom = new THREE.ExtrudeGeometry(panelShape, {
        depth: wallThickness,
        bevelEnabled: false,
        curveSegments: 10,
      });
      parts.unshift(frameGeom);
    } catch {
      parts.unshift(makeRectSlab(-panelW / 2, -panelH / 2, panelW / 2, panelH / 2, wallThickness));
    }
  } else {
    // 'silhouette_shadow': Open luminous window in panel + solid SVG character silhouette inside
    // SVG internal holes remain cut open so eyes/windows glow!
    const frameShape = shapeFromPoints([
      new THREE.Vector2(-panelW / 2, -panelH / 2),
      new THREE.Vector2(panelW / 2, -panelH / 2),
      new THREE.Vector2(panelW / 2, panelH / 2),
      new THREE.Vector2(-panelW / 2, panelH / 2),
    ]);
    const windowHole = makeRoundedRectPath(
      winHalfW,
      winHalfH,
      Math.min(6, frameMargin * 0.45),
      true
    );
    frameShape.holes.push(windowHole);

    parts.push(
      new THREE.ExtrudeGeometry(frameShape, {
        depth: wallThickness,
        bevelEnabled: false,
        curveSegments: 10,
      })
    );

    for (const svgItem of svgShapes) {
      const clampedOuter = ensureWinding(
        clampPointsToWindow(svgItem.outer, winHalfW, winHalfH),
        false
      );
      if (clampedOuter.length < 3) continue;

      const innerHoles = svgItem.holes
        .map(h => ensureWinding(clampPointsToWindow(h, winHalfW - 0.5, winHalfH - 0.5), true))
        .filter(h => h.length >= 3);

      try {
        const silhouetteShape = shapeFromPoints(clampedOuter, innerHoles);
        const silhouetteGeom = new THREE.ExtrudeGeometry(silhouetteShape, {
          depth: wallThickness,
          bevelEnabled: false,
          curveSegments: 10,
        });
        parts.push(silhouetteGeom);

        const bounds = getBounds(clampedOuter);
        const touchesBottom = bounds.minY <= -winHalfH + 1.2;

        if (config.autoBridges) {
          // Bottom pedestal anchor if close to bottom or vertical drop bridge
          if (touchesBottom) {
            const anchorHalfW = Math.max(
              config.bridgeWidth,
              Math.min((bounds.maxX - bounds.minX) * 0.28, winHalfW * 0.5)
            );
            parts.push(
              makeRectSlab(
                bounds.cx - anchorHalfW,
                -winHalfH - 1.5,
                bounds.cx + anchorHalfW,
                bounds.minY + 1.2,
                bridgeThick,
                bridgeZOffset
              )
            );
          } else {
            // Connect detached figure to nearest edge (bottom or left/right)
            const distBottom = Math.abs(bounds.minY - -winHalfH);
            const distLeft = Math.abs(bounds.minX - -winHalfW);
            const distRight = Math.abs(winHalfW - bounds.maxX);
            const minDist = Math.min(distBottom, distLeft, distRight);

            if (minDist === distBottom) {
              parts.push(
                makeRectSlab(
                  bounds.cx - config.bridgeWidth / 2,
                  -winHalfH - 1.5,
                  bounds.cx + config.bridgeWidth / 2,
                  bounds.cy,
                  bridgeThick,
                  bridgeZOffset
                )
              );
            } else {
              const targetX = distLeft <= distRight ? -winHalfW - 1.5 : winHalfW + 1.5;
              parts.push(
                makeRectSlab(
                  bounds.cx,
                  bounds.cy - config.bridgeWidth / 2,
                  targetX,
                  bounds.cy + config.bridgeWidth / 2,
                  bridgeThick,
                  bridgeZOffset
                )
              );
            }
            bridgeCounter.count += 1;
          }

          // Top/side stabilizer bridge for tall silhouettes so they don't wobble during printing
          if (bounds.maxY - bounds.minY > winHalfH * 0.65) {
            const sideTargetX = bounds.cx <= 0 ? -winHalfW - 1.5 : winHalfW + 1.5;
            const stabY = THREE.MathUtils.lerp(bounds.minY, bounds.maxY, 0.58);
            parts.push(
              makeRectSlab(
                bounds.cx,
                stabY - config.bridgeWidth / 2,
                sideTargetX,
                stabY + config.bridgeWidth / 2,
                bridgeThick,
                bridgeZOffset
              )
            );
            bridgeCounter.count += 1;
          }
        }
      } catch {
        // Ignore degenerate shape
      }
    }
  }

  return safeNormalizeAndMerge(parts);
}

function makeRegularPolygonPoints(sides: number, circumradius: number, startAngle: number): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i * 2 * Math.PI) / sides;
    pts.push(new THREE.Vector2(circumradius * Math.cos(a), circumradius * Math.sin(a)));
  }
  return ensureWinding(pts, false);
}

function buildTopCapGeometry(
  sides: number,
  R_inner_in: number,
  R_inner_out: number,
  wallThickness: number,
  lampHeight: number,
  config: LampConfig,
  bridgeCounter: { count: number }
): THREE.BufferGeometry | null {
  if (config.topMode === 'open') return null;

  const startCornerAngle = -Math.PI / 2 + Math.PI / sides;
  const outerPts = makeRegularPolygonPoints(sides, R_inner_out + 0.08, startCornerAngle);

  if (config.topMode === 'solid') {
    const capShape = shapeFromPoints(outerPts);
    const g = new THREE.ExtrudeGeometry(capShape, {
      depth: wallThickness,
      bevelEnabled: false,
      curveSegments: 8,
    });
    g.translate(0, 0, lampHeight - wallThickness);
    return g;
  }

  // 'svg_cutout': Top cap projects SVG onto ceiling!
  const safeDia = Math.max(20, (R_inner_in - Math.max(4, config.frameMargin * 0.55)) * 2);
  const clipRadius = safeDia * 0.48;
  // Clip window follows the real cap polygon (inset by its apothem), not a bounding square
  const clipPolygon = makeRegularPolygonPoints(
    sides,
    clipRadius / Math.cos(Math.PI / sides),
    startCornerAngle
  );
  const topSvgShapes = parseSvgToLampShapes(
    config.svgContent,
    safeDia * 0.86,
    safeDia * 0.86,
    config.svgScalePercent,
    0,
    0
  )
    .map(item => {
      const outer = ensureWinding(
        cleanPolygonPoints(clipPolygonToConvex(item.outer, clipPolygon), 0.12),
        false
      );
      const holes = item.holes
        .map(h =>
          ensureWinding(cleanPolygonPoints(clipPolygonToConvex(h, clipPolygon), 0.12), true)
        )
        .filter(h => h.length >= 3);
      return { outer, holes };
    })
    .filter(item => item.outer.length >= 3);

  if (topSvgShapes.length === 0) {
    const capShape = shapeFromPoints(outerPts);
    const g = new THREE.ExtrudeGeometry(capShape, {
      depth: wallThickness,
      bevelEnabled: false,
    });
    g.translate(0, 0, lampHeight - wallThickness);
    return g;
  }

  const parts: THREE.BufferGeometry[] = [];
  const capShape = shapeFromPoints(outerPts);
  const bridgeThick = Math.max(0.4, wallThickness - 0.04);
  const bridgeZ = (wallThickness - bridgeThick) / 2;

  for (const item of topSvgShapes) {
    const clamped = item.outer;
    const cwHole = ensureWinding(clamped, true);
    if (cwHole.length < 3) continue;

    const p = new THREE.Path();
    p.moveTo(cwHole[0].x, cwHole[0].y);
    for (let i = 1; i < cwHole.length; i++) p.lineTo(cwHole[i].x, cwHole[i].y);
    p.closePath();
    capShape.holes.push(p);

    for (const h of item.holes) {
      const ccwIsland = ensureWinding(h, false);
      if (ccwIsland.length < 3) continue;
      try {
        parts.push(
          new THREE.ExtrudeGeometry(shapeFromPoints(ccwIsland), {
            depth: wallThickness,
            bevelEnabled: false,
            curveSegments: 8,
          })
        );
        if (config.autoBridges) {
          const b = getBounds(ccwIsland);
          const edgeX = b.cx <= 0 ? -clipRadius - 2 : clipRadius + 2;
          parts.push(
            makeRectSlab(
              b.cx,
              b.cy - config.bridgeWidth / 2,
              edgeX,
              b.cy + config.bridgeWidth / 2,
              bridgeThick,
              bridgeZ
            )
          );
          bridgeCounter.count += 1;
        }
      } catch {
        // Ignore degenerate island
      }
    }
  }

  try {
    parts.unshift(
      new THREE.ExtrudeGeometry(capShape, {
        depth: wallThickness,
        bevelEnabled: false,
        curveSegments: 10,
      })
    );
  } catch {
    parts.unshift(
      new THREE.ExtrudeGeometry(shapeFromPoints(outerPts), {
        depth: wallThickness,
        bevelEnabled: false,
      })
    );
  }

  const merged = safeNormalizeAndMerge(parts);
  merged.translate(0, 0, lampHeight - wallThickness);
  return merged;
}

function buildRemovableBaseGeometry(
  sides: number,
  R_out: number,
  R_inner_in: number,
  R_inner_out: number,
  config: LampConfig
): THREE.BufferGeometry | null {
  if (!config.baseEnabled) return null;

  const startCornerAngle = -Math.PI / 2 + Math.PI / sides;
  const basePlateR = R_out + 1.5;
  const platePts = makeRegularPolygonPoints(sides, basePlateR, startCornerAngle);
  const plateShape = shapeFromPoints(platePts);

  const maxHoleRadius = Math.max(5, R_inner_in - 6);
  const holeR = config.ledHoleDiameter > 0 ? Math.min(config.ledHoleDiameter / 2, maxHoleRadius) : 0;

  if (holeR >= 4) {
    const holePath = new THREE.Path();
    holePath.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    plateShape.holes.push(holePath);
  }

  const parts: THREE.BufferGeometry[] = [];
  const plateHeight = config.baseHeight;

  if (config.cableSlotEnabled) {
    // Build main solid plate up to Z=3.5 and slotted top or recessed bottom channel on +Y back
    // Simpler clean approach: solid plate above slot (3.5mm..plateHeight) + U-shaped plate with 7mm channel below (0..3.5mm)
    const slotDepth = Math.min(3.6, plateHeight * 0.55);
    const slotHalfW = 3.5; // 7mm wide USB cable pass-through

    // Lower layer with cable notch on +Y edge
    const lowerPts = makeRegularPolygonPoints(sides, basePlateR, startCornerAngle);
    // Punch rectangular cable notch via boolean-like thin ring or extruded C-plate
    // Actually, cutting a clean notch from Y = holeR * 0.5 to basePlateR + 2 at +Y:
    // Let's keep plate solid except a clean outer notch path merged cleanly by constructing outer polygon with slot!
    const upperPlate = new THREE.ExtrudeGeometry(plateShape, {
      depth: Math.max(1.6, plateHeight - slotDepth),
      bevelEnabled: false,
      curveSegments: 24,
    });
    upperPlate.translate(0, 0, slotDepth);
    parts.push(upperPlate);

    // Lower 2 halves or slotted polygon: let's add 2 side support feet/blocks around the +Y slot so it's 100% print-flat!
    const slottedShape = shapeFromPoints(lowerPts);
    if (holeR >= 4) {
      const hp = new THREE.Path();
      hp.absarc(0, 0, holeR, 0, Math.PI * 2, true);
      slottedShape.holes.push(hp);
    }
    // Subtract slot as an edge notch by splitting around +Y? Even cleaner: punch a slot hole from holeR+2 to R_in - 1 on +Y, OR leave bottom open edge?
    // Wait: cutting into outer boundary cleanly:
    const notchOuter = new THREE.Shape();
    // Trace platePts, inserting notch where Y > 0 & X crosses [-slotHalfW, +slotHalfW]
    // Even simpler and guaranteed manifold for ANY N-gon: create an open rectangular rim ring around the bottom? No, inserting 4 points into a regular polygon at top edge (+Y):
    // Let's check: for N=4,6,8, top edge is horizontal at y = +R_in_base!
    // Wait: N=4 startCornerAngle = -PI/4 -> vertices at (-45°, +45°, +135°, +225°). Top edge goes from +45° to +135° at Y = +baseInR!
    // N=6 startCornerAngle = -60° -> top edge goes from +60° to +120° at Y = +baseInR!
    // N=8 startCornerAngle = -67.5° -> top edge goes from +67.5° to +112.5° at Y = +baseInR!
    // Every single N-gon (4, 6, 8) has a horizontal flat edge at the exact back (+Y)!
    const baseInR = basePlateR * Math.cos(Math.PI / sides);
    const notchedPts: THREE.Vector2[] = [];
    for (let i = 0; i < lowerPts.length; i++) {
      const cur = lowerPts[i];
      const next = lowerPts[(i + 1) % lowerPts.length];
      notchedPts.push(cur);
      // Detect the flat +Y top edge (cur.x > 0, next.x < 0, both positive Y near baseInR)
      if (cur.y > baseInR * 0.9 && next.y > baseInR * 0.9 && cur.x > slotHalfW && next.x < -slotHalfW) {
        const innerY = Math.max(holeR + 2.5, baseInR * 0.35);
        notchedPts.push(new THREE.Vector2(slotHalfW, cur.y));
        notchedPts.push(new THREE.Vector2(slotHalfW, innerY));
        notchedPts.push(new THREE.Vector2(-slotHalfW, innerY));
        notchedPts.push(new THREE.Vector2(-slotHalfW, next.y));
      }
    }
    const lowerNotchedShape = shapeFromPoints(ensureWinding(notchedPts, false));
    if (holeR >= 4) {
      const hp = new THREE.Path();
      hp.absarc(0, 0, holeR, 0, Math.PI * 2, true);
      lowerNotchedShape.holes.push(hp);
    }
    parts.push(
      new THREE.ExtrudeGeometry(lowerNotchedShape, {
        depth: slotDepth,
        bevelEnabled: false,
        curveSegments: 24,
      })
    );
  } else {
    parts.push(
      new THREE.ExtrudeGeometry(plateShape, {
        depth: plateHeight,
        bevelEnabled: false,
        curveSegments: 24,
      })
    );
  }

  // Alignment lip ring on top of base plate (slides inside lamp housing)
  const lipOuterR = Math.max(12, R_inner_out - config.baseTolerance);
  const lipInnerR = Math.max(8, lipOuterR - 3.6);
  if (lipOuterR > lipInnerR + 1.5) {
    const lipOuterPts = makeRegularPolygonPoints(sides, lipOuterR, startCornerAngle);
    const lipInnerPts = ensureWinding(
      makeRegularPolygonPoints(sides, lipInnerR, startCornerAngle),
      true
    );
    const lipShape = shapeFromPoints(lipOuterPts, [lipInnerPts]);
    const lipGeom = new THREE.ExtrudeGeometry(lipShape, {
      depth: 4.0,
      bevelEnabled: false,
      curveSegments: 8,
    });
    lipGeom.translate(0, 0, plateHeight);
    parts.push(lipGeom);
  }

  return safeNormalizeAndMerge(parts);
}

/**
 * Distância em X entre o centro da cúpula e a base/difusor quando baseLayout = 'print_bed'.
 * Também usada na exportação 3MF para manter o mesmo espaçamento do preview.
 */
export function getLampSideSpacing(config: LampConfig): number {
  const sides = config.shapeType === 'square_box' ? 4 : config.shapeType === 'hex_lantern' ? 6 : 8;
  const R_in = config.lampWidth / 2;
  const R_out = R_in / Math.cos(Math.PI / sides);
  return R_out * 2 + 20;
}

/**
 * Generates all 3D geometries for the SVG Projection Shadow Lamp.
 */
export function buildLampGeometries(config: LampConfig): GeneratedLampData {
  const warnings: string[] = [];
  const bridgeCounter = { count: 0 };

  const activeSvg =
    config.svgContent && config.svgContent.trim().length > 0
      ? config.svgContent
      : LAMP_SVG_PRESETS[0].svg;

  const sides = config.shapeType === 'square_box' ? 4 : config.shapeType === 'hex_lantern' ? 6 : 8;
  const R_in = config.lampWidth / 2;
  const R_out = R_in / Math.cos(Math.PI / sides);
  const R_inner_in = Math.max(12, R_in - config.wallThickness);
  const R_inner_out = R_inner_in / Math.cos(Math.PI / sides);

  const sideW = 2 * R_in * Math.tan(Math.PI / sides);
  const innerSideW = 2 * R_inner_in * Math.tan(Math.PI / sides);
  const pillarEdgeOffset = Math.max(
    4.0,
    config.wallThickness * Math.tan(Math.PI / sides) + 2.0
  );
  const panelW = Math.max(20, sideW - 2 * pillarEdgeOffset);
  const panelH = config.lampHeight;

  const effectiveFrameMargin = Math.min(
    config.frameMargin,
    Math.max(4, panelW * 0.25),
    Math.max(4, panelH * 0.25)
  );
  const winW = Math.max(10, panelW - 2 * effectiveFrameMargin);
  const winH = Math.max(10, panelH - 2 * effectiveFrameMargin);

  const svgShapes = parseSvgToLampShapes(
    activeSvg,
    winW * 0.92,
    winH * 0.92,
    config.svgScalePercent,
    config.svgOffsetX,
    config.svgOffsetY
  );

  if (svgShapes.length === 0) {
    warnings.push('Nenhuma forma SVG fechada detectada. Verifique o arquivo SVG enviado.');
  }

  const housingParts: THREE.BufferGeometry[] = [];
  const diffuserParts: THREE.BufferGeometry[] = [];

  // 1. Mitered Corner Pillars (N corners around Z)
  const alpha = (2 * Math.PI) / sides;
  const O = new THREE.Vector2(sideW / 2, -R_in);
  const I = new THREE.Vector2(innerSideW / 2, -R_inner_in);
  const P_prev = new THREE.Vector2(sideW / 2 - pillarEdgeOffset, -R_in);
  const Q_prev = new THREE.Vector2(sideW / 2 - pillarEdgeOffset, -R_inner_in);
  const P_next = new THREE.Vector2(
    O.x + pillarEdgeOffset * Math.cos(alpha),
    O.y + pillarEdgeOffset * Math.sin(alpha)
  );
  const Q_next = new THREE.Vector2(
    P_next.x + config.wallThickness * -Math.sin(alpha),
    P_next.y + config.wallThickness * Math.cos(alpha)
  );

  const cornerPts = ensureWinding([O, P_next, Q_next, I, Q_prev, P_prev], false);
  const basePillarGeom = new THREE.ExtrudeGeometry(shapeFromPoints(cornerPts), {
    depth: panelH,
    bevelEnabled: false,
    curveSegments: 4,
  });

  for (let i = 0; i < sides; i++) {
    const pGeom = basePillarGeom.clone();
    pGeom.rotateZ(i * alpha);
    housingParts.push(pGeom);
  }
  basePillarGeom.dispose();

  // 2. Side Wall Panels (Stencil Cutouts vs Solid)
  const isFaceActive = (faceIdx: number) => {
    if (config.activeFaces === 'all_sides') return true;
    if (config.activeFaces === 'front') return faceIdx === 0;
    // front_back: face 0 and opposite face sides/2
    return faceIdx === 0 || faceIdx === Math.floor(sides / 2);
  };

  // Pre-build 1 stencil panel and 1 solid panel (huge speedup for multi-face!)
  const stencilBridgeCount = { count: 0 };
  const activePanelTemplate = buildFlatPanelGeometry(
    panelW,
    panelH,
    config.wallThickness,
    effectiveFrameMargin,
    svgShapes,
    config,
    true,
    stencilBridgeCount
  );
  const solidPanelTemplate = buildFlatPanelGeometry(
    panelW,
    panelH,
    config.wallThickness,
    effectiveFrameMargin,
    svgShapes,
    config,
    false,
    { count: 0 }
  );

  let activePanelCount = 0;
  for (let i = 0; i < sides; i++) {
    const active = isFaceActive(i);
    if (active) activePanelCount++;

    const panelClone = (active ? activePanelTemplate : solidPanelTemplate).clone();
    // Place outer surface at z=0 and inner surface at z=-wallThickness, then rotateX(+90deg)
    panelClone.translate(0, 0, -config.wallThickness);
    panelClone.rotateX(Math.PI / 2);
    panelClone.translate(0, -R_in, panelH / 2);
    panelClone.rotateZ(i * alpha);
    housingParts.push(panelClone);

    // Optional internal white diffuser sheet behind active faces
    if (config.diffuserEnabled && active) {
      const diffW = Math.max(8, panelW - 2.0);
      const diffH = Math.max(8, panelH - 4.0);
      const diffPanel = makeRectSlab(
        -diffW / 2,
        -diffH / 2,
        diffW / 2,
        diffH / 2,
        config.diffuserThickness
      );
      diffPanel.translate(0, 0, -config.diffuserThickness);
      diffPanel.rotateX(Math.PI / 2);
      diffPanel.translate(0, -R_inner_in + config.diffuserThickness + 0.15, panelH / 2);
      diffPanel.rotateZ(i * alpha);
      diffuserParts.push(diffPanel);
    }
  }

  bridgeCounter.count = stencilBridgeCount.count * activePanelCount;
  activePanelTemplate.dispose();
  solidPanelTemplate.dispose();

  // 3. Top Cap (Open / Solid / SVG Cutout for Ceiling Projection)
  const topCapGeom = buildTopCapGeometry(
    sides,
    R_inner_in,
    R_inner_out,
    config.wallThickness,
    panelH,
    config,
    bridgeCounter
  );
  if (topCapGeom) {
    housingParts.push(topCapGeom);
  }

  const housingGeometry = safeNormalizeAndMerge(housingParts);
  housingParts.forEach(g => g.dispose());

  let diffuserGeometry: THREE.BufferGeometry | null =
    diffuserParts.length > 0 ? safeNormalizeAndMerge(diffuserParts) : null;
  diffuserParts.forEach(g => g.dispose());

  // 4. Removable LED / Puck Light Base
  const baseGeometry = buildRemovableBaseGeometry(
    sides,
    R_out,
    R_inner_in,
    R_inner_out,
    config
  );

  // Position housing & diffuser depending on baseLayout
  if (config.baseLayout === 'assembled') {
    if (config.baseEnabled && baseGeometry) {
      housingGeometry.translate(0, 0, config.baseHeight);
      if (diffuserGeometry) {
        diffuserGeometry.translate(0, 0, config.baseHeight);
      }
    }
  } else {
    // 'print_bed': Base sits flat on +X and diffuser panels move to -X, both on Z = 0
    const shiftX = getLampSideSpacing(config);
    if (config.baseEnabled && baseGeometry) {
      baseGeometry.translate(shiftX, 0, 0);
    }
    if (diffuserGeometry) {
      diffuserGeometry.translate(-shiftX, 0, 0);
    }
  }

  const combineList: THREE.BufferGeometry[] = [housingGeometry];
  if (baseGeometry) combineList.push(baseGeometry);
  if (diffuserGeometry) combineList.push(diffuserGeometry);
  const combinedGeometry = safeNormalizeAndMerge(combineList);

  const bbox = combinedGeometry.boundingBox || new THREE.Box3();
  const size = new THREE.Vector3();
  bbox.getSize(size);

  // Peso e tempo alinhados ao volume real usado pelo MaterialEstimatorFooter:
  // mesmo volume sólido de combinedGeometry, densidade padrão do PLA (1,24 g/cm³)
  // e preenchimento padrão de 20%.
  let solidVolumeCm3 = calculateGeometryVolumeCm3(combinedGeometry);
  if (!Number.isFinite(solidVolumeCm3) || solidVolumeCm3 <= 0) {
    let partsVolume = calculateGeometryVolumeCm3(housingGeometry);
    if (baseGeometry) partsVolume += calculateGeometryVolumeCm3(baseGeometry);
    if (diffuserGeometry) partsVolume += calculateGeometryVolumeCm3(diffuserGeometry);
    solidVolumeCm3 = partsVolume;
  }
  if (!Number.isFinite(solidVolumeCm3) || solidVolumeCm3 <= 0) {
    // Fallback analítico com o número real de lados, espessura da parede, tampa, base e difusor
    const wallAreaApprox = sides * sideW * panelH;
    const topCapAreaApprox =
      config.topMode !== 'open' ? 0.5 * sides * (R_inner_in + config.wallThickness) ** 2 * Math.sin((2 * Math.PI) / sides) : 0;
    const diffuserAreaApprox = config.diffuserEnabled
      ? activePanelCount * Math.max(8, panelW - 2) * Math.max(8, panelH - 4)
      : 0;
    solidVolumeCm3 =
      (wallAreaApprox * config.wallThickness * 0.72) / 1000 +
      (topCapAreaApprox * config.wallThickness * 0.6) / 1000 +
      (config.baseEnabled ? (sideW * sideW * config.baseHeight * 0.55) / 1000 : 0) +
      (diffuserAreaApprox * config.diffuserThickness) / 1000;
  }
  const { weightGrams } = estimateFilamentConsumption(solidVolumeCm3, 1.24, 20);
  const estimatedWeightGrams = Math.max(0.1, weightGrams);
  const estimatedPrintTimeMinutes = Math.max(25, Math.round(estimatedWeightGrams * 2.2));

  const dimensions: LampDimensions = {
    width: Number(size.x.toFixed(1)),
    depth: Number(size.y.toFixed(1)),
    height: Number(size.z.toFixed(1)),
    panelWidth: Number(panelW.toFixed(1)),
    panelHeight: Number(panelH.toFixed(1)),
    sideCount: sides,
    activePanelCount,
    floatingIslandsBridged: bridgeCounter.count,
    estimatedWeightGrams,
    estimatedPrintTimeMinutes,
  };

  return {
    housingGeometry,
    baseGeometry,
    diffuserGeometry,
    combinedGeometry,
    dimensions,
    warnings,
  };
}
