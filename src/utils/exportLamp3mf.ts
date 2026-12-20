import JSZip from 'jszip';
import * as THREE from 'three';
import { LampConfig, GeneratedLampData } from '../types/lamp';
import { getLampSideSpacing } from './lampGeometryBuilder';

function extractMeshTriangles(geometry: THREE.BufferGeometry): {
  vertices: Array<{ x: number; y: number; z: number }>;
  triangles: Array<{ v1: number; v2: number; v3: number }>;
} {
  const posAttr = geometry.getAttribute('position');
  const indexAttr = geometry.index;

  const vertices: Array<{ x: number; y: number; z: number }> = [];
  const triangles: Array<{ v1: number; v2: number; v3: number }> = [];

  if (!posAttr) return { vertices, triangles };

  for (let i = 0; i < posAttr.count; i++) {
    vertices.push({
      x: Number(posAttr.getX(i).toFixed(3)),
      y: Number(posAttr.getY(i).toFixed(3)),
      z: Number(posAttr.getZ(i).toFixed(3)),
    });
  }

  if (indexAttr) {
    for (let i = 0; i < indexAttr.count; i += 3) {
      triangles.push({
        v1: indexAttr.getX(i),
        v2: indexAttr.getX(i + 1),
        v3: indexAttr.getX(i + 2),
      });
    }
  } else {
    for (let i = 0; i < posAttr.count; i += 3) {
      triangles.push({
        v1: i,
        v2: i + 1,
        v3: i + 2,
      });
    }
  }

  return { vertices, triangles };
}

/**
 * Exports the Projection Shadow Lamp as a multicolor 3MF file
 * with separate parts placed flat on Z = 0 for Bambu Studio / PrusaSlicer:
 * - Cupula_Stencil (dark opaque housing)
 * - Base_LED (removable base with LED socket hole)
 * - Difusor_Interno (optional white diffuser panels)
 */
export async function generateLamp3mfBlob(
  config: LampConfig,
  modelData: GeneratedLampData
): Promise<Blob> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`
  );

  interface PartItem {
    id: number;
    name: string;
    colorHex: string;
    geom: THREE.BufferGeometry;
  }

  const parts: PartItem[] = [];
  let nextId = 1;
  const sideSpacing = getLampSideSpacing(config);

  // Prepare housing flat on Z=0 for slicing if currently elevated in 'assembled' preview
  const housingFlat = modelData.housingGeometry.clone();
  housingFlat.computeBoundingBox();
  if (housingFlat.boundingBox && Math.abs(housingFlat.boundingBox.min.z) > 0.01) {
    housingFlat.translate(0, 0, -housingFlat.boundingBox.min.z);
  }

  parts.push({
    id: nextId++,
    name: 'Luminaria_Cupula_Stencil',
    colorHex: (config.housingColor + 'FF').replace('##', '#'),
    geom: housingFlat,
  });

  if (modelData.baseGeometry) {
    const baseFlat = modelData.baseGeometry.clone();
    baseFlat.computeBoundingBox();
    if (baseFlat.boundingBox && Math.abs(baseFlat.boundingBox.min.z) > 0.01) {
      baseFlat.translate(0, 0, -baseFlat.boundingBox.min.z);
    }
    // If assembled in preview, shift base beside housing so parts don't collide on the bed
    if (config.baseLayout === 'assembled') {
      baseFlat.translate(sideSpacing, 0, 0);
    }
    parts.push({
      id: nextId++,
      name: 'Luminaria_Base_LED',
      colorHex: (config.baseColor + 'FF').replace('##', '#'),
      geom: baseFlat,
    });
  }

  if (modelData.diffuserGeometry) {
    const diffFlat = modelData.diffuserGeometry.clone();
    diffFlat.computeBoundingBox();
    if (diffFlat.boundingBox && Math.abs(diffFlat.boundingBox.min.z) > 0.01) {
      diffFlat.translate(0, 0, -diffFlat.boundingBox.min.z);
    }
    // In 'print_bed' the builder already moves the diffuser to -X; when assembled it sits
    // inside the housing, so shift it aside to the opposite side of the base on the bed.
    if (config.baseLayout === 'assembled') {
      diffFlat.translate(-sideSpacing, 0, 0);
    }
    parts.push({
      id: nextId++,
      name: 'Luminaria_Difusor_Interno',
      colorHex: (config.diffuserColor + 'FF').replace('##', '#'),
      geom: diffFlat,
    });
  }

  const colorItemsXml = parts
    .map(p => `      <color color="${p.colorHex}" />`)
    .join('\n');

  const objectsXml = parts
    .map((p, idx) => {
      const data = extractMeshTriangles(p.geom);
      const vertXml = data.vertices
        .map(v => `        <vertex x="${v.x}" y="${v.y}" z="${v.z}" />`)
        .join('\n');
      const triXml = data.triangles
        .map(t => `        <triangle v1="${t.v1}" v2="${t.v2}" v3="${t.v3}" p1="${idx}" />`)
        .join('\n');

      return `    <object id="${p.id}" type="model" name="${p.name}" pid="1" pindex="${idx}">
      <mesh>
        <vertices>
${vertXml}
        </vertices>
        <triangles>
${triXml}
        </triangles>
      </mesh>
    </object>`;
    })
    .join('\n');

  const buildItemsXml = parts.map(p => `    <item objectid="${p.id}" />`).join('\n');

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
  <metadata name="Title">Luminária Stencil &amp; Projeção SVG 3D</metadata>
  <metadata name="Designer">3D Maker Studio</metadata>
  <metadata name="Application">Gerador de Luminárias Stencil 3D</metadata>
  <resources>
    <m:colorgroup id="1">
${colorItemsXml}
    </m:colorgroup>
${objectsXml}
  </resources>
  <build>
${buildItemsXml}
  </build>
</model>`;

  zip.file('3D/3dmodel.model', modelXml);

  // Dispose temporary cloned geometries
  parts.forEach(p => p.geom.dispose());

  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
