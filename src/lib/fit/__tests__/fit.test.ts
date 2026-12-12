import type * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { FitConfig } from "../types";
import { resolveFitPair, type FitResolution } from "../fit";
import { helixOffset } from "../thread";
import { lidToPrimitive, buildLidGeometry } from "../lid";
import { buildContainerGeometry } from "../container";
import { generateFitScad } from "../scad";
import { buildPrimitiveGeometry } from "../../primitives/geometry";

const base: FitConfig = {
  shape: "cylinder",
  diameter: 60,
  width: 50,
  depth: 80,
  containerHeight: 40,
  wall: 2.5,
  floor: 2.5,
  lidPlate: 4,
  lidSkirt: 10,
  clearance: 0.4,
  chamfer: false,
  chamferSize: 2,
  quality: 1,
};

function bbox(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  return {
    x: box.max.x - box.min.x,
    y: box.max.y - box.min.y,
    z: box.max.z - box.min.z,
    minY: box.min.y,
    maxY: box.max.y,
  };
}

function radii(geometry: THREE.BufferGeometry) {
  const positions = geometry.attributes.position;
  const list: { r: number; y: number }[] = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    expect(Number.isNaN(x + y + z)).toBe(false);
    list.push({ r: Math.hypot(x, z), y });
  }
  return list;
}

describe("resolveFitPair", () => {
  it("derives the opening and the skirt from the outside diameter", () => {
    const fit = resolveFitPair(base);
    expect(fit.circular).toBe(true);
    expect(fit.outerHalfW).toBeCloseTo(30, 5);
    expect(fit.innerHalfW).toBeCloseTo(27.5, 5);
    expect(fit.skirtHalfW).toBeCloseTo(27.1, 5);
    expect(fit.skirt).toBeCloseTo(10, 5);
    expect(fit.lidPlate).toBeCloseTo(4, 5);
  });

  it("locks the depth to the width for a square", () => {
    const fit = resolveFitPair({ ...base, shape: "square", width: 50, depth: 120 });
    expect(fit.outerHalfW).toBeCloseTo(25, 5);
    expect(fit.outerHalfD).toBeCloseTo(25, 5);
  });

  it("keeps width and depth free for a rectangle", () => {
    const fit = resolveFitPair({ ...base, shape: "rectangle", width: 50, depth: 80 });
    expect(fit.innerHalfW).toBeCloseTo(22.5, 5);
    expect(fit.innerHalfD).toBeCloseTo(37.5, 5);
    expect(fit.skirtHalfW).toBeCloseTo(22.1, 5);
    expect(fit.skirtHalfD).toBeCloseTo(37.1, 5);
  });

  it("keeps the skirt short enough not to bottom out", () => {
    const fit = resolveFitPair({ ...base, lidSkirt: 200 });
    expect(fit.skirt).toBeCloseTo(fit.height - fit.floor - 1, 5);
    expect(fit.skirt).toBeLessThan(fit.height - fit.floor);
  });

  it("clamps the container chamfer by the wall", () => {
    const fit = resolveFitPair({ ...base, chamfer: true, chamferSize: 8 });
    expect(fit.chamfer).toBeCloseTo(2.25, 5);
  });
});

describe("buildContainerGeometry", () => {
  it("builds a hollow cylinder on the origin", () => {
    const g = buildContainerGeometry(base);
    const s = bbox(g);
    expect(s.x).toBeCloseTo(60, 1);
    expect(s.z).toBeCloseTo(60, 1);
    expect(s.y).toBeCloseTo(40, 5);
    expect(s.minY).toBeCloseTo(0, 5);

    const list = radii(g);
    expect(list.filter((p) => p.r > 0.5).every((p) => p.r >= 27.4)).toBe(true);
    expect(list.some((p) => Math.abs(p.r - 27.5) < 0.01)).toBe(true);
    expect(list.some((p) => p.y > 2.4 && p.y < 2.6 && Math.abs(p.r - 27.5) < 0.01)).toBe(true);
  });

  it("builds a rectangular container with the configured footprint", () => {
    const g = buildContainerGeometry({ ...base, shape: "rectangle" });
    const s = bbox(g);
    expect(s.x).toBeCloseTo(50, 5);
    expect(s.z).toBeCloseTo(80, 5);
    expect(s.y).toBeCloseTo(40, 5);
  });

  it("bevels the base and the rim when the chamfer is on", () => {
    const g = buildContainerGeometry({ ...base, chamfer: true, chamferSize: 2 });
    const s = bbox(g);
    expect(s.x).toBeCloseTo(60, 5);
    const bottoms = radii(g).filter((p) => p.y < 1e-6 && p.r > 1);
    expect(Math.max(...bottoms.map((p) => p.r))).toBeCloseTo(28, 1);
  });
});

describe("lid geometry", () => {
  it("matches the container opening with the configured clearance", () => {
    const config = lidToPrimitive(base);
    const skirt = buildPrimitiveGeometry(config, { part: "spigot" });
    const flange = buildPrimitiveGeometry(config, { part: "flange" });

    const skirtRadius = Math.max(...radii(skirt).map((p) => p.r));
    const flangeSize = bbox(flange);

    expect(skirtRadius).toBeCloseTo(27.1, 1);
    expect(flangeSize.x).toBeCloseTo(60, 1);
    expect(flangeSize.y).toBeCloseTo(4, 5);
  });

  it("keeps the skirt radius on a small thick-walled cylinder", () => {
    // Ø10 with a 2.5 mm wall gives a 2.9 mm fit clearance, well over the old
    // 40% of radius cap, which made the skirt wider than the opening.
    const small: FitConfig = { ...base, diameter: 10, wall: 2.5, clearance: 0.4, lidSkirt: 5 };
    const fit = resolveFitPair(small);
    expect(fit.skirtHalfW).toBeCloseTo(2.1, 5);

    const skirt = Math.max(...radii(buildLidGeometry(small, { part: "spigot" })).map((p) => p.r));
    expect(skirt).toBeCloseTo(fit.skirtHalfW, 2);
  });

  it("stacks the skirt and the plate into the lid height", () => {
    const config = lidToPrimitive(base);
    const s = bbox(buildPrimitiveGeometry(config));
    expect(s.y).toBeCloseTo(14, 5);
    expect(s.x).toBeCloseTo(60, 1);
  });
});

describe("tapered fit", () => {
  const taper = { ...base, join: "taper" as const };

  it("narrows the opening and the tip of the skirt", () => {
    const fit = resolveFitPair(taper);
    expect(fit.tapered).toBe(true);
    expect(fit.taperDrop).toBeCloseTo(2, 5);

    const bore = radii(buildContainerGeometry(taper)).filter((p) => p.r > 0.5);
    expect(bore.some((p) => Math.abs(p.r - 27.5) < 0.01)).toBe(true);
    expect(bore.some((p) => Math.abs(p.r - 25.5) < 0.01)).toBe(true);

    const skirt = radii(buildLidGeometry(taper, { part: "spigot" })).filter((p) => p.r > 0.5);
    expect(Math.max(...skirt.map((p) => p.r))).toBeCloseTo(27.1, 1);
    expect(Math.min(...skirt.map((p) => p.r))).toBeCloseTo(25.1, 1);
  });

  it("wins over the thread and keeps the lid height", () => {
    const fit = resolveFitPair({ ...taper, thread: true });
    expect(fit.threaded).toBe(false);
    const s = bbox(buildLidGeometry({ ...taper, thread: true }));
    expect(s.y).toBeCloseTo(14, 1);
    expect(s.x).toBeCloseTo(60, 1);
  });

  it("emits the funnel and the cone in the SCAD", () => {
    const scad = generateFitScad(taper);
    expect(scad).toContain("TD = 2;");
    expect(scad).toContain("cylinder(h = SKIRT, r1 = RS - TD, r2 = RS);");
    expect(scad).toContain("cylinder(h = TL, r1 = RI - TD, r2 = RI);");
  });
});

describe("snap fit", () => {
  const snap = { ...base, join: "snap" as const };

  it("puts an outward lip on the skirt and a slot across the diameter", () => {
    const fit = resolveFitPair(snap);
    expect(fit.snapped).toBe(true);
    expect(fit.snapBead).toBeCloseTo(0.6, 5);
    expect(fit.snapSlot).toBeCloseTo(1.2, 5);

    const skirt = radii(buildLidGeometry(snap, { part: "spigot" })).filter((p) => p.r > 0.5);
    expect(Math.max(...skirt.map((p) => p.r))).toBeCloseTo(27.7, 1);
    // The slot removes everything inside |z| < slot / 2 near the lip.
    const lip = radii(buildLidGeometry(snap, { part: "spigot" })).filter((p) => p.r > 27.3);
    const positions = buildLidGeometry(snap, { part: "spigot" }).attributes.position;
    let minAbsZ = Infinity;
    for (let i = 0; i < positions.count; i++) {
      if (Math.abs(positions.getY(i)) < 9 && Math.hypot(positions.getX(i), positions.getZ(i)) > 1) {
        minAbsZ = Math.min(minAbsZ, Math.abs(positions.getZ(i)));
      }
    }
    expect(lip.length).toBeGreaterThan(0);
    expect(minAbsZ).toBeGreaterThanOrEqual(0.59);
  });

  it("opens the mouth outward and cuts the groove at the lip depth", () => {
    const fit = resolveFitPair(snap);
    const bore = radii(buildContainerGeometry(snap)).filter((p) => p.r > 0.5);
    expect(bore.some((p) => Math.abs(p.r - (27.5 + fit.snapFlare)) < 0.01 && p.y > fit.height - 1.3)).toBe(true);
    expect(bore.some((p) => Math.abs(p.r - (27.5 + fit.snapBead)) < 0.01)).toBe(true);
  });

  it("runs the lip and the slot around a square skirt", () => {
    const square = { ...base, shape: "square" as const, width: 50, depth: 50, join: "snap" as const };
    const fit = resolveFitPair(square);
    expect(fit.snapped).toBe(true);
    expect(fit.snapBead).toBeGreaterThanOrEqual(0.3);
    expect(fit.snapBead).toBeLessThanOrEqual(0.6);

    const skirt = buildLidGeometry(square, { part: "spigot" });
    const s = bbox(skirt);
    expect(s.x).toBeCloseTo((fit.skirtHalfW + fit.snapBead) * 2, 5);
    expect(s.z).toBeCloseTo((fit.skirtHalfD + fit.snapBead) * 2, 5);
    expect(s.maxY).toBeCloseTo(fit.skirt, 5);

    // The slot removes everything inside |z| < slot / 2.
    const positions = skirt.attributes.position;
    let minAbsZ = Infinity;
    for (let i = 0; i < positions.count; i++) {
      minAbsZ = Math.min(minAbsZ, Math.abs(positions.getZ(i)));
    }
    expect(minAbsZ).toBeCloseTo(fit.snapSlot / 2, 6);
  });

  it("keeps the lip on both axes of a rectangle and the groove in the container", () => {
    const rect = { ...base, shape: "rectangle" as const, width: 50, depth: 80, join: "snap" as const };
    const fit = resolveFitPair(rect);

    const s = bbox(buildLidGeometry(rect, { part: "spigot" }));
    expect(s.x).toBeCloseTo((fit.skirtHalfW + fit.snapBead) * 2, 5);
    expect(s.z).toBeCloseTo((fit.skirtHalfD + fit.snapBead) * 2, 5);

    const container = buildContainerGeometry(rect);
    const cs = bbox(container);
    expect(cs.x).toBeCloseTo(50, 5);
    expect(cs.z).toBeCloseTo(80, 5);
    const positions = container.attributes.position;
    let groove = false;
    let flare = false;
    for (let i = 0; i < positions.count; i++) {
      const x = Math.abs(positions.getX(i));
      if (Math.abs(x - (fit.innerHalfW + fit.snapBead)) < 1e-6) groove = true;
      if (Math.abs(x - (fit.innerHalfW + fit.snapFlare)) < 1e-6) flare = true;
    }
    expect(groove).toBe(true);
    expect(flare).toBe(true);
  });

  it("emits the box lip, the slot and the groove in the SCAD", () => {
    const scad = generateFitScad({ ...base, shape: "square", width: 50, depth: 50, join: "snap" });
    expect(scad).toContain("module box_snap_skirt()");
    expect(scad).toContain("PY = [");
    expect(scad).toContain("PW = [");
    expect(scad).toContain("IW + 2 * RB");
    expect(scad).not.toContain("rotate_extrude");
  });

  it("wins over the thread and emits the lip and the slot in the SCAD", () => {
    const fit = resolveFitPair({ ...snap, thread: true });
    expect(fit.threaded).toBe(false);
    const scad = generateFitScad(snap);
    expect(scad).toContain("RB = 0.6;");
    expect(scad).toContain("SLOT = 1.2;");
    expect(scad).toContain("module snap_skirt()");
    expect(scad).toContain("cube([2 * RO + 2, SLOT, SKIRT + 1]);");
  });
});

describe("thread fit", () => {
  // Folga justa do configurador. A altura não fecha um número inteiro de
  // voltas com o passo, para uma fase trocada não passar despercebida.
  const threaded: FitConfig = {
    ...base,
    containerHeight: 40.5,
    clearance: 0.2,
    thread: true,
    threadPitch: 2.5,
  };
  // O pé do filete da tampa fica 0,05 mm dentro da saia (ver lid.ts).
  const rootGap = 0.05;

  // Raio da crista da tampa: pé dentro da saia mais a altura do filete.
  const lidRidge = (fit: FitResolution, angle: number, phase: number) =>
    fit.skirtHalfW - rootGap + helixOffset(fit.threadDepth + rootGap, fit.threadPitch, angle, phase);

  // Raio do fundo da canaleta do recipiente: a abertura mais a hélice.
  const containerGroove = (fit: FitResolution, angle: number, phase: number) =>
    fit.innerHalfW + helixOffset(fit.threadDepth, fit.threadPitch, angle, phase);

  it("keeps a radial gap along the whole helix", () => {
    const fit = resolveFitPair(threaded);
    expect(fit.threaded).toBe(true);
    expect(fit.threadDepth).toBeCloseTo(0.54127 * fit.threadPitch, 5);

    // Pontos em várias voltas da hélice e em vários ângulos.
    const phases = [0.3, 1.1, 2.4, 4.9, 7.6, 9.8];
    for (const phase of phases) {
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const gap = containerGroove(fit, angle, phase) - lidRidge(fit, angle, phase);
        // A crista da tampa fica a uma folga radial do fundo da canaleta, nunca
        // encostada e nunca mais funda que a folga mais o pé do filete.
        expect(gap).toBeGreaterThanOrEqual(fit.clearance - 1e-6);
        expect(gap).toBeLessThanOrEqual(fit.clearance + rootGap + 1e-6);
      }
    }
  });

  it("builds the groove and the ridge on the same helix phase", () => {
    const fit = resolveFitPair(threaded);

    // Canaleta: cada vértice do fundo segue a hélice esperada.
    const container = buildContainerGeometry(threaded);
    const cp = container.attributes.position;
    let groovePoints = 0;
    for (let i = 0; i < cp.count; i++) {
      const r = Math.hypot(cp.getX(i), cp.getZ(i));
      const y = cp.getY(i);
      if (y < fit.height - fit.threadLength - 1e-6) continue;
      if (r <= fit.innerHalfW + 0.01 || r > fit.innerHalfW + fit.threadDepth + 1e-6) continue;
      groovePoints++;
      const angle = Math.atan2(cp.getZ(i), cp.getX(i));
      const phase = y - (fit.height - fit.threadLength);
      expect(r).toBeCloseTo(containerGroove(fit, angle, phase), 4);
    }
    expect(groovePoints).toBeGreaterThan(0);

    // Filete: cada vértice acima da saia segue a mesma hélice.
    const lid = buildLidGeometry(threaded);
    const lp = lid.attributes.position;
    let ridgePoints = 0;
    for (let i = 0; i < lp.count; i++) {
      const r = Math.hypot(lp.getX(i), lp.getZ(i));
      const y = lp.getY(i);
      if (y < -1e-6 || y > fit.threadLength - 1e-6) continue;
      if (r <= fit.skirtHalfW + 0.01) continue;
      ridgePoints++;
      const angle = Math.atan2(lp.getZ(i), lp.getX(i));
      expect(r).toBeCloseTo(lidRidge(fit, angle, y), 4);
    }
    expect(ridgePoints).toBeGreaterThan(0);
  });
});

describe("generateFitScad", () => {
  it("emits both modules with the resolved numbers", () => {
    const scad = generateFitScad(base);
    expect(scad).toContain("module container()");
    expect(scad).toContain("module lid()");
    expect(scad).toContain('PART = "both"');
    expect(scad).toContain("RS = 27.1;");
    expect(scad).toContain("SKIRT = 10;");
  });

  it("uses the box primitives for a square container", () => {
    const scad = generateFitScad({ ...base, shape: "square" });
    expect(scad).toContain("module chamfered_box(");
    expect(scad).not.toContain("rotate_extrude");
    expect(scad).toContain("SW = 44.2;");
  });
});
