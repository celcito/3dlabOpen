import React, { useMemo, useRef, useState } from 'react';
import {
  Grid3X3,
  Upload,
  Palette,
  Wand2,
  Plus,
  Trash2,
  Sliders,
  Download,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Gamepad2,
  Eye,
  Compass,
  Box,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  SlidingPuzzleConfig,
  GeneratedPuzzleData,
  PuzzleGridSize,
  PuzzleEmptyCorner,
} from '../types/puzzle';
import {
  PUZZLE_PRESETS,
  EXTRA_FILAMENT_SUGGESTIONS,
  BAMBU_AMS_PALETTES,
  getUsedAmsColors,
  reduceMappingsToMaxColors,
  resolveNumberColorHex,
  PUZZLE_WHITE_HEX,
  getPresetPuzzleData,
  autoMatchColorMappings,
  vectorizeImageToPuzzleGrid,
  renderMappedPreviewDataUrl,
} from '../utils/puzzleColorUtils';
import { MeasurementSlider } from './MeasurementSlider';
import { FontPicker } from '../components/FontPicker';
import { PrintTipsCard, PrintTipsModal } from './PrintTipsModal';

interface PuzzleControlsProps {
  config: SlidingPuzzleConfig;
  modelData: GeneratedPuzzleData | null;
  isExporting: boolean;
  isLoading: boolean;
  onUpdateConfig: (partial: Partial<SlidingPuzzleConfig>) => void;
  onExport3mf: () => void;
  onExportStl: () => void;
}

const BASE_COLOR_PRESETS = [
  { name: 'Preto Fosco', hex: '#18181B' },
  { name: 'Grafite', hex: '#27272A' },
  { name: 'Branco Marfim', hex: '#E5E7EB' },
  { name: 'Azul Marinho', hex: '#0F172A' },
  { name: 'Cinza Claro', hex: '#6B7280' },
  { name: 'Madeira / Bege', hex: '#D6B89C' },
];

export const PuzzleControls: React.FC<PuzzleControlsProps> = ({
  config,
  modelData,
  isExporting,
  isLoading,
  onUpdateConfig,
  onExport3mf,
  onExportStl,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isVectorizing, setIsVectorizing] = useState(false);
  const [showPrintTips, setShowPrintTips] = useState(false);
  const [newFilamentHex, setNewFilamentHex] = useState('#F97316');
  const [newFilamentName, setNewFilamentName] = useState('PLA Laranja');

  const [openSections, setOpenSections] = useState({
    image: true,
    colors: true,
    layout: true,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Live 2D mapped preview thumbnail
  const previewThumbUrl = useMemo(() => {
    if (typeof document === 'undefined') return '';
    return renderMappedPreviewDataUrl(
      config.colorGrid,
      config.imageColors,
      config.filamentColors,
      config.emptyCorner,
      config.gridSize
    );
  }, [
    config.colorGrid,
    config.imageColors,
    config.filamentColors,
    config.emptyCorner,
    config.gridSize,
  ]);

  // Altura máxima do número no slider: 50 mm (0 = sem números)
  const maxNumberSizeMm = 50;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setIsVectorizing(true);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Erro ao ler arquivo de imagem.'));
        reader.readAsDataURL(file);
      });

      const { colorGrid, imageColors } = await vectorizeImageToPuzzleGrid(
        dataUrl,
        config.gridResolution,
        config.colorCount,
        config.filamentColors
      );

      onUpdateConfig({
        isPresetActive: false,
        activePresetId: '',
        sourceFileName: file.name,
        sourceImageDataUrl: dataUrl,
        colorGrid,
        imageColors,
      });
    } catch (err) {
      setUploadError((err as Error).message || 'Falha ao vetorizar imagem.');
    } finally {
      setIsVectorizing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const reVectorizeUploaded = async (nextRes: number, nextColors: number) => {
    onUpdateConfig({ gridResolution: nextRes, colorCount: nextColors });
    if (!config.sourceImageDataUrl || config.isPresetActive) return;
    setIsVectorizing(true);
    try {
      const { colorGrid, imageColors } = await vectorizeImageToPuzzleGrid(
        config.sourceImageDataUrl,
        nextRes,
        nextColors,
        config.filamentColors
      );
      onUpdateConfig({ colorGrid, imageColors });
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setIsVectorizing(false);
    }
  };

  // Filament CRUD
  const handleAddFilament = (name?: string, hex?: string) => {
    const filName = (name ?? newFilamentName).trim() || `Filamento ${config.filamentColors.length + 1}`;
    const filHex = (hex ?? newFilamentHex).toUpperCase();
    const id = `fil_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const nextFilaments = [...config.filamentColors, { id, name: filName, hex: filHex }];
    onUpdateConfig({ filamentColors: nextFilaments });
  };

  const handleUpdateFilament = (id: string, partial: { name?: string; hex?: string }) => {
    const next = config.filamentColors.map(f => (f.id === id ? { ...f, ...partial } : f));
    onUpdateConfig({ filamentColors: next });
  };

  const handleRemoveFilament = (id: string) => {
    if (config.filamentColors.length <= 2) return;
    const nextFilaments = config.filamentColors.filter(f => f.id !== id);
    const nextMappings = config.imageColors.map(layer =>
      layer.mappedFilamentId === id
        ? { ...layer, mappedFilamentId: nextFilaments[0].id }
        : layer
    );
    onUpdateConfig({ filamentColors: nextFilaments, imageColors: nextMappings });
  };

  const handleAutoMatch = () => {
    const remapped = autoMatchColorMappings(config.imageColors, config.filamentColors);
    onUpdateConfig({ imageColors: remapped });
  };

  const handleManualMap = (layerId: string, filamentId: string) => {
    const nextMappings = config.imageColors.map(l =>
      l.id === layerId ? { ...l, mappedFilamentId: filamentId } : l
    );
    onUpdateConfig({ imageColors: nextMappings });
  };

  // Bambu AMS slot calculation (mapped inlay colors + baseColor + number color when enabled)
  const numbersEnabled = config.numberSizeMm > 0;
  // Reuse the white background or base color when the number color is nearly the same
  const resolvedNumberHex = useMemo(
    () => resolveNumberColorHex(config.numberColor, config.baseColor),
    [config.numberColor, config.baseColor]
  );
  const usedAmsColors = useMemo(
    () =>
      numbersEnabled
        ? // Com números, as peças imprimem só fundo branco + números (sem a imagem)
          getUsedAmsColors(
            [
              {
                id: 'white_bg',
                sourceHex: PUZZLE_WHITE_HEX,
                coveragePercent: 100,
                mappedFilamentId: '',
              },
            ],
            config.filamentColors,
            config.baseColor,
            resolvedNumberHex
          )
        : getUsedAmsColors(config.imageColors, config.filamentColors, config.baseColor, null),
    [config.imageColors, config.filamentColors, config.baseColor, numbersEnabled, resolvedNumberHex]
  );
  const amsCount = usedAmsColors.length;
  const exceedsSingleAms = amsCount > 4;
  const exceedsDualAms = amsCount > 8;

  const handleApplyAmsPalette = (paletteId: string) => {
    const palette = BAMBU_AMS_PALETTES.find(p => p.id === paletteId);
    if (!palette) return;
    const remapped = autoMatchColorMappings(config.imageColors, palette.swatches);
    onUpdateConfig({
      filamentColors: palette.swatches,
      imageColors: remapped,
      baseColor: palette.recommendedBaseHex,
    });
  };

  const handleReduceToFourColors = () => {
    // When numbers use an extra color distinct from the base and the image, leave one slot for them.
    const filMap = new Map(config.filamentColors.map(f => [f.id, f]));
    const numberUsesImageColor = config.imageColors.some(layer => {
      const fil = filMap.get(layer.mappedFilamentId);
      const hex = (fil?.hex || layer.sourceHex).trim().toUpperCase();
      return hex === resolvedNumberHex;
    });
    const numberExtra =
      numbersEnabled &&
      resolvedNumberHex !== config.baseColor.trim().toUpperCase() &&
      !numberUsesImageColor;
    const reduced = reduceMappingsToMaxColors(
      config.imageColors,
      config.filamentColors,
      config.baseColor,
      numberExtra ? 3 : 4
    );
    onUpdateConfig({ imageColors: reduced });
  };

  return (
    <>
      <aside className="order-2 w-full md:w-[400px] lg:w-[430px] flex-1 min-h-0 md:flex-none md:h-full bg-[var(--workbench-panel)] border-t md:border-t-0 md:border-l border-[var(--surface-container-high)] flex flex-col shrink-0 overflow-hidden select-none">
        <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-hide">
          <header>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/20 flex items-center justify-center">
                <Grid3X3 className="w-5 h-5 text-[#632CE5]" />
              </div>
              <h1 className="text-xl font-black uppercase tracking-tighter text-[var(--workbench-text)]">
                Puzzle Slider
              </h1>
            </div>
            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
              Quebra-cabeça deslizante multicolor — jogue e exporte.
            </p>
          </header>

          {/* Quick View Mode Strip (3D View / Front / Play) */}
          <div className="grid grid-cols-3 gap-1 bg-[var(--workbench-viewport)] p-1 rounded-xl border border-[var(--surface-container-high)]">
            {[
              { id: '3d' as const, label: '3D View', Icon: Compass },
              { id: 'front' as const, label: 'Front', Icon: Eye },
              { id: 'play' as const, label: 'Play', Icon: Gamepad2 },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateConfig({ viewMode: id })}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  config.viewMode === id
                    ? 'bg-[#632CE5] text-white shadow-sm'
                    : 'text-zinc-500 hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Section 1: Source Image & Vectorized Presets */}
          <div className="rounded-xl border border-[var(--surface-container-high)] bg-[var(--surface-container-high)]/40 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('image')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)]/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Grid3X3 className="w-4 h-4 text-[#632CE5]" />
                <span className="text-xs font-black uppercase tracking-wider text-[var(--workbench-text)]">
                  01. Imagem & Vetorização
                </span>
              </div>
              {openSections.image ? (
                <ChevronUp className="w-4 h-4 text-zinc-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-500" />
              )}
            </button>

            {openSections.image && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-[var(--surface-container-high)]">
                <div className="flex items-start gap-2.5">
                  {previewThumbUrl && (
                    <img
                      src={previewThumbUrl}
                      alt="Prévia mapeada do puzzle"
                      className="w-16 h-16 rounded-lg border border-[var(--workbench-line)] shrink-0 bg-white object-cover"
                    />
                  )}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.svg"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isVectorizing}
                      className="w-full py-2 px-2.5 rounded-lg border border-dashed border-[#632CE5]/40 bg-[#632CE5]/5 hover:bg-[#632CE5]/10 text-[#632CE5] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {isVectorizing
                          ? 'Vetorizando...'
                          : config.isPresetActive
                          ? 'Enviar Imagem (PNG/JPG/SVG)'
                          : config.sourceFileName}
                      </span>
                    </button>
                    <p className="text-[10px] text-zinc-500 leading-snug">
                      Prefira imagens com contornos claros e cores distintas (evite gradientes).
                    </p>
                  </div>
                </div>

                {uploadError && <p className="text-[11px] text-red-600">{uploadError}</p>}

                {/* Built-in crisp presets */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-zinc-500 block">
                    Modelos Prontos (Cores Nítidas)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PUZZLE_PRESETS.map(preset => {
                      const active = config.isPresetActive && config.activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            const { colorGrid, imageColors } = getPresetPuzzleData(
                              preset.id,
                              config.filamentColors
                            );
                            onUpdateConfig({
                              activePresetId: preset.id,
                              isPresetActive: true,
                              sourceFileName: `${preset.id}.png`,
                              sourceImageDataUrl: null,
                              colorGrid,
                              imageColors,
                            });
                          }}
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                              : 'bg-[var(--workbench-viewport)] border-[var(--surface-container-high)] text-[var(--on-surface-variant)] hover:border-[#632CE5]/50'
                          }`}
                        >
                          <div className="flex items-center gap-1 mb-1">
                            {preset.palette.map(hex => (
                              <span
                                key={hex}
                                className="w-2.5 h-2.5 rounded-sm border border-black/10"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <div className="text-[11px] font-bold truncate">{preset.name}</div>
                          <div className="text-[9.5px] text-zinc-500 truncate">
                            {preset.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quantization controls for uploaded images */}
                {!config.isPresetActive && config.sourceImageDataUrl && (
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--surface-container-high)]">
                    <MeasurementSlider
                      id="puzzle-colors-count"
                      label="Qtd. Cores"
                      valueMm={config.colorCount}
                      minMm={2}
                      maxMm={6}
                      stepMm={1}
                      unit="mm"
                      customDisplayValue={`${config.colorCount}`}
                      onChangeMm={val => reVectorizeUploaded(config.gridResolution, val)}
                    />
                    <MeasurementSlider
                      id="puzzle-grid-res"
                      label="Resolução"
                      valueMm={config.gridResolution}
                      minMm={12}
                      maxMm={256}
                      stepMm={4}
                      unit="mm"
                      customDisplayValue={`${config.gridResolution}px`}
                      onChangeMm={val => reVectorizeUploaded(val, config.colorCount)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Filament Colors, Color Mapping & Base Color */}
          <div className="rounded-xl border border-[var(--surface-container-high)] bg-[var(--surface-container-high)]/40 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('colors')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)]/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#632CE5]" />
                <span className="text-xs font-black uppercase tracking-wider text-[var(--workbench-text)]">
                  02. Cores, Filamentos & Mapeamento
                </span>
              </div>
              {openSections.colors ? (
                <ChevronUp className="w-4 h-4 text-zinc-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-500" />
              )}
            </button>

            {openSections.colors && (
              <div className="px-3.5 pb-3.5 pt-2 space-y-3.5 border-t border-[var(--surface-container-high)]">
                {/* 2.0 Bambu AMS Slot Usage & Color-Limit Warning */}
                <div
                  className={`rounded-lg border p-2.5 space-y-2 ${
                    exceedsDualAms
                      ? 'bg-rose-500/10 border-rose-500/40'
                      : exceedsSingleAms
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-emerald-500/10 border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      {exceedsSingleAms ? (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            exceedsDualAms ? 'text-red-600' : 'text-amber-600'
                          }`}
                        />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-[10.5px] font-bold ${
                            exceedsDualAms
                              ? 'text-red-700'
                              : exceedsSingleAms
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {exceedsDualAms
                            ? `${amsCount} cores · Excede 2× AMS (8 slots)`
                            : exceedsSingleAms
                            ? `${amsCount} cores · Excede 1× AMS (4 slots)`
                            : `Compatível com 1× AMS (${amsCount}/4 cores)`}
                        </div>
                        <p className="text-[9.5px] text-zinc-500 leading-snug">
                          {exceedsSingleAms
                            ? 'Inclui Base Color e cor dos números. Remapeie camadas parecidas ou use 2× AMS.'
                            : 'Cores mapeadas + Base Color prontas para 1 unidade AMS / AMS Lite.'}
                        </p>
                      </div>
                    </div>
                    {exceedsSingleAms && (
                      <button
                        type="button"
                        onClick={handleReduceToFourColors}
                        className="px-2 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-700 text-[9.5px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                      >
                        Reduzir p/ 4
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {usedAmsColors.map(slot => (
                      <span
                        key={slot.hex}
                        title={`${slot.name} (${slot.hex})`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--workbench-viewport)]/80 border border-[var(--surface-container-high)] text-[9px] font-mono text-[var(--on-surface-variant)]"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm border border-black/15"
                          style={{ backgroundColor: slot.hex }}
                        />
                        {slot.isBase ? 'Base' : slot.hex}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 2.0B Bambu AMS Palette Presets */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-[var(--workbench-text)] block">
                    Paletas Bambu AMS
                  </span>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
                    {BAMBU_AMS_PALETTES.map(pal => (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => handleApplyAmsPalette(pal.id)}
                        className="shrink-0 p-1.5 rounded-lg border border-[var(--surface-container-high)] bg-[var(--workbench-viewport)] hover:border-[#632CE5]/50 hover:bg-[#632CE5]/5 transition-colors text-left cursor-pointer"
                        title={`Aplicar paleta ${pal.name} (${pal.slotsLabel}) com Auto-match`}
                      >
                        <div className="flex items-center gap-0.5 mb-1">
                          {pal.swatches.slice(0, 6).map(sw => (
                            <span
                              key={sw.id}
                              className="w-2.5 h-2.5 rounded-sm border border-black/10"
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                          {pal.swatches.length > 6 && (
                            <span className="text-[8px] font-mono text-zinc-500 pl-0.5">
                              +{pal.swatches.length - 6}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-[var(--workbench-text)] whitespace-nowrap">
                          {pal.name}
                        </div>
                        <div className="text-[8.5px] text-zinc-500 font-mono">
                          {pal.slotsLabel}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2A. Color Mapping with Auto-match */}
                <div className="space-y-2 pt-2 border-t border-[var(--surface-container-high)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--workbench-text)]">
                      Color Mapping (Imagem → Filamento)
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoMatch}
                      className="px-2.5 py-1 rounded-lg bg-[#632CE5]/10 hover:bg-[#632CE5]/15 border border-[#632CE5]/40 text-[#632CE5] text-[10.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      title="Encontrar automaticamente o filamento disponível mais próximo para cada cor"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Auto-match</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {config.imageColors.map(layer => {
                      const mappedFil = config.filamentColors.find(
                        f => f.id === layer.mappedFilamentId
                      );
                      return (
                        <div
                          key={layer.id}
                          className="flex items-center gap-2 p-1.5 rounded-lg bg-[var(--workbench-viewport)] border border-[var(--surface-container-high)]"
                        >
                          {/* Source color swatch */}
                          <div className="flex items-center gap-1.5 w-20 shrink-0">
                            <span
                              className="w-5 h-5 rounded border border-black/10 shrink-0"
                              style={{ backgroundColor: layer.sourceHex }}
                              title={`Cor original: ${layer.sourceHex}`}
                            />
                            <div className="min-w-0">
                              <div className="text-[10px] font-mono text-[var(--on-surface-variant)] truncate">
                                {layer.sourceHex}
                              </div>
                              <div className="text-[9px] text-zinc-500 tabular-nums">
                                {layer.coveragePercent}%
                              </div>
                            </div>
                          </div>

                          <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />

                          {/* Mapped filament preview + manual dropdown */}
                          <span
                            className="w-5 h-5 rounded border border-black/15 shrink-0"
                            style={{ backgroundColor: mappedFil?.hex ?? '#888' }}
                          />
                          <select
                            value={layer.mappedFilamentId}
                            onChange={e => handleManualMap(layer.id, e.target.value)}
                            className="flex-1 min-w-0 bg-white border border-[var(--workbench-line)] rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--workbench-text)] focus:outline-none focus:border-[#632CE5] cursor-pointer"
                          >
                            {config.filamentColors.map(fil => (
                              <option key={fil.id} value={fil.id}>
                                {fil.name} ({fil.hex})
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2B. Available Printing Filament Colors */}
                <div className="space-y-2 pt-2 border-t border-[var(--surface-container-high)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[var(--workbench-text)]">
                      Filament Colors (Disponíveis)
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                      {config.filamentColors.length} carretéis
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-0.5 scrollbar-hide">
                    {config.filamentColors.map(fil => (
                      <div
                        key={fil.id}
                        className="flex items-center gap-2 p-1.5 rounded-lg bg-[var(--workbench-viewport)] border border-[var(--surface-container-high)]"
                      >
                        <input
                          type="color"
                          value={fil.hex}
                          onChange={e =>
                            handleUpdateFilament(fil.id, { hex: e.target.value.toUpperCase() })
                          }
                          className="w-6 h-6 rounded border border-[var(--workbench-line)] bg-transparent cursor-pointer shrink-0"
                          title={`Ajustar cor de ${fil.name}`}
                        />
                        <input
                          type="text"
                          value={fil.name}
                          onChange={e => handleUpdateFilament(fil.id, { name: e.target.value })}
                          className="flex-1 min-w-0 bg-white border border-[var(--surface-container-high)] focus:border-[#632CE5] rounded px-2 py-0.5 text-[11px] text-[var(--workbench-text)] focus:outline-none"
                        />
                        <span className="text-[10px] font-mono text-zinc-500 hidden sm:inline">
                          {fil.hex}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveFilament(fil.id)}
                          disabled={config.filamentColors.length <= 2}
                          title="Remover filamento"
                          className="p-1 rounded text-zinc-500 hover:text-red-600 hover:bg-[var(--surface-container-high)] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add new filament row */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="color"
                      value={newFilamentHex}
                      onChange={e => setNewFilamentHex(e.target.value.toUpperCase())}
                      className="w-7 h-7 rounded border border-[var(--workbench-line)] bg-transparent cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={newFilamentName}
                      onChange={e => setNewFilamentName(e.target.value)}
                      placeholder="Ex: PLA Laranja"
                      className="flex-1 min-w-0 bg-white border border-[var(--workbench-line)] rounded-lg px-2 py-1 text-[11px] text-[var(--workbench-text)] focus:outline-none focus:border-[#632CE5]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddFilament()}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[var(--surface-container-high)] border border-[var(--workbench-line)] text-[var(--workbench-text)] text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#632CE5]" />
                      Adicionar
                    </button>
                  </div>

                  {/* Quick-add popular filament swatches */}
                  <div className="flex items-center gap-1 flex-wrap pt-0.5">
                    {EXTRA_FILAMENT_SUGGESTIONS.map(s => (
                      <button
                        key={s.hex}
                        type="button"
                        onClick={() => handleAddFilament(s.name, s.hex)}
                        title={`Adicionar rápido: ${s.name}`}
                        className="w-5 h-5 rounded border border-[var(--workbench-line)] hover:border-[var(--workbench-text)] transition-transform hover:scale-110 cursor-pointer"
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* 2C. Base Color */}
                <div className="space-y-1.5 pt-2 border-t border-[var(--surface-container-high)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[var(--workbench-text)]">
                      Base Color (Moldura & Corpo)
                    </span>
                    <input
                      type="color"
                      value={config.baseColor}
                      onChange={e =>
                        onUpdateConfig({ baseColor: e.target.value.toUpperCase() })
                      }
                      className="w-6 h-5 rounded border border-[var(--workbench-line)] bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {BASE_COLOR_PRESETS.map(c => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        onClick={() => onUpdateConfig({ baseColor: c.hex })}
                        className={`h-6 rounded-md border transition-transform cursor-pointer ${
                          config.baseColor.toLowerCase() === c.hex.toLowerCase()
                            ? 'border-[#632CE5] scale-105'
                            : 'border-[var(--workbench-line)]'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Layout & Sliding Clearance */}
          <div className="rounded-xl border border-[var(--surface-container-high)] bg-[var(--surface-container-high)]/40 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('layout')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)]/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#632CE5]" />
                <span className="text-xs font-black uppercase tracking-wider text-[var(--workbench-text)]">
                  03. Grade, Dimensões, Folga & Números
                </span>
              </div>
              {openSections.layout ? (
                <ChevronUp className="w-4 h-4 text-zinc-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-500" />
              )}
            </button>

            {openSections.layout && (
              <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-[var(--surface-container-high)]">
                {/* Números em relevo nas peças (0 = desligado) */}
                <div className="p-2.5 rounded-lg border border-[var(--surface-container-high)] bg-[var(--workbench-viewport)] space-y-2">
                  <MeasurementSlider
                    id="puzzle-number-size"
                    label="Números/Letras nas Peças (0 = desligado)"
                    valueMm={config.numberSizeMm}
                    minMm={0}
                    maxMm={maxNumberSizeMm}
                    stepMm={0.5}
                    unit={config.unit}
                    customDisplayValue={config.numberSizeMm <= 0 ? 'Desligado' : undefined}
                    onChangeMm={val => onUpdateConfig({ numberSizeMm: val })}
                  />
                  {config.numberSizeMm > 0 && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        {([
                          { id: 'numbers' as const, label: 'Números (1, 2, 3...)' },
                          { id: 'letters' as const, label: 'Letras (A–Z)' },
                        ]).map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdateConfig({ tileLabelMode: opt.id })}
                            className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                              config.tileLabelMode === opt.id
                                ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                                : 'bg-[var(--workbench-viewport)] border-[var(--surface-container-high)] text-zinc-500 hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-zinc-500 font-semibold">Cor dos Números/Letras</span>
                        <input
                          type="color"
                          value={config.numberColor}
                          onChange={e => onUpdateConfig({ numberColor: e.target.value.toUpperCase() })}
                          className="w-6 h-5 rounded border border-[var(--workbench-line)] bg-transparent cursor-pointer"
                          title="Cor do filamento dos números"
                        />
                      </div>
                      <FontPicker
                        fontFamily={config.numberFontFamily}
                        customFontName={config.numberFontCustomName}
                        onChange={patch =>
                          onUpdateConfig({
                            numberFontFamily: patch.fontFamily,
                            numberFontCustomName: patch.customFontName,
                            numberFontCustomBase64: patch.customFontBase64,
                          })
                        }
                      />
                    </div>
                  )}
                </div>

                {/* Grid Size */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-zinc-500 block">
                    Layout da Grade (comece por 2×2 para teste!)
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([2, 3, 4, 5, 6] as PuzzleGridSize[]).map(size => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onUpdateConfig({ gridSize: size })}
                        className={`py-1.5 px-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          config.gridSize === size
                            ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                            : 'bg-[var(--workbench-viewport)] border-[var(--surface-container-high)] text-zinc-500 hover:text-[var(--workbench-text)]'
                        }`}
                      >
                        {size}×{size}
                        {size === 2 ? ' Teste' : ''}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Empty Corner */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-zinc-500 block">
                    Posição do Espaço Vazio
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'bottom_right' as PuzzleEmptyCorner, label: 'Inferior Direito' },
                      { id: 'bottom_left' as PuzzleEmptyCorner, label: 'Inferior Esquerdo' },
                      { id: 'top_right' as PuzzleEmptyCorner, label: 'Superior Direito' },
                      { id: 'top_left' as PuzzleEmptyCorner, label: 'Superior Esquerdo' },
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateConfig({ emptyCorner: opt.id })}
                        className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          config.emptyCorner === opt.id
                            ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                            : 'bg-[var(--workbench-viewport)] border-[var(--surface-container-high)] text-zinc-500 hover:text-[var(--workbench-text)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <MeasurementSlider
                  id="puzzle-size-mm"
                  label="Tamanho Total"
                  valueMm={config.puzzleSizeMm}
                  minMm={80}
                  maxMm={190}
                  stepMm={5}
                  unit={config.unit}
                  onChangeMm={val => onUpdateConfig({ puzzleSizeMm: val })}
                />

                <MeasurementSlider
                  id="puzzle-clearance"
                  label="Folga Deslizante (por lado)"
                  valueMm={config.clearanceMm}
                  minMm={0.1}
                  precisionMm={2}
                  maxMm={0.6}
                  stepMm={0.05}
                  unit={config.unit}
                  onChangeMm={val => onUpdateConfig({ clearanceMm: val })}
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <MeasurementSlider
                    id="puzzle-frame-border"
                    label="Moldura"
                    valueMm={config.frameBorderMm}
                    minMm={5}
                    maxMm={14}
                    stepMm={1}
                    unit={config.unit}
                    onChangeMm={val => onUpdateConfig({ frameBorderMm: val })}
                  />
                  <MeasurementSlider
                    id="puzzle-color-height"
                    label="Relevo Cor"
                    valueMm={config.colorLayerHeightMm}
                    minMm={0.4}
                    maxMm={1.2}
                    stepMm={0.2}
                    unit={config.unit}
                    onChangeMm={val => onUpdateConfig({ colorLayerHeightMm: val })}
                  />
                </div>

                {modelData && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-[10px] text-emerald-700 leading-snug">
                    <div className="font-bold text-emerald-700">
                      Encaixe em V ({modelData.railOverlapMm.toFixed(2)} mm de retenção)
                    </div>
                    <p className="text-[var(--on-surface-variant)] mt-0.5">
                      O .3MF exporta as peças <strong>dentro da base</strong> (print-in-place) travadas pelo encaixe em V para não caírem mesmo virando de cabeça para baixo. Use o botão <strong>Trilhos</strong> no 3D para inspecionar.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Inline 3D Printing Recommendations Card */}
          <PrintTipsCard
            activeMode="puzzle"
            onOpenFullTips={() => setShowPrintTips(true)}
          />
        </div>

        {/* Sticky Export Footer */}
        <div className="p-4 border-t border-[var(--surface-container-high)] bg-[var(--workbench-panel)] space-y-2 shrink-0">
          <button
            type="button"
            onClick={onExport3mf}
            disabled={!modelData || isExporting || isLoading}
            className="btn-primary !py-2.5 !rounded-lg flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Gerando .3MF...' : 'Export 3MF (Multicor · Bambu Studio)'}</span>
          </button>

          <button
            type="button"
            onClick={onExportStl}
            disabled={!modelData || isExporting || isLoading}
            className="w-full py-2 px-4 rounded-lg border border-[var(--workbench-line)] bg-white hover:border-[#632CE5]/50 hover:text-[#632CE5] disabled:opacity-50 text-[var(--on-surface-variant)] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Box className="w-3.5 h-3.5 text-[#632CE5]" />
            <span>Baixar .STL Completo</span>
          </button>
        </div>
      </aside>

      <PrintTipsModal
        isOpen={showPrintTips}
        onClose={() => setShowPrintTips(false)}
        activeMode="puzzle"
      />
    </>
  );
};
