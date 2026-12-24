/**
 * `subdivideFrontFaces` fora da thread principal (Worker de módulo do Vite).
 *
 * Mantém a mesma assinatura/saída da versão síncrona; se o Worker não estiver
 * disponível (SSR, testes, navegador antigo) cai para a versão normal.
 */

import * as THREE from "three";
import { subdivideFrontFaces, type SubdivideFrontOptions } from "./puzzleSubdivideFront";

function readAttribute(geometry: THREE.BufferGeometry, name: string, size: number): Float32Array | null {
  const attr = geometry.getAttribute(name);
  if (!attr || attr.itemSize !== size) return null;
  return attr.array instanceof Float32Array ? attr.array : new Float32Array(attr.array as ArrayLike<number>);
}

export async function subdivideFrontFacesAsync(
  geometry: THREE.BufferGeometry,
  options: Partial<SubdivideFrontOptions> = {}
): Promise<THREE.BufferGeometry> {
  const positions = readAttribute(geometry, "position", 3);
  const normals = readAttribute(geometry, "normal", 3);
  const uvs = readAttribute(geometry, "uv", 2);

  if (typeof Worker === "undefined" || !positions || !normals || !uvs) {
    return subdivideFrontFaces(geometry, options);
  }

  const indexAttr = geometry.getIndex();
  const index = indexAttr
    ? indexAttr.array instanceof Uint32Array
      ? indexAttr.array
      : new Uint32Array(indexAttr.array as ArrayLike<number>)
    : null;

  try {
    const worker = new Worker(new URL("./puzzleSubdivideWorker.ts", import.meta.url), { type: "module" });
    const out = await new Promise<THREE.BufferGeometry>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        const data = e.data as { positions: Float32Array; normals: Float32Array; uvs: Float32Array };
        const result = new THREE.BufferGeometry();
        result.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
        result.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
        result.setAttribute("uv", new THREE.BufferAttribute(data.uvs, 2));
        resolve(result);
      };
      worker.onerror = (err) => reject(err);
      worker.postMessage(
        {
          positions: positions.slice(),
          normals: normals.slice(),
          uvs: uvs.slice(),
          index: index ? index.slice() : null,
          options,
        },
        []
      );
    });
    worker.terminate();
    return out;
  } catch (err) {
    console.warn("subdivide: worker indisponível, processando na thread principal", err);
    return subdivideFrontFaces(geometry, options);
  }
}
