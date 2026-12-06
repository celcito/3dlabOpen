import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import JSZip from 'jszip';

export interface Parsed3DModelInfo {
  geometry: THREE.BufferGeometry;
  fileName: string;
  fileSize: number;
  vertexCount: number;
  faceCount: number;
  dimensions: { width: number; height: number; depth: number };
  format: 'stl' | 'obj' | '3mf';
}

/**
 * Fallback parser for 3MF archives that use the 3MF Production Extension
 * (e.g. Bambu Studio / PrusaSlicer / MakerWorld files with external 3D/Objects/*.model meshes).
 */
async function parse3MFWithJSZipFallback(buffer: ArrayBuffer): Promise<THREE.BufferGeometry> {
  const zip = await JSZip.loadAsync(buffer);
  const modelFiles = Object.keys(zip.files).filter(
    (name) => !zip.files[name].dir && name.toLowerCase().endsWith('.model')
  );

  if (modelFiles.length === 0) {
    throw new Error('O arquivo .3MF não contém nenhum arquivo .model válido.');
  }

  const parser = new DOMParser();
  const meshMap = new Map<string, THREE.BufferGeometry>();
  const componentMap = new Map<
    string,
    Array<{ targetKey: string; matrix: THREE.Matrix4 }>
  >();
  const buildTransforms: Array<{ key: string; matrix: THREE.Matrix4 }> = [];

  const normModelPath = (p: string) => (p.startsWith('/') ? p : `/${p}`);

  const parseTransformAttr = (attr: string | null): THREE.Matrix4 => {
    const m = new THREE.Matrix4();
    if (!attr) return m;
    const nums = attr.trim().split(/\s+/).map(Number);
    if (nums.length === 12 && nums.every((n) => !Number.isNaN(n))) {
      m.set(
        nums[0], nums[3], nums[6], nums[9],
        nums[1], nums[4], nums[7], nums[10],
        nums[2], nums[5], nums[8], nums[11],
        0, 0, 0, 1
      );
    }
    return m;
  };

  for (const filePath of modelFiles) {
    const xmlText = await zip.files[filePath].async('text');
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const fileNorm = normModelPath(filePath);
    const objects = Array.from(doc.getElementsByTagName('object'));

    for (const objEl of objects) {
      const id = objEl.getAttribute('id') || '';
      const fullKey = `${fileNorm}#${id}`;

      const componentsEl = objEl.getElementsByTagName('components')[0];
      if (componentsEl) {
        const compEls = Array.from(componentsEl.getElementsByTagName('component'));
        const children = compEls.map((compEl) => {
          const cid = compEl.getAttribute('objectid') || '';
          const pPath = compEl.getAttribute('p:path') || compEl.getAttribute('path') || fileNorm;
          const matrix = parseTransformAttr(compEl.getAttribute('transform'));
          return {
            targetKey: `${normModelPath(pPath)}#${cid}`,
            matrix,
          };
        });
        componentMap.set(fullKey, children);
        if (!componentMap.has(id)) componentMap.set(id, children);
      }

      const meshEl = objEl.getElementsByTagName('mesh')[0];
      if (!meshEl) continue;

      const vertexEls = Array.from(meshEl.getElementsByTagName('vertex'));
      const triangleEls = Array.from(meshEl.getElementsByTagName('triangle'));
      if (vertexEls.length === 0 || triangleEls.length === 0) continue;

      const verts: number[] = new Array(vertexEls.length * 3);
      for (let i = 0; i < vertexEls.length; i++) {
        const v = vertexEls[i];
        verts[i * 3] = parseFloat(v.getAttribute('x') || '0');
        verts[i * 3 + 1] = parseFloat(v.getAttribute('y') || '0');
        verts[i * 3 + 2] = parseFloat(v.getAttribute('z') || '0');
      }

      const positions = new Float32Array(triangleEls.length * 9);
      let validCount = 0;
      for (let i = 0; i < triangleEls.length; i++) {
        const tri = triangleEls[i];
        const v1 = parseInt(tri.getAttribute('v1') || '0', 10);
        const v2 = parseInt(tri.getAttribute('v2') || '0', 10);
        const v3 = parseInt(tri.getAttribute('v3') || '0', 10);
        if (
          v1 < 0 || v2 < 0 || v3 < 0 ||
          v1 >= vertexEls.length || v2 >= vertexEls.length || v3 >= vertexEls.length
        ) {
          continue;
        }
        const outBase = validCount * 9;
        positions[outBase] = verts[v1 * 3];
        positions[outBase + 1] = verts[v1 * 3 + 1];
        positions[outBase + 2] = verts[v1 * 3 + 2];
        positions[outBase + 3] = verts[v2 * 3];
        positions[outBase + 4] = verts[v2 * 3 + 1];
        positions[outBase + 5] = verts[v2 * 3 + 2];
        positions[outBase + 6] = verts[v3 * 3];
        positions[outBase + 7] = verts[v3 * 3 + 1];
        positions[outBase + 8] = verts[v3 * 3 + 2];
        validCount++;
      }

      if (validCount > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute(
          'position',
          new THREE.BufferAttribute(
            validCount === triangleEls.length ? positions : positions.slice(0, validCount * 9),
            3
          )
        );
        meshMap.set(fullKey, geo);
        if (!meshMap.has(id)) {
          meshMap.set(id, geo);
        }
      }
    }

    // Read build items in main model
    const buildNode = doc.getElementsByTagName('build')[0];
    if (buildNode) {
      const buildEls = Array.from(buildNode.getElementsByTagName('item'));
      for (const itemEl of buildEls) {
        const objId = itemEl.getAttribute('objectid') || '';
        const pPath = itemEl.getAttribute('p:path') || itemEl.getAttribute('path') || fileNorm;
        const matrix = parseTransformAttr(itemEl.getAttribute('transform'));
        if (objId) {
          buildTransforms.push({ key: `${normModelPath(pPath)}#${objId}`, matrix });
        }
      }
    }
  }

  const collected: THREE.BufferGeometry[] = [];
  const resolveObject = (key: string, parentMatrix: THREE.Matrix4, depth: number) => {
    if (depth > 16) return;
    const fallbackId = key.split('#').pop() || '';
    const mesh = meshMap.get(key) || meshMap.get(fallbackId);
    if (mesh) {
      const cloned = mesh.clone();
      cloned.applyMatrix4(parentMatrix);
      collected.push(cloned);
    }
    const children = componentMap.get(key) || componentMap.get(fallbackId);
    if (children) {
      for (const ch of children) {
        const combined = new THREE.Matrix4().multiplyMatrices(parentMatrix, ch.matrix);
        resolveObject(ch.targetKey, combined, depth + 1);
      }
    }
  };

  if (buildTransforms.length > 0) {
    for (const bt of buildTransforms) {
      resolveObject(bt.key, bt.matrix, 0);
    }
  }

  if (collected.length === 0) {
    const seen = new Set<THREE.BufferGeometry>();
    for (const geo of meshMap.values()) {
      if (!seen.has(geo)) {
        seen.add(geo);
        collected.push(geo.clone());
      }
    }
  }

  for (const geo of meshMap.values()) {
    geo.dispose();
  }

  if (collected.length === 0) {
    throw new Error('Nenhuma malha 3D encontrada dentro do arquivo .3MF.');
  }

  return collected.length === 1 ? collected[0] : mergeGeometries(collected);
}

/**
 * Loads and parses an STL, OBJ, or 3MF file from a File
 */
export async function parse3DModelFile(file: File): Promise<Parsed3DModelInfo> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();

  let geometry: THREE.BufferGeometry;
  let format: 'stl' | 'obj' | '3mf' = 'stl';

  if (extension === 'stl') {
    format = 'stl';
    const loader = new STLLoader();
    geometry = loader.parse(buffer);
  } else if (extension === 'obj') {
    format = 'obj';
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    const group = loader.parse(text);
    group.updateMatrixWorld(true);

    const geos: THREE.BufferGeometry[] = [];
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).geometry) {
        const cloned = (child as THREE.Mesh).geometry.clone();
        cloned.applyMatrix4(child.matrixWorld);
        geos.push(cloned);
      }
    });

    if (geos.length === 0) {
      throw new Error('O arquivo OBJ não contém geometrias válidas.');
    } else if (geos.length === 1) {
      geometry = geos[0];
    } else {
      geometry = mergeGeometries(geos);
    }
  } else if (extension === '3mf') {
    format = '3mf';
    let parsedViaThree = false;
    let tempGeo: THREE.BufferGeometry | null = null;

    // Check if archive has multiple .model files (Production Extension used by Bambu Studio / MakerWorld)
    let isMultiFile3MF = false;
    try {
      const probeZip = await JSZip.loadAsync(buffer);
      const modelCount = Object.keys(probeZip.files).filter(
        (n) => !probeZip.files[n].dir && n.toLowerCase().endsWith('.model')
      ).length;
      isMultiFile3MF = modelCount > 1;
    } catch {
      isMultiFile3MF = false;
    }

    if (!isMultiFile3MF) {
      try {
        const loader = new ThreeMFLoader();
        const group = loader.parse(buffer);
        group.updateMatrixWorld(true);

        const geos: THREE.BufferGeometry[] = [];
        group.traverse((child) => {
          if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).geometry) {
            const cloned = (child as THREE.Mesh).geometry.clone();
            cloned.applyMatrix4(child.matrixWorld);
            geos.push(cloned);
          }
        });

        if (geos.length > 0) {
          tempGeo = geos.length === 1 ? geos[0] : mergeGeometries(geos);
          parsedViaThree = true;
        }
      } catch {
        parsedViaThree = false;
      }
    }

    if (parsedViaThree && tempGeo) {
      geometry = tempGeo;
    } else {
      geometry = await parse3MFWithJSZipFallback(buffer);
    }
  } else {
    throw new Error(
      `Formato .${extension} não suportado. Por favor, envie um arquivo .STL, .3MF ou .OBJ.`
    );
  }

  geometry.computeVertexNormals();
  geometry.computeBoundingBox();

  const box = geometry.boundingBox || new THREE.Box3();
  const size = new THREE.Vector3();
  box.getSize(size);

  const posAttr = geometry.getAttribute('position');
  const vertexCount = posAttr ? posAttr.count : 0;
  const faceCount = geometry.index ? geometry.index.count / 3 : Math.floor(vertexCount / 3);

  return {
    geometry,
    fileName: file.name,
    fileSize: file.size,
    vertexCount,
    faceCount,
    dimensions: {
      width: Math.round(size.x * 10) / 10,
      height: Math.round(size.y * 10) / 10,
      depth: Math.round(size.z * 10) / 10,
    },
    format,
  };
}

/**
 * Merges multiple BufferGeometries into a single non-indexed BufferGeometry
 */
export function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  let totalVertices = 0;

  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    if (pos) totalVertices += pos.count;
  }

  const mergedPos = new Float32Array(totalVertices * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    if (pos) {
      mergedPos.set(pos.array, offset);
      offset += pos.array.length;
    }
    g.dispose();
  }

  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  result.computeVertexNormals();
  return result;
}

/**
 * Exports a THREE.Mesh to an STL binary or ASCII blob
 */
export function exportMeshToSTL(mesh: THREE.Mesh, binary: boolean = true): Blob {
  const exporter = new STLExporter();
  const output = exporter.parse(mesh, { binary });
  return new Blob([output], { type: binary ? 'application/octet-stream' : 'text/plain' });
}

/**
 * Exports any THREE.Object3D (Mesh or Group of Meshes) to a single binary STL Blob
 */
export function exportObjectToSTL(object: THREE.Object3D, binary: boolean = true): Blob {
  const exporter = new STLExporter();
  const output = exporter.parse(object, { binary });
  return new Blob([output], { type: binary ? 'application/octet-stream' : 'text/plain' });
}

export interface Export3MFPart {
  name: string;
  geometry: THREE.BufferGeometry;
  colorHex?: string;
}

/**
 * Builds a valid 3MF (.3mf) archive containing one or multiple solid objects
 * with base material color hints (compatible with Bambu Studio, PrusaSlicer, OrcaSlicer, Cura).
 */
export async function exportPartsTo3MF(parts: Export3MFPart[]): Promise<Blob> {
  const validParts = parts.filter((p) => {
    const pos = p.geometry.getAttribute('position');
    return pos && pos.count >= 3;
  });

  if (validParts.length === 0) {
    throw new Error('Nenhuma geometria válida para exportar em .3MF.');
  }

  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const materialsXml = validParts
    .map((p, idx) => {
      const hex = (p.colorHex || '#F59E0B').replace('#', '').toUpperCase();
      return `      <base name="${escapeXml(p.name)}" displaycolor="#${hex.slice(0, 6)}FF" />`;
    })
    .join('\n');

  const objectsXml: string[] = [];
  const buildItemsXml: string[] = [];

  validParts.forEach((part, partIdx) => {
    const objId = partIdx + 2; // 1 is basematerials
    const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const pos = geo.getAttribute('position');
    const triCount = Math.floor(pos.count / 3);

    // Deduplicate identical vertices via spatial hash for compact, clean 3MF meshes
    const vertMap = new Map<string, number>();
    const verticesLines: string[] = [];
    const trianglesLines: string[] = [];

    const getVertIdx = (x: number, y: number, z: number): number => {
      const rx = Math.round(x * 10000) / 10000;
      const ry = Math.round(y * 10000) / 10000;
      const rz = Math.round(z * 10000) / 10000;
      const key = `${rx}_${ry}_${rz}`;
      const existing = vertMap.get(key);
      if (existing !== undefined) return existing;
      const idx = verticesLines.length;
      vertMap.set(key, idx);
      verticesLines.push(`          <vertex x="${rx}" y="${ry}" z="${rz}" />`);
      return idx;
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = t * 3 + 1;
      const i2 = t * 3 + 2;
      const v1 = getVertIdx(pos.getX(i0), pos.getY(i0), pos.getZ(i0));
      const v2 = getVertIdx(pos.getX(i1), pos.getY(i1), pos.getZ(i1));
      const v3 = getVertIdx(pos.getX(i2), pos.getY(i2), pos.getZ(i2));
      if (v1 !== v2 && v2 !== v3 && v1 !== v3) {
        trianglesLines.push(`          <triangle v1="${v1}" v2="${v2}" v3="${v3}" pid="1" p1="${partIdx}" />`);
      }
    }

    if (part.geometry.index) {
      geo.dispose();
    }

    objectsXml.push(
      `    <object id="${objId}" name="${escapeXml(part.name)}" type="model" pid="1" pindex="${partIdx}">
      <mesh>
        <vertices>
${verticesLines.join('\n')}
        </vertices>
        <triangles>
${trianglesLines.join('\n')}
        </triangles>
      </mesh>
    </object>`
    );

    buildItemsXml.push(`    <item objectid="${objId}" />`);
  });

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Application">Cookie3D Studio - Topos de Bolo</metadata>
  <resources>
    <basematerials id="1">
${materialsXml}
    </basematerials>
${objectsXml.join('\n')}
  </resources>
  <build>
${buildItemsXml.join('\n')}
  </build>
</model>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('3D/3dmodel.model', modelXml);

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * Triggers browser download for a Blob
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

/**
 * Creates and downloads a ZIP package with all parts of the mold + instructions
 */
export async function exportMoldPackageZip(
  modelName: string,
  meshes: {
    singleMold?: THREE.Mesh | null;
    partA?: THREE.Mesh | null;
    partB?: THREE.Mesh | null;
    originalRef?: THREE.Mesh | null;
  },
  dimensions: { width: number; height: number; depth: number }
) {
  const zip = new JSZip();
  const folder = zip.folder(`Molde_3D_${modelName.replace(/[^a-zA-Z0-9_-]/g, '_')}`);
  if (!folder) return;

  const exporter = new STLExporter();
  const toBuffer = (d: string | DataView): string | Uint8Array => {
    if (typeof d === 'string') return d;
    return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  };

  if (meshes.singleMold) {
    const stlData = exporter.parse(meshes.singleMold, { binary: true });
    folder.file('Molde_Cavidade_Unica.stl', toBuffer(stlData));
  }

  if (meshes.partA) {
    const stlData = exporter.parse(meshes.partA, { binary: true });
    folder.file('Molde_Parte_A_Base.stl', toBuffer(stlData));
  }

  if (meshes.partB) {
    const stlData = exporter.parse(meshes.partB, { binary: true });
    folder.file('Molde_Parte_B_Tampa_Com_Pinos.stl', toBuffer(stlData));
  }

  if (meshes.originalRef) {
    const stlData = exporter.parse(meshes.originalRef, { binary: true });
    folder.file('Objeto_Original_Referencia.stl', toBuffer(stlData));
  }

  // Guia de Uso de Moldes para Impressão 3D
  const instructions = `=====================================================
GUIA PRÁTICO: IMPRESSÃO E USO DE MOLDES 3D
Modelo: ${modelName}
Dimensões da Caixa do Molde: ${dimensions.width} x ${dimensions.height} x ${dimensions.depth} mm
=====================================================

1. PARÂMETROS RECOMENDADOS PARA FATIAR NO SLICER (Bambu Studio, Cura, PrusaSlicer, Orca):
   - Material recomendado: PETG ou PLA (para alimentos, use PLA atóxico/Food Safe certificado).
   - Altura de Camada (Layer Height): 0.16mm ou 0.20mm (quanto menor, mais suave a cavidade).
   - Perímetros / Paredes (Walls): 4 a 5 paredes (essencial para que o molde seja impermeável).
   - Topo e Fundo (Top/Bottom Layers): 5 camadas sólidas.
   - Preenchimento (Infill): 20% a 30% Giroide ou Grade.
   - Suportes: Desativados (o molde é desenhado para imprimir diretamente sobre a mesa).

2. USO PARA DESPEJO DE SILICONE (Fôrma Flexível RTV):
   - Aplique uma camada fina de spray desmoldante de silicone ou cera automotiva na cavidade 3D.
   - Misture o silicone RTV (Platina ou Estanho) lentamente para evitar bolhas.
   - Despeje o silicone em fio fino a partir do ponto mais fundo da cavidade.

3. USO PARA CHOCOLATE, GESSO, RESINA E SABONETE:
   - Se impresso em PLA para contato com alimentos, use papel celofane, manteiga de cacau ou fita desmoldante.
   - Em moldes bipartidos, use elásticos ou grampos de aperto nas abas para vedar bem a partição antes de injetar pelo funil superior.

Cookie3D Studio - Criador de Moldes 3D
`;

  folder.file('LEIA-ME_Guia_de_Impressao_e_Moldes.txt', instructions);

  const zipContent = await zip.generateAsync({ type: 'blob' });
  downloadBlob(zipContent, `Kit_Molde_3D_${modelName.replace(/[^a-zA-Z0-9_-]/g, '_')}.zip`);
}
