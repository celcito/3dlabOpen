import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';

/**
 * Barras e rótulos de medida junto à peça, no mesmo estilo do Cake Topper /
 * Chaveiro Flexi. As coordenadas assumem o modelo centralizado em X/Y com a
 * base em Y=0 (cena depois de rotacionada -PI/2 em X).
 */
export function buildDimensionsOverlay(dimX: number, dimY: number, dimZ: number, font: Font): THREE.Group {
  const color = 0x632CE5;
  const halfX = dimX / 2;
  const halfY = dimY / 2;
  const fmt = (value: number) => {
    const text = value.toFixed(1);
    return text.endsWith('.0') ? text.slice(0, -2) : text;
  };

  const group = new THREE.Group();

  const addBar = (size: [number, number, number], position: [number, number, number]) => {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshBasicMaterial({ color })
    );
    bar.position.set(position[0], position[1], position[2]);
    group.add(bar);
  };

  const createLabel = (text: string) => {
    const geometry = new TextGeometry(text, {
      font,
      size: 4,
      depth: 0.5,
      curveSegments: 4,
    });
    geometry.computeBoundingBox();
    const bbox = geometry.boundingBox || new THREE.Box3();
    geometry.translate(
      -(bbox.max.x - bbox.min.x) / 2,
      -(bbox.min.y + bbox.max.y) / 2,
      0
    );
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  };

  // Comprimento (X) — à frente da peça
  addBar([dimX, 0.5, 0.5], [0, 0.4, halfY + 3.5]);
  const labelX = createLabel(`${fmt(dimX)} mm`);
  labelX.rotation.x = -Math.PI / 2;
  labelX.position.set(0, 0.4, halfY + 7.5);
  group.add(labelX);

  // Altura (Y) — à direita da peça
  addBar([0.5, 0.5, dimY], [halfX + 3.5, 0.4, 0]);
  const labelYGroup = new THREE.Group();
  labelYGroup.position.set(halfX + 7.5, 0.4, 0);
  labelYGroup.rotation.y = -Math.PI / 2;
  const labelY = createLabel(`${fmt(dimY)} mm`);
  labelY.rotation.x = -Math.PI / 2;
  labelYGroup.add(labelY);
  group.add(labelYGroup);

  // Profundidade (Z) — à esquerda da peça; o Z do modelo está em Y de cena
  addBar([0.5, dimZ, 0.5], [-halfX - 3.5, dimZ / 2, 0]);
  const labelZ = createLabel(`${fmt(dimZ)} mm`);
  labelZ.position.set(-halfX - 7.5, Math.max(dimZ / 2, 7.5), 0.05);
  labelZ.rotation.z = -Math.PI / 2;
  group.add(labelZ);

  return group;
}
