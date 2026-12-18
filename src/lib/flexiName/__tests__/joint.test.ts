import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { intersect, subtract, union } from '../../../../lib/csg';
import { computeJointParts, type JointBox } from '../joint';
import { blockPaddingMm } from '../layout';

const tongueWidth = 3.2;
const jointGap = 0.8;
const thickness = 3;
const letterHeight = 16;
const bevel = Math.min(0.4, letterHeight * 0.025);
const totalT = thickness + 2 * bevel;
const pad = blockPaddingMm(tongueWidth);
/** Bloco mais estreito possível: a letra tem largura mínima de 0,2 mm. */
const blockWidth = 0.2 + 2 * pad;
const blockHeight = 16;
const rightFace = blockWidth;

function blockBox(x: number): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(blockWidth, blockHeight, totalT);
  geom.translate(x + blockWidth / 2, blockHeight / 2, totalT / 2);
  return geom;
}

function solid(box: JointBox): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0);
  geom.translate((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2);
  return geom;
}

function buildPair() {
  const parts = computeJointParts({
    totalThickness: totalT,
    tongueWidth,
    jointGap,
    blockHeight,
    rightFace,
  });
  const male = union(union(blockBox(0), solid(parts.tongue)), solid(parts.head));
  const female = subtract(
    subtract(blockBox(rightFace + jointGap), solid(parts.throat)),
    solid(parts.chamber)
  );
  return { parts, male, female };
}

function volumeOf(geometry: THREE.BufferGeometry): number {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.getAttribute('position');
  if (!pos || pos.count < 3) return 0;
  let volume = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i);
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
    volume += a.dot(b.clone().cross(c)) / 6;
  }
  return Math.abs(volume);
}

describe('trava por forma do chaveiro flexi', () => {
  it('não deixa o macho ser puxado para fora', () => {
    const { male, female } = buildPair();
    const pulled = male.clone().translate(-2, 0, 0);
    expect(volumeOf(intersect(pulled, female))).toBeGreaterThan(0);
  });

  it('põe uma cabeça mais larga que a língua, atrás do lábio', () => {
    const { parts } = buildPair();
    expect(parts.headW).toBeGreaterThan(tongueWidth + 2 * parts.clear);
    expect(parts.head.x0).toBeGreaterThanOrEqual(
      rightFace + jointGap + parts.lipT + parts.clear
    );
  });

  it('deixa clear de folga garganta e câmara nos três eixos', () => {
    const { parts, male, female } = buildPair();
    const { clear } = parts;

    expect(parts.throat.y1 - parts.throat.y0 + 1e-9).toBeGreaterThanOrEqual(
      tongueWidth + 2 * clear
    );
    expect(parts.throat.z1 - parts.throat.z0 + 1e-9).toBeGreaterThanOrEqual(
      parts.plateT + 2 * clear
    );
    expect(parts.chamber.y1 - parts.chamber.y0 + 1e-9).toBeGreaterThanOrEqual(
      parts.headW + 2 * clear
    );
    expect(parts.chamber.z1 - parts.chamber.z0 + 1e-9).toBeGreaterThanOrEqual(
      parts.plateT + 2 * clear
    );
    expect(parts.head.x0 - parts.chamber.x0).toBeCloseTo(clear, 6);
    expect(parts.chamber.x1 - parts.head.x1).toBeCloseTo(clear, 6);

    expect(volumeOf(intersect(male, female))).toBeCloseTo(0, 6);
  });

  it('sobre a garganta na câmara para o CSG não deixar folha fantasma', () => {
    const { parts } = buildPair();
    expect(parts.throat.x1).toBeGreaterThan(parts.chamber.x0);
    expect(parts.throat.x1).toBeCloseTo(parts.head.x0, 9);
  });

  it('cabe no bloco mais estreito possível e dentro de h e T', () => {
    const { parts } = buildPair();
    const chamberDepth = parts.chamber.x1 - (rightFace + jointGap);

    expect(parts.root + chamberDepth).toBeLessThanOrEqual(2 * pad + 0.2);

    for (const box of [parts.tongue, parts.head, parts.throat, parts.chamber]) {
      expect(box.y0).toBeGreaterThanOrEqual(0);
      expect(box.y1).toBeLessThanOrEqual(blockHeight);
      expect(box.z0).toBeGreaterThanOrEqual(0);
      expect(box.z1).toBeLessThanOrEqual(totalT);
    }
  });
});
