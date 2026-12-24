/**
 * Worker que roda `subdivideFrontFaces` fora da thread principal.
 *
 * O export .3MF subdivide a face frontal de cada peça (Deluna + inserção de
 * pontos); em detalhe Alto/Ultra isso bloqueia a UI por vários segundos por
 * peça. Aqui o trabalho roda em paralelo e as arrays são transferidas de volta.
 */

import * as THREE from "three";
import { subdivideFrontFaces, type SubdivideFrontOptions } from "./puzzleSubdivideFront";

interface SubdivideRequest {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  index: Uint32Array | null;
  options: Partial<SubdivideFrontOptions>;
}

interface SubdivideResponse {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<SubdivideRequest>) => void) | null;
  postMessage: (data: SubdivideResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = (e: MessageEvent<SubdivideRequest>) => {
  const { positions, normals, uvs, index, options } = e.data;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (index) geometry.setIndex(new THREE.BufferAttribute(index, 1));

  const out = subdivideFrontFaces(geometry, options);
  const pos = out.getAttribute("position") as THREE.BufferAttribute;
  const norm = out.getAttribute("normal") as THREE.BufferAttribute;
  const uv = out.getAttribute("uv") as THREE.BufferAttribute;

  const response: SubdivideResponse = {
    positions: pos.array as Float32Array,
    normals: norm.array as Float32Array,
    uvs: uv.array as Float32Array,
  };
  ctx.postMessage(response, [response.positions.buffer, response.normals.buffer, response.uvs.buffer]);
};
