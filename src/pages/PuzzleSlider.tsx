import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { PuzzleViewport3D } from '../lib/PuzzleViewport3D';
import { PuzzleControls } from '../lib/PuzzleControls';
import { MaterialEstimatorFooter } from '../components/MaterialEstimatorFooter';
import type { SlidingPuzzleConfig, GeneratedPuzzleData } from '../types/puzzle';
import { buildPuzzleGeometries } from '../utils/puzzleGeometryBuilder';
import { loadDraftingFont, type DraftingTextFont } from '../utils/fontLoader';
import {
  PUZZLE_PRESETS,
  DEFAULT_FILAMENT_PALETTE,
  getPresetPuzzleData,
} from '../utils/puzzleColorUtils';
import { generatePuzzle3mfBlob } from '../utils/exportPuzzle3mf';
import { exportBinaryStl, downloadBlob } from '../utils/exportStl';

const INITIAL_PUZZLE_PRESET = getPresetPuzzleData(
  PUZZLE_PRESETS[0].id,
  DEFAULT_FILAMENT_PALETTE
);

const DEFAULT_PUZZLE_CONFIG: SlidingPuzzleConfig = {
  unit: 'mm',
  activePresetId: PUZZLE_PRESETS[0].id,
  isPresetActive: true,
  sourceFileName: `${PUZZLE_PRESETS[0].id}.png`,
  sourceImageDataUrl: null,
  colorCount: 4,
  gridResolution: 256,
  imageColors: INITIAL_PUZZLE_PRESET.imageColors,
  colorGrid: INITIAL_PUZZLE_PRESET.colorGrid,
  filamentColors: DEFAULT_FILAMENT_PALETTE,
  baseColor: '#18181B',
  gridSize: 3,
  puzzleSizeMm: 120,
  frameBorderMm: 8,
  tileThicknessMm: 5.0,
  baseThicknessMm: 2.2,
  colorLayerHeightMm: 0.6,
  clearanceMm: 0.35,
  numberSizeMm: 0,
  tileLabelMode: 'numbers',
  numberColor: '#000000',
  numberFontFamily: 'Poppins',
  emptyCorner: 'bottom_right',
  printLayout: 'assembled',
  viewMode: '3d',
};

export default function PuzzleSlider() {
  const [config, setConfig] = useState<SlidingPuzzleConfig>(DEFAULT_PUZZLE_CONFIG);
  const [modelData, setModelData] = useState<GeneratedPuzzleData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const [numberFont, setNumberFont] = useState<DraftingTextFont | null>(null);

  // Fonte usada para os números em relevo das peças
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let font: DraftingTextFont | null = null;
      try {
        let buffer: ArrayBuffer | null = null;
        if (config.numberFontCustomBase64) {
          const binary = atob(config.numberFontCustomBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          buffer = bytes.buffer;
        }
        font = await loadDraftingFont(
          config.numberFontFamily,
          buffer,
          config.numberFontCustomName
        );
      } catch (err) {
        console.warn('Falha ao carregar fonte dos números:', err);
      }
      if (!font) font = await loadDraftingFont('Poppins');
      if (!cancelled) setNumberFont(font);
    })();
    return () => {
      cancelled = true;
    };
  }, [config.numberFontFamily, config.numberFontCustomName, config.numberFontCustomBase64]);

  const handleUpdateConfig = useCallback((partial: Partial<SlidingPuzzleConfig>) => {
    setConfig(prev => ({ ...prev, ...partial }));
  }, []);

  useEffect(() => {
    let isMounted = true;
    const generation = ++generationRef.current;
    setIsLoading(true);

    const timer = setTimeout(() => {
      try {
        if (!isMounted || generation !== generationRef.current) return;
        const generated = buildPuzzleGeometries(config, numberFont);
        if (!isMounted || generation !== generationRef.current) {
          generated.frameGeometry.dispose();
          generated.shellGeometry.dispose();
          generated.mergedTilesBaseGeometry.dispose();
          generated.combinedGeometry.dispose();
          generated.colorMeshParts.forEach(p => p.geometry.dispose());
          generated.tiles.forEach(t => {
            t.baseGeometry.dispose();
            t.colorParts.forEach(cp => cp.geometry.dispose());
          });
          return;
        }
        setModelData(prev => {
          if (prev) {
            prev.frameGeometry.dispose();
            prev.shellGeometry.dispose();
            prev.mergedTilesBaseGeometry.dispose();
            prev.combinedGeometry.dispose();
            prev.colorMeshParts.forEach(p => p.geometry.dispose());
            prev.tiles.forEach(t => {
              t.baseGeometry.dispose();
              t.colorParts.forEach(cp => cp.geometry.dispose());
            });
          }
          return generated;
        });
      } catch (err) {
        console.error('Erro ao gerar puzzle 3D:', err);
      } finally {
        if (isMounted && generation === generationRef.current) setIsLoading(false);
      }
    }, 80);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [config, numberFont]);

  const handleExport3mf = useCallback(async () => {
    if (!modelData || isExporting || isLoading) return;
    setExportError(null);
    setIsExporting(true);
    try {
      const blob = await generatePuzzle3mfBlob(config, modelData);
      const slug = (config.activePresetId || 'custom').replace(/[^a-z0-9_-]/gi, '_');
      downloadBlob(blob, `Sliding_Puzzle_${config.gridSize}x${config.gridSize}_${slug}.3mf`);
      confetti({ particleCount: 100, spread: 85, origin: { y: 0.8 } });
    } catch (err) {
      setExportError('Erro ao gerar arquivo 3MF: ' + (err as Error).message);
    } finally {
      setIsExporting(false);
    }
  }, [config, modelData, isExporting, isLoading]);

  const handleExportStl = useCallback(() => {
    if (!modelData || isExporting || isLoading) return;
    setExportError(null);
    try {
      const blob = exportBinaryStl(modelData.combinedGeometry);
      const slug = (config.activePresetId || 'custom').replace(/[^a-z0-9_-]/gi, '_');
      downloadBlob(blob, `Sliding_Puzzle_${config.gridSize}x${config.gridSize}_${slug}.stl`);
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.8 } });
    } catch (err) {
      setExportError('Erro ao exportar STL: ' + (err as Error).message);
    }
  }, [config, modelData, isExporting, isLoading]);

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-[var(--workbench-page)]">
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 min-h-0 relative order-1 md:h-full">
          <PuzzleViewport3D
            config={config}
            modelData={modelData}
            isLoading={isLoading}
            isExporting={isExporting}
            onUpdateConfig={handleUpdateConfig}
          />
        </main>
        <PuzzleControls
          config={config}
          modelData={modelData}
          isExporting={isExporting}
          isLoading={isLoading}
          onUpdateConfig={handleUpdateConfig}
          onExport3mf={handleExport3mf}
          onExportStl={handleExportStl}
        />
      </div>
      <MaterialEstimatorFooter puzzleData={modelData} />
      {exportError && (
        <div className="px-4 py-2 bg-red-50 border-t border-red-200 text-[11px] text-red-700 font-bold">
          {exportError}
        </div>
      )}
    </div>
  );
}
