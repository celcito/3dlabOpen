import type { FitConfig } from "./types";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

export interface FitResolution {
  circular: boolean;
  /** Container outside half-size along X (radius for cylinders). */
  outerHalfW: number;
  /** Container outside half-size along Z (radius for cylinders). */
  outerHalfD: number;
  /** Opening half-size: outside minus the wall. */
  innerHalfW: number;
  innerHalfD: number;
  /** Lid skirt half-size, the part that enters the opening. */
  skirtHalfW: number;
  skirtHalfD: number;
  wall: number;
  floor: number;
  height: number;
  lidPlate: number;
  /** Skirt height, kept short enough that it does not bottom out. */
  skirt: number;
  clearance: number;
  /** Chamfer actually applied to the container, clamped by the wall. */
  chamfer: number;
  /** True when the skirt is a cone and the opening a funnel. Cylinders only. */
  tapered: boolean;
  /** Length of the cone along the skirt, mm. */
  taperLength: number;
  /** Radial drop from the skirt root to its thinner tip, mm. */
  taperDrop: number;
  /** True when the skirt carries an outward lip split by a slot. Cylinders only. */
  snapped: boolean;
  /** Radial height of the snap lip over the skirt, mm. */
  snapBead: number;
  /** Distance from the skirt tip to the start of the lip, mm. */
  snapOffset: number;
  /** Length of the lip along the skirt, mm. */
  snapHeight: number;
  /** Width of the slot cut across the diameter, mm. */
  snapSlot: number;
  /** Chamfer that narrows the very tip, mm. */
  snapTipDrop: number;
  /** Radial widening of the container mouth, mm. */
  snapFlare: number;
  /** True when the lid and the container get a screw thread. Cylinders only. */
  threaded: boolean;
  /** Thread pitch, mm per turn. */
  threadPitch: number;
  /** Thread height, radial, mm. */
  threadDepth: number;
  /** Threaded length along the skirt, mm. */
  threadLength: number;
}

export interface SnapProfilePoint {
  /** Height above the skirt base, mm. */
  y: number;
  /** Outward growth over the skirt half-size, mm (negative narrows the tip). */
  add: number;
}

/**
 * Side profile of the snap skirt from the tip (y = 0) to the plate: a narrow
 * tip, the plain wall up to the lip, the bead, and the plain wall again. Same
 * profile for the circle and for the box, so both snap the same way.
 */
export function snapProfile(fit: FitResolution): SnapProfilePoint[] {
  const ramp = fit.snapHeight * 0.4;
  const flat = fit.snapHeight * 0.2;
  return [
    { y: 0, add: -fit.snapTipDrop },
    { y: Math.min(0.8, fit.snapOffset * 0.5), add: 0 },
    { y: fit.snapOffset, add: 0 },
    { y: fit.snapOffset + ramp, add: fit.snapBead },
    { y: fit.snapOffset + ramp + flat, add: fit.snapBead },
    { y: fit.snapOffset + fit.snapHeight, add: 0 },
    { y: fit.skirt, add: 0 },
  ];
}

/**
 * Derives the whole lid + container pair from the outside dimensions. The
 * spigot of the lid generator (nominal minus clearance per side) is exactly
 * the skirt, so the pair always mates with the configured clearance.
 */
export function resolveFitPair(config: FitConfig): FitResolution {
  const circular = config.shape === "cylinder";
  const outerHalfW = circular ? Math.max(2.5, config.diameter / 2) : Math.max(2.5, config.width / 2);
  const outerHalfD = circular
    ? outerHalfW
    : config.shape === "square"
      ? outerHalfW
      : Math.max(2.5, config.depth / 2);

  const wall = clamp(config.wall, 0.8, Math.min(outerHalfW, outerHalfD) - 0.6);
  const height = Math.max(5, config.containerHeight);
  const floor = clamp(config.floor, 0.5, Math.max(0.5, height - 1));

  const innerHalfW = outerHalfW - wall;
  const innerHalfD = outerHalfD - wall;

  const clearance = clamp(
    config.clearance,
    0.05,
    Math.max(0.05, Math.min(2, Math.min(innerHalfW, innerHalfD) - 1))
  );
  const skirtHalfW = Math.max(0.5, innerHalfW - clearance);
  const skirtHalfD = Math.max(0.5, innerHalfD - clearance);
  const skirt = clamp(config.lidSkirt, 1, Math.max(1, height - floor - 1));
  const lidPlate = clamp(config.lidPlate, 0.8, 50);

  const chamfer = config.chamfer
    ? clamp(config.chamferSize, 0.1, Math.min(wall * 0.9, height / 2 - 0.05, outerHalfW - 0.5))
    : 0;

  // The taper wins over the thread: a helix cannot follow a cone.
  const tapered = circular && config.join === "taper";
  // Pencil-like slope (1:5) along the whole skirt, leaving a tip that still prints.
  const taperLength = tapered ? skirt : 0;
  const taperDrop = tapered ? Math.min(skirt / 5, Math.max(0.2, skirtHalfW - 0.5)) : 0;

  // Snap lip: the skirt flares outward and a slot splits it across the
  // diameter (or across the width), so the lip can pass the bore and rest in
  // the groove. The numbers follow the smallest half-size, so a long rectangle
  // keeps the same bead and slot as its short side.
  const snapped = config.join === "snap";
  const snapBase = Math.min(skirtHalfW, skirtHalfD);
  const snapBead = snapped ? Math.min(0.6, Math.max(0.3, snapBase * 0.025)) : 0;
  const snapSlot = snapped ? Math.min(1.2, snapBase * 0.5) : 0;
  const snapOffset = snapped ? Math.min(2, skirt * 0.3) : 0;
  const snapHeight = snapped
    ? Math.min(2, Math.max(0.6, skirt * 0.22), Math.max(0.4, skirt - snapOffset - 0.3))
    : 0;
  const snapTipDrop = snapped ? Math.min(0.5, Math.max(0.2, snapOffset * 0.4)) : 0;
  const snapFlare = snapped ? 0.4 : 0;

  // A thread needs a round opening: the groove follows the helix, not a side face.
  const threaded = circular && config.thread === true && !tapered && !snapped;
  const threadPitch = clamp(config.threadPitch ?? 2, 1, 6);
  // The ridge grows inward from the opening, so it only has to leave a skirt.
  const threadDepth = threaded
    ? Math.min(0.54127 * threadPitch, Math.max(0.25, skirtHalfW - 0.5))
    : 0;
  const threadLength = threaded ? skirt : 0;

  return {
    circular,
    outerHalfW,
    outerHalfD,
    innerHalfW,
    innerHalfD,
    skirtHalfW,
    skirtHalfD,
    wall,
    floor,
    height,
    lidPlate,
    skirt,
    clearance,
    chamfer,
    tapered,
    taperLength,
    taperDrop,
    snapped,
    snapBead,
    snapOffset,
    snapHeight,
    snapSlot,
    snapTipDrop,
    snapFlare,
    threaded,
    threadPitch,
    threadDepth,
    threadLength,
  };
}
