import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { intersect, subtract, union } from '../../../../lib/csg';
import { computeJointParts, type JointBox } from '../joint';
import { coreGeometry, wingsGeometry } from '../geometry';
import { blockPaddingMm } from '../layout';

const tongueWidth = 3.2;
const jointGap = 0.8;
const thickness = 3;
const letterHeight = 16;
const bevel = Math.min(0.4, letterHeight * 0.025);
const totalT = thickness + 2 * bevel;
const blockHeight = 16;

/** Bloco mais estreito possível: a letra tem largura mínima de 0,2 mm. */
function blockWidthFor(W: number): number {
  return 0.2 + 2 * blockPaddingMm(W);
}

function blockBox(
  x: number,
  width: number,
  height: number,
  T: number
): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(width, height, T);
  geom.translate(x + width / 2, height / 2, T / 2);
  return geom;
}

function solid(box: JointBox): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0);
  geom.translate((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2);
  return geom;
}

interface PairOpts {
  T?: number;
  W?: number;
  H?: number;
}

function buildPair(opts: PairOpts = {}) {
  const T = opts.T ?? totalT;
  const W = opts.W ?? tongueWidth;
  const H = opts.H ?? blockHeight;
  const width = blockWidthFor(W);
  const parts = computeJointParts({
    totalThickness: T,
    tongueWidth: W,
    jointGap,
    blockHeight: H,
    rightFace: width,
    femaleWidth: width,
  });
  const male = union(
    blockBox(0, width, H, T),
    union(coreGeometry(parts), wingsGeometry(parts))
  );
  const female = subtract(
    subtract(blockBox(width + jointGap, width, H, T), solid(parts.channel)),
    solid(parts.cavity)
  );
  return { parts, male, female, width, T, W, H };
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
  it('repouso: dedo e asas passam livres na fenda', () => {
    const { male, female } = buildPair();
    expect(volumeOf(intersect(male, female))).toBeCloseTo(0, 6);
  });

  it('não deixa o macho ser puxado para fora', () => {
    const { male, female } = buildPair();
    const pulled = male.clone().translate(-1.5, 0, 0);
    expect(volumeOf(intersect(pulled, female))).toBeGreaterThan(0);
  });

  it('não deixa o macho ser empurrado para dentro', () => {
    const { male, female } = buildPair();
    const pushed = male.clone().translate(1.5, 0, 0);
    expect(volumeOf(intersect(pushed, female))).toBeGreaterThan(0);
  });

  it('abre a fenda no topo e na base do bloco da direita', () => {
    const { parts, T } = buildPair();
    expect(parts.channel.z0).toBeLessThan(0);
    expect(parts.channel.z1).toBeGreaterThan(T);
  });

  it('deixa folga em todas as passagens', () => {
    const { parts, T, W } = buildPair();
    const canalHalf = (parts.channel.y1 - parts.channel.y0) / 2;
    const cavityHalf = (parts.cavity.y1 - parts.cavity.y0) / 2;
    const tip = parts.core.tipCx + parts.core.tipR;
    const fundo = parts.channel.x1;

    expect(canalHalf - W / 2).toBeGreaterThanOrEqual(0.15);
    expect(cavityHalf - parts.wingOuter).toBeGreaterThanOrEqual(0.15);
    expect(parts.cavity.z1 - T / 2 - parts.wingR).toBeGreaterThanOrEqual(0.15);
    expect(fundo - tip).toBeGreaterThanOrEqual(0.15);
    expect(parts.wingCx - parts.wingR - parts.cavity.x0).toBeCloseTo(parts.clearX, 6);
  });

  it('cabe dentro de h e deixa parede atrás da fenda', () => {
    const { parts, width, H } = buildPair();
    const mouth = width + jointGap;
    const canalHalf = (parts.channel.y1 - parts.channel.y0) / 2;

    expect(parts.yc - parts.core.yHalf).toBeGreaterThanOrEqual(0);
    expect(parts.yc + parts.core.yHalf).toBeLessThanOrEqual(H);
    expect(parts.cavity.y0).toBeGreaterThanOrEqual(0);
    expect(parts.cavity.y1).toBeLessThanOrEqual(H);
    expect(parts.channel.y0).toBeGreaterThanOrEqual(0);
    expect(parts.channel.y1).toBeLessThanOrEqual(H);
    expect(parts.wingOuter).toBeLessThanOrEqual(parts.yc);
    expect(parts.channel.x1 - mouth).toBeLessThanOrEqual(width - 1);
    expect(parts.wingOuter).toBeGreaterThan(canalHalf);
  });

  it('invariantes valem nos extremos do intervalo', () => {
    for (const T of [1.5, 6]) {
      for (const W of [2, 5]) {
        const H = 10;
        const { parts, male, female, width } = buildPair({ T, W, H });
        const mouth = width + jointGap;
        const canalHalf = (parts.channel.y1 - parts.channel.y0) / 2;
        const cavityHalf = (parts.cavity.y1 - parts.cavity.y0) / 2;
        const tip = parts.core.tipCx + parts.core.tipR;

        expect(parts.channel.z0).toBeLessThan(0);
        expect(parts.channel.z1).toBeGreaterThan(T);
        expect(canalHalf - W / 2).toBeGreaterThanOrEqual(0.15);
        expect(cavityHalf - parts.wingOuter).toBeGreaterThanOrEqual(0.15);
        expect(parts.cavity.z1 - T / 2 - parts.wingR).toBeGreaterThanOrEqual(0.15);
        expect(parts.channel.x1 - tip).toBeGreaterThanOrEqual(0.15);
        expect(parts.wingCx - parts.wingR - parts.cavity.x0).toBeCloseTo(
          parts.clearX,
          6
        );
        expect(parts.yc - parts.core.yHalf).toBeGreaterThanOrEqual(0);
        expect(parts.yc + parts.core.yHalf).toBeLessThanOrEqual(H);
        expect(parts.cavity.y0).toBeGreaterThanOrEqual(0);
        expect(parts.cavity.y1).toBeLessThanOrEqual(H);
        expect(parts.channel.x1 - mouth).toBeLessThanOrEqual(width - 1);
        expect(parts.wingOuter).toBeGreaterThan(canalHalf);
        expect(parts.wingOuter).toBeLessThanOrEqual(parts.yc);
        expect(volumeOf(intersect(male, female))).toBeCloseTo(0, 6);
      }
    }
  });

  it('canto arredondado de h=10 não come o lábio na hora de puxar', () => {
    for (const W of [2, 5]) {
      const { male, female } = buildPair({ T: 6, W, H: 10 });
      const pulled = male.clone().translate(-1.5, 0, 0);
      expect(volumeOf(intersect(pulled, female))).toBeGreaterThan(0);
    }
  });
});
