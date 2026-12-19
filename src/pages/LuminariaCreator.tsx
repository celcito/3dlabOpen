import { useCallback, useEffect, useRef, useState } from 'react';
import { LampControls } from '../lib/LampControls';
import { LampViewport3D } from '../lib/LampViewport3D';
import { MaterialEstimatorFooter } from '../components/MaterialEstimatorFooter';
import type { LampConfig, GeneratedLampData } from '../types/lamp';
import { buildLampGeometries } from '../utils/lampGeometryBuilder';
import { LAMP_SVG_PRESETS } from '../utils/lampPresets';
import { generateLamp3mfBlob } from '../utils/exportLamp3mf';
import { exportBinaryStl, downloadBlob } from '../utils/exportStl';

const DEFAULT_LAMP_CONFIG: LampConfig = {
  unit: 'mm',
  svgContent: LAMP_SVG_PRESETS[0].svg,
  svgFileName: `${LAMP_SVG_PRESETS[0].id}.svg`,
  activePresetId: LAMP_SVG_PRESETS[0].id,
  isPresetActive: true,

  stencilMode: LAMP_SVG_PRESETS[0].recommendedMode,
  svgScalePercent: 86,
  svgOffsetX: 0,
  svgOffsetY: 0,
  autoBridges: true,
  bridgeWidth: 2.0,

  shapeType: 'square_box',
  lampWidth: 110,
  lampHeight: 130,
  wallThickness: 2.4,
  frameMargin: 10,
  activeFaces: 'front_back',
  topMode: 'svg_cutout',

  diffuserEnabled: false,
  diffuserThickness: 0.6,

  baseEnabled: true,
  baseHeight: 6,
  ledHoleDiameter: 28,
  cableSlotEnabled: true,
  baseTolerance: 0.25,
  baseLayout: 'assembled',

  housingColor: '#141418',
  baseColor: '#141418',
  diffuserColor: '#F8FAFC',
  lightEnabled: true,
  lightColor: '#FFB347',
  lightSecondaryColor: '#A78BFA',
  lightIntensity: 1.2,
  lightEffect: 'static',
  lightEffectSpeed: 1.0,
  roomBackdropEnabled: true,
};

export default function LuminariaCreator() {
  const [config, setConfig] = useState<LampConfig>(DEFAULT_LAMP_CONFIG);
  const [modelData, setModelData] = useState<GeneratedLampData | null>(null);
  // Config usada para gerar o modelData atual (para bloquear exportações desatualizadas)
  const [modelConfig, setModelConfig] = useState<LampConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [filament, setFilament] = useState({ density: 1.24, infillPercent: 20 });
  const generationRef = useRef(0);

  const handleFilamentChange = useCallback((density: number, infillPercent: number) => {
    setFilament((prev) =>
      prev.density === density && prev.infillPercent === infillPercent
        ? prev
        : { density, infillPercent }
    );
  }, []);

  const handleUpdateConfig = useCallback((partial: Partial<LampConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  }, []);

  useEffect(() => {
    let isMounted = true;
    const generation = ++generationRef.current;
    setIsLoading(true);

    const timer = setTimeout(() => {
      try {
        if (!isMounted || generation !== generationRef.current) return;
        const generated = buildLampGeometries(config);
        if (!isMounted || generation !== generationRef.current) return;
        setModelData(generated);
        setModelConfig(config);
      } catch (err) {
        console.error('Erro ao gerar luminária 3D:', err);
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

  const handleExport3mf = useCallback(async () => {
    if (!modelData || !canExport || isExporting) return;
    setExportError(null);
    setIsExporting(true);
    try {
      const blob = await generateLamp3mfBlob(config, modelData);
      const presetSlug = (config.activePresetId || 'custom').replace(/[^a-z0-9_-]/gi, '_');
      downloadBlob(blob, `Luminaria_Stencil_${presetSlug}_3D.3mf`);
    } catch (err) {
      setExportError('Erro ao gerar arquivo 3MF: ' + (err as Error).message);
    } finally {
      setIsExporting(false);
    }
  }, [config, modelData, canExport, isExporting]);

  const handleExportStl = useCallback(() => {
    if (!modelData || !canExport || isExporting) return;
    setExportError(null);
    try {
      const blob = exportBinaryStl(modelData.combinedGeometry);
      const presetSlug = (config.activePresetId || 'custom').replace(/[^a-z0-9_-]/gi, '_');
      downloadBlob(blob, `Luminaria_Stencil_${presetSlug}.stl`);
    } catch (err) {
      setExportError('Erro ao exportar STL: ' + (err as Error).message);
    }
  }, [config, modelData, canExport, isExporting]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-[var(--workbench-page)]">
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 min-h-0 relative order-1 md:h-full">
          <LampViewport3D
            config={config}
            modelData={modelData}
            isLoading={isLoading}
            filamentDensity={filament.density}
            infillPercent={filament.infillPercent}
            onUpdateConfig={handleUpdateConfig}
          />
        </main>
        <LampControls
          config={config}
          modelData={modelData}
          isExporting={isExporting}
          canExport={canExport}
          exportError={exportError}
          onUpdateConfig={handleUpdateConfig}
          onExport3mf={handleExport3mf}
          onExportStl={handleExportStl}
        />
      </div>
      <MaterialEstimatorFooter lampData={modelData} onFilamentChange={handleFilamentChange} />
    </div>
  );
}
