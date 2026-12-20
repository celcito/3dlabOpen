import JSZip from 'jszip';
import * as THREE from 'three';
import { DraftingToolConfig, GeneratedDraftingData } from '../types/drafting';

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
 * Exports the Drafting Tool (Ruler, Protractor, or Set Square) as a multicolor 3MF file
 * with distinct parts for Body, Graduation Marks, and Custom Text.
 */
export async function generateDrafting3mfBlob(
  config: DraftingToolConfig,
  modelData: GeneratedDraftingData
): Promise<Blob> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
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

  const toolLabel =
    config.toolType === 'ruler'
      ? 'Regua'
      : config.toolType === 'protractor'
      ? 'Transferidor'
      : 'Esquadro';

  // 1. Body (with stencil cutouts)
  parts.push({
    id: nextId++,
    name: `${toolLabel}_Corpo_Stencil`,
    colorHex: (config.bodyColor + 'FF').replace('##', '#'),
    geom: modelData.bodyGeometry,
  });

  // 2. Marks (ticks & numbers)
  if (modelData.marksGeometry) {
    parts.push({
      id: nextId++,
      name: `${toolLabel}_Escala_Graduacao`,
      colorHex: (config.marksColor + 'FF').replace('##', '#'),
      geom: modelData.marksGeometry,
    });
  }

  // 3. Custom Text
  if (modelData.textGeometry) {
    const tColor = config.syncTextColorWithMarks
      ? config.marksColor
      : config.textColor || '#FFFFFF';
    parts.push({
      id: nextId++,
      name: `${toolLabel}_Texto_Personalizado`,
      colorHex: (tColor + 'FF').replace('##', '#'),
      geom: modelData.textGeometry,
    });
  }

  // 4. Ícone em relevo (começo / fim da régua)
  if (modelData.iconGeometry) {
    const iColor = config.syncTextColorWithMarks
      ? config.marksColor
      : config.textColor || '#FFFFFF';
    parts.push({
      id: nextId++,
      name: `${toolLabel}_Icone_Relevo`,
      colorHex: (iColor + 'FF').replace('##', '#'),
      geom: modelData.iconGeometry,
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

  const buildItemsXml = parts
    .map(p => `    <item objectid="${p.id}" />`)
    .join('\n');

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
  <metadata name="Title">Gerador de Réguas, Transferidores e Esquadros 3D</metadata>
  <metadata name="Designer">3D Maker Studio</metadata>
  <metadata name="Application">Gerador de Instrumentos &amp; Stencils 3D</metadata>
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

  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
