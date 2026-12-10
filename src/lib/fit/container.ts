import * as THREE from "three";
import type { FitConfig } from "./types";
import { resolveFitPair } from "./fit";
import { helixOffset } from "./thread";

interface Pt {
  x: number;
  z: number;
}

const BASE_SEGMENTS = 64;

function circlePoints(radius: number, count: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * radius, z: Math.sin(a) * radius });
  }
  return pts;
}

/** Rectangle outline, one vertex per corner, same order as the circle. */
function rectPoints(halfW: number, halfD: number): Pt[] {
  return [
    { x: halfW, z: -halfD },
    { x: halfW, z: halfD },
    { x: -halfW, z: halfD },
    { x: -halfW, z: -halfD },
  ];
}

/** Moves a point inward for a chamfered ring (same rule as the primitive mesh). */
function insetPoint(p: Pt, inset: number, halfW: number, halfD: number, circular: boolean): Pt {
  if (inset <= 0) return p;
  if (circular) {
    const len = Math.hypot(p.x, p.z) || 1;
    const r = Math.max(0, Math.min(len - inset, halfW - inset));
    return { x: (p.x / len) * r, z: (p.z / len) * r };
  }
  return {
    x: Math.sign(p.x) * Math.min(Math.max(0, Math.abs(p.x) - inset), Math.max(0, halfW - inset)),
    z: Math.sign(p.z) * Math.min(Math.max(0, Math.abs(p.z) - inset), Math.max(0, halfD - inset)),
  };
}

interface Ring {
  y: number;
  points: Pt[];
}

/**
 * Builds the container as a closed shell standing on the origin: bottom cap,
 * outer wall, rim annulus, inner wall and inner floor. With the chamfer on,
 * the outer bottom and top rings are inset, which bevels the base and the rim.
 */
export function buildContainerGeometry(
  config: FitConfig,
  opts: { segments?: number } = {}
): THREE.BufferGeometry {
  const fit = resolveFitPair(config);
  const circular = fit.circular;
  const segments = opts.segments ?? Math.max(16, Math.round(BASE_SEGMENTS * (config.quality || 1)));
  const chamfer = fit.chamfer;

  const outline = (halfW: number, halfD: number) =>
    circular ? circlePoints(halfW, segments) : rectPoints(halfW, halfD);

  const ring = (y: number, halfW: number, halfD: number, inset = 0): Ring => ({
    y,
    points: outline(halfW, halfD).map((p) => insetPoint(p, inset, halfW, halfD, circular)),
  });

  const rings: Ring[] = [];
  if (chamfer > 0) rings.push(ring(0, fit.outerHalfW, fit.outerHalfD, chamfer));
  rings.push(ring(chamfer, fit.outerHalfW, fit.outerHalfD));
  // Com rosca a borda fica reta: a canaleta chega à abertura e um chanfro no
  // topo deixaria o lábio fino demais.
  if (chamfer > 0 && !fit.threaded) rings.push(ring(fit.height - chamfer, fit.outerHalfW, fit.outerHalfD));
  rings.push(ring(fit.height, fit.outerHalfW, fit.outerHalfD, fit.threaded ? 0 : chamfer));

  if (fit.snapped) {
    // Mouth wall flaring outward, then the groove that holds the lip. Both
    // axes grow by the same amount, so the bead runs around the four faces.
    const width = fit.innerHalfW;
    const depth = fit.innerHalfD;
    const flare = Math.min(1.2, fit.height * 0.1);
    const grooveTop = Math.max(flare + 0.4, fit.skirt - fit.snapOffset - fit.snapHeight);
    const grooveBottom = Math.max(grooveTop + 0.6, fit.skirt - fit.snapOffset);
    rings.push(ring(fit.height, width + fit.snapFlare, depth + fit.snapFlare));
    rings.push(ring(fit.height - flare, width, depth));
    rings.push(ring(fit.height - grooveTop, width, depth));
    rings.push(ring(fit.height - grooveTop, width + fit.snapBead, depth + fit.snapBead));
    rings.push(ring(fit.height - grooveBottom, width + fit.snapBead, depth + fit.snapBead));
    rings.push(ring(fit.height - grooveBottom, width, depth));
  } else if (fit.tapered) {
    // Funnel mouth: the opening narrows toward the bottom by `taperDrop`, then
    // the bore keeps that narrower radius down to the floor.
    const steps = Math.max(4, Math.ceil(fit.taperDrop / 0.1));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const r = fit.innerHalfW - fit.taperDrop * t;
      rings.push(ring(fit.height - fit.taperLength * t, r, r));
    }
    rings.push(ring(fit.floor, fit.innerHalfW - fit.taperDrop, fit.innerHalfW - fit.taperDrop));
  } else if (fit.threaded) {
    // Rosca interna como canaleta usinada na parede: a abertura fica no raio
    // nominal e a parede ganha material. Uma aleta solta para dentro da abertura
    // ficava fina e caía na impressão.
    const length = Math.min(fit.threadLength, fit.height - fit.floor - 0.5);
    const steps = Math.max(8, Math.ceil((length / fit.threadPitch) * 24));
    // Mesma fase da tampa: a coordenada local começa no fundo da rosca.
    const phase = (y: number) => y - (fit.height - length);
    const threadRing = (y: number): Ring => ({
      y,
      points: circlePoints(fit.innerHalfW, segments).map((p) => {
        const angle = Math.atan2(p.z, p.x);
        const r = fit.innerHalfW + helixOffset(fit.threadDepth, fit.threadPitch, angle, phase(y));
        return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
      }),
    });
    rings.push(threadRing(fit.height));
    for (let s = 1; s <= steps; s++) {
      rings.push(threadRing(fit.height - (s / steps) * length));
    }
    // Runout below the last ridge: a flat ledge keeps the groove bottom from
    // touching the plain bore, which would pinch the mesh into coincident faces.
    rings.push(ring(fit.height - length - 0.2, fit.innerHalfW, fit.innerHalfD));
  } else {
    rings.push(ring(fit.height, fit.innerHalfW, fit.innerHalfD));
  }
  rings.push(ring(fit.floor, fit.innerHalfW, fit.innerHalfD));

  const ringVertices = rings.map((r) => r.points.map((p) => new THREE.Vector3(p.x, r.y, p.z)));
  const count = ringVertices[0].length;

  const positions: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let r = 0; r < ringVertices.length - 1; r++) {
    const low = ringVertices[r];
    const up = ringVertices[r + 1];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      // Ordem anti-horária vista de fora: as normais das paredes (externa e interna)
      // e do aro apontam para fora, como as das tampas de baixo e do fundo.
      tri(low[i], up[i], low[j]);
      tri(low[j], up[i], up[j]);
    }
  }

  const bottom = ringVertices[0];
  const bottomCenter = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < count; i++) {
    tri(bottomCenter, bottom[i], bottom[(i + 1) % count]);
  }

  const innerFloor = ringVertices[ringVertices.length - 1];
  const floorCenter = new THREE.Vector3(0, fit.floor, 0);
  for (let i = 0; i < count; i++) {
    tri(floorCenter, innerFloor[(i + 1) % count], innerFloor[i]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}
