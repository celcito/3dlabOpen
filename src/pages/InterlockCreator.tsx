import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { InterlockControls } from '../lib/InterlockControls';
import { InterlockViewport3D } from '../lib/InterlockViewport3D';
import { MaterialEstimatorFooter } from '../components/MaterialEstimatorFooter';
import type { GeneratedInterlockData, InterlockModelConfig } from '../types/interlock';
import { buildInterlockGeometries } from '../utils/interlockGeometryBuilder';
import { generateInterlock3mfBlob } from '../utils/exportInterlock3mf';
import { generateInterlockBatchZip } from '../utils/batchInterlockExporter';
import { loadInterlockFonts } from '../utils/interlockFonts';
import { safeMergeGeometries } from '../utils/draftingGeometryBuilder';
import { exportBinaryStl, downloadBlob } from '../utils/exportStl';

const DEFAULT_CONFIG: InterlockModelConfig = {
  unit: 'mm',
  viewMode: 'assembled',
  explodedOffset: 35,
  invertPeiPlate2: true,

  batchRawInput: 'Victor|Hugo\nArthur|Miguel\nLucas|Gabriel\nHelena|Beatriz',
  activeBatchIndex: 0,

  initialLetter: 'V',
  initialFontFamily: 'Anton',
  initialSize: 215,
  initialThickness: 19,

  nameLine1: 'Victor',
  nameLine2: 'Hugo',
  isCompoundName: true,
  nameFontFamily: 'Anton',
  nameSize: 46,
  lineSpacing: 0.9,
  line2OffsetX: 17,
  nameThickness: 8,
  nameSilhouetteStyle: 'pure',

  posY: 6,
  posX: -11,
  encaixeDepth: 4.5,
  tolerance: 0.15,

  initialColor: '#38BDF8',
  nameColor: '#FFFFFF',
};

export default function InterlockCreator() {
  const [config, setConfig] = useState<InterlockModelConfig>(DEFAULT_CONFIG);
  const [modelData, setModelData] = useState<GeneratedInterlockData | null>(null);
  const [modelConfig, setModelConfig] = useState<InterlockModelConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    name: string;
  } | null>(null);
  const generationRef = useRef(0);

  const handleUpdateConfig = useCallback((partial: Partial<InterlockModelConfig>) => {
    setConfig(prev => ({ ...prev, ...partial }));
  }, []);

  useEffect(() => {
    let isMounted = true;
    const generation = ++generationRef.current;
    setIsLoading(true);

    const timer = setTimeout(async () => {
      try {
        const fonts = await loadInterlockFonts(config);
        if (!isMounted || generation !== generationRef.current) return;

        const generated = buildInterlockGeometries(config, fonts.fontInitial, fonts.fontName);
        if (!isMounted || generation !== generationRef.current) return;

        setModelData(generated);
        setModelConfig(config);
      } catch (err) {
        console.error('Erro ao gerar modelo 3D:', err);
      } finally {
        if (isMounted && generation === generationRef.current) setIsLoading(false);
      }
    }, 120);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [config]);

  const canExport = !!modelData && modelConfig === config;

  const nameSuffix = `${config.nameLine1}${config.nameLine2 ? `_${config.nameLine2}` : ''}`;

  const handleExport3mf = useCallback(async () => {
    if (!modelData || !canExport || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await generateInterlock3mfBlob(config, modelData);
      downloadBlob(blob, `Letra_${config.initialLetter}_${nameSuffix}_3D.3mf`);
    } catch (err) {
      alert('Erro ao gerar arquivo 3MF: ' + (err as Error).message);
    } finally {
      setIsExporting(false);
    }
  }, [config, modelData, canExport, isExporting, nameSuffix]);

  const handleExportStl = useCallback(
    (part: 'initial' | 'name' | 'assembled') => {
      if (!modelData || !canExport || isExporting) return;
      try {
        let blob: Blob;
        let filename: string;

        if (part === 'initial') {
          blob = exportBinaryStl(modelData.initialGeometry);
          filename = `Plate1_Inicial_${config.initialLetter}.stl`;
        } else if (part === 'name') {
          const transform = new THREE.Matrix4();
          if (config.invertPeiPlate2) {
            transform.makeRotationX(Math.PI);
            transform.premultiply(
              new THREE.Matrix4().makeTranslation(0, 0, -config.nameThickness)
            );
          }
          blob = exportBinaryStl(modelData.nameGeometry, transform);
          filename = `Plate2_Nome_${nameSuffix}.stl`;
        } else {
          const baseThick = config.initialThickness - config.encaixeDepth;
          const initialClone = modelData.initialGeometry.clone();
          const nameClone = modelData.nameGeometry
            .clone()
            .applyMatrix4(new THREE.Matrix4().makeTranslation(config.posX, config.posY, baseThick));
          const merged = safeMergeGeometries([initialClone, nameClone]);
          blob = exportBinaryStl(merged);
          filename = `Completo_Montado_${config.initialLetter}_${config.nameLine1}.stl`;
        }

        downloadBlob(blob, filename);
      } catch (err) {
        alert('Erro ao exportar STL: ' + (err as Error).message);
      }
    },
    [config, modelData, canExport, isExporting, nameSuffix]
  );

  const handleExportBatchZip = useCallback(async () => {
    if (!canExport || isExporting) return;
    setIsExporting(true);
    try {
      const fonts = await loadInterlockFonts(config);
      const blob = await generateInterlockBatchZip(config, fonts, (current, total, name) => {
        setBatchProgress({ current, total, name });
      });
      downloadBlob(blob, 'Lote_Letras_Intertravadas_3MF_STL.zip');
    } catch (err) {
      alert('Erro ao exportar lote: ' + (err as Error).message);
    } finally {
      setIsExporting(false);
      setBatchProgress(null);
    }
  }, [config, canExport, isExporting]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--workbench-page)]">
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 h-full relative order-1">
          <InterlockViewport3D
            config={config}
            modelData={modelData}
            isLoading={isLoading}
            onUpdateConfig={handleUpdateConfig}
          />
        </main>
        <InterlockControls
          config={config}
          modelData={modelData}
          isExporting={isExporting}
          canExport={canExport}
          batchProgress={batchProgress}
          onUpdateConfig={handleUpdateConfig}
          onExport3mf={handleExport3mf}
          onExportStl={handleExportStl}
          onExportBatchZip={handleExportBatchZip}
        />
      </div>
      <MaterialEstimatorFooter interlockData={modelData} />
    </div>
  );
}
