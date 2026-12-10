import * as THREE from "three";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PrimitiveConfig } from "../primitives/types";
import type { PrimitiveGeometryOptions } from "../primitives/geometry";
import { buildPrimitiveGeometry } from "../primitives/geometry";
import type { FitConfig } from "./types";
import { resolveFitPair, snapProfile, type FitResolution } from "./fit";
import { buildFitThread } from "./thread";

/**
 * The lid is the primitive generator's stepper part: a smaller spigot at the
 * base (the skirt that enters the opening) topped by the full-size flange
 * (the plate that rests on the rim). Passing wall + clearance as the primitive
 * clearance makes the spigot land exactly on the container opening minus the
 * configured clearance.
 */
export function lidToPrimitive(config: FitConfig): PrimitiveConfig {
  const fit = resolveFitPair(config);
  return {
    shape: fit.circular ? "cylinder" : "box",
    diameter: fit.outerHalfW * 2,
    width: fit.outerHalfW * 2,
    depth: fit.outerHalfD * 2,
    height: fit.skirt + fit.lidPlate,

    chamfer: config.chamfer,
    chamferSize: config.chamferSize,

    knurl: false,
    knurlRidges: 24,
    knurlDepth: 1,

    fit: true,
    fitHeight: fit.skirt,
    // With a thread the spigot shrinks by the ridge height, so the helix below
    // brings it back to the skirt size (opening minus the configured clearance).
    fitClearance: fit.wall + fit.clearance + (fit.threaded ? fit.threadDepth : 0),

    groove: false,
    grooveWidth: 2.5,
    grooveDepth: 1.2,
    grooveHeight: 4,

    quality: config.quality,
  };
}

/** Joins solids with the same attributes, keeping their overlap as-is. */
function mergeSolids(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((part) => {
    const plain = part.index ? part.toNonIndexed() : part.clone();
    for (const name of Object.keys(plain.attributes)) {
      if (name !== "position" && name !== "normal") plain.deleteAttribute(name);
    }
    return plain;
  });
  const merged = BufferGeometryUtils.mergeGeometries(prepared, false) ?? prepared[0];
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Closed conical spigot standing on the origin: the radius grows from the
 * thinner tip (y = 0) up to the skirt size (y = skirt), where the plate sits.
 */
function buildSkirtCone(fit: FitResolution, segments: number): THREE.BufferGeometry {
  const steps = Math.max(4, Math.ceil(fit.taperDrop / 0.1));
  const rings: THREE.Vector3[][] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const r = fit.skirtHalfW - fit.taperDrop * (1 - t);
    const y = fit.skirt * t;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    rings.push(points);
  }

  const positions: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let r = 0; r < rings.length - 1; r++) {
    const low = rings[r];
    const up = rings[r + 1];
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      tri(low[i], up[i], low[j]);
      tri(low[j], up[i], up[j]);
    }
  }

  const bottom = rings[0];
  const top = rings[rings.length - 1];
  const bottomCenter = new THREE.Vector3(0, 0, 0);
  const topCenter = new THREE.Vector3(0, fit.skirt, 0);
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    tri(bottomCenter, bottom[i], bottom[j]);
    tri(topCenter, top[j], top[i]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

/**
 * Snap skirt: a solid with an outward lip near the tip, split in two halves by
 * a slot across the diameter. The two halves are joined only by the plate.
 */
function buildSnapSkirt(fit: FitResolution, segments: number): THREE.BufferGeometry {
  const base = fit.skirtHalfW;
  const profile = snapProfile(fit);

  const half = fit.snapSlot / 2;
  const positions: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (const side of [1, -1] as const) {
    const rings: THREE.Vector3[][] = [];
    for (const point of profile) {
      const r = base + point.add;
      const edge = Math.asin(Math.min(1, half / r));
      const steps = Math.max(4, Math.ceil(segments / 2));
      const ring: THREE.Vector3[] = [];
      for (let i = 0; i <= steps; i++) {
        const a = edge + ((Math.PI - 2 * edge) * i) / steps;
        ring.push(new THREE.Vector3(Math.cos(a) * r, point.y, side * Math.sin(a) * r));
      }
      rings.push(ring);
    }
    const last = rings[0].length - 1;

    for (let r = 0; r < rings.length - 1; r++) {
      const low = rings[r];
      const up = rings[r + 1];
      for (let i = 0; i < last; i++) {
        tri(low[i], up[i], low[i + 1]);
        tri(low[i + 1], up[i], up[i + 1]);
      }
      // Flat face on the slot: the arc ends share the slot plane.
      if (side === 1) {
        tri(low[0], up[last], low[last]);
        tri(low[0], up[0], up[last]);
      } else {
        tri(low[0], low[last], up[last]);
        tri(low[0], up[last], up[0]);
      }
    }

    const bottom = rings[0];
    const top = rings[rings.length - 1];
    const bottomCenter = new THREE.Vector3();
    const topCenter = new THREE.Vector3();
    for (const p of bottom) bottomCenter.add(p);
    for (const p of top) topCenter.add(p);
    bottomCenter.multiplyScalar(1 / bottom.length);
    topCenter.multiplyScalar(1 / top.length);
    for (let i = 0; i < last; i++) {
      tri(bottomCenter, bottom[i], bottom[i + 1]);
      tri(topCenter, top[i + 1], top[i]);
    }
    // Close the fan on the slot side.
    tri(bottomCenter, bottom[last], bottom[0]);
    tri(topCenter, top[0], top[last]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

/**
 * Snap skirt for a box: the same side profile, lofted on the rectangle, with
 * the lip running around the four faces. A slot across the width splits it in
 * two halves, joined only by the plate.
 */
function buildSnapBoxSkirt(fit: FitResolution): THREE.BufferGeometry {
  const profile = snapProfile(fit);
  const half = fit.snapSlot / 2;
  const positions: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (const side of [1, -1] as const) {
    const rings: THREE.Vector3[][] = profile.map((point) => {
      const hw = fit.skirtHalfW + point.add;
      const hd = fit.skirtHalfD + point.add;
      const zMin = side === 1 ? half : -hd;
      const zMax = side === 1 ? hd : -half;
      return [
        new THREE.Vector3(hw, point.y, zMin),
        new THREE.Vector3(hw, point.y, zMax),
        new THREE.Vector3(-hw, point.y, zMax),
        new THREE.Vector3(-hw, point.y, zMin),
      ];
    });
    const count = rings[0].length;

    for (let r = 0; r < rings.length - 1; r++) {
      const low = rings[r];
      const up = rings[r + 1];
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        tri(low[i], up[i], low[j]);
        tri(low[j], up[i], up[j]);
      }
    }

    const bottom = rings[0];
    const top = rings[rings.length - 1];
    const bottomCenter = new THREE.Vector3();
    const topCenter = new THREE.Vector3();
    for (const p of bottom) bottomCenter.add(p);
    for (const p of top) topCenter.add(p);
    bottomCenter.multiplyScalar(1 / bottom.length);
    topCenter.multiplyScalar(1 / top.length);
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      tri(bottomCenter, bottom[i], bottom[j]);
      tri(topCenter, top[j], top[i]);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

/**
 * Lid mesh: the primitive spigot plus the flange, with the helical ridge on the
 * skirt when the thread is on. The flange never carries the thread.
 */
export function buildLidGeometry(
  config: FitConfig,
  opts: PrimitiveGeometryOptions = {}
): THREE.BufferGeometry {
  const fit = resolveFitPair(config);
  if (fit.tapered || fit.snapped) {
    if (fit.snapped) {
      const plate = buildPrimitiveGeometry(lidToPrimitive(config), { ...opts, part: "flange" });
      if (opts.part === "flange") return plate;
      const skirt = fit.circular
        ? buildSnapSkirt(fit, opts.segments ?? Math.max(16, Math.round(64 * (config.quality || 1))))
        : buildSnapBoxSkirt(fit);
      return opts.part === "spigot" ? skirt : mergeSolids([plate, skirt]);
    }
    const plate = buildPrimitiveGeometry(lidToPrimitive(config), { ...opts, part: "flange" });
    if (opts.part === "flange") return plate;
    const skirt = buildSkirtCone(
      fit,
      opts.segments ?? Math.max(16, Math.round(64 * (config.quality || 1)))
    );
    return opts.part === "spigot" ? skirt : mergeSolids([plate, skirt]);
  }
  const lid = buildPrimitiveGeometry(lidToPrimitive(config), opts);
  if (!fit.threaded || opts.part === "flange") return lid;
  // The ridge root sits 0.05 mm above the spigot wall and the crest keeps the
  // skirt radius: the union has no coincident faces and the fit does not change.
  const rootGap = 0.05;
  const thread = buildFitThread({
    baseRadius: fit.skirtHalfW - fit.threadDepth + rootGap,
    depth: Math.max(0.05, fit.threadDepth - rootGap),
    pitch: fit.threadPitch,
    length: fit.threadLength,
    segments: Math.max(16, Math.round(64 * (config.quality || 1))),
  });
  return mergeSolids([lid, thread]);
}
