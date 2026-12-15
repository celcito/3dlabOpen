import { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';
import type { FlexiNameConfig, Model3DDimensions } from '../types/flexiName';
import { generateFlexiNameModel } from '../lib/flexiName/geometry';
import { exportToBinarySTL, downloadBlob } from '../lib/pencilTopper/stlExporter';
import { exportKeychain3MF } from '../lib/keychain/threeMfExporter';
import { FlexiNameCanvas } from '../components/FlexiNameCanvas';
import { FlexiNameControls } from '../components/FlexiNameControls';
import { SvgConverterModal } from '../components/SvgConverterModal';

const EMPTY_DIMENSIONS: Model3DDimensions = {
  dimX: 0,
  dimY: 0,
  dimZ: 0,
  volumeCm3: 0,
  weightGrams: 0,
  printTimeMinutes: 0,
};

const FLEXI_3MF_META = {
  application: '3D Lab Open Chaveiro Flexi Personalizado 3D Parametrico',
};

const DEFAULT_CONFIG: FlexiNameConfig = {
  text: 'Nome',
  fontFamily: 'Montserrat',
  fontWeightScale: 1.0,
  letterHeight: 16,
  symbolId: 'none',
  symbolPosition: 'left',
  bodyThickness: 3,
  reliefThickness: 2,
  baseColor: '#111827',
  reliefColor: '#FBBF24',
  reliefColor2: '#F9FAFB',
  reliefColor3: '#632CE5',
  nameLayerCount: 1,
  nameLayerStep: 0.6,
  jointGap: 0.5,
  pinDiameter: 3.2,
  loopEnabled: true,
  loopHoleDiameter: 5,
  loopWallThickness: 2,
};

function safeName(config: FlexiNameConfig): string {
  return config.text.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 16) || 'Chaveiro_Flexi';
}

export default function FlexiNameKeychain() {
  const [config, setConfig] = useState<FlexiNameConfig>(DEFAULT_CONFIG);
  const [dimensions, setDimensions] = useState<Model3DDimensions>(EMPTY_DIMENSIONS);
  const [exporting, setExporting] = useState<'stl' | '3mf' | null>(null);
  const [isSvgModalOpen, setIsSvgModalOpen] = useState(false);

  const handleChange = useCallback((newConfig: FlexiNameConfig) => {
    setConfig(newConfig);
  }, []);

  const handleApplyIcon = useCallback(
    (svgDataUrl: string, _name: string) => {
      handleChange({ ...config, customIconUrl: svgDataUrl });
    },
    [config, handleChange]
  );

  // Deixa o rótulo "Gerando…" aparecer antes do CSG bloquear a main thread.
  const waitForPaint = () =>
    new Promise<void>((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0));
      setTimeout(resolve, 250);
    });

  const handleDownloadSTL = useCallback(async () => {
    if (exporting) return;
    flushSync(() => setExporting('stl'));
    await waitForPaint();
    try {
      const model = await generateFlexiNameModel(config);
      const geometries = model.links.flatMap((link) => [
        link.block,
        ...link.relief.map((layer) => layer.geometry),
      ]);
      const buffer = exportToBinarySTL(geometries);
      downloadBlob(
        new Blob([buffer], { type: 'model/stl' }),
        `Chaveiro_Flexi_${safeName(config)}.stl`
      );
    } catch (err) {
      console.error('Erro ao exportar STL do chaveiro flexi:', err);
    } finally {
      setExporting(null);
    }
  }, [config, exporting]);

  const handleDownload3MF = useCallback(async () => {
    if (exporting) return;
    flushSync(() => setExporting('3mf'));
    await waitForPaint();
    try {
      const model = await generateFlexiNameModel(config);
      const layers = model.links.flatMap((link) => [
        { geometry: link.block, color: config.baseColor, name: link.name },
        ...link.relief.map((layer) => ({
          geometry: layer.geometry,
          color: layer.color,
          name: layer.name,
        })),
      ]);
      const filename = `Chaveiro_Flexi_${safeName(config)}.3mf`;
      const blob = await exportKeychain3MF(layers, filename, FLEXI_3MF_META.application);
      downloadBlob(blob, filename);
    } catch (err) {
      console.error('Erro ao exportar 3MF do chaveiro flexi:', err);
    } finally {
      setExporting(null);
    }
  }, [config, exporting]);

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-[var(--workbench-viewport)]">
      <div className="flex-1 min-w-0">
        <FlexiNameCanvas
          config={config}
          dimensions={dimensions}
          onDimensionsChange={setDimensions}
        />
      </div>
      <FlexiNameControls
        config={config}
        onChange={handleChange}
        dimensions={dimensions}
        onQuickDownloadSTL={handleDownloadSTL}
        onQuickDownload3MF={handleDownload3MF}
        onOpenSvgConverter={() => setIsSvgModalOpen(true)}
        exporting={exporting}
      />
      <SvgConverterModal
        isOpen={isSvgModalOpen}
        onClose={() => setIsSvgModalOpen(false)}
        onApplyIcon={handleApplyIcon}
      />
    </div>
  );
}
