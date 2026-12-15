import * as THREE from 'three';

/**
 * Exports a BufferGeometry as a standard Binary STL Blob.
 */
export function exportBinaryStl(geometry: THREE.BufferGeometry, transform?: THREE.Matrix4): Blob {
  const geom = transform ? geometry.clone().applyMatrix4(transform) : geometry.clone();
  geom.computeVertexNormals();

  const posAttr = geom.getAttribute('position');
  const normAttr = geom.getAttribute('normal');
  const indexAttr = geom.index;

  const triangleCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
  const bufferSize = 84 + 50 * triangleCount;
  const buffer = new ArrayBuffer(bufferSize);
  const dataView = new DataView(buffer);

  // 80-byte header
  const headerStr = 'Binary STL exported from Encaixe 3D Maker';
  for (let i = 0; i < 80; i++) {
    dataView.setUint8(i, i < headerStr.length ? headerStr.charCodeAt(i) : 0);
  }

  // 4-byte unsigned int: triangle count
  dataView.setUint32(80, triangleCount, true);

  let offset = 84;

  const getVertex = (idx: number) => {
    return {
      x: posAttr.getX(idx),
      y: posAttr.getY(idx),
      z: posAttr.getZ(idx),
    };
  };

  const getNormal = (idx: number) => {
    if (normAttr) {
      return {
        x: normAttr.getX(idx),
        y: normAttr.getY(idx),
        z: normAttr.getZ(idx),
      };
    }
    return { x: 0, y: 0, z: 1 };
  };

  for (let i = 0; i < triangleCount; i++) {
    const i0 = indexAttr ? indexAttr.getX(i * 3) : i * 3;
    const i1 = indexAttr ? indexAttr.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(i * 3 + 2) : i * 3 + 2;

    const v0 = getVertex(i0);
    const v1 = getVertex(i1);
    const v2 = getVertex(i2);
    const n = getNormal(i0);

    // Normal vector
    dataView.setFloat32(offset, n.x, true);
    dataView.setFloat32(offset + 4, n.y, true);
    dataView.setFloat32(offset + 8, n.z, true);

    // Vertex 1
    dataView.setFloat32(offset + 12, v0.x, true);
    dataView.setFloat32(offset + 16, v0.y, true);
    dataView.setFloat32(offset + 20, v0.z, true);

    // Vertex 2
    dataView.setFloat32(offset + 24, v1.x, true);
    dataView.setFloat32(offset + 28, v1.y, true);
    dataView.setFloat32(offset + 32, v1.z, true);

    // Vertex 3
    dataView.setFloat32(offset + 36, v2.x, true);
    dataView.setFloat32(offset + 40, v2.y, true);
    dataView.setFloat32(offset + 44, v2.z, true);

    // 2-byte attribute byte count
    dataView.setUint16(offset + 48, 0, true);

    offset += 50;
  }

  return new Blob([buffer], { type: 'application/octet-stream' });
}

/**
 * Triggers a file download in the browser.
 */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
