import { useCallback, useEffect, useRef, useState } from 'react';
import { DraftingControls } from '../lib/DraftingControls';
import { DraftingViewport3D } from '../lib/DraftingViewport3D';
import { MaterialEstimatorFooter } from '../components/MaterialEstimatorFooter';
import type { DraftingToolConfig, GeneratedDraftingData } from '../types/drafting';
import { buildDraftingGeometries } from '../utils/draftingGeometryBuilder';
import { generateDrafting3mfBlob } from '../utils/exportDrafting3mf';
import { exportToBinarySTL } from '../utils/stlExporter';
import { loadBuiltinFont } from '../utils/fontLoader';

const DEFAULT_CONFIG: DraftingToolConfig = {
  unit: 'mm',
  toolType: 'ruler',
  thickness: 2.4,
  cornerRadius: 2.5,
  bevelEdge: true,
  hangingHole: true,
  hangingHoleDiameter: 5.0,
  edgeHolesEnabled: false,
  edgeHolesPlacement: 'edge_a',
  edgeHolesDiameter: 2.2,
  edgeHolesSpacing: 10.0,
  edgeHolesMargin: 4.5,
  rulerLength: 150,
  rulerWidth: 42,
  scaleSystem: 'metric',
  protractorSpan: '180',
  protractorDiameter: 120,
  protractorRingWidth: 24,
  protractorCenterCutout: false,
  protractorHasBaseRuler: true,
  setSquareType: '45_45_90',
  setSquareSize: 135,
  setSquareFrameWidth: 24,
  setSquareCenterCutout: false,
  marksEnabled: true,
  marksStyle: 'raised',
  marksDepth: 0.6,
  showNumbers: true,
  customTextEnabled: false,
  customText: '',
  customTextSize: 6.5,
  customTextFont: 'Roboto',
  customTextStyle: 'raised',
  customTextOffsetX: 0,
  customTextOffsetY: 0,
  stencilEnabled: false,
  stencils: [],
  bodyColor: '#0F172A',
  marksColor: '#38BDF8',
  textColor: '#FFFFFF',
  syncTextColorWithMarks: true,
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function toolFileName(config: DraftingToolConfig): string {
  const label =
    config.toolType === 'ruler'
      ? 'Regua'
      : config.toolType === 'protractor'
        ? 'Transferidor'
        : 'Esquadro';
  return `Drafting_${label}`;
}

export default function DraftingCreator() {
  const [config, setConfig] = useState<DraftingToolConfig>(DEFAULT_CONFIG);
  const [modelData, setModelData] = useState<GeneratedDraftingData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const generationRef = useRef(0);

  const handleUpdateConfig = useCallback((partial: Partial<DraftingToolConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const generation = ++generationRef.current;
    setIsLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const font = await loadBuiltinFont(config.customTextFont);
        if (cancelled || generation !== generationRef.current) return;
        const data = buildDraftingGeometries(config, font);
        if (cancelled || generation !== generationRef.current) return;
        setModelData(data);
      } catch (err) {
        console.error('Erro ao gerar a geometria da peça de desenho:', err);
        if (!cancelled && generation === generationRef.current) setModelData(null);
      } finally {
        if (!cancelled && generation === generationRef.current) setIsLoading(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [config]);

  const handleExport3mf = useCallback(async () => {
    if (!modelData || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await generateDrafting3mfBlob(config, modelData);
      downloadBlob(blob, `${toolFileName(config)}.3mf`);
    } catch (err) {
      console.error('Erro ao exportar 3MF:', err);
    } finally {
      setIsExporting(false);
    }
  }, [config, modelData, isExporting]);

  const handleExportStl = useCallback(() => {
    if (!modelData || isExporting) return;
    const buffer = exportToBinarySTL([{ geom: modelData.combinedGeometry, zOffset: 0 }]);
    downloadBlob(new Blob([buffer], { type: 'model/stl' }), `${toolFileName(config)}.stl`);
  }, [config, modelData, isExporting]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-neutral-950">
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <DraftingControls
          config={config}
          modelData={modelData}
          isExporting={isExporting}
          onUpdateConfig={handleUpdateConfig}
          onExport3mf={handleExport3mf}
          onExportStl={handleExportStl}
        />
        <DraftingViewport3D
          config={config}
          modelData={modelData}
          isLoading={isLoading}
          onUpdateConfig={handleUpdateConfig}
        />
      </div>
      <MaterialEstimatorFooter draftingData={modelData} />
    </div>
  );
}
