import JSZip from 'jszip';
import * as THREE from 'three';
import { SlidingPuzzleConfig, GeneratedPuzzleData } from '../types/puzzle';
import { buildProjectSettingsConfig } from '../lib/threeMfExporter';

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeColorRgb(hex: string): string {
  const clean = (hex || '#808080').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map(c => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  return `#${full.toUpperCase()}`;
}

function normalizeColorRgba(hex: string): string {
  return `${normalizeColorRgb(hex)}FF`;
}

/**
 * Encodes a 1-based Bambu Studio / OrcaSlicer / PrusaSlicer `paint_color` nibble token
 * for an unsplit triangle belonging to the given extruder/filament slot.
 *   Slot 1 -> "4"
 *   Slot 2 -> "8"
 *   Slot 3 -> "0C"
 *   Slot 4 -> "1C"
 *   Slot N (3..18) -> "<hex(N-3)>C"
 */
export function encodeBambuPaintColor(extruder1Based: number): string {
  if (extruder1Based <= 1) return '4';
  if (extruder1Based === 2) return '8';
  const offset = Math.min(15, extruder1Based - 3);
  return `${offset.toString(16).toUpperCase()}C`;
}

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
      x: Number(posAttr.getX(i).toFixed(4)),
      y: Number(posAttr.getY(i).toFixed(4)),
      z: Number(posAttr.getZ(i).toFixed(4)),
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
 * Exports the Sliding Puzzle as a Bambu Studio / OrcaSlicer / PrusaSlicer compatible multicolor 3MF file.
 *
 * Includes ALL color channels so slicers ALWAYS preserve exact RGB hex colors & AMS slot assignments:
 * 1. Unified multi-part <object> assembly with <components> so tiles stay LOCKED inside the base tray rails.
 * 2. Deduplicated filament palette (Base Color = Slot 1, each mapped inlay filament = Slot 2..N).
 * 3. `Metadata/project_settings.config` JSON with `filament_colour`, `filament_type`, and `filament_settings_id`
 *    so Bambu Studio & OrcaSlicer automatically create and color every filament slot on open!
 * 4. `Metadata/model_settings.config` mapping every `<part>` to its exact 1-based `extruder` slot (1..N).
 * 5. `paint_color` encoded on every `<triangle>` in `3D/3dmodel.model` so "Import Geometry" color parsing works too!
 * 6. Standard `<basematerials id="1">` and `<m:colorgroup id="2">` (`<m:color>`) for PrusaSlicer, Cura & 3D Builder.
 */
export async function generatePuzzle3mfBlob(
  config: SlidingPuzzleConfig,
  modelData: GeneratedPuzzleData
): Promise<Blob> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Default Extension="config" ContentType="application/xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`
  );

  // Deduplicated palette (index 0 = Base Color -> extruder 1)
  interface PaletteEntry {
    index: number;
    name: string;
    rgb: string; // #RRGGBB (for Bambu project_settings.config)
    rgba: string; // #RRGGBBFF (for 3MF basematerials / m:colorgroup)
  }
  const palette: PaletteEntry[] = [];
  const paletteByHex = new Map<string, number>();

  const registerColor = (name: string, hex: string): number => {
    const rgb = normalizeColorRgb(hex);
    const existing = paletteByHex.get(rgb);
    if (existing !== undefined) return existing;
    const index = palette.length;
    palette.push({ index, name, rgb, rgba: `${rgb}FF` });
    paletteByHex.set(rgb, index);
    return index;
  };

  interface PartItem {
    id: number;
    name: string;
    colorIndex: number;
    geom: THREE.BufferGeometry;
  }

  const parts: PartItem[] = [];
  let nextId = 10;

  // Shift every part by the exact same frameZShift so tray sits at Z=0 and tiles stay locked inside rails
  const frameGeom = modelData.frameGeometry.clone();
  frameGeom.computeBoundingBox();
  const frameZShift =
    frameGeom.boundingBox && Math.abs(frameGeom.boundingBox.min.z) > 1e-4
      ? -frameGeom.boundingBox.min.z
      : 0;
  if (frameZShift !== 0) frameGeom.translate(0, 0, frameZShift);

  const baseColorIdx = registerColor('Base_Frame', config.baseColor);

  // 1. Base tray + floor + concealed 45° T-rail posts
  parts.push({
    id: nextId++,
    name: 'Puzzle_Base_Frame_With_Rails',
    colorIndex: baseColorIdx,
    geom: frameGeom,
  });

  // 2. Interlocking tile bodies (INSIDE the tray at solved positions)
  const tilesBaseGeom = modelData.mergedTilesBaseGeometry.clone();
  if (frameZShift !== 0) tilesBaseGeom.translate(0, 0, frameZShift);
  parts.push({
    id: nextId++,
    name: 'Puzzle_Tiles_Body',
    colorIndex: baseColorIdx,
    geom: tilesBaseGeom,
  });

  // 3. Per-filament mapped color inlays (later parts override earlier base where embedded 0.08mm)
  modelData.colorMeshParts.forEach((cm, i) => {
    const geomClone = cm.geometry.clone();
    if (frameZShift !== 0) geomClone.translate(0, 0, frameZShift);
    const safeName = cm.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cIdx = registerColor(cm.name || `Cor_${i + 1}`, cm.colorHex);
    parts.push({
      id: nextId++,
      name: `Puzzle_Color_${i + 1}_${safeName}`,
      colorIndex: cIdx,
      geom: geomClone,
    });
  });

  const assemblyId = nextId++;
  const shellId = nextId++;

  // 4. Moldura externa em objeto separado, no prato 2 (como nos modelos de referência)
  const shellGeom = modelData.shellGeometry.clone();
  if (frameZShift !== 0) shellGeom.translate(0, 0, frameZShift);
  shellGeom.computeBoundingBox();
  const shellMinZ = shellGeom.boundingBox ? shellGeom.boundingBox.min.z : 0;
  if (Math.abs(shellMinZ) > 1e-4) shellGeom.translate(0, 0, -shellMinZ);
  const shellOffsetX = 128 + 307.2; // centro do prato 2
  const shellPaintToken = encodeBambuPaintColor(baseColorIdx + 1);
  const shellData = extractMeshTriangles(shellGeom);
  const shellVertexXml = shellData.vertices
    .map(v => `        <vertex x="${v.x}" y="${v.y}" z="${v.z}" />`)
    .join('\n');
  const shellTriXml = shellData.triangles
    .map(
      t =>
        `        <triangle v1="${t.v1}" v2="${t.v2}" v3="${t.v3}" pid="1" p1="${baseColorIdx}" paint_color="${shellPaintToken}" />`
    )
    .join('\n');
  const shellObjectXml = `    <object id="${shellId}" type="model" name="Puzzle_Outer_Frame" pid="1" pindex="${baseColorIdx}">
      <mesh>
        <vertices>
${shellVertexXml}
        </vertices>
        <triangles>
${shellTriXml}
        </triangles>
      </mesh>
    </object>`;

  const baseMaterialsXml = palette
    .map(p => `      <base name="${escapeXml(p.name)}" displaycolor="${p.rgba}" />`)
    .join('\n');

  const colorGroupXml = palette
    .map(p => `      <m:color color="${p.rgba}" />`)
    .join('\n');

  const objectsXml = parts
    .map(p => {
      const extruder1Based = p.colorIndex + 1;
      const paintToken = encodeBambuPaintColor(extruder1Based);
      const data = extractMeshTriangles(p.geom);
      const vertXml = data.vertices
        .map(v => `        <vertex x="${v.x}" y="${v.y}" z="${v.z}" />`)
        .join('\n');
      const triXml = data.triangles
        .map(
          t =>
            `        <triangle v1="${t.v1}" v2="${t.v2}" v3="${t.v3}" pid="1" p1="${p.colorIndex}" paint_color="${paintToken}" />`
        )
        .join('\n');

      return `    <object id="${p.id}" type="model" name="${escapeXml(p.name)}" pid="1" pindex="${p.colorIndex}">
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

  const componentsXml = parts
    .map(p => `        <component objectid="${p.id}" />`)
    .join('\n');

  const assemblyName = `Sliding_Puzzle_${config.gridSize}x${config.gridSize}`;
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
  <metadata name="Application">BambuStudio-01.09.00.00</metadata>
  <metadata name="BambuStudio:3mfVersion">1</metadata>
  <metadata name="Title">${escapeXml(assemblyName)}</metadata>
  <metadata name="Designer">3D Maker Studio</metadata>
  <resources>
    <basematerials id="1">
${baseMaterialsXml}
    </basematerials>
    <m:colorgroup id="2">
${colorGroupXml}
    </m:colorgroup>
${objectsXml}
${shellObjectXml}
    <object id="${assemblyId}" type="model" name="${escapeXml(assemblyName)}">
      <components>
${componentsXml}
      </components>
    </object>
  </resources>
  <build>
    <item objectid="${assemblyId}" transform="1 0 0 0 1 0 0 0 1 128 128 0" />
    <item objectid="${shellId}" transform="1 0 0 0 1 0 0 0 1 ${shellOffsetX} 128 0" printable="1" />
  </build>
</model>`;

  zip.file('3D/3dmodel.model', modelXml);

  // Bambu Studio / OrcaSlicer / PrusaSlicer exact per-part extruder (AMS slot 1..N) assignments
  const modelSettingsPartsXml = parts
    .map(
      p => `    <part id="${p.id}" subtype="normal_part">
      <metadata key="name" value="${escapeXml(p.name)}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="${p.colorIndex + 1}"/>
    </part>`
    )
    .join('\n');

  const modelSettingsXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="${assemblyId}">
    <metadata key="name" value="${escapeXml(assemblyName)}"/>
    <metadata key="extruder" value="1"/>
${modelSettingsPartsXml}
  </object>
  <object id="${shellId}">
    <metadata key="name" value="Puzzle_Outer_Frame"/>
    <metadata key="extruder" value="${baseColorIdx + 1}"/>
    <metadata face_count="${shellData.triangles.length}"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="Puzzle_Outer_Frame"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="${baseColorIdx + 1}"/>
    </part>
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
    <metadata key="filament_map_mode" value="Auto For Flush"/>
    <model_instance>
      <metadata key="object_id" value="${assemblyId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="1"/>
    </model_instance>
  </plate>
  <plate>
    <metadata key="plater_id" value="2"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
    <metadata key="filament_map_mode" value="Auto For Flush"/>
    <model_instance>
      <metadata key="object_id" value="${shellId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="2"/>
    </model_instance>
  </plate>
</config>`;

  zip.file('Metadata/model_settings.config', modelSettingsXml);

  // Projeto Bambu Lab A1: com o preset de impressora declarado, o fatiador não
  // cria um preset com o nome do arquivo
  const settings = JSON.parse(
    buildProjectSettingsConfig(palette.map(p => ({ name: p.name, color: p.rgb })))
  );
  // O Bambu Studio usa a grafia "elefant"; com "elephant" o valor é ignorado
  delete settings.elephant_foot_compensation;
  settings.elefant_foot_compensation = '0.15';
  zip.file('Metadata/project_settings.config', JSON.stringify(settings, null, 2));

  // Dispose temporary cloned geometries
  parts.forEach(p => p.geom.dispose());
  shellGeom.dispose();

  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
