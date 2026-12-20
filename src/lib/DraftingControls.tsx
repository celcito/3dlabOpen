import React, { useState } from 'react';
import {
  Ruler,
  Compass,
  Triangle,
  Shapes,
  Type,
  Palette,
  Sliders,
  Download,
  Plus,
  Trash2,
  Wand2,
  Copy,
  Sparkles,
} from 'lucide-react';
import {
  DraftingToolConfig,
  EdgeHolesPlacement,
  GeneratedDraftingData,
  StencilItem,
  StencilShapeType,
} from '../types/drafting';
import {
  STENCIL_SHAPE_CATALOG,
  STENCIL_PRESET_PACKS,
  autoLayoutStencils,
} from '../utils/stencilShapes';
import { MeasurementSlider } from './MeasurementSlider';
import { FontPicker } from '../components/FontPicker';
import { SymbolPicker } from '../components/SymbolPicker';
import { PrintTipsCard, PrintTipsModal } from './PrintTipsModal';
import { formatMeasurement } from '../utils/units';

interface DraftingControlsProps {
  config: DraftingToolConfig;
  modelData: GeneratedDraftingData | null;
  isExporting: boolean;
  canExport?: boolean;
  onUpdateConfig: (partial: Partial<DraftingToolConfig>) => void;
  onExport3mf: () => void;
  onExportStl: () => void;
}

const DRAFTING_PALETTES = [
  {
    id: 'blueprint',
    name: 'Azul Técnico',
    bodyColor: '#0F172A',
    marksColor: '#38BDF8',
  },
  {
    id: 'emerald_pro',
    name: 'Verde Maker',
    bodyColor: '#064E3B',
    marksColor: '#FFFFFF',
  },
  {
    id: 'amber_gold',
    name: 'Preto & Ouro',
    bodyColor: '#18181B',
    marksColor: '#F59E0B',
  },
  {
    id: 'classic_white',
    name: 'Branco & Preto',
    bodyColor: '#F8FAFC',
    marksColor: '#0F172A',
  },
  {
    id: 'coral_school',
    name: 'Coral Escolar',
    bodyColor: '#E11D48',
    marksColor: '#FFFFFF',
  },
  {
    id: 'amber_clear',
    name: 'Laranja Neon',
    bodyColor: '#EA580C',
    marksColor: '#FEF08A',
  },
];

const SEGMENT_ACTIVE = 'bg-[#632CE5] text-white shadow-sm';
const SEGMENT_IDLE = 'text-zinc-500 hover:text-[var(--workbench-text)]';
const INPUT_CLASS =
  'w-full bg-white border border-[var(--surface-container-high)] p-2 rounded text-[10px] text-[var(--workbench-text)] font-bold focus:outline-none focus:border-[#632CE5] transition-colors';

export const DraftingControls: React.FC<DraftingControlsProps> = ({
  config,
  modelData,
  isExporting,
  canExport = true,
  onUpdateConfig,
  onExport3mf,
  onExportStl,
}) => {
  const [showPrintTips, setShowPrintTips] = useState(false);
  const [selectedStencilId, setSelectedStencilId] = useState<string | null>(
    config.stencils[0]?.id ?? null
  );

  const handleSwitchTool = (toolType: DraftingToolConfig['toolType']) => {
    const nextConfig: Partial<DraftingToolConfig> = {
      toolType,
      customTextOffsetX: 0,
      customTextOffsetY: 0,
    };
    if (config.stencilEnabled && config.stencils.length > 0) {
      const simulated = { ...config, ...nextConfig };
      nextConfig.stencils = autoLayoutStencils(config.stencils, simulated);
    }
    onUpdateConfig(nextConfig);
  };

  const handleAddStencil = (shape: StencilShapeType) => {
    const newId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newItem: StencilItem = {
      id: newId,
      shape,
      size: 15,
      x: 0,
      y: 0,
      rotation: 0,
    };
    const nextList = [...config.stencils, newItem];
    const simulatedConfig: DraftingToolConfig = {
      ...config,
      stencilEnabled: true,
      protractorCenterCutout: false,
      setSquareCenterCutout: false,
    };
    const laidOut = autoLayoutStencils(nextList, simulatedConfig);
    setSelectedStencilId(newId);
    onUpdateConfig({
      stencilEnabled: true,
      protractorCenterCutout: false,
      setSquareCenterCutout: false,
      stencils: laidOut,
    });
  };

  const handleApplyPresetPack = (packId: string) => {
    const pack = STENCIL_PRESET_PACKS.find(p => p.id === packId);
    if (!pack) return;
    const rawItems: StencilItem[] = pack.shapes.map((s, idx) => ({
      id: `st_${Date.now()}_${idx}`,
      shape: s.shape,
      size: s.size || 15,
      x: 0,
      y: 0,
      rotation: 0,
    }));
    const simulatedConfig: DraftingToolConfig = {
      ...config,
      stencilEnabled: true,
      protractorCenterCutout: false,
      setSquareCenterCutout: false,
    };
    const laidOut = autoLayoutStencils(rawItems, simulatedConfig);
    setSelectedStencilId(laidOut[0]?.id ?? null);
    onUpdateConfig({
      stencilEnabled: true,
      protractorCenterCutout: false,
      setSquareCenterCutout: false,
      stencils: laidOut,
    });
  };

  const handleAutoLayout = () => {
    if (config.stencils.length === 0) return;
    const laidOut = autoLayoutStencils(config.stencils, config);
    onUpdateConfig({ stencils: laidOut });
  };

  const handleUpdateEdgeHoles = (patch: Partial<DraftingToolConfig>) => {
    const nextPatch: Partial<DraftingToolConfig> = { ...patch };
    if (config.stencilEnabled && config.stencils.length > 0) {
      nextPatch.stencils = autoLayoutStencils(config.stencils, { ...config, ...patch });
    }
    onUpdateConfig(nextPatch);
  };

  const handleUpdateStencil = (id: string, patch: Partial<StencilItem>) => {
    const updated = config.stencils.map(st => (st.id === id ? { ...st, ...patch } : st));
    onUpdateConfig({ stencils: updated });
  };

  const handleDuplicateStencil = (id: string) => {
    const target = config.stencils.find(st => st.id === id);
    if (!target) return;
    const newId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const copy: StencilItem = {
      ...target,
      id: newId,
      x: Number((target.x + 18).toFixed(1)),
    };
    setSelectedStencilId(newId);
    onUpdateConfig({ stencils: [...config.stencils, copy] });
  };

  const handleRemoveStencil = (id: string) => {
    const filtered = config.stencils.filter(st => st.id !== id);
    if (selectedStencilId === id) {
      setSelectedStencilId(filtered[0]?.id ?? null);
    }
    onUpdateConfig({ stencils: filtered });
  };

  const selectedStencil = config.stencils.find(s => s.id === selectedStencilId) || null;

  return (
    <aside className="order-2 w-full md:w-[400px] h-full bg-[var(--workbench-panel)] border-t md:border-t-0 md:border-l border-[var(--surface-container-high)] flex flex-col shrink-0 overflow-hidden select-none">
      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-8 scrollbar-hide">
        <header>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/20 flex items-center justify-center">
              <Ruler className="w-5 h-5 text-[#632CE5]" />
            </div>
            <h1 className="text-xl font-black uppercase tracking-tighter text-[var(--workbench-text)]">
              Réguas & Esquadros 3D
            </h1>
          </div>
          <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
            Réguas, transferidores e esquadros com stencils vazados.
          </p>
        </header>

        {/* 00. Instrumento */}
        <section className="space-y-4">
          <SectionTitle icon={<Ruler className="w-3.5 h-3.5 text-[#632CE5]" />}>
            00. Instrumento de Desenho
          </SectionTitle>
          <div className="grid grid-cols-3 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => handleSwitchTool('ruler')}
              className={`py-2.5 px-2 rounded-lg text-[10px] font-black uppercase flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                config.toolType === 'ruler' ? SEGMENT_ACTIVE : SEGMENT_IDLE
              }`}
            >
              <Ruler className="w-4 h-4" />
              <span>Régua</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTool('protractor')}
              className={`py-2.5 px-2 rounded-lg text-[10px] font-black uppercase flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                config.toolType === 'protractor' ? SEGMENT_ACTIVE : SEGMENT_IDLE
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>Transferidor</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTool('set_square')}
              className={`py-2.5 px-2 rounded-lg text-[10px] font-black uppercase flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                config.toolType === 'set_square' ? SEGMENT_ACTIVE : SEGMENT_IDLE
              }`}
            >
              <Triangle className="w-4 h-4" />
              <span>Esquadro</span>
            </button>
          </div>
        </section>

        {/* 01. Dimensões e Formato */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Sliders className="w-3.5 h-3.5 text-[#632CE5]" />}>
            01. Dimensões e Formato
          </SectionTitle>

          {config.toolType === 'ruler' && (
            <>
              <MeasurementSlider
                id="ruler-length"
                label="Comprimento da Escala"
                valueMm={config.rulerLength}
                minMm={50}
                maxMm={300}
                stepMm={10}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ rulerLength: val })}
              />
              <MeasurementSlider
                id="ruler-width"
                label="Largura (Altura da Régua)"
                valueMm={config.rulerWidth}
                minMm={22}
                maxMm={70}
                stepMm={2}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ rulerWidth: val })}
              />
              <div className="space-y-1.5">
                <span className="text-[9px] uppercase font-bold text-zinc-600 block">
                  Sistema de Medida
                </span>
                <div className="grid grid-cols-3 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
                  {[
                    { id: 'metric', label: 'mm / cm' },
                    { id: 'imperial', label: 'Polegadas' },
                    { id: 'both', label: 'Dupla' },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const scaleSystem = opt.id as DraftingToolConfig['scaleSystem'];
                        const patch: Partial<DraftingToolConfig> = {
                          scaleSystem,
                          customTextOffsetX: 0,
                          customTextOffsetY: 0,
                        };
                        if (config.stencilEnabled && config.stencils.length > 0) {
                          patch.stencils = autoLayoutStencils(config.stencils, { ...config, ...patch });
                        }
                        onUpdateConfig(patch);
                      }}
                      className={`py-1.5 px-1.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                        config.scaleSystem === opt.id ? SEGMENT_ACTIVE : SEGMENT_IDLE
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {config.toolType === 'protractor' && (
            <>
              <div className="space-y-1.5">
                <span className="text-[9px] uppercase font-bold text-zinc-600 block">
                  Tipo de Transferidor
                </span>
                <div className="grid grid-cols-2 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      const patch: Partial<DraftingToolConfig> = {
                        protractorSpan: '180',
                        customTextOffsetX: 0,
                        customTextOffsetY: 0,
                      };
                      if (config.stencilEnabled && config.stencils.length > 0) {
                        patch.stencils = autoLayoutStencils(config.stencils, { ...config, ...patch });
                      }
                      onUpdateConfig(patch);
                    }}
                    className={`py-1.5 px-2 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      config.protractorSpan === '180' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                    }`}
                  >
                    180° Semicírculo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const patch: Partial<DraftingToolConfig> = {
                        protractorSpan: '360',
                        customTextOffsetX: 0,
                        customTextOffsetY: 0,
                      };
                      if (config.stencilEnabled && config.stencils.length > 0) {
                        patch.stencils = autoLayoutStencils(config.stencils, { ...config, ...patch });
                      }
                      onUpdateConfig(patch);
                    }}
                    className={`py-1.5 px-2 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      config.protractorSpan === '360' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                    }`}
                  >
                    360° Círculo Completo
                  </button>
                </div>
              </div>

              <MeasurementSlider
                id="protractor-diameter"
                label="Diâmetro Externo"
                valueMm={config.protractorDiameter}
                minMm={75}
                maxMm={200}
                stepMm={5}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ protractorDiameter: val })}
              />

              <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)]">
                <span className="text-[9px] uppercase font-bold text-zinc-600">Centro Vazado (Anel)</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      protractorCenterCutout: !config.protractorCenterCutout,
                      stencilEnabled: !config.protractorCenterCutout ? false : config.stencilEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    config.protractorCenterCutout
                      ? 'bg-[#632CE5]/10 text-[#632CE5] border border-[#632CE5]/40'
                      : 'bg-[var(--surface-container-high)]/60 text-zinc-500 border border-[var(--surface-container-high)]'
                  }`}
                >
                  {config.protractorCenterCutout ? 'Vazado' : 'Sólido p/ Stencil'}
                </button>
              </div>

              {config.protractorCenterCutout && (
                <MeasurementSlider
                  id="protractor-ring-width"
                  label="Largura do Anel"
                  valueMm={config.protractorRingWidth}
                  minMm={14}
                  maxMm={45}
                  stepMm={1}
                  unit={config.unit}
                  onChangeMm={val => onUpdateConfig({ protractorRingWidth: val })}
                />
              )}

              {config.protractorSpan === '180' && (
                <label className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
                  <span>Régua em cm na base reta</span>
                  <input
                    type="checkbox"
                    checked={config.protractorHasBaseRuler}
                    onChange={e => onUpdateConfig({ protractorHasBaseRuler: e.target.checked })}
                    className="accent-[#632CE5] w-4 h-4 cursor-pointer"
                  />
                </label>
              )}
            </>
          )}

          {config.toolType === 'set_square' && (
            <>
              <div className="space-y-1.5">
                <span className="text-[9px] uppercase font-bold text-zinc-600 block">
                  Ângulos do Esquadro
                </span>
                <div className="grid grid-cols-2 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      const patch: Partial<DraftingToolConfig> = {
                        setSquareType: '45_45_90',
                        customTextOffsetX: 0,
                        customTextOffsetY: 0,
                      };
                      if (config.stencilEnabled && config.stencils.length > 0) {
                        patch.stencils = autoLayoutStencils(config.stencils, { ...config, ...patch });
                      }
                      onUpdateConfig(patch);
                    }}
                    className={`py-1.5 px-2 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      config.setSquareType === '45_45_90' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                    }`}
                  >
                    45° / 45° / 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const patch: Partial<DraftingToolConfig> = {
                        setSquareType: '30_60_90',
                        customTextOffsetX: 0,
                        customTextOffsetY: 0,
                      };
                      if (config.stencilEnabled && config.stencils.length > 0) {
                        patch.stencils = autoLayoutStencils(config.stencils, { ...config, ...patch });
                      }
                      onUpdateConfig(patch);
                    }}
                    className={`py-1.5 px-2 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      config.setSquareType === '30_60_90' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                    }`}
                  >
                    30° / 60° / 90°
                  </button>
                </div>
              </div>

              <MeasurementSlider
                id="set-square-size"
                label="Tamanho do Cateto Principal"
                valueMm={config.setSquareSize}
                minMm={75}
                maxMm={210}
                stepMm={5}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ setSquareSize: val })}
              />

              <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)]">
                <span className="text-[9px] uppercase font-bold text-zinc-600">Miolo do Esquadro</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      setSquareCenterCutout: !config.setSquareCenterCutout,
                      stencilEnabled: !config.setSquareCenterCutout ? false : config.stencilEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    config.setSquareCenterCutout
                      ? 'bg-[#632CE5]/10 text-[#632CE5] border border-[#632CE5]/40'
                      : 'bg-[var(--surface-container-high)]/60 text-zinc-500 border border-[var(--surface-container-high)]'
                  }`}
                >
                  {config.setSquareCenterCutout ? 'Vazado Clássico' : 'Sólido p/ Stencil'}
                </button>
              </div>

              {config.setSquareCenterCutout && (
                <MeasurementSlider
                  id="set-square-frame-width"
                  label="Largura da Moldura"
                  valueMm={config.setSquareFrameWidth}
                  minMm={16}
                  maxMm={45}
                  stepMm={1}
                  unit={config.unit}
                  onChangeMm={val => onUpdateConfig({ setSquareFrameWidth: val })}
                />
              )}
            </>
          )}

          {/* Common Thickness, Corner Radius, Hanging Hole, Bevel */}
          <div className="pt-2 space-y-4">
            <MeasurementSlider
              id="drafting-thickness"
              label="Espessura da Chapa"
              valueMm={config.thickness}
              minMm={1.4}
              maxMm={6.0}
              stepMm={0.2}
              unit={config.unit}
              onChangeMm={val => onUpdateConfig({ thickness: val })}
            />
            <MeasurementSlider
              id="drafting-corner-radius"
              label="Arredondamento dos Cantos"
              valueMm={config.cornerRadius}
              minMm={0}
              maxMm={8.0}
              stepMm={0.5}
              unit={config.unit}
              onChangeMm={val => onUpdateConfig({ cornerRadius: val })}
            />

            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.hangingHole}
                  onChange={e => onUpdateConfig({ hangingHole: e.target.checked })}
                  className="accent-[#632CE5] w-3.5 h-3.5"
                />
                <span>Furo Pendurar</span>
              </label>
              <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.bevelEdge}
                  onChange={e => onUpdateConfig({ bevelEdge: e.target.checked })}
                  className="accent-[#632CE5] w-3.5 h-3.5"
                />
                <span>Chanfro Borda</span>
              </label>
            </div>
          </div>

          {/* Edge Sewing / Binding Holes (Rulers & Set Squares) */}
          {(config.toolType === 'ruler' || config.toolType === 'set_square') && (
            <div className="pt-4 border-t border-[var(--surface-container-high)] space-y-4">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black flex items-center gap-2">
                    Furos de Costura / Encadernação
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateEdgeHoles({ edgeHolesEnabled: !config.edgeHolesEnabled })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                      config.edgeHolesEnabled
                        ? 'bg-[#632CE5] text-white'
                        : 'bg-[var(--surface-container-high)]/60 text-zinc-500 hover:text-[var(--workbench-text)]'
                    }`}
                  >
                    {config.edgeHolesEnabled ? 'Ativo' : 'Desativado'}
                  </button>
                </div>
                <span className="text-[10px] text-[var(--on-surface-variant)] block mt-1">
                  Fileira de furos nas bordas para costura, Wire-O ou fichário.
                </span>
              </div>

              {config.edgeHolesEnabled && (
                <div className="p-3 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-4">
                  {/* Quick Presets */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateEdgeHoles({
                          edgeHolesDiameter: 2.2,
                          edgeHolesSpacing: 8.0,
                          edgeHolesMargin: 4.0,
                        })
                      }
                      className={`py-1.5 px-2 rounded-md border text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        config.edgeHolesDiameter <= 3.0
                          ? 'border-[#632CE5] bg-[#632CE5]/10 text-[#632CE5]'
                          : 'border-[var(--surface-container-high)] bg-white text-zinc-500 hover:text-[var(--workbench-text)]'
                      }`}
                    >
                      Costura (Ø 2.2 mm)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateEdgeHoles({
                          edgeHolesDiameter: 4.5,
                          edgeHolesSpacing: 12.7,
                          edgeHolesMargin: 5.5,
                        })
                      }
                      className={`py-1.5 px-2 rounded-md border text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        config.edgeHolesDiameter > 3.0
                          ? 'border-[#632CE5] bg-[#632CE5]/10 text-[#632CE5]'
                          : 'border-[var(--surface-container-high)] bg-white text-zinc-500 hover:text-[var(--workbench-text)]'
                      }`}
                    >
                      Encadernação (Ø 4.5 mm)
                    </button>
                  </div>

                  {/* Edge Placement Selector */}
                  <div className="space-y-1.5">
                    <span className="text-[9px] uppercase font-bold text-zinc-600 block">
                      Posição nas Bordas
                    </span>
                    <div className="grid grid-cols-3 gap-1 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
                      {(config.toolType === 'ruler'
                        ? [
                            { id: 'edge_a', label: 'Inferior' },
                            { id: 'edge_b', label: 'Lateral Esq.' },
                            { id: 'both', label: 'Ambas' },
                          ]
                        : [
                            { id: 'edge_a', label: 'Cateto Vert.' },
                            { id: 'edge_b', label: 'Hipotenusa' },
                            { id: 'both', label: 'Ambas' },
                          ]
                      ).map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            handleUpdateEdgeHoles({
                              edgeHolesPlacement: opt.id as EdgeHolesPlacement,
                            })
                          }
                          className={`py-1 px-1.5 rounded text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            config.edgeHolesPlacement === opt.id ? SEGMENT_ACTIVE : SEGMENT_IDLE
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <MeasurementSlider
                    id="edge-holes-diameter"
                    label="Diâmetro dos Furos"
                    valueMm={config.edgeHolesDiameter}
                    minMm={1.4}
                    maxMm={6.0}
                    stepMm={0.2}
                    unit={config.unit}
                    onChangeMm={val => handleUpdateEdgeHoles({ edgeHolesDiameter: val })}
                  />
                  <MeasurementSlider
                    id="edge-holes-spacing"
                    label="Espaçamento entre Furos"
                    valueMm={config.edgeHolesSpacing}
                    minMm={5.0}
                    maxMm={30.0}
                    stepMm={0.5}
                    unit={config.unit}
                    onChangeMm={val => handleUpdateEdgeHoles({ edgeHolesSpacing: val })}
                  />
                  <MeasurementSlider
                    id="edge-holes-margin"
                    label="Distância da Borda"
                    valueMm={config.edgeHolesMargin}
                    minMm={3.0}
                    maxMm={10.0}
                    stepMm={0.5}
                    unit={config.unit}
                    onChangeMm={val => handleUpdateEdgeHoles({ edgeHolesMargin: val })}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* 02. Formas de Stencil (Vazadas) */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <div className="flex items-center justify-between gap-2">
            <SectionTitle icon={<Shapes className="w-3.5 h-3.5 text-[#632CE5]" />}>
              02. Formas de Stencil
            </SectionTitle>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {config.stencilEnabled ? `${config.stencils.length} ativas` : 'Desligado'}
            </span>
          </div>

          {/* Master Toggle */}
          <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)]">
            <span className="text-[9px] uppercase font-bold text-zinc-600">
              Ativar Recortes Stencil
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  stencilEnabled: !config.stencilEnabled,
                  protractorCenterCutout: !config.stencilEnabled ? false : config.protractorCenterCutout,
                  setSquareCenterCutout: !config.stencilEnabled ? false : config.setSquareCenterCutout,
                })
              }
              className={`px-3 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                config.stencilEnabled
                  ? 'bg-[#632CE5] text-white'
                  : 'bg-[var(--surface-container-high)]/60 text-zinc-500'
              }`}
            >
              {config.stencilEnabled ? 'Ativo' : 'Desativado'}
            </button>
          </div>

          {/* Preset Packs */}
          <div className="space-y-1.5">
            <span className="text-[9px] uppercase font-bold text-zinc-600 block">
              Kits Prontos de Stencil
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {STENCIL_PRESET_PACKS.map(pack => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => handleApplyPresetPack(pack.id)}
                  title={pack.description}
                  className="p-2 rounded-lg bg-white hover:bg-[#632CE5]/5 border border-[var(--surface-container-high)] hover:border-[#632CE5]/40 text-left transition-colors cursor-pointer"
                >
                  <span className="text-[10px] font-bold text-[var(--workbench-text)] block truncate">
                    {pack.name}
                  </span>
                  <span className="text-[9px] text-zinc-500 block">
                    {pack.shapes.length} formas
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Add Shape Grid */}
          <div className="space-y-1.5">
            <span className="text-[9px] uppercase font-bold text-zinc-600 block">
              Adicionar Forma (+ clique para inserir)
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {STENCIL_SHAPE_CATALOG.map(meta => (
                <button
                  key={meta.type}
                  type="button"
                  onClick={() => handleAddStencil(meta.type)}
                  title={`Adicionar ${meta.label}`}
                  className="p-1.5 rounded-lg bg-white hover:bg-[#632CE5]/5 border border-[var(--surface-container-high)] hover:border-[#632CE5]/50 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer group"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 fill-none stroke-zinc-500 group-hover:stroke-[#632CE5] transition-colors"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={meta.svgPath} />
                  </svg>
                  <span className="text-[9px] text-zinc-500 group-hover:text-[var(--workbench-text)] truncate w-full text-center">
                    {meta.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Placed Stencils List & Actions */}
          {config.stencils.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] uppercase font-bold text-zinc-600">
                  Formas Inseridas ({config.stencils.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAutoLayout}
                    className="px-2 py-1 rounded border border-[#632CE5]/40 bg-[#632CE5]/10 hover:bg-[#632CE5]/20 text-[#632CE5] text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Distribuir todas as formas automaticamente sem sobreposição"
                  >
                    <Wand2 className="w-3 h-3" />
                    Auto-Distribuir
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStencilId(null);
                      onUpdateConfig({ stencils: [] });
                    }}
                    className="px-2 py-1 rounded border border-[var(--surface-container-high)] bg-white hover:bg-red-50 text-zinc-500 hover:text-red-600 text-[10px] font-bold transition-colors cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              {/* Selectable Stencil Strip */}
              <div className="flex flex-wrap gap-1.5">
                {config.stencils.map((item, idx) => {
                  const meta = STENCIL_SHAPE_CATALOG.find(m => m.type === item.shape);
                  const isSel = selectedStencil?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedStencilId(item.id)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-[#632CE5] text-white border-[#632CE5]'
                          : 'bg-white text-[var(--workbench-text)] border-[var(--surface-container-high)] hover:border-[#632CE5]/40'
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className={`w-3 h-3 fill-none ${isSel ? 'stroke-white' : 'stroke-[#632CE5]'}`}
                        strokeWidth={2.2}
                      >
                        <path d={meta?.svgPath || ''} />
                      </svg>
                      <span>
                        {idx + 1}. {meta?.label || item.shape}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected Stencil Fine Controls */}
              {selectedStencil && (
                <div className="p-3 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-black text-[#632CE5]">
                      Ajustar{' '}
                      {STENCIL_SHAPE_CATALOG.find(m => m.type === selectedStencil.shape)?.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDuplicateStencil(selectedStencil.id)}
                        className="p-1 rounded hover:bg-[var(--surface-container-high)] text-zinc-500 hover:text-[var(--workbench-text)] cursor-pointer"
                        title="Duplicar forma"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveStencil(selectedStencil.id)}
                        className="p-1 rounded hover:bg-red-50 text-zinc-500 hover:text-red-600 cursor-pointer"
                        title="Remover forma"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <MeasurementSlider
                    id="stencil-size"
                    label="Tamanho do Recorte"
                    valueMm={selectedStencil.size}
                    minMm={6}
                    maxMm={45}
                    stepMm={1}
                    unit={config.unit}
                    onChangeMm={val => handleUpdateStencil(selectedStencil.id, { size: val })}
                  />
                  <MeasurementSlider
                    id="stencil-pos-x"
                    label="Posição Horizontal (X)"
                    valueMm={selectedStencil.x}
                    minMm={-135}
                    maxMm={135}
                    stepMm={1}
                    unit={config.unit}
                    onChangeMm={val => handleUpdateStencil(selectedStencil.id, { x: val })}
                  />
                  <MeasurementSlider
                    id="stencil-pos-y"
                    label="Posição Vertical (Y)"
                    valueMm={selectedStencil.y}
                    minMm={-80}
                    maxMm={80}
                    stepMm={1}
                    unit={config.unit}
                    onChangeMm={val => handleUpdateStencil(selectedStencil.id, { y: val })}
                  />

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[9px] uppercase font-bold">
                      <span className="text-zinc-600">Rotação</span>
                      <span className="font-mono tabular-nums text-[#632CE5]">
                        {selectedStencil.rotation}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={selectedStencil.rotation}
                      onChange={e =>
                        handleUpdateStencil(selectedStencil.id, {
                          rotation: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 03. Graduações e Números */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Plus className="w-3.5 h-3.5 text-[#632CE5]" />}>
            03. Graduações e Números
          </SectionTitle>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <input
                type="checkbox"
                checked={config.marksEnabled}
                onChange={e => onUpdateConfig({ marksEnabled: e.target.checked })}
                className="accent-[#632CE5] w-3.5 h-3.5"
              />
              <span>Exibir Traços</span>
            </label>
            <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <input
                type="checkbox"
                checked={config.showNumbers}
                onChange={e => onUpdateConfig({ showNumbers: e.target.checked })}
                className="accent-[#632CE5] w-3.5 h-3.5"
              />
              <span>Exibir Números</span>
            </label>
          </div>

          {config.marksEnabled && (
            <>
              <div className="space-y-1.5">
                <span className="text-[9px] uppercase font-bold text-zinc-600 block">
                  Tipo de Gravação
                </span>
                <div className="grid grid-cols-2 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ marksStyle: 'raised' })}
                    className={`py-1.5 px-2 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      config.marksStyle === 'raised' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                    }`}
                  >
                    Relevo Alto (Bicolor)
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ marksStyle: 'engraved' })}
                    className={`py-1.5 px-2 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      config.marksStyle === 'engraved' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                    }`}
                  >
                    Baixo-Relevo (Sulco)
                  </button>
                </div>
              </div>

              <MeasurementSlider
                id="drafting-marks-depth"
                label="Altura / Profundidade da Escala"
                valueMm={config.marksDepth}
                minMm={0.3}
                maxMm={1.4}
                stepMm={0.1}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ marksDepth: val })}
              />
            </>
          )}
        </section>

        {/* 04. Nome ou Marca Personalizada */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Type className="w-3.5 h-3.5 text-[#632CE5]" />}>
            04. Nome ou Marca Personalizada
          </SectionTitle>

          <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)]">
            <span className="text-[9px] uppercase font-bold text-zinc-600">Gravar Nome na Peça</span>
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ customTextEnabled: !config.customTextEnabled })
              }
              className={`px-3 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                config.customTextEnabled
                  ? 'bg-[#632CE5] text-white'
                  : 'bg-[var(--surface-container-high)]/60 text-zinc-500'
              }`}
            >
              {config.customTextEnabled ? 'Ativo' : 'Desativado'}
            </button>
          </div>

          {config.customTextEnabled && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="drafting-custom-text" className="text-[9px] uppercase font-bold text-zinc-600">
                    Nome / Texto
                  </label>
                  <span className="text-[10px] font-mono text-[#632CE5]">{config.customText}</span>
                </div>
                <input
                  id="drafting-custom-text"
                  type="text"
                  value={config.customText}
                  maxLength={28}
                  onChange={e => onUpdateConfig({ customText: e.target.value })}
                  placeholder="Ex: ATELIÊ CRIATIVO"
                  className={INPUT_CLASS}
                />
              </div>

              <FontPicker
                fontFamily={config.customTextFont}
                customFontName={config.customFontName}
                onChange={patch =>
                  onUpdateConfig({
                    customTextFont: patch.fontFamily,
                    customFontName: patch.customFontName,
                    customFontBase64: patch.customFontBase64,
                  })
                }
              />

              <div className="space-y-1.5">
                <label htmlFor="drafting-text-style" className="text-[9px] uppercase font-bold text-zinc-600 block">
                  Tipo de Relevo
                </label>
                <select
                  id="drafting-text-style"
                  value={config.customTextStyle}
                  onChange={e =>
                    onUpdateConfig({
                      customTextStyle: e.target.value as DraftingToolConfig['customTextStyle'],
                    })
                  }
                  className={INPUT_CLASS}
                >
                  <option value="raised">Relevo Alto</option>
                  <option value="cutout">Baixo-Relevo</option>
                </select>
              </div>

              <MeasurementSlider
                id="drafting-text-size"
                label="Tamanho da Fonte"
                valueMm={config.customTextSize}
                minMm={3.5}
                maxMm={14}
                stepMm={0.5}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ customTextSize: val })}
              />
              <MeasurementSlider
                id="drafting-text-offset-x"
                label="Ajuste Fino X"
                valueMm={config.customTextOffsetX}
                minMm={-60}
                maxMm={60}
                stepMm={1}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ customTextOffsetX: val })}
              />
              <MeasurementSlider
                id="drafting-text-offset-y"
                label="Ajuste Fino Y"
                valueMm={config.customTextOffsetY}
                minMm={-40}
                maxMm={40}
                stepMm={1}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ customTextOffsetY: val })}
              />
              {(config.customTextOffsetX !== 0 || config.customTextOffsetY !== 0) && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ customTextOffsetX: 0, customTextOffsetY: 0 })
                  }
                  className="w-full py-2 rounded-lg border border-[var(--workbench-line)] text-[9px] font-black uppercase tracking-wide text-[var(--on-surface-variant)] hover:border-[#632CE5]/50 hover:text-[#632CE5] transition-colors cursor-pointer"
                >
                  Recentralizar Texto no Padrão
                </button>
              )}
            </>
          )}
        </section>

        {/* 05. Ícone em Relevo (Régua) */}
        {config.toolType === 'ruler' && (
          <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
            <SectionTitle icon={<Sparkles className="w-3.5 h-3.5 text-[#632CE5]" />}>
              05. Ícone em Relevo
            </SectionTitle>

            <p className="text-[10px] text-[var(--on-surface-variant)] leading-relaxed">
              Ícone em relevo no começo e/ou no fim da régua.
            </p>

            <SymbolPicker
              symbolId={config.symbolId}
              symbolPosition={config.symbolPosition}
              onChange={patch => onUpdateConfig(patch)}
            />

            {config.symbolId !== 'none' && (
              <MeasurementSlider
                id="drafting-symbol-size"
                label="Tamanho do Ícone"
                valueMm={config.symbolSize}
                minMm={5}
                maxMm={30}
                stepMm={1}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ symbolSize: val })}
              />
            )}
          </section>
        )}

        {/* 06. Cores de Filamento (3MF) */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Palette className="w-3.5 h-3.5 text-[#632CE5]" />}>
            06. Cores de Filamento (3MF)
          </SectionTitle>

          <div className="grid grid-cols-2 gap-1.5">
            {DRAFTING_PALETTES.map(pal => {
              const isSelected =
                config.bodyColor.toLowerCase() === pal.bodyColor.toLowerCase() &&
                config.marksColor.toLowerCase() === pal.marksColor.toLowerCase();
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      bodyColor: pal.bodyColor,
                      marksColor: pal.marksColor,
                      textColor: pal.marksColor,
                      syncTextColorWithMarks: true,
                    })
                  }
                  className={`p-2 rounded-lg border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#632CE5] bg-[#632CE5]/10'
                      : 'border-[var(--workbench-line)] bg-white hover:border-[#632CE5]/40'
                  }`}
                >
                  <span className="text-[9px] font-black uppercase text-[var(--on-surface-variant)] truncate">
                    {pal.name}
                  </span>
                  <div className="flex items-center -space-x-1.5 shrink-0">
                    <span
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: pal.bodyColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: pal.marksColor }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <span>Cor Base</span>
              <input
                type="color"
                value={config.bodyColor}
                onChange={e => onUpdateConfig({ bodyColor: e.target.value })}
                className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <span>Cor do Texto Igual à Escala</span>
              <input
                type="checkbox"
                checked={config.syncTextColorWithMarks}
                onChange={e =>
                  onUpdateConfig({
                    syncTextColorWithMarks: e.target.checked,
                    ...(e.target.checked ? {} : { textColor: config.marksColor }),
                  })
                }
                className="accent-[#632CE5] w-3.5 h-3.5 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <span>Cor Escala</span>
              <input
                type="color"
                value={config.marksColor}
                onChange={e => onUpdateConfig({ marksColor: e.target.value })}
                className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
              />
            </label>

            {!config.syncTextColorWithMarks && (
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
                <span>Cor do Texto</span>
                <input
                  type="color"
                  value={config.textColor}
                  onChange={e => onUpdateConfig({ textColor: e.target.value })}
                  className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
                />
              </label>
            )}
          </div>
        </section>

        {/* 3D Printing Tips Card */}
        <PrintTipsCard activeMode="drafting" onOpenFullTips={() => setShowPrintTips(true)} />
      </div>

      {/* Print Tips Modal */}
      <PrintTipsModal
        isOpen={showPrintTips}
        onClose={() => setShowPrintTips(false)}
        activeMode="drafting"
      />

      {/* Sticky Footer Export Actions */}
      <div className="p-4 border-t border-[var(--surface-container-high)] bg-[var(--workbench-panel)] space-y-3 shrink-0">
        {modelData && (
          <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] flex items-center justify-between gap-2 text-[10px]">
            <span className="text-zinc-600 font-bold uppercase tracking-wider">Dimensões 3D</span>
            <span className="font-mono tabular-nums text-[#632CE5] font-bold whitespace-nowrap">
              X {formatMeasurement(modelData.dimensions.x, config.unit)} · Y{' '}
              {formatMeasurement(modelData.dimensions.y, config.unit)} · Z{' '}
              {formatMeasurement(modelData.dimensions.z, config.unit)}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isExporting || !modelData || !canExport}
            onClick={onExport3mf}
            className="btn-primary !py-2.5 !rounded-lg flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span className="normal-case tracking-normal text-[11px] font-black">Baixar 3MF</span>
          </button>
          <button
            type="button"
            disabled={isExporting || !modelData || !canExport}
            onClick={onExportStl}
            className="py-2.5 px-3 rounded-lg border border-[var(--workbench-line)] bg-white hover:border-[#632CE5]/50 hover:text-[#632CE5] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--on-surface-variant)] font-black text-[11px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Baixar STL</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black flex items-center gap-2">
      {icon}
      {children}
    </h3>
  );
}
