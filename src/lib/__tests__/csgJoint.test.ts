import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addPegSocketJoint, intersect } from '../../../lib/csg';
import { sliceMeshIntoSegments } from '../meshSlicing';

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

function box(
  width: number,
  height: number,
  depth: number,
  offset: THREE.Vector3
): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(width, height, depth);
  geom.translate(offset.x, offset.y, offset.z);
  return geom;
}

/** Estilo FlexiFromPhoto: a `position` fica no meio da folga, fora das faces. */
function photoPair(femaleDepth: number) {
  const gap = 0.15;
  const male = box(20, 6, 20, new THREE.Vector3(0, -(6 + gap) / 2, 0));
  const female = box(20, femaleDepth, 20, new THREE.Vector3(0, gap / 2 + femaleDepth / 2, 0));
  return {
    male,
    female,
    config: {
      position: new THREE.Vector3(0, 0, 0),
      direction: new THREE.Vector3(0, 1, 0),
      pegDiameter: 10,
      pegLength: gap + Math.max(1, 5),
      fitTolerance: 0.15,
    },
  };
}

/** Estilo FlexiModelCreator: a `position` fica no centro do segmento macho. */
function modelCreatorPair() {
  const gap = 0.15;
  const male = box(2, 1.5, 1, new THREE.Vector3(0, 0, 0.5));
  const female = box(2, 1.5, 1, new THREE.Vector3(0, 0, 1 + gap + 0.5));
  return {
    male,
    female,
    config: {
      position: new THREE.Vector3(0, 0, 0.5),
      direction: new THREE.Vector3(0, 0, 1),
      pegDiameter: 0.2,
      pegLength: 0.75,
      fitTolerance: 0.04,
    },
  };
}

describe('addPegSocketJoint com trava por forma', () => {
  it('não deixa o macho do FlexiFromPhoto ser puxado para fora', () => {
    const { male, female, config } = photoPair(5);
    const joint = addPegSocketJoint(male, female, config);

    expect(volumeOf(intersect(joint.male, joint.female))).toBeCloseTo(0, 6);

    const pulled = joint.male.clone().translate(0, -2, 0);
    expect(volumeOf(intersect(pulled, joint.female))).toBeGreaterThan(0);
  });

  it('faz a junta do FlexiModelCreator com position dentro do macho', () => {
    const { male, female, config } = modelCreatorPair();
    const joint = addPegSocketJoint(male, female, config);

    expect(volumeOf(intersect(joint.male, joint.female))).toBeCloseTo(0, 6);

    let pull = 0;
    for (let distance = 0.02; distance <= 0.5; distance += 0.02) {
      const moved = joint.male.clone().translate(0, 0, -distance);
      if (volumeOf(intersect(moved, joint.female)) > 1e-9) {
        pull = distance;
        break;
      }
    }
    expect(pull).toBeGreaterThan(0);
  });

  it('cai para o pino cilíndrico quando não há sala para a cabeça', () => {
    const { male, female, config } = photoPair(0.5);
    const joint = addPegSocketJoint(male, female, config);

    expect(volumeOf(intersect(joint.male, joint.female))).toBeCloseTo(0, 6);

    const pulled = joint.male.clone().translate(0, -2, 0);
    expect(volumeOf(intersect(pulled, joint.female))).toBeCloseTo(0, 6);
  });
});

function stackedBoxes(count: number, height: number, size: number): THREE.BufferGeometry {
  const vertices: number[] = [];
  for (let i = 0; i < count; i++) {
    const part = new THREE.BoxGeometry(size, height, size).toNonIndexed();
    part.translate(0, i * height + height / 2, 0);
    const array = part.getAttribute('position').array as Float32Array;
    for (let v = 0; v < array.length; v++) vertices.push(array[v]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

describe('folga real no FlexiFromPhoto', () => {
  it('separa segmentos consecutivos pela folga pedida', () => {
    const segments = sliceMeshIntoSegments(stackedBoxes(4, 20, 10), {
      segments: 4,
      gap: 0.3,
      hingeSizeRatio: 0.5,
    });

    expect(segments.map((segment) => segment.index)).toEqual([0, 1, 2, 3]);
    for (let i = 0; i < segments.length - 1; i++) {
      segments[i].geometry.computeBoundingBox();
      segments[i + 1].geometry.computeBoundingBox();
      const a = segments[i].geometry.boundingBox!;
      const b = segments[i + 1].geometry.boundingBox!;
      expect(b.min.y - a.max.y).toBeCloseTo(0.3, 5);
    }
  });

  it('mantém a folga com triângulos que atravessam os limites das bandas', () => {
    const crossing = new THREE.BufferGeometry();
    crossing.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0, 0, 1, 0, 0, 0, 4, 0, 0, 3, 1, 1, 7, 1, 0, 7, 1],
        3
      )
    );

    const segments = sliceMeshIntoSegments(crossing, {
      segments: 2,
      gap: 0.15,
      hingeSizeRatio: 0.5,
    });

    expect(segments.map((segment) => segment.index)).toEqual([0, 1]);
    for (let i = 0; i < segments.length - 1; i++) {
      segments[i].geometry.computeBoundingBox();
      segments[i + 1].geometry.computeBoundingBox();
      const a = segments[i].geometry.boundingBox!;
      const b = segments[i + 1].geometry.boundingBox!;
      expect(b.min.y - a.max.y).toBeCloseTo(0.15, 5);
    }
  });
});
