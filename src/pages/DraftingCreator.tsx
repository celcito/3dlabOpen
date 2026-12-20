import { useCallback, useEffect, useRef, useState } from 'react';
import { DraftingControls } from '../lib/DraftingControls';
import { DraftingViewport3D } from '../lib/DraftingViewport3D';
import { MaterialEstimatorFooter } from '../components/MaterialEstimatorFooter';
import type { DraftingToolConfig, GeneratedDraftingData } from '../types/drafting';
import { buildDraftingGeometries } from '../utils/draftingGeometryBuilder';
import { generateDrafting3mfBlob } from '../utils/exportDrafting3mf';
import { loadFont, loadDraftingFont } from '../utils/fontLoader';
import { exportBinaryStl, downloadBlob } from '../utils/exportStl';

const DEFAULT_CONFIG: DraftingToolConfig = {
  unit: 'mm',
  toolType: 'ruler',

  thickness: 2.4,
  cornerRadius: 2.5,
  bevelEdge: false,
  hangingHole: true,
  hangingHoleDiameter: 5.0,

  edgeHolesEnabled: false,
  edgeHolesPlacement: 'edge_a',
  edgeHolesDiameter: 2.4,
  edgeHolesSpacing: 10.0,
  edgeHolesMargin: 4.5,

  rulerLength: 150, // 15 cm
  rulerWidth: 42,
  scaleSystem: 'metric',

  protractorSpan: '180',
  protractorDiameter: 120,
  protractorRingWidth: 24,
  protractorCenterCutout: true,
  protractorHasBaseRuler: true,

  setSquareType: '45_45_90',
  setSquareSize: 135,
  setSquareFrameWidth: 24,
  setSquareCenterCutout: true,

  marksEnabled: true,
  marksStyle: 'raised',
  marksDepth: 0.6,
  showNumbers: true,

  customTextEnabled: true,
  customText: 'MAKER STUDIO',
  customTextSize: 5.5,
  customTextFont: 'Poppins',
  customTextStyle: 'raised',
  customTextOffsetX: 0,
  customTextOffsetY: 0,

  stencilEnabled: true,
  stencils: [
    { id: 'st_init_1', shape: 'circle', size: 14, x: -56, y: -1.3, rotation: 0 },
    { id: 'st_init_2', shape: 'triangle', size: 14, x: -28, y: -1.3, rotation: 0 },
    { id: 'st_init_3', shape: 'square', size: 14, x: 0, y: -1.3, rotation: 0 },
    { id: 'st_init_4', shape: 'pentagon', size: 14, x: 28, y: -1.3, rotation: 0 },
    { id: 'st_init_5', shape: 'hexagon', size: 14, x: 56, y: -1.3, rotation: 0 },
  ],

  symbolId: 'none',
  symbolPosition: 'left',
  symbolSize: 12,

  bodyColor: '#064E3B',
  marksColor: '#FFFFFF',
  textColor: '#FFFFFF',
  syncTextColorWithMarks: true,
};

export default function DraftingCreator() {
  const [config, setConfig] = useState<DraftingToolConfig>(DEFAULT_CONFIG);
  const [modelData, setModelData] = useState<GeneratedDraftingData | null>(null);
  // Config usada para gerar o modelData atual (para bloquear exportações desatualizadas)
  const [modelConfig, setModelConfig] = useState<DraftingToolConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const generationRef = useRef(0);

  const handleUpdateConfig = useCallback((partial: Partial<DraftingToolConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  }, []);

  useEffect(() => {
    let isMounted = true;
    const generation = ++generationRef.current;
    setIsLoading(true);

    const timer = setTimeout(async () => {
      try {
        let font = null;
        if (config.showNumbers || config.customTextEnabled) {
          try {
            let customBuffer: ArrayBuffer | null = null;
            if (config.customFontBase64) {
              const binary = atob(config.customFontBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
              customBuffer = bytes.buffer;
            }
            font = await loadDraftingFont(
              config.customTextFont,
              customBuffer,
              config.customFontName
            );
          } catch (fontErr) {
            console.warn('Erro ao carregar fonte da régua/stencil:', fontErr);
          }
          if (!font) {
            try {
              font = await loadFont('Anton');
            } catch (fontErr) {
              console.warn('Erro ao carregar fonte padrão:', fontErr);
            }
          }
        }

        if (!isMounted || generation !== generationRef.current) return;
        const generated = buildDraftingGeometries(config, font);
        if (!isMounted || generation !== generationRef.current) return;
        setModelData(generated);
        setModelConfig(config);
      } catch (err) {
        console.error('Erro ao gerar instrumento 3D:', err);
      } finally {
        if (isMounted && generation === generationRef.current) setIsLoading(false);
      }
    }, 80);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [config]);

  // O modelData só é válido se foi gerado com a config atual
  const canExport = !!modelData && modelConfig === config;

  // Export Drafting 3MF
  const handleExport3mf = useCallback(async () => {
    if (!modelData || !canExport || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await generateDrafting3mfBlob(config, modelData);
      const baseName =
        config.toolType === 'ruler'
          ? `Regua_${config.rulerLength}mm`
          : config.toolType === 'protractor'
            ? `Transferidor_${config.protractorSpan}graus_${config.protractorDiameter}mm`
            : `Esquadro_${config.setSquareType}_${config.setSquareSize}mm`;
      downloadBlob(blob, `${baseName}_Stencil_3D.3mf`);
    } catch (err) {
      alert('Erro ao gerar arquivo 3MF: ' + (err as Error).message);
    } finally {
      setIsExporting(false);
    }
  }, [config, modelData, canExport, isExporting]);

  // Export Drafting STL
  const handleExportStl = useCallback(() => {
    if (!modelData || !canExport || isExporting) return;
    try {
      const blob = exportBinaryStl(modelData.combinedGeometry);
      const baseName =
        config.toolType === 'ruler'
          ? `Regua_${config.rulerLength}mm`
          : config.toolType === 'protractor'
            ? `Transferidor_${config.protractorSpan}graus`
            : `Esquadro_${config.setSquareType}`;
      downloadBlob(blob, `${baseName}_Stencil.stl`);
    } catch (err) {
      alert('Erro ao exportar STL: ' + (err as Error).message);
    }
  }, [config, modelData, canExport, isExporting]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--workbench-page)]">
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 h-full relative order-1">
          <DraftingViewport3D
            config={config}
            modelData={modelData}
            isLoading={isLoading}
            onUpdateConfig={handleUpdateConfig}
          />
        </main>
        <DraftingControls
          config={config}
          modelData={modelData}
          isExporting={isExporting}
          canExport={canExport}
          onUpdateConfig={handleUpdateConfig}
          onExport3mf={handleExport3mf}
          onExportStl={handleExportStl}
        />
      </div>
      <MaterialEstimatorFooter draftingData={modelData} />
    </div>
  );
}
