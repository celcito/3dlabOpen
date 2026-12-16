import React, { useState } from 'react';
import {
  Ruler,
  Compass,
  Triangle,
  Shapes,
  Type,
  Palette,
  Sliders,
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Trash2,
  Wand2,
  Copy,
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
import { BUILTIN_FONTS } from '../utils/fontLoader';
import { MeasurementSlider } from './MeasurementSlider';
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

  const [openSections, setOpenSections] = useState({
    tool: true,
    stencils: true,
    marks: true,
    text: false,
    colors: false,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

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
    <aside className="w-full md:w-[370px] lg:w-[400px] border-r border-neutral-800 bg-neutral-950 flex flex-col h-full shrink-0 overflow-hidden select-none">
      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Tool Selector (Régua / Transferidor / Esquadro) */}
        <div className="space-y-2">
          <span className="text-[11px] font-bold text-neutral-400 block">
            Instrumento de Desenho
          </span>
          <div className="grid grid-cols-3 gap-1.5 bg-neutral-900 p-1 rounded-xl border border-neutral-800">
            <button
              type="button"
              onClick={() => handleSwitchTool('ruler')}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                config.toolType === 'ruler'
                  ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/60'
              }`}
            >
              <Ruler className="w-4 h-4" />
              <span>Régua</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTool('protractor')}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                config.toolType === 'protractor'
                  ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/60'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>Transferidor</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTool('set_square')}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                config.toolType === 'set_square'
                  ? 'bg-emerald-500 text-neutral-950 shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/60'
              }`}
            >
              <Triangle className="w-4 h-4" />
              <span>Esquadro</span>
            </button>
          </div>
        </div>

        {/* 1. Dimensions & Geometry */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('tool')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-neutral-900/80 transition-colors cursor-pointer"
          >
            <span className="text-xs font-bold text-neutral-200 flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-emerald-400" />
              01. Dimensões e Formato
            </span>
            {openSections.tool ? (
              <ChevronUp className="w-4 h-4 text-neutral-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-neutral-400" />
            )}
          </button>

          {openSections.tool && (
            <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-neutral-800/60">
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
                    onChangeMm={val => onUpdateConfig({ rulerWidth: val })}
                  />
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-neutral-300 block">
                      Sistema de Medida
                    </span>
                    <div className="grid grid-cols-3 gap-1.5 bg-neutral-950 p-1 rounded-lg border border-neutral-800">
                      {[
                        { id: 'metric', label: 'mm / cm' },
                        { id: 'imperial', label: 'Polegadas' },
                        { id: 'both', label: 'Dupla (cm+pol)' },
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
                            config.scaleSystem === opt.id
                              ? 'bg-emerald-500 text-neutral-950'
                              : 'text-neutral-400 hover:text-neutral-200'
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
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-neutral-300 block">
                      Tipo de Transferidor
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 bg-neutral-950 p-1 rounded-lg border border-neutral-800">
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
                        className={`py-1.5 px-2 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          config.protractorSpan === '180'
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'text-neutral-400 hover:text-neutral-200'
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
                        className={`py-1.5 px-2 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          config.protractorSpan === '360'
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'text-neutral-400 hover:text-neutral-200'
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
                    onChangeMm={val => onUpdateConfig({ protractorDiameter: val })}
                  />

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-neutral-300">Centro Vazado (Anel)</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          protractorCenterCutout: !config.protractorCenterCutout,
                          stencilEnabled: !config.protractorCenterCutout ? false : config.stencilEnabled,
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        config.protractorCenterCutout
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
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
                      accentColor="accent-emerald-500"
                      textColor="text-emerald-400"
                      onChangeMm={val => onUpdateConfig({ protractorRingWidth: val })}
                    />
                  )}

                  {config.protractorSpan === '180' && (
                    <label className="flex items-center justify-between text-[11px] text-neutral-300 cursor-pointer pt-1">
                      <span>Régua em cm na base reta</span>
                      <input
                        type="checkbox"
                        checked={config.protractorHasBaseRuler}
                        onChange={e => onUpdateConfig({ protractorHasBaseRuler: e.target.checked })}
                        className="accent-emerald-500 w-4 h-4 cursor-pointer"
                      />
                    </label>
                  )}
                </>
              )}

              {config.toolType === 'set_square' && (
                <>
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-neutral-300 block">
                      Ângulos do Esquadro
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 bg-neutral-950 p-1 rounded-lg border border-neutral-800">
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
                        className={`py-1.5 px-2 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          config.setSquareType === '45_45_90'
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'text-neutral-400 hover:text-neutral-200'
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
                        className={`py-1.5 px-2 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          config.setSquareType === '30_60_90'
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'text-neutral-400 hover:text-neutral-200'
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
                    onChangeMm={val => onUpdateConfig({ setSquareSize: val })}
                  />

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-neutral-300">Miolo do Esquadro</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          setSquareCenterCutout: !config.setSquareCenterCutout,
                          stencilEnabled: !config.setSquareCenterCutout ? false : config.stencilEnabled,
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        config.setSquareCenterCutout
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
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
                      accentColor="accent-emerald-500"
                      textColor="text-emerald-400"
                      onChangeMm={val => onUpdateConfig({ setSquareFrameWidth: val })}
                    />
                  )}
                </>
              )}

              {/* Common Thickness, Corner Radius, Hanging Hole, Bevel */}
              <div className="pt-2 border-t border-neutral-800/70 space-y-2.5">
                <MeasurementSlider
                  id="drafting-thickness"
                  label="Espessura da Chapa"
                  valueMm={config.thickness}
                  minMm={1.4}
                  maxMm={6.0}
                  stepMm={0.2}
                  unit={config.unit}
                  accentColor="accent-emerald-500"
                  textColor="text-emerald-400"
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
                  accentColor="accent-emerald-500"
                  textColor="text-emerald-400"
                  onChangeMm={val => onUpdateConfig({ cornerRadius: val })}
                />

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-[11px] text-neutral-300 bg-neutral-950 px-2.5 py-2 rounded-lg border border-neutral-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.hangingHole}
                      onChange={e => onUpdateConfig({ hangingHole: e.target.checked })}
                      className="accent-emerald-500 w-3.5 h-3.5"
                    />
                    <span>Furo Pendurar</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-neutral-300 bg-neutral-950 px-2.5 py-2 rounded-lg border border-neutral-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.bevelEdge}
                      onChange={e => onUpdateConfig({ bevelEdge: e.target.checked })}
                      className="accent-emerald-500 w-3.5 h-3.5"
                    />
                    <span>Chanfro Borda</span>
                  </label>
                </div>

                {/* Edge Sewing / Binding Holes (Rulers & Set Squares) */}
                {(config.toolType === 'ruler' || config.toolType === 'set_square') && (
                  <div className="pt-2 border-t border-neutral-800/70 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold text-neutral-200 block">
                          Furos de Costura / Encadernação
                        </span>
                        <span className="text-[9.5px] text-neutral-400 block">
                          Fileira de furos nas bordas para costura, Wire-O ou fichário
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateEdgeHoles({ edgeHolesEnabled: !config.edgeHolesEnabled })
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                          config.edgeHolesEnabled
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'bg-neutral-800 text-neutral-400 hover:text-neutral-200'
                        }`}
                      >
                        {config.edgeHolesEnabled ? 'Ativo' : 'Desativado'}
                      </button>
                    </div>

                    {config.edgeHolesEnabled && (
                      <div className="p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 space-y-2.5">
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
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-neutral-200'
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
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-neutral-200'
                            }`}
                          >
                            Encadernação (Ø 4.5 mm)
                          </button>
                        </div>

                        {/* Edge Placement Selector */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium text-neutral-400 block">
                            Posição nas Bordas
                          </span>
                          <div className="grid grid-cols-3 gap-1 bg-neutral-900 p-1 rounded-lg border border-neutral-800">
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
                                  config.edgeHolesPlacement === opt.id
                                    ? 'bg-emerald-500 text-neutral-950'
                                    : 'text-neutral-400 hover:text-neutral-200'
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
                          accentColor="accent-emerald-500"
                          textColor="text-emerald-400"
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
                          accentColor="accent-emerald-500"
                          textColor="text-emerald-400"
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
                          accentColor="accent-emerald-500"
                          textColor="text-emerald-400"
                          onChangeMm={val => handleUpdateEdgeHoles({ edgeHolesMargin: val })}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 2. Stencil Shapes Builder */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('stencils')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-neutral-900/80 transition-colors cursor-pointer"
          >
            <span className="text-xs font-bold text-neutral-200 flex items-center gap-2">
              <Shapes className="w-3.5 h-3.5 text-emerald-400" />
              02. Formas de Stencil (Vazadas)
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono tabular-nums text-neutral-400">
                {config.stencilEnabled ? `${config.stencils.length} ativas` : 'Desligado'}
              </span>
              {openSections.stencils ? (
                <ChevronUp className="w-4 h-4 text-neutral-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-neutral-400" />
              )}
            </div>
          </button>

          {openSections.stencils && (
            <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-neutral-800/60">
              {/* Master Toggle */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-neutral-300 font-medium">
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
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    config.stencilEnabled
                      ? 'bg-emerald-500 text-neutral-950'
                      : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {config.stencilEnabled ? 'Ativo' : 'Desativado'}
                </button>
              </div>

              {/* Preset Packs */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-neutral-400 block">
                  Kits Prontos de Stencil
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {STENCIL_PRESET_PACKS.map(pack => (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => handleApplyPresetPack(pack.id)}
                      title={pack.description}
                      className="p-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-emerald-500/40 text-left transition-colors cursor-pointer"
                    >
                      <span className="text-[10px] font-bold text-neutral-200 block truncate">
                        {pack.name}
                      </span>
                      <span className="text-[9px] text-neutral-500 block">
                        {pack.shapes.length} formas
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Add Shape Grid */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-neutral-400">
                    Adicionar Forma (+ clique para inserir)
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {STENCIL_SHAPE_CATALOG.map(meta => (
                    <button
                      key={meta.type}
                      type="button"
                      onClick={() => handleAddStencil(meta.type)}
                      title={`Adicionar ${meta.label}`}
                      className="p-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer group"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="w-4 h-4 fill-none stroke-neutral-300 group-hover:stroke-emerald-400 transition-colors"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={meta.svgPath} />
                      </svg>
                      <span className="text-[9px] text-neutral-400 group-hover:text-neutral-200 truncate w-full text-center">
                        {meta.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Placed Stencils List & Actions */}
              {config.stencils.length > 0 && (
                <div className="space-y-2 pt-1 border-t border-neutral-800/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-neutral-400">
                      Formas Inseridas ({config.stencils.length})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleAutoLayout}
                        className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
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
                        className="px-2 py-1 rounded bg-neutral-800 hover:bg-red-950/60 text-neutral-400 hover:text-red-400 text-[10px] font-bold transition-colors cursor-pointer"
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
                          className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                            isSel
                              ? 'bg-emerald-500 text-neutral-950 border-emerald-400'
                              : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-700'
                          }`}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className={`w-3 h-3 fill-none ${
                              isSel ? 'stroke-neutral-950' : 'stroke-emerald-400'
                            }`}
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
                    <div className="p-2.5 rounded-lg bg-neutral-950 border border-neutral-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-400">
                          Ajustar{' '}
                          {STENCIL_SHAPE_CATALOG.find(m => m.type === selectedStencil.shape)?.label}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDuplicateStencil(selectedStencil.id)}
                            className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 cursor-pointer"
                            title="Duplicar forma"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStencil(selectedStencil.id)}
                            className="p-1 rounded hover:bg-red-950/60 text-neutral-400 hover:text-red-400 cursor-pointer"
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
                        accentColor="accent-emerald-500"
                        textColor="text-emerald-400"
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
                        accentColor="accent-emerald-500"
                        textColor="text-emerald-400"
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
                        accentColor="accent-emerald-500"
                        textColor="text-emerald-400"
                        onChangeMm={val => handleUpdateStencil(selectedStencil.id, { y: val })}
                      />

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-neutral-400">Rotação</span>
                          <span className="font-mono tabular-nums text-emerald-400 font-bold">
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
                          className="w-full accent-emerald-500 h-1.5 bg-neutral-800 rounded-lg cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Graduations & Scale Style */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('marks')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-neutral-900/80 transition-colors cursor-pointer"
          >
            <span className="text-xs font-bold text-neutral-200 flex items-center gap-2">
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              03. Graduações e Números
            </span>
            {openSections.marks ? (
              <ChevronUp className="w-4 h-4 text-neutral-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-neutral-400" />
            )}
          </button>

          {openSections.marks && (
            <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-neutral-800/60">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 text-[11px] text-neutral-300 bg-neutral-950 px-2.5 py-2 rounded-lg border border-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.marksEnabled}
                    onChange={e => onUpdateConfig({ marksEnabled: e.target.checked })}
                    className="accent-emerald-500 w-3.5 h-3.5"
                  />
                  <span>Exibir Traços</span>
                </label>
                <label className="flex items-center gap-2 text-[11px] text-neutral-300 bg-neutral-950 px-2.5 py-2 rounded-lg border border-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showNumbers}
                    onChange={e => onUpdateConfig({ showNumbers: e.target.checked })}
                    className="accent-emerald-500 w-3.5 h-3.5"
                  />
                  <span>Exibir Números</span>
                </label>
              </div>

              {config.marksEnabled && (
                <>
                  <div className="space-y-1">
                    <span className="text-[11px] font-medium text-neutral-300 block">
                      Tipo de Gravação
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 bg-neutral-950 p-1 rounded-lg border border-neutral-800">
                      <button
                        type="button"
                        onClick={() => onUpdateConfig({ marksStyle: 'raised' })}
                        className={`py-1.5 px-2 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          config.marksStyle === 'raised'
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'text-neutral-400 hover:text-neutral-200'
                        }`}
                      >
                        Relevo Alto (Bicolor)
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateConfig({ marksStyle: 'engraved' })}
                        className={`py-1.5 px-2 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                          config.marksStyle === 'engraved'
                            ? 'bg-emerald-500 text-neutral-950'
                            : 'text-neutral-400 hover:text-neutral-200'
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
                    onChangeMm={val => onUpdateConfig({ marksDepth: val })}
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* 4. Personalization Text */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('text')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-neutral-900/80 transition-colors cursor-pointer"
          >
            <span className="text-xs font-bold text-neutral-200 flex items-center gap-2">
              <Type className="w-3.5 h-3.5 text-emerald-400" />
              04. Nome ou Marca Personalizada
            </span>
            {openSections.text ? (
              <ChevronUp className="w-4 h-4 text-neutral-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-neutral-400" />
            )}
          </button>

          {openSections.text && (
            <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-neutral-800/60">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-neutral-300">Gravar Nome na Peça</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ customTextEnabled: !config.customTextEnabled })
                  }
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    config.customTextEnabled
                      ? 'bg-emerald-500 text-neutral-950'
                      : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {config.customTextEnabled ? 'Ativo' : 'Desativado'}
                </button>
              </div>

              {config.customTextEnabled && (
                <>
                  <input
                    type="text"
                    value={config.customText}
                    maxLength={28}
                    onChange={e => onUpdateConfig({ customText: e.target.value })}
                    placeholder="Ex: ATELIÊ CRIATIVO"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-xs text-neutral-100 focus:outline-none focus:border-emerald-500"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={config.customTextFont}
                      onChange={e => onUpdateConfig({ customTextFont: e.target.value })}
                      className="px-2.5 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500"
                    >
                      {BUILTIN_FONTS.map(f => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={config.customTextStyle}
                      onChange={e =>
                        onUpdateConfig({
                          customTextStyle: e.target.value as DraftingToolConfig['customTextStyle'],
                        })
                      }
                      className="px-2.5 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500"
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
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
                    accentColor="accent-emerald-500"
                    textColor="text-emerald-400"
                    onChangeMm={val => onUpdateConfig({ customTextOffsetY: val })}
                  />
                  {(config.customTextOffsetX !== 0 || config.customTextOffsetY !== 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ customTextOffsetX: 0, customTextOffsetY: 0 })
                      }
                      className="w-full py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[11px] font-bold text-emerald-400 transition-colors cursor-pointer"
                    >
                      Recentralizar Texto no Padrão
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* 5. Colors & Palettes */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('colors')}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-neutral-900/80 transition-colors cursor-pointer"
          >
            <span className="text-xs font-bold text-neutral-200 flex items-center gap-2">
              <Palette className="w-3.5 h-3.5 text-emerald-400" />
              05. Cores de Filamento (3MF)
            </span>
            {openSections.colors ? (
              <ChevronUp className="w-4 h-4 text-neutral-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-neutral-400" />
            )}
          </button>

          {openSections.colors && (
            <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-neutral-800/60">
              <div className="grid grid-cols-2 gap-1.5">
                {DRAFTING_PALETTES.map(pal => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        bodyColor: pal.bodyColor,
                        marksColor: pal.marksColor,
                        textColor: pal.marksColor,
                      })
                    }
                    className="p-2 rounded-lg bg-neutral-950 border border-neutral-800 hover:border-neutral-700 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center -space-x-1 shrink-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-neutral-700"
                        style={{ backgroundColor: pal.bodyColor }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-neutral-700"
                        style={{ backgroundColor: pal.marksColor }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-neutral-200 truncate">
                      {pal.name}
                    </span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex items-center justify-between p-2 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-300 cursor-pointer">
                  <span>Cor Base</span>
                  <input
                    type="color"
                    value={config.bodyColor}
                    onChange={e => onUpdateConfig({ bodyColor: e.target.value })}
                    className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between p-2 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-300 cursor-pointer">
                  <span>Cor Escala</span>
                  <input
                    type="color"
                    value={config.marksColor}
                    onChange={e => onUpdateConfig({ marksColor: e.target.value })}
                    className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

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
      <div className="p-3 border-t border-neutral-800 bg-neutral-950/90 space-y-2.5 shrink-0">
        {modelData && (
          <div className="p-2 rounded-lg bg-neutral-900 border border-neutral-800/80 flex items-center justify-between text-[11px]">
            <span className="text-neutral-400 font-medium">Dimensões 3D:</span>
            <span className="font-mono tabular-nums text-emerald-400 font-bold">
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
            className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-black text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar 3MF</span>
          </button>
          <button
            type="button"
            disabled={isExporting || !modelData || !canExport}
            onClick={onExportStl}
            className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 text-neutral-200 font-bold text-xs transition-all border border-neutral-700 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-neutral-400" />
            <span>Baixar STL</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
