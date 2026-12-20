import JSZip from 'jszip';
import * as THREE from 'three';
import type { GeneratedInterlockData, InterlockModelConfig } from '../types/interlock';

function extractMeshTriangles(geometry: THREE.BufferGeometry, transform?: THREE.Matrix4): {
  vertices: Array<{ x: number; y: number; z: number }>;
  triangles: Array<{ v1: number; v2: number; v3: number }>;
} {
  const geom = transform ? geometry.clone().applyMatrix4(transform) : geometry;
  const posAttr = geom.getAttribute('position');
  const indexAttr = geom.index;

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
      triangles.push({ v1: i, v2: i + 1, v3: i + 2 });
    }
  }

  return { vertices, triangles };
}

function to3mfColor(hex: string): string {
  const clean = (hex || '#FFFFFF').replace('#', '').toUpperCase();
  return `#${clean.length === 6 ? `${clean}FF` : clean}`;
}

/**
 * Exporta a letra com nome intertravado em 3MF com duas partes coloridas.
 */
export async function generateInterlock3mfBlob(
  config: InterlockModelConfig,
  modelData: GeneratedInterlockData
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

  const initialTransform = new THREE.Matrix4();
  const nameTransform = new THREE.Matrix4();

  if (config.viewMode === 'plates') {
    const bedOffset =
      modelData.dimensions.initialX / 2 + modelData.dimensions.nameX / 2 + 20;
    if (config.invertPeiPlate2) {
      nameTransform.makeRotationX(Math.PI);
      nameTransform.premultiply(
        new THREE.Matrix4().makeTranslation(bedOffset, 0, config.nameThickness)
      );
    } else {
      nameTransform.makeTranslation(bedOffset, 0, 0);
    }
  } else {
    const baseThick = config.initialThickness - config.encaixeDepth;
    nameTransform.makeTranslation(config.posX, config.posY, baseThick);
  }

  const initMeshData = extractMeshTriangles(modelData.initialGeometry, initialTransform);
  const nameMeshData = extractMeshTriangles(modelData.nameGeometry, nameTransform);

  const initColorHex = to3mfColor(config.initialColor);
  const nameColorHex = to3mfColor(config.nameColor);

  const escXmlText = (s: unknown) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const escXmlAttr = (s: unknown) => escXmlText(s).replace(/"/g,'&quot;').replace(/'/g,'&apos;');

  const initialVertXml = initMeshData.vertices
    .map(v => `        <vertex x="${v.x}" y="${v.y}" z="${v.z}" />`)
    .join('\n');
  const initialTriXml = initMeshData.triangles
    .map(t => `        <triangle v1="${t.v1}" v2="${t.v2}" v3="${t.v3}" />`)
    .join('\n');

  const nameVertXml = nameMeshData.vertices
    .map(v => `        <vertex x="${v.x}" y="${v.y}" z="${v.z}" />`)
    .join('\n');
  const nameTriXml = nameMeshData.triangles
    .map(t => `        <triangle v1="${t.v1}" v2="${t.v2}" v3="${t.v3}" />`)
    .join('\n');

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
  <metadata name="Title">Letra Intertravada ${escXmlText(config.initialLetter)} - ${escXmlText(config.nameLine1)} ${escXmlText(config.nameLine2)}</metadata>
  <metadata name="Designer">Encaixe 3D Maker</metadata>
  <metadata name="Application">3D Name Maker Studio</metadata>
  <metadata name="Tolerance">${escXmlText(config.tolerance)}mm</metadata>
  <metadata name="Plate2Orientation">${escXmlText(config.invertPeiPlate2 ? 'Face-Down (PEI Texture)' : 'Face-Up')}</metadata>
  <resources>
    <m:colorgroup id="1">
      <m:color color="${initColorHex}" />
      <m:color color="${nameColorHex}" />
    </m:colorgroup>
    <object id="2" type="model" name="Plate1_Inicial_${escXmlAttr(config.initialLetter)}" pid="1" pindex="0">
      <mesh>
        <vertices>
${initialVertXml}
        </vertices>
        <triangles>
${initialTriXml}
        </triangles>
      </mesh>
    </object>
    <object id="3" type="model" name="Plate2_Nome_${escXmlAttr(config.nameLine1)}_${escXmlAttr(config.nameLine2 || '')}" pid="1" pindex="1">
      <mesh>
        <vertices>
${nameVertXml}
        </vertices>
        <triangles>
${nameTriXml}
        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="2" partnumber="1" />
    <item objectid="3" partnumber="2" />
  </build>
</model>`;

  zip.file('3D/3dmodel.model', modelXml);

  return await zip.generateAsync({ type: 'blob', mimeType: 'model/3mf' });
}
