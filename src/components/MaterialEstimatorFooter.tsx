import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Scale,
  Settings2,
  Box,
  Coins,
} from 'lucide-react';
import { GeneratedDraftingData } from '../types/drafting';
import type { GeneratedInterlockData } from '../types/interlock';
import type { GeneratedLampData } from '../types/lamp';
import type { GeneratedPuzzleData } from '../types/puzzle';
import {
  FILAMENT_PRESETS,
  calculateDraftingModelVolumeCm3,
  calculateInterlockModelVolumeCm3,
  calculateLampModelVolumeCm3,
  calculatePuzzleModelVolumeCm3,
  estimateFilamentConsumption,
} from '../utils/volumeCalculator';

interface MaterialEstimatorFooterProps {
  draftingData?: GeneratedDraftingData | null;
  interlockData?: GeneratedInterlockData | null;
  lampData?: GeneratedLampData | null;
  puzzleData?: GeneratedPuzzleData | null;
  // Notifica o pai sobre densidade e infill ativos (usado pelo viewport da luminária)
  onFilamentChange?: (density: number, infillPercent: number) => void;
}

export const MaterialEstimatorFooter: React.FC<MaterialEstimatorFooterProps> = ({
  draftingData = null,
  interlockData = null,
  lampData = null,
  puzzleData = null,
  onFilamentChange,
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
    if (puzzleData) return calculatePuzzleModelVolumeCm3(puzzleData);
    if (lampData) return calculateLampModelVolumeCm3(lampData);
    if (interlockData) return calculateInterlockModelVolumeCm3(interlockData);
    return calculateDraftingModelVolumeCm3(draftingData);
  }, [draftingData, interlockData, lampData, puzzleData]);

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

  // Repassa densidade e infill ativos para o pai
  useEffect(() => {
    onFilamentChange?.(activeDensity, infillPercent);
  }, [activeDensity, infillPercent, onFilamentChange]);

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

  const modeAccentClass = 'text-[#632CE5]';

  return (
    <footer className="relative border-t border-[var(--surface-container-high)] bg-[var(--workbench-panel)] px-3 sm:px-4 py-2 flex items-center justify-between z-20 shrink-0 select-none text-xs">
      {/* Left side: Geometry mode tag and volume */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className={`flex items-center gap-1.5 text-[11px] font-bold ${modeAccentClass}`}>
          <Box className="w-3.5 h-3.5" />
          <span className="hidden xs:inline">
            {puzzleData
              ? 'Puzzle Slider'
              : lampData
              ? 'Luminária de Sombras'
              : interlockData
              ? 'Letra com Nome Intertravado'
              : 'Réguas & Stencil'}
          </span>
        </div>

        <span className="text-zinc-300 hidden xs:inline">·</span>

        <div className="flex items-center gap-2 text-[var(--on-surface-variant)] text-[11px]">
          <span className="hidden sm:inline">Volume Sólido:</span>
          <span className="font-mono tabular-nums font-bold text-[var(--workbench-text)]">
            {estimation.solidVolumeCm3.toFixed(1)} cm³
          </span>
          <span className="text-zinc-300 hidden md:inline">·</span>
          <span className="hidden md:inline text-zinc-500">
            Fatiado ({infillPercent}%):{' '}
            <strong className="text-[var(--workbench-text)] font-mono tabular-nums">
              {estimation.effectiveVolumeCm3.toFixed(1)} cm³
            </strong>
          </span>
        </div>
      </div>

      {/* Right side: Weight counter and configurable density controls */}
      <div className="flex items-center gap-2 sm:gap-3" ref={popoverRef}>
        {/* Filament Length (meters) */}
        <div className="hidden lg:flex items-center gap-1 text-[11px] text-[var(--on-surface-variant)] font-mono tabular-nums">
          <span className="text-zinc-500">Filamento 1.75mm:</span>
          <span className="text-[var(--workbench-text)] font-bold">~{estimation.lengthMeters} m</span>
        </div>

        {/* Cost estimate badge */}
        <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[10px] font-mono tabular-nums text-[var(--workbench-text)]">
          <Coins className="w-3 h-3 text-[#632CE5]" />
          <span>R$ {estimatedCostBrl}</span>
        </div>

        {/* Main Weight Counter Badge */}
        <div className="flex items-center gap-1.5 bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] px-2.5 py-1 rounded-lg">
          <Scale className={`w-3.5 h-3.5 ${modeAccentClass}`} />
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] uppercase font-bold text-zinc-600">Consumo:</span>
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
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
              isSettingsOpen
                ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                : 'bg-white border-[var(--workbench-line)] text-[var(--on-surface-variant)] hover:border-[#632CE5]/50 hover:text-[#632CE5]'
            }`}
            title="Configurar densidade média de filamento e preenchimento"
          >
            <span className="w-2 h-2 rounded-full bg-[#632CE5] inline-block"></span>
            <span className="font-bold">{activePresetName}</span>
            <span className="font-mono text-[10px] text-zinc-500 hidden xs:inline">
              ({activeDensity.toFixed(2)} g/cm³)
            </span>
            <Settings2 className="w-3 h-3 text-zinc-500 ml-0.5" />
          </button>

          {/* Density & Infill Config Popover */}
          {isSettingsOpen && (
            <div className="absolute bottom-full right-0 mb-2 w-72 sm:w-80 p-3.5 bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] rounded-2xl shadow-2xl z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-[var(--surface-container-high)] pb-2">
                <span className="font-bold text-xs text-[var(--workbench-text)] flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-[#632CE5]" />
                  Configurar Consumo de Filamento
                </span>
                <span className="text-[10px] font-mono text-zinc-500">
                  {estimation.weightGrams}g estimado
                </span>
              </div>

              {/* 1. Filament Presets */}
              <div className="space-y-1.5">
                <span className="text-[9px] uppercase font-bold text-zinc-600 block">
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
                        className={`p-1.5 rounded-lg border text-left transition-colors flex items-center justify-between cursor-pointer ${
                          isSelected
                            ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5] font-bold'
                            : 'bg-white border-[var(--workbench-line)] text-[var(--on-surface-variant)] hover:border-[#632CE5]/40'
                        }`}
                      >
                        <span className="text-[11px]">{preset.name}</span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {preset.id === 'custom' ? customDensity.toFixed(2) : preset.density}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Density Direct Input */}
              <div className="flex items-center justify-between p-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)]">
                <label
                  htmlFor="filament-density-input"
                  className="text-[11px] text-[var(--on-surface-variant)] font-medium"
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
                    className="w-16 px-1.5 py-0.5 rounded bg-white border border-[var(--surface-container-high)] text-[#632CE5] font-mono font-bold text-right text-xs focus:outline-none focus:border-[#632CE5]"
                  />
                  <span className="text-[10px] text-zinc-500 font-mono">g/cm³</span>
                </div>
              </div>

              {/* 2. Infill Percentage Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--on-surface-variant)] font-medium">Preenchimento (Infill):</span>
                  <span className="font-mono font-bold text-[#632CE5]">{infillPercent}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={infillPercent}
                  onChange={e => setInfillPercent(Number(e.target.value))}
                  className="w-full accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg appearance-none cursor-pointer"
                />
                <div className="flex justify-between text-[9px] font-mono text-zinc-500">
                  <span>10% (Rápido)</span>
                  <span>20% (Padrão)</span>
                  <span>100% (Sólido)</span>
                </div>
              </div>

              {/* 3. Spool Price (R$/kg) for Unit Cost */}
              <div className="flex items-center justify-between pt-1 border-t border-[var(--surface-container-high)] text-[11px]">
                <span className="text-[var(--on-surface-variant)]">Preço do Carretel (1kg):</span>
                <div className="flex items-center gap-1">
                  <span className="text-zinc-500 font-mono text-xs">R$</span>
                  <input
                    type="number"
                    min={40}
                    max={500}
                    step={5}
                    value={spoolPriceBrl}
                    onChange={e => setSpoolPriceBrl(Math.max(1, Number(e.target.value)))}
                    className="w-14 px-1.5 py-0.5 rounded bg-white border border-[var(--surface-container-high)] text-[#632CE5] font-mono font-bold text-right text-xs focus:outline-none focus:border-[#632CE5]"
                  />
                </div>
              </div>

              {/* Summary Pill in Popover */}
              <div className="p-2 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] flex items-center justify-between text-[10px]">
                <span className="text-[var(--on-surface-variant)]">Custo estimado da peça:</span>
                <span className="font-mono text-[#632CE5] font-bold text-xs">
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
