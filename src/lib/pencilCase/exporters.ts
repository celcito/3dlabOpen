import * as THREE from 'three';
import JSZip from 'jszip';
import { PencilCaseProject } from '../../types/pencilCase';
import { buildPencilCase3DModel } from './builder';

function disposeGroup(group: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry) geos.add(mesh.geometry);
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => mats.add(m));
      } else if (mesh.material) {
        mats.add(mesh.material);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

function extractMeshData(mesh: THREE.Mesh): {
  vertices: [number, number, number][];
  triangles: [number, number, number][];
} {
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);

  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  const posAttr = nonIndexed.getAttribute('position');
  const vertices: [number, number, number][] = [];
  const triangles: [number, number, number][] = [];

  for (let i = 0; i < posAttr.count; i += 3) {
    const idx = vertices.length;
    vertices.push(
      [posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)],
      [posAttr.getX(i + 1), posAttr.getY(i + 1), posAttr.getZ(i + 1)],
      [posAttr.getX(i + 2), posAttr.getY(i + 2), posAttr.getZ(i + 2)]
    );
    triangles.push([idx, idx + 1, idx + 2]);
  }

  if (nonIndexed !== geo) nonIndexed.dispose();
  geo.dispose();
  return { vertices, triangles };
}

function collectVisibleMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && child.visible && !child.userData?.isHelper) {
      meshes.push(child as THREE.Mesh);
    }
  });
  return meshes;
}

function exportMeshesToSTL(meshes: THREE.Mesh[], headerText = 'Binary STL exported by 3D Studio'): Blob {
  const meshDataList = meshes.map((mesh) => extractMeshData(mesh));
  const totalTriangles = meshDataList.reduce((sum, data) => sum + data.triangles.length, 0);
  const buffer = new ArrayBuffer(84 + totalTriangles * 50);
  const dataView = new DataView(buffer);
  for (let i = 0; i < headerText.length && i < 80; i++) {
    dataView.setUint8(i, headerText.charCodeAt(i));
  }
  dataView.setUint32(80, totalTriangles, true);
  let offset = 84;
  for (const item of meshDataList) {
    for (const t of item.triangles) {
      const v1 = item.vertices[t[0]];
      const v2 = item.vertices[t[1]];
      const v3 = item.vertices[t[2]];
      const ax = v2[0] - v1[0], ay = v2[1] - v1[1], az = v2[2] - v1[2];
      const bx = v3[0] - v1[0], by = v3[1] - v1[1], bz = v3[2] - v1[2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (len > 0) { nx /= len; ny /= len; nz /= len; }
      dataView.setFloat32(offset, nx, true); offset += 4;
      dataView.setFloat32(offset, ny, true); offset += 4;
      dataView.setFloat32(offset, nz, true); offset += 4;
      dataView.setFloat32(offset, v1[0], true); offset += 4;
      dataView.setFloat32(offset, v1[1], true); offset += 4;
      dataView.setFloat32(offset, v1[2], true); offset += 4;
      dataView.setFloat32(offset, v2[0], true); offset += 4;
      dataView.setFloat32(offset, v2[1], true); offset += 4;
      dataView.setFloat32(offset, v2[2], true); offset += 4;
      dataView.setFloat32(offset, v3[0], true); offset += 4;
      dataView.setFloat32(offset, v3[1], true); offset += 4;
      dataView.setFloat32(offset, v3[2], true); offset += 4;
      dataView.setUint16(offset, 0, true); offset += 2;
    }
  }
  return new Blob([buffer], { type: 'application/octet-stream' });
}

function shiftObjectMinZToZero(obj: THREE.Object3D) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (!box.isEmpty()) {
    obj.position.z -= box.min.z;
    obj.updateMatrixWorld(true);
  }
}

function hasRaisedTopRelief(project: PencilCaseProject): boolean {
  const raisedName =
    project.name.showOnLid &&
    project.name.text.trim().length > 0 &&
    project.name.finish === 'emboss';
  const raisedIcon = project.lidIcon.enabled && project.lidIcon.finish === 'emboss';
  return raisedName || raisedIcon;
}

function layPartsFlatForExport(
  built: ReturnType<typeof buildPencilCase3DModel>,
  part: 'all' | 'base' | 'lid',
  project: PencilCaseProject
) {
  built.baseGroup.position.set(0, 0, 0);
  built.baseGroup.rotation.set(0, 0, 0);
  shiftObjectMinZToZero(built.baseGroup);

  if (built.hasLid) {
    built.lidPivotGroup.rotation.set(0, 0, 0);
    built.lidGroup.position.set(0, 0, 0);
    built.lidGroup.rotation.set(0, 0, 0);

    // Flip flat-top snap/hinge lids upside-down so the roof rests directly on Z=0 without supports.
    // Slide lids already have a flat bottom face and 26.6° upward bevel, so keep them upright.
    const shouldFlipLid =
      built.lidType !== 'slide' && !hasRaisedTopRelief(project);
    if (shouldFlipLid) {
      built.lidGroup.rotation.x = Math.PI;
    }

    if (part === 'all') {
      const gapY = built.lidType === 'hinge' ? 28 : 20;
      built.lidPivotGroup.position.set(0, built.actualWidth + gapY, 0);
    } else {
      built.lidPivotGroup.position.set(0, 0, 0);
    }
    shiftObjectMinZToZero(built.lidPivotGroup);
  }
  built.group.updateMatrixWorld(true);
}

/**
 * Normalize slide clearance strictly within the 0.20–0.30mm precision tolerance band.
 */
function normalizeProjectForExport(project: PencilCaseProject): PencilCaseProject {
  if (project.lidType !== 'slide') return project;
  if (project.shapeMode === 'name_contour') {
    return {
      ...project,
      lidType: 'snap',
    };
  }
  const clampedClearance = Math.max(0.2, Math.min(0.3, project.dimensions.lidClearance));
  return {
    ...project,
    shapeMode: 'rounded_rect',
    dimensions: {
      ...project.dimensions,
      lidClearance: clampedClearance,
    },
  };
}

/**
 * Export binary STL for the pencil case ('all' lays lid flat beside the base at Z=0).
 */
export function exportPencilCaseToSTL(
  project: PencilCaseProject,
  part: 'all' | 'base' | 'lid' = 'all'
): Blob {
  const normalized = normalizeProjectForExport(project);
  const exportProject: PencilCaseProject = {
    ...normalized,
    lidMode: part === 'lid' && normalized.lidMode === 'none' ? 'closed' : normalized.lidMode,
  };
  const built = buildPencilCase3DModel(exportProject);
  layPartsFlatForExport(built, part, exportProject);

  const meshes: THREE.Mesh[] = [];
  if (part === 'base' || part === 'all') {
    meshes.push(...collectVisibleMeshes(built.baseGroup));
  }
  if ((part === 'lid' || part === 'all') && built.hasLid) {
    meshes.push(...collectVisibleMeshes(built.lidPivotGroup));
  }

  const tolTag = `tol=${exportProject.dimensions.lidClearance.toFixed(2)}mm`;
  const blob = exportMeshesToSTL(
    meshes,
    `Pencil Case 3D (${exportProject.lidType}/${part} ${tolTag}) - ${exportProject.name.text || 'Custom'}`
  );
  disposeGroup(built.group);
  return blob;
}

/**
 * Export multi-color 3MF compatible with Bambu Studio, OrcaSlicer, and PrusaSlicer.
 * Separate base materials for Base, Tampa, Divisória/Canaletas, Nome 3D, and Ícone SVG.
 */
export async function exportPencilCaseTo3MF(project: PencilCaseProject): Promise<Blob> {
  const zip = new JSZip();
  const exportProject = normalizeProjectForExport(project);
  const built = buildPencilCase3DModel(exportProject);
  layPartsFlatForExport(built, 'all', exportProject);

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;
  zip.file('[Content_Types].xml', contentTypes);

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;
  zip.file('_rels/.rels', rels);

  const normalizeHex = (hex: string) => {
    const clean = hex.trim().replace(/^#/, '');
    return clean.length === 6 ? `#${clean.toUpperCase()}FF` : '#EC4899FF';
  };

  const materials = [
    { name: 'Base Estojo', color: normalizeHex(exportProject.colors.baseColor) },
    { name: 'Tampa Estojo', color: normalizeHex(exportProject.colors.lidColor) },
    {
      name: exportProject.lidType === 'slide' ? 'Canaletas / Divisória' : 'Divisória / Detalhes',
      color: normalizeHex(exportProject.colors.dividerColor),
    },
    { name: 'Nome 3D', color: normalizeHex(exportProject.colors.nameColor) },
    { name: 'Ícone SVG', color: normalizeHex(exportProject.lidIcon.color) },
  ];

  const objectsXml: string[] = [];
  const buildItemsXml: string[] = [];
  // Resource id 1 is used by <basematerials>; object ids must start after it.
  let objectId = 2;

  // Match each mesh to its base-material index by its material color, so details
  // stored in base/lid arrays (rails, grips, keychain lug, pull bar) keep their color.
  const colorToIndex = new Map<string, number>();
  materials.forEach((m, i) => {
    if (!colorToIndex.has(m.color)) colorToIndex.set(m.color, i);
  });
  const resolvePindex = (mesh: THREE.Mesh, fallback: number) => {
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
      | THREE.MeshStandardMaterial
      | undefined;
    if (!mat || !mat.color) return fallback;
    return colorToIndex.get(normalizeHex(`#${mat.color.getHexString()}`)) ?? fallback;
  };

  const appendMeshes = (meshes: THREE.Mesh[], defaultPindex: number, labelPrefix: string) => {
    meshes.forEach((mesh, idx) => {
      if (!mesh.visible || mesh.userData?.isHelper) return;
      const pindex = resolvePindex(mesh, defaultPindex);
      const data = extractMeshData(mesh);
      if (data.vertices.length === 0 || data.triangles.length === 0) return;

      const verticesXml = data.vertices
        .map((v) => `<vertex x="${v[0].toFixed(3)}" y="${v[1].toFixed(3)}" z="${v[2].toFixed(3)}" />`)
        .join('\n        ');
      const trianglesXml = data.triangles
        .map((t) => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}" />`)
        .join('\n        ');

      const meshLabel = (mesh.name || `${labelPrefix}_${idx + 1}`).replace(/[^a-zA-Z0-9_ -]/g, '');
      objectsXml.push(`
    <object id="${objectId}" pid="1" pindex="${pindex}" type="model" name="${meshLabel}">
      <mesh>
        <vertices>
        ${verticesXml}
        </vertices>
        <triangles>
        ${trianglesXml}
        </triangles>
      </mesh>
    </object>`);
      buildItemsXml.push(`<item objectid="${objectId}" />`);
      objectId++;
    });
  };

  appendMeshes(built.baseMeshes, 0, 'Base');
  appendMeshes(built.lidMeshes, 1, 'Tampa');
  appendMeshes(built.dividerMeshes, 2, 'Divisoria');
  appendMeshes(built.nameMeshes, 3, 'Nome3D');
  appendMeshes(built.iconMeshes, 4, 'IconeSVG');

  const baseMaterialsXml = materials
    .map((m) => `<base name="${m.name}" displaycolor="${m.color}" />`)
    .join('\n        ');

  const titleSafe = `Estojo Infantil 3D - ${(exportProject.name.text || 'Personalizado').replace(/[<>&"']/g, '')}`;
  const mechanismMeta = `
  <metadata name="LidMechanism">${built.lidType}</metadata>
  <metadata name="ShapeMode">${exportProject.shapeMode}</metadata>
  <metadata name="CornerStyle">${exportProject.cornerStyle}</metadata>`;
  const slideMeta =
    built.lidType === 'slide'
      ? `\n  <metadata name="SlideToleranceMM">${exportProject.dimensions.lidClearance.toFixed(2)}</metadata>\n  <metadata name="SlideLatch">detent-click</metadata>\n  <metadata name="PrintOrientation">Sem suportes - base e tampa apoiadas em Z=0</metadata>`
      : '';
  const ledMeta =
    exportProject.ledBay?.enabled
      ? `\n  <metadata name="LedBay">enabled shape=${exportProject.ledBay.shape} size=${exportProject.ledBay.length}x${exportProject.ledBay.shape === 'round' ? exportProject.ledBay.length : exportProject.ledBay.width}x${exportProject.ledBay.depth}mm tol=${exportProject.ledBay.clearance.toFixed(2)}mm pos=${exportProject.ledBay.position}</metadata>`
      : '';
  const keychainMeta =
    exportProject.keychain?.enabled
      ? `\n  <metadata name="Keychain">enabled side=${exportProject.keychain.side} posY=${exportProject.keychain.posY} mount=${exportProject.keychain.mountHeight} style=${exportProject.keychain.style} hole=${exportProject.keychain.holeDiameter.toFixed(1)}mm rim=${exportProject.keychain.rimThickness.toFixed(1)}mm thickness=${exportProject.keychain.thickness.toFixed(1)}mm</metadata>`
      : '';
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="pt-BR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">
  <metadata name="Title">${titleSafe}</metadata>
  <metadata name="Designer">Studio 3D - Configurador de Estojo Infantil</metadata>${mechanismMeta}${slideMeta}${ledMeta}${keychainMeta}
  <resources>
    <basematerials id="1">
        ${baseMaterialsXml}
    </basematerials>
    ${objectsXml.join('\n')}
  </resources>
  <build>
    ${buildItemsXml.join('\n    ')}
  </build>
</model>`;

  zip.file('3D/3dmodel.model', modelXml);
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
  });
  disposeGroup(built.group);
  return blob;
}
