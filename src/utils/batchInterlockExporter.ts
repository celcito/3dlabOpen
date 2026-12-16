import JSZip from 'jszip';
import type { DraftingTextFont } from './fontLoader';
import type { InterlockModelConfig } from '../types/interlock';
import { buildInterlockGeometries } from './interlockGeometryBuilder';
import { generateInterlock3mfBlob } from './exportInterlock3mf';
import { exportBinaryStl } from './exportStl';

/**
 * Gera um ZIP com 3MF e STLs de todos os nomes do lote.
 */
export async function generateInterlockBatchZip(
  config: InterlockModelConfig,
  fonts: { fontInitial: DraftingTextFont; fontName: DraftingTextFont },
  onProgress?: (current: number, total: number, name: string) => void
): Promise<Blob> {
  const zip = new JSZip();

  const rawLines = config.batchRawInput
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  const total = rawLines.length;

  for (let i = 0; i < total; i++) {
    const line = rawLines[i];
    const parts = line.split('|').map(s => s.trim());
    const line1 = parts[0] || 'Victor';
    const line2 = parts[1] || '';
    const initial = line1.charAt(0).toUpperCase() || 'V';

    if (onProgress) {
      onProgress(i + 1, total, `${initial} - ${line1} ${line2}`);
    }

    const itemConfig: InterlockModelConfig = {
      ...config,
      initialLetter: initial,
      nameLine1: line1,
      nameLine2: line2,
      isCompoundName: line2.length > 0,
    };

    const modelData = buildInterlockGeometries(itemConfig, fonts.fontInitial, fonts.fontName);

    const folderName = `${initial}_${line1}${line2 ? '_' + line2 : ''}`;
    const folder = zip.folder(folderName);

    if (folder) {
      const blob3mf = await generateInterlock3mfBlob(itemConfig, modelData);
      folder.file(`${folderName}_Bicolor.3mf`, blob3mf);

      const stlPlate1 = exportBinaryStl(modelData.initialGeometry);
      folder.file(`Plate1_Inicial_${initial}.stl`, stlPlate1);

      const stlNameTransform = new THREE.Matrix4();
      if (itemConfig.invertPeiPlate2) {
        stlNameTransform.makeRotationX(Math.PI);
        stlNameTransform.premultiply(
          new THREE.Matrix4().makeTranslation(0, 0, -itemConfig.nameThickness)
        );
      }
      const stlPlate2 = exportBinaryStl(modelData.nameGeometry, stlNameTransform);
      folder.file(`Plate2_Nome_${line1}${line2 ? '_' + line2 : ''}.stl`, stlPlate2);

      folder.file(
        'LEIA-ME_CONFIGURACOES_SLICER.txt',
        `PROJETO: Letra ${initial} com Nome Intertravado (${line1} ${line2})
Gerado via: Encaixe 3D Maker

Dimensões Finais Montado:
- Largura (X): ${modelData.dimensions.x} mm
- Altura (Y): ${modelData.dimensions.y} mm
- Altura Montado (Z): ${modelData.dimensions.z} mm
- Profundidade do Encaixe: ${itemConfig.encaixeDepth} mm
- Folga de Tolerância: ${itemConfig.tolerance} mm
- Filamento estimado: ~${modelData.dimensions.estimatedWeightGrams}g PLA

Orientações de Impressão (Bambu Studio / OrcaSlicer / Prusa):
1. Plate 1 (Inicial): Imprimir com a base para baixo.
2. Plate 2 (Nome): Recomendado imprimir com a face no PEI (virado para baixo) para textura impecável.
3. Altura de camada: 0.20 mm
4. Preenchimento: 15% giroide
`
      );
    }
  }

  return await zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
}
