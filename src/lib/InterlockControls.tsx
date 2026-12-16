import React, { useState } from 'react';
import {
  Type,
  Sparkles,
  Sliders,
  Palette,
  Download,
  FileDown,
  Layers,
  Archive,
  SplitSquareVertical,
  Ruler,
  ChevronDown,
} from 'lucide-react';
import type {
  GeneratedInterlockData,
  InterlockColorPreset,
  InterlockModelConfig,
  InterlockViewMode,
} from '../types/interlock';
import { MeasurementSlider } from './MeasurementSlider';
import { FontPicker } from '../components/FontPicker';
import { PrintTipsCard, PrintTipsModal } from './PrintTipsModal';
import { formatMeasurement } from '../utils/units';

interface InterlockControlsProps {
  config: InterlockModelConfig;
  modelData: GeneratedInterlockData | null;
  isExporting: boolean;
  canExport?: boolean;
  batchProgress?: { current: number; total: number; name: string } | null;
  onUpdateConfig: (partial: Partial<InterlockModelConfig>) => void;
  onExport3mf: () => void;
  onExportStl: (part: 'initial' | 'name' | 'assembled') => void;
  onExportBatchZip: () => void;
}

const COLOR_PRESETS: InterlockColorPreset[] = [
  { name: 'Azul & Branco', initialColor: '#38BDF8', nameColor: '#FFFFFF' },
  { name: 'Verde & Branco', initialColor: '#22C55E', nameColor: '#FFFFFF' },
  { name: 'Preto & Ouro', initialColor: '#18181B', nameColor: '#EAB308' },
  { name: 'Laranja & Grafite', initialColor: '#F97316', nameColor: '#27272A' },
  { name: 'Rosa & Branco', initialColor: '#EC4899', nameColor: '#FFFFFF' },
  { name: 'Vermelho & Preto', initialColor: '#EF4444', nameColor: '#18181B' },
];

const SEGMENT_ACTIVE = 'bg-[#632CE5] text-white shadow-sm';
const SEGMENT_IDLE = 'text-zinc-500 hover:text-[var(--workbench-text)]';
const INPUT_CLASS =
  'w-full bg-white border border-[var(--surface-container-high)] p-2 rounded text-[10px] text-[var(--workbench-text)] font-bold focus:outline-none focus:border-[#632CE5] transition-colors';

export const InterlockControls: React.FC<InterlockControlsProps> = ({
  config,
  modelData,
  isExporting,
  canExport = true,
  batchProgress = null,
  onUpdateConfig,
  onExport3mf,
  onExportStl,
  onExportBatchZip,
}) => {
  const [showPrintTips, setShowPrintTips] = useState(false);
  const [stlMenuOpen, setStlMenuOpen] = useState(false);

  const batchList = config.batchRawInput
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  const selectBatchName = (index: number) => {
    const item = batchList[index];
    if (!item) return;
    const parts = item.split('|').map(s => s.trim());
    const line1 = parts[0] || 'Victor';
    const line2 = parts[1] || '';
    const initial = line1.charAt(0).toUpperCase() || 'V';

    onUpdateConfig({
      activeBatchIndex: index,
      nameLine1: line1,
      nameLine2: line2,
      isCompoundName: line2.length > 0,
      initialLetter: initial,
    });
  };

  const viewModes: { id: InterlockViewMode; label: string }[] = [
    { id: 'assembled', label: 'Encaixado' },
    { id: 'exploded', label: 'Explodido' },
    { id: 'plates', label: '2 Plates' },
  ];

  return (
    <aside className="order-2 w-full md:w-[400px] h-full bg-[var(--workbench-panel)] border-t md:border-t-0 md:border-l border-[var(--surface-container-high)] flex flex-col shrink-0 overflow-hidden select-none">
      {/* Corpo com rolagem */}
      <div className="flex-1 overflow-y-auto p-6 space-y-8 scrollbar-hide">
        <header>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/20 flex items-center justify-center">
              <Type className="w-5 h-5 text-[#632CE5]" />
            </div>
            <h1 className="text-xl font-black uppercase tracking-tighter text-[var(--workbench-text)]">
              Letra com Nome Intertravado
            </h1>
          </div>
          <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
            Inicial 3D com o nome encaixado, duas cores, 3MF e STL.
          </p>
        </header>

        {/* 00. Modo de Visualização */}
        <section className="space-y-4">
          <SectionTitle icon={<Layers className="w-3.5 h-3.5 text-[#632CE5]" />}>
            00. Modo de Visualização
          </SectionTitle>
          <div className="grid grid-cols-3 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
            {viewModes.map(mode => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onUpdateConfig({ viewMode: mode.id })}
                className={`py-2 px-2 rounded-lg text-[10px] font-black uppercase transition-colors cursor-pointer ${
                  config.viewMode === mode.id ? SEGMENT_ACTIVE : SEGMENT_IDLE
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#632CE5]" />
              Impressão Invertida (Face no PEI)
            </span>
            <input
              type="checkbox"
              checked={config.invertPeiPlate2}
              onChange={e => onUpdateConfig({ invertPeiPlate2: e.target.checked })}
              className="accent-[#632CE5] w-3.5 h-3.5 cursor-pointer"
            />
          </label>
          <p className="text-[10px] text-[var(--on-surface-variant)] leading-snug">
            No modo 2 Plates, o nome fica com a face virada para baixo, em contacto com a mesa PEI.
          </p>
        </section>

        {/* 01. Lote de Nomes */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<SplitSquareVertical className="w-3.5 h-3.5 text-[#632CE5]" />}>
            01. Lote de Nomes
          </SectionTitle>
          <div className="space-y-1.5">
            <label htmlFor="interlock-batch" className="text-[9px] uppercase font-bold text-zinc-600">
              Nomes para gerar (separe com |)
            </label>
            <textarea
              id="interlock-batch"
              rows={3}
              value={config.batchRawInput}
              onChange={e => onUpdateConfig({ batchRawInput: e.target.value })}
              placeholder={'Victor|Hugo\nArthur|Miguel\nLucas|Gabriel'}
              className={`${INPUT_CLASS} font-mono resize-y`}
            />
          </div>

          {batchList.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {batchList.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => selectBatchName(idx)}
                  className={`px-2 py-1 rounded-md text-[10px] font-mono transition-colors cursor-pointer ${
                    config.activeBatchIndex === idx
                      ? 'bg-[#632CE5]/10 text-[#632CE5] border border-[#632CE5]/40 font-bold'
                      : 'bg-[var(--surface-container-high)]/60 text-[var(--on-surface-variant)] hover:border-[#632CE5]/40 border border-transparent'
                  }`}
                >
                  {item.replace('|', ' ')}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 02. Letra Inicial */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Type className="w-3.5 h-3.5 text-[#632CE5]" />}>
            02. Letra Inicial
          </SectionTitle>

          <div className="grid grid-cols-[84px_1fr] gap-2.5 items-start">
            <div className="space-y-1.5">
              <label htmlFor="interlock-initial-letter" className="text-[9px] uppercase font-bold text-zinc-600 block">
                Letra
              </label>
              <input
                id="interlock-initial-letter"
                type="text"
                maxLength={2}
                value={config.initialLetter}
                onChange={e => onUpdateConfig({ initialLetter: e.target.value.toUpperCase() })}
                className="w-full text-center font-black text-lg px-2 py-1.5 rounded-lg bg-white border border-[var(--surface-container-high)] text-[#632CE5] focus:outline-none focus:border-[#632CE5]"
              />
            </div>
            <div className="min-w-0">
              <FontPicker
                fontFamily={config.initialFontFamily}
                customFontName={config.initialFontCustomName}
                onChange={patch =>
                  onUpdateConfig({
                    initialFontFamily: patch.fontFamily,
                    initialFontCustomName: patch.customFontName,
                    initialFontBase64: patch.customFontBase64,
                  })
                }
              />
            </div>
          </div>

          <MeasurementSlider
            id="interlock-initial-size"
            label="Tamanho da Letra"
            valueMm={config.initialSize}
            minMm={60}
            maxMm={320}
            stepMm={1}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ initialSize: val })}
          />
          <MeasurementSlider
            id="interlock-initial-thickness"
            label="Altura / Espessura da Letra"
            valueMm={config.initialThickness}
            minMm={5}
            maxMm={40}
            stepMm={0.5}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ initialThickness: val })}
          />
        </section>

        {/* 03. Nome do Encaixe */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Type className="w-3.5 h-3.5 text-[#632CE5]" />}>
            03. Nome do Encaixe
          </SectionTitle>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
            <span>Nome Composto (duas linhas)</span>
            <input
              type="checkbox"
              checked={config.isCompoundName}
              onChange={e => onUpdateConfig({ isCompoundName: e.target.checked })}
              className="accent-[#632CE5] w-3.5 h-3.5 cursor-pointer"
            />
          </label>

          <div className={`grid gap-2 ${config.isCompoundName ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <div className="space-y-1.5">
              <label htmlFor="interlock-name-line1" className="text-[9px] uppercase font-bold text-zinc-600">
                Linha 1
              </label>
              <input
                id="interlock-name-line1"
                type="text"
                value={config.nameLine1}
                onChange={e => onUpdateConfig({ nameLine1: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            {config.isCompoundName && (
              <div className="space-y-1.5">
                <label htmlFor="interlock-name-line2" className="text-[9px] uppercase font-bold text-zinc-600">
                  Linha 2
                </label>
                <input
                  id="interlock-name-line2"
                  type="text"
                  value={config.nameLine2}
                  onChange={e => onUpdateConfig({ nameLine2: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            )}
          </div>

          <FontPicker
            fontFamily={config.nameFontFamily}
            customFontName={config.nameFontCustomName}
            onChange={patch =>
              onUpdateConfig({
                nameFontFamily: patch.fontFamily,
                nameFontCustomName: patch.customFontName,
                nameFontBase64: patch.customFontBase64,
              })
            }
          />

          <MeasurementSlider
            id="interlock-name-size"
            label="Tamanho do Nome"
            valueMm={config.nameSize}
            minMm={15}
            maxMm={90}
            stepMm={1}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ nameSize: val })}
          />

          {config.isCompoundName && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="interlock-line-spacing" className="text-[9px] uppercase font-bold text-zinc-600">
                    Espaçamento entre Linhas
                  </label>
                  <span className="font-mono text-[10px] text-[#632CE5] font-bold">
                    {config.lineSpacing.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="interlock-line-spacing"
                  type="range"
                  min={0.6}
                  max={1.4}
                  step={0.05}
                  value={config.lineSpacing}
                  onChange={e => onUpdateConfig({ lineSpacing: Number(e.target.value) })}
                  className="w-full accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg cursor-pointer"
                />
              </div>
              <MeasurementSlider
                id="interlock-line2-offset-x"
                label="Deslocamento X Linha 2"
                valueMm={config.line2OffsetX}
                minMm={-40}
                maxMm={60}
                stepMm={1}
                unit={config.unit}
                onChangeMm={val => onUpdateConfig({ line2OffsetX: val })}
              />
            </>
          )}

          <MeasurementSlider
            id="interlock-name-thickness"
            label="Espessura / Relevo do Nome"
            valueMm={config.nameThickness}
            minMm={3}
            maxMm={22}
            stepMm={0.5}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ nameThickness: val })}
          />

          <div className="space-y-2">
            <span className="text-[9px] uppercase font-bold text-zinc-600 block">
              Silhueta do Nome
            </span>
            <div className="grid grid-cols-2 gap-1.5 bg-[var(--surface-container-high)]/60 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => onUpdateConfig({ nameSilhouetteStyle: 'pure' })}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  config.nameSilhouetteStyle === 'pure' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                }`}
              >
                Só Silhueta
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ nameSilhouetteStyle: 'connected' })}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  config.nameSilhouetteStyle === 'connected' ? SEGMENT_ACTIVE : SEGMENT_IDLE
                }`}
              >
                Silhueta Unida
              </button>
            </div>
            <p className="text-[10px] text-[var(--on-surface-variant)] leading-snug">
              {config.nameSilhouetteStyle === 'connected'
                ? 'Letras com haste de ligação embutida na base para manuseio em peça única.'
                : 'Apenas a silhueta 3D das letras, sem caixa quadrada de fundo.'}
            </p>
          </div>
        </section>

        {/* 04. Posicionamento & Encaixe */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Sliders className="w-3.5 h-3.5 text-[#632CE5]" />}>
            04. Posicionamento & Encaixe
          </SectionTitle>

          <MeasurementSlider
            id="interlock-pos-y"
            label="Posição Vertical (Y)"
            valueMm={config.posY}
            minMm={-60}
            maxMm={60}
            stepMm={1}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ posY: val })}
          />
          <MeasurementSlider
            id="interlock-pos-x"
            label="Posição Horizontal (X)"
            valueMm={config.posX}
            minMm={-80}
            maxMm={80}
            stepMm={1}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ posX: val })}
          />
          <MeasurementSlider
            id="interlock-depth"
            label="Profundidade do Encaixe"
            valueMm={config.encaixeDepth}
            minMm={2}
            maxMm={12}
            stepMm={0.5}
            unit={config.unit}
            onChangeMm={val => onUpdateConfig({ encaixeDepth: val })}
          />
          <MeasurementSlider
            id="interlock-tolerance"
            label="Folga / Tolerância"
            valueMm={config.tolerance}
            minMm={0.05}
            maxMm={0.4}
            stepMm={0.01}
            stepIn={0.001}
            precisionIn={3}
            precisionMm={2}
            unit={config.unit}
            helperText="Tolerância de encaixe entre as peças (0,15 mm recomendado para impressoras calibradas)."
            onChangeMm={val => onUpdateConfig({ tolerance: val })}
          />
        </section>

        {/* 05. Cores do Modelo */}
        <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
          <SectionTitle icon={<Palette className="w-3.5 h-3.5 text-[#632CE5]" />}>
            05. Cores do Modelo
          </SectionTitle>

          <div className="grid grid-cols-2 gap-1.5">
            {COLOR_PRESETS.map((preset, idx) => {
              const isSelected =
                config.initialColor.toLowerCase() === preset.initialColor.toLowerCase() &&
                config.nameColor.toLowerCase() === preset.nameColor.toLowerCase();
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      initialColor: preset.initialColor,
                      nameColor: preset.nameColor,
                    })
                  }
                  className={`p-2 rounded-lg border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#632CE5] bg-[#632CE5]/10'
                      : 'border-[var(--workbench-line)] bg-white hover:border-[#632CE5]/40'
                  }`}
                >
                  <span className="text-[9px] font-black uppercase text-[var(--on-surface-variant)] truncate">
                    {preset.name}
                  </span>
                  <div className="flex items-center -space-x-1.5 shrink-0">
                    <span
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: preset.initialColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: preset.nameColor }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <span>Cor da Inicial</span>
              <input
                type="color"
                value={config.initialColor}
                onChange={e => onUpdateConfig({ initialColor: e.target.value })}
                className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
              />
            </label>
            <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] text-[9px] uppercase font-bold text-zinc-600 cursor-pointer">
              <span>Cor do Nome</span>
              <input
                type="color"
                value={config.nameColor}
                onChange={e => onUpdateConfig({ nameColor: e.target.value })}
                className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
              />
            </label>
          </div>
        </section>

        <PrintTipsCard activeMode="interlock" onOpenFullTips={() => setShowPrintTips(true)} />
      </div>

      <PrintTipsModal
        isOpen={showPrintTips}
        onClose={() => setShowPrintTips(false)}
        activeMode="interlock"
      />

      {/* Rodapé fixo de exportação */}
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

        {batchProgress && (
          <div className="text-[10px] text-[var(--on-surface-variant)] font-mono text-center">
            A gerar lote {batchProgress.current}/{batchProgress.total}: {batchProgress.name}
          </div>
        )}

        <button
          type="button"
          disabled={isExporting || !modelData || !canExport}
          onClick={onExport3mf}
          className="btn-primary w-full !py-2.5 !rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4" />
          <span className="normal-case tracking-normal text-[11px] font-black">
            {isExporting ? 'Gerando…' : 'Baixar 3MF'}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2 relative">
          <div className="relative">
            <button
              type="button"
              disabled={isExporting || !modelData || !canExport}
              onClick={() => setStlMenuOpen(!stlMenuOpen)}
              className="w-full py-2 px-2 rounded-lg border border-[var(--workbench-line)] bg-white hover:border-[#632CE5]/50 hover:text-[#632CE5] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--on-surface-variant)] font-black text-[11px] transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Opções STL</span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>

            {stlMenuOpen && (
              <div className="absolute bottom-full left-0 mb-1.5 w-52 p-1 bg-[var(--workbench-panel)] rounded-xl border border-[var(--surface-container-high)] shadow-2xl z-30 space-y-1">
                {[
                  { part: 'initial' as const, label: 'STL Plate 1 (Inicial)' },
                  {
                    part: 'name' as const,
                    label: `STL Plate 2 (Nome${config.invertPeiPlate2 ? ' Invertido' : ''})`,
                  },
                  { part: 'assembled' as const, label: 'STL Completo (Montado)' },
                ].map(opt => (
                  <button
                    key={opt.part}
                    type="button"
                    onClick={() => {
                      setStlMenuOpen(false);
                      onExportStl(opt.part);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-high)] hover:text-[var(--workbench-text)] transition-colors cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isExporting || !modelData || !canExport || batchList.length === 0}
            onClick={onExportBatchZip}
            className="w-full py-2 px-2 rounded-lg border border-[var(--workbench-line)] bg-white hover:border-[#632CE5]/50 hover:text-[#632CE5] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--on-surface-variant)] font-black text-[11px] transition-colors flex items-center justify-center gap-1 cursor-pointer"
            title="Baixar todos os nomes do lote em um único arquivo ZIP"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Baixar Lote (.ZIP)</span>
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
