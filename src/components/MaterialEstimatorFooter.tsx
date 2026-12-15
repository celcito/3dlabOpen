import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Scale,
  Settings2,
  ChevronUp,
  ChevronDown,
  Box,
  Layers,
  Sparkles,
  RotateCcw,
  Check,
  Coins,
} from 'lucide-react';
import { GeneratedModelData } from '../types';
import { GeneratedMedalData } from '../types/medal';
import { GeneratedDraftingData } from '../types/drafting';
import { AppMode } from './Header';
import {
  FILAMENT_PRESETS,
  calculateInterlockModelVolumeCm3,
  calculateMedalModelVolumeCm3,
  calculateDraftingModelVolumeCm3,
  estimateFilamentConsumption,
} from '../utils/volumeCalculator';

interface MaterialEstimatorFooterProps {
  activeMode: AppMode;
  interlockData: GeneratedModelData | null;
  medalData: GeneratedMedalData | null;
  draftingData?: GeneratedDraftingData | null;
}

export const MaterialEstimatorFooter: React.FC<MaterialEstimatorFooterProps> = ({
  activeMode,
  interlockData,
  medalData,
  draftingData = null,
}) => {
  // Density and infill configuration state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('pla');
  const [customDensity, setCustomDensity] = useState<number>(1.24);
  const [infillPercent, setInfillPercent] = useState<number>(20);
  const [spoolPriceBrl, setSpoolPriceBrl] = useState<number>(120); // R$ 120 / kg
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  const popoverRef = useRef<HTMLDivElement>(null);

  // Close popover when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsSettingsOpen(false);
      }
    }
    if (isSettingsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isSettingsOpen]);

  // Compute active solid volume in cm³
  const solidVolumeCm3 = useMemo(() => {
    if (activeMode === 'interlock') {
      return calculateInterlockModelVolumeCm3(interlockData);
    } else if (activeMode === 'medal') {
      return calculateMedalModelVolumeCm3(medalData);
    } else {
      return calculateDraftingModelVolumeCm3(draftingData);
    }
  }, [activeMode, interlockData, medalData, draftingData]);

  // Active density
  const activeDensity = useMemo(() => {
    if (selectedPresetId === 'custom') {
      return customDensity;
    }
    const preset = FILAMENT_PRESETS.find(p => p.id === selectedPresetId);
    return preset ? preset.density : customDensity;
  }, [selectedPresetId, customDensity]);

  // Estimate consumption
  const estimation = useMemo(() => {
    return estimateFilamentConsumption(solidVolumeCm3, activeDensity, infillPercent);
  }, [solidVolumeCm3, activeDensity, infillPercent]);

  // Estimate print cost (R$)
  const estimatedCostBrl = useMemo(() => {
    // spoolPriceBrl is for 1000g => cost per gram = spoolPriceBrl / 1000
    const costPerGram = spoolPriceBrl / 1000;
    return (estimation.weightGrams * costPerGram).toFixed(2);
  }, [estimation.weightGrams, spoolPriceBrl]);

  const activePresetName = useMemo(() => {
    const p = FILAMENT_PRESETS.find(item => item.id === selectedPresetId);
    return p ? p.name : 'Personalizado';
  }, [selectedPresetId]);

  const modeAccentClass =
    activeMode === 'medal'
      ? 'text-amber-400'
      : activeMode === 'drafting'
      ? 'text-emerald-400'
      : 'text-sky-400';

  return (
    <footer className="relative border-t border-neutral-800/80 bg-neutral-950/95 px-3 sm:px-4 py-2 flex items-center justify-between z-20 shrink-0 select-none text-xs">
      {/* Left side: Geometry mode tag and volume */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className={`flex items-center gap-1.5 text-[11px] font-bold ${modeAccentClass}`}>
          <Box className="w-3.5 h-3.5" />
          <span className="hidden xs:inline">
            {activeMode === 'medal'
              ? 'Medalha 3D'
              : activeMode === 'drafting'
              ? 'Réguas & Stencil'
              : 'Letra com Encaixe'}
          </span>
        </div>

        <span className="text-neutral-700 hidden xs:inline">·</span>

        <div className="flex items-center gap-2 text-neutral-400 text-[11px]">
          <span className="hidden sm:inline">Volume Sólido:</span>
          <span className="font-mono tabular-nums font-bold text-neutral-200">
            {estimation.solidVolumeCm3.toFixed(1)} cm³
          </span>
          <span className="text-neutral-600 hidden md:inline">·</span>
          <span className="hidden md:inline text-neutral-500">
            Fatiado ({infillPercent}%):{' '}
            <strong className="text-neutral-300 font-mono tabular-nums">
              {estimation.effectiveVolumeCm3.toFixed(1)} cm³
            </strong>
          </span>
        </div>
      </div>

      {/* Right side: Weight counter and configurable density controls */}
      <div className="flex items-center gap-2 sm:gap-3" ref={popoverRef}>
        {/* Filament Length (meters) */}
        <div className="hidden lg:flex items-center gap-1 text-[11px] text-neutral-400 font-mono tabular-nums">
          <span className="text-neutral-500">Filamento 1.75mm:</span>
          <span className="text-neutral-200 font-bold">~{estimation.lengthMeters} m</span>
        </div>

        {/* Cost estimate badge */}
        <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-900 border border-neutral-800 text-[10px] font-mono tabular-nums text-neutral-300">
          <Coins className="w-3 h-3 text-emerald-400" />
          <span>R$ {estimatedCostBrl}</span>
        </div>

        {/* Main Weight Counter Badge */}
        <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 px-2.5 py-1 rounded-lg shadow-inner">
          <Scale className={`w-3.5 h-3.5 ${modeAccentClass}`} />
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] uppercase font-bold text-neutral-400">Consumo:</span>
            <span
              className={`font-mono tabular-nums text-sm font-extrabold tracking-tight ${modeAccentClass}`}
            >
              {estimation.weightGrams}g
            </span>
          </div>
        </div>

        {/* Configurable Density Selector Button */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsSettingsOpen(!isSettingsOpen)}
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer ${
              isSettingsOpen
                ? 'bg-neutral-800 border-neutral-700 text-neutral-100 shadow-sm'
                : 'bg-neutral-900/90 border-neutral-800 text-neutral-300 hover:text-neutral-100 hover:bg-neutral-850'
            }`}
            title="Configurar densidade média de filamento e preenchimento"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
            <span className="font-bold">{activePresetName}</span>
            <span className="font-mono text-[10px] text-neutral-400 hidden xs:inline">
              ({activeDensity.toFixed(2)} g/cm³)
            </span>
            <Settings2 className="w-3 h-3 text-neutral-400 ml-0.5" />
          </button>

          {/* Density & Infill Config Popover */}
          {isSettingsOpen && (
            <div className="absolute bottom-full right-0 mb-2 w-72 sm:w-80 p-3.5 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                <span className="font-bold text-xs text-neutral-100 flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-sky-400" />
                  Configurar Consumo de Filamento
                </span>
                <span className="text-[10px] font-mono text-neutral-400">
                  {estimation.weightGrams}g estimado
                </span>
              </div>

              {/* 1. Filament Presets */}
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-neutral-400 block">
                  Material & Densidade Média (g/cm³)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {FILAMENT_PRESETS.map(preset => {
                    const isSelected = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setSelectedPresetId(preset.id);
                          if (preset.id !== 'custom') {
                            setCustomDensity(preset.density);
                          }
                        }}
                        className={`p-1.5 rounded-lg border text-left transition-all flex items-center justify-between cursor-pointer ${
                          isSelected
                            ? 'bg-sky-500/10 border-sky-500 text-sky-300 font-bold'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                        }`}
                      >
                        <span className="text-[11px]">{preset.name}</span>
                        <span className="font-mono text-[10px] text-neutral-400">
                          {preset.id === 'custom' ? customDensity.toFixed(2) : preset.density}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Density Direct Input */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-950 border border-neutral-800">
                <label
                  htmlFor="filament-density-input"
                  className="text-[11px] text-neutral-300 font-medium"
                >
                  Densidade Personalizada:
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="filament-density-input"
                    type="number"
                    min={0.8}
                    max={2.0}
                    step={0.01}
                    value={customDensity}
                    onChange={e => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val > 0) {
                        setCustomDensity(val);
                        setSelectedPresetId('custom');
                      }
                    }}
                    className="w-16 px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-neutral-100 font-mono text-right text-xs focus:outline-none focus:border-sky-500"
                  />
                  <span className="text-[10px] text-neutral-500 font-mono">g/cm³</span>
                </div>
              </div>

              {/* 2. Infill Percentage Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-300 font-medium">Preenchimento (Infill):</span>
                  <span className="font-mono font-bold text-sky-400">{infillPercent}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={infillPercent}
                  onChange={e => setInfillPercent(Number(e.target.value))}
                  className="w-full accent-sky-500 h-1.5 bg-neutral-800 rounded-lg cursor-pointer"
                />
                <div className="flex justify-between text-[9px] font-mono text-neutral-500">
                  <span>10% (Rápido)</span>
                  <span>20% (Padrão)</span>
                  <span>100% (Sólido)</span>
                </div>
              </div>

              {/* 3. Spool Price (R$/kg) for Unit Cost */}
              <div className="flex items-center justify-between pt-1 border-t border-neutral-800 text-[11px]">
                <span className="text-neutral-400">Preço do Carretel (1kg):</span>
                <div className="flex items-center gap-1">
                  <span className="text-neutral-500 font-mono text-xs">R$</span>
                  <input
                    type="number"
                    min={40}
                    max={500}
                    step={5}
                    value={spoolPriceBrl}
                    onChange={e => setSpoolPriceBrl(Math.max(1, Number(e.target.value)))}
                    className="w-14 px-1.5 py-0.5 rounded bg-neutral-950 border border-neutral-700 text-neutral-100 font-mono text-right text-xs focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Summary Pill in Popover */}
              <div className="p-2 rounded-lg bg-neutral-950/80 border border-neutral-800 flex items-center justify-between text-[10px]">
                <span className="text-neutral-400">Custo estimado da peça:</span>
                <span className="font-mono text-emerald-400 font-bold text-xs">
                  R$ {estimatedCostBrl}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
};
