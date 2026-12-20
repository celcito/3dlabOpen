import type { ReactNode } from 'react';
import type { FlexiNameConfig, Model3DDimensions } from '../types/flexiName';
import { PENCIL_COLOR_PALETTES } from '../lib/keychain/presets';
import { TEXT_STYLE_PRESETS } from '../lib/textStyles';
import { KEYCHAIN_THEME_PRESETS } from '../lib/keychain/themePresets';
import { FontPicker } from './FontPicker';
import { SymbolPicker } from './SymbolPicker';
import { DimensionRows } from './DimensionRows';
import { Check, Download, KeyRound, Link2, Palette, Box, Sparkles, Type, Upload, Waves } from 'lucide-react';

interface FlexiNameControlsProps {
  config: FlexiNameConfig;
  onChange: (newConfig: FlexiNameConfig) => void;
  dimensions: Model3DDimensions;
  onQuickDownloadSTL: () => void;
  onQuickDownload3MF: () => void;
  onOpenSvgConverter: () => void;
  exporting?: 'stl' | '3mf' | null;
}

/** Painel do chaveiro flexi: mesmas secções e aspeto do Chaveiro com Nome. */
export function FlexiNameControls({
  config,
  onChange,
  dimensions,
  onQuickDownloadSTL,
  onQuickDownload3MF,
  onOpenSvgConverter,
  exporting = null,
}: FlexiNameControlsProps) {
  // Temas com tag (osso/peixinho como borda) não se aplicam: aqui o nome é feito de blocos.
  const iconThemes = KEYCHAIN_THEME_PRESETS.filter((theme) => !theme.patch.tagShape);
  const hasIcon = config.symbolId !== 'none' || !!config.customIconUrl;

  return (
    <aside className="w-full md:w-[400px] h-full bg-[var(--workbench-panel)] border-l border-[var(--surface-container-high)] overflow-y-auto p-6 space-y-8 scrollbar-hide shrink-0 select-none">
      <header>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/20 flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-[#632CE5]" />
          </div>
          <h1 className="text-xl font-black uppercase tracking-tighter text-[var(--workbench-text)]">
            Chaveiro Flexi
          </h1>
        </div>
        <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
          Uma letra por bloco articulado, com o relevo do Chaveiro com Nome.
        </p>
      </header>

      {/* 01. Nome */}
      <section className="space-y-4">
        <SectionTitle icon={<Type className="w-3.5 h-3.5 text-[#632CE5]" />}>01. Nome</SectionTitle>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[9px] uppercase font-bold text-zinc-600">Nome / Texto</label>
            <span className="text-[10px] font-mono text-[#632CE5]">
              {config.text.replace(/\s+/g, '').length}/14 letras
            </span>
          </div>
          <textarea
            value={config.text}
            onChange={(event) => onChange({ ...config, text: event.target.value })}
            rows={1}
            placeholder="Nome no chaveiro (ex: Daniela)"
            className="w-full bg-white border border-[var(--surface-container-high)] p-2 rounded text-[10px] text-[var(--workbench-text)] font-bold focus:outline-none focus:border-[#632CE5] transition-colors resize-none"
          />
          <p className="text-[9px] text-zinc-600 leading-snug">
            Os espaços são ignorados: cada letra é uma peça e as peças ficam ligadas em cadeia.
          </p>
        </div>

        <FontPicker
          fontFamily={config.fontFamily}
          customFontName={config.customFontName}
          onChange={(patch) => onChange({ ...config, ...patch })}
        />

        <div className="space-y-2">
          <label className="text-[9px] uppercase font-bold text-zinc-600 block">
            Estilos Prontos
          </label>
          <div className="grid grid-cols-2 gap-2">
            {TEXT_STYLE_PRESETS.map((style) => {
              const isSelected =
                config.fontFamily === style.fontFamily &&
                config.fontWeightScale === style.fontWeightScale &&
                config.baseColor.toLowerCase() === style.baseColor.toLowerCase() &&
                config.reliefColor.toLowerCase() === style.reliefColor.toLowerCase();

              return (
                <button
                  key={style.id}
                  type="button"
                  title={style.description}
                  onClick={() =>
                    onChange({
                      ...config,
                      fontFamily: style.fontFamily,
                      customFontName: undefined,
                      customFontBase64: undefined,
                      fontWeightScale: style.fontWeightScale,
                      baseColor: style.baseColor,
                      reliefColor: style.reliefColor,
                      nameLayerCount: 1,
                    })
                  }
                  className={`p-2 rounded-lg border flex items-center justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#632CE5] bg-[#632CE5]/10'
                      : 'border-[var(--workbench-line)] hover:border-[#632CE5]/40'
                  }`}
                >
                  <span className="text-[9px] font-black uppercase text-[var(--on-surface-variant)] truncate">
                    {style.emoji} {style.name}
                  </span>
                  <div className="flex -space-x-1.5 shrink-0">
                    <div
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: style.baseColor }}
                    />
                    <div
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: style.reliefColor }}
                    />
                  </div>
                </button>
              );
            })}
            {iconThemes.map((theme) => {
              const isSelected =
                config.symbolId === theme.patch.symbolId &&
                config.symbolPosition === theme.patch.symbolPosition &&
                config.baseColor.toLowerCase() === theme.patch.baseColor.toLowerCase() &&
                config.reliefColor.toLowerCase() === theme.patch.reliefColor.toLowerCase();

              return (
                <button
                  key={theme.id}
                  type="button"
                  title={theme.description}
                  onClick={() =>
                    onChange({
                      ...config,
                      fontFamily: theme.patch.fontFamily,
                      customFontName: undefined,
                      customFontBase64: undefined,
                      fontWeightScale: theme.patch.fontWeightScale,
                      baseColor: theme.patch.baseColor,
                      reliefColor: theme.patch.reliefColor,
                      symbolId: theme.patch.symbolId,
                      symbolIdRight: undefined,
                      symbolPosition: theme.patch.symbolPosition,
                      customIconUrl: undefined,
                      nameLayerCount: 1,
                    })
                  }
                  className={`p-2 rounded-lg border flex items-center justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#632CE5] bg-[#632CE5]/10'
                      : 'border-[var(--workbench-line)] hover:border-[#632CE5]/40'
                  }`}
                >
                  <span className="text-[9px] font-black uppercase text-[var(--on-surface-variant)] truncate">
                    {theme.emoji} {theme.name}
                  </span>
                  <div className="flex -space-x-1.5 shrink-0">
                    <div
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: theme.patch.baseColor }}
                    />
                    <div
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: theme.patch.reliefColor }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <RangeControl
          label="Tamanho da Letra"
          unit="mm"
          min="10"
          max="28"
          step="1"
          number={config.letterHeight}
          onChange={(value) => onChange({ ...config, letterHeight: value })}
        />

        <RangeControl
          label="Espessura da Fonte"
          unit="x"
          min="0.5"
          max="2.0"
          step="0.1"
          number={config.fontWeightScale}
          onChange={(value) => onChange({ ...config, fontWeightScale: value })}
        />
      </section>

      {/* 02. Ícone */}
      <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
        <SectionTitle icon={<Sparkles className="w-3.5 h-3.5 text-[#632CE5]" />}>
          02. Ícone & Posição
        </SectionTitle>

        <SymbolPicker
          symbolId={config.symbolId}
          symbolPosition={config.symbolPosition}
          showPosition={hasIcon}
          onChange={(patch) => onChange({ ...config, ...patch })}
        />
        <p className="text-[9px] text-zinc-600 leading-snug">
          Cada ícone vira um bloco articulado próprio, antes ou depois das letras.
        </p>

        {config.symbolPosition === 'both' && config.symbolId !== 'none' && (
          <div className="space-y-2 p-3 rounded-lg border border-[var(--surface-container-high)] bg-[var(--surface-container-high)]/30">
            <label className="text-[9px] uppercase font-bold text-zinc-600 block">
              Ícone do Fim
            </label>
            <SymbolPicker
              symbolId={config.symbolIdRight ?? config.symbolId}
              symbolPosition={config.symbolPosition}
              showPosition={false}
              onChange={(patch) =>
                onChange({
                  ...config,
                  symbolIdRight:
                    'symbolId' in patch
                      ? patch.symbolId === 'none'
                        ? undefined
                        : patch.symbolId
                      : config.symbolIdRight,
                })
              }
            />
            <p className="text-[9px] text-zinc-600 leading-snug">
              Escolha um ícone diferente do início. O mesmo ícone repete nas duas pontas.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenSvgConverter}
          className="w-full py-2.5 rounded-lg border border-[var(--workbench-line)] text-[9px] font-black uppercase tracking-wide text-[var(--on-surface-variant)] hover:border-[#632CE5]/50 hover:text-[#632CE5] flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Ícone (PNG/JPG/SVG)
        </button>

        {config.customIconUrl && (
          <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)]">
            <img
              src={config.customIconUrl}
              alt="Ícone aplicado"
              className="w-9 h-9 object-contain rounded border border-[var(--workbench-line)] bg-white"
            />
            <span className="text-[10px] font-bold text-[var(--on-surface-variant)] flex-1">
              Ícone personalizado aplicado (substitui o símbolo).
            </span>
            <button
              type="button"
              onClick={() => onChange({ ...config, customIconUrl: undefined })}
              className="text-[9px] font-black uppercase tracking-wide text-red-500 hover:text-red-400 transition-colors cursor-pointer shrink-0"
            >
              Remover ícone
            </button>
          </div>
        )}
      </section>

      {/* 02. Corpo & Relevo */}
      <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
        <SectionTitle icon={<Box className="w-3.5 h-3.5 text-[#632CE5]" />}>
          03. Corpo & Relevo
        </SectionTitle>

        <RangeControl
          label="Espessura do Bloco"
          unit="mm"
          min="1.5"
          max="6"
          step="0.1"
          number={config.bodyThickness}
          onChange={(value) => onChange({ ...config, bodyThickness: value })}
        />

        <RangeControl
          label="Espessura do Relevo"
          unit="mm"
          min="0.8"
          max="4"
          step="0.2"
          number={config.reliefThickness}
          onChange={(value) => onChange({ ...config, reliefThickness: value })}
        />

        <div className="space-y-2">
          <label className="text-[9px] uppercase font-bold text-zinc-600 block">
            Camadas do Nome
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => onChange({ ...config, nameLayerCount: count })}
                className={`py-2.5 rounded-lg border text-[9px] font-black uppercase tracking-wide transition-all ${
                  config.nameLayerCount === count
                    ? 'border-[#632CE5] text-[#632CE5] bg-[#632CE5]/10'
                    : 'border-[var(--workbench-line)] text-[var(--on-surface-variant)] hover:border-[#632CE5]/40'
                }`}
              >
                {count} {count === 1 ? 'camada' : 'camadas'}
              </button>
            ))}
          </div>
          <p className="text-[9px] text-zinc-600 leading-snug">
            Cada camada extra vira um contorno colorido em volta da letra. Bloco + camadas do nome
            = até 4 cores.
          </p>
        </div>

        {config.nameLayerCount > 1 && (
          <RangeControl
            label="Degrau entre Camadas"
            unit="mm"
            min="0.2"
            max="1.5"
            step="0.1"
            number={config.nameLayerStep}
            onChange={(value) => onChange({ ...config, nameLayerStep: value })}
          />
        )}
      </section>

      {/* 03. Dobradiças */}
      <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
        <SectionTitle icon={<Waves className="w-3.5 h-3.5 text-[#632CE5]" />}>
          04. Dobradiças
        </SectionTitle>

        <RangeControl
          label="Folga entre Blocos"
          unit="mm"
          min="0.2"
          max="1.2"
          step="0.05"
          number={config.jointGap}
          onChange={(value) => onChange({ ...config, jointGap: value })}
        />

        <RangeControl
          label="Largura da Língua"
          unit="mm"
          min="2"
          max="5"
          step="0.1"
          number={config.tongueWidth}
          onChange={(value) => onChange({ ...config, tongueWidth: value })}
        />
        <p className="text-[9px] text-zinc-600 leading-snug -mt-2">
          O dedo com asas nasce no bloco da esquerda e entra na fenda aberta do bloco da
          direita; as asas atrás do lábio impedem a junta de desmontar depois de imprimir.
        </p>
      </section>

      {/* 04. Argola */}
      <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
        <SectionTitle icon={<Link2 className="w-3.5 h-3.5 text-[#632CE5]" />}>05. Argola</SectionTitle>

        <button
          type="button"
          onClick={() => onChange({ ...config, loopEnabled: !config.loopEnabled })}
          className="w-full flex items-center justify-between p-3 rounded-lg border border-[var(--surface-container-high)] bg-[var(--surface-container-high)]/50 hover:border-[#632CE5]/40 transition-all"
        >
          <span className="text-[9px] uppercase font-bold text-zinc-600">Ativar Argola</span>
          <div
            className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${
              config.loopEnabled
                ? 'bg-[#632CE5] border-[#632CE5]'
                : 'border-[var(--surface-container-high)]'
            }`}
          >
            {config.loopEnabled && <Check className="w-3 h-3 text-black" />}
          </div>
        </button>

        {config.loopEnabled && (
          <>
            <RangeControl
              label="Diâmetro do Furo"
              unit="mm"
              min="3"
              max="10"
              step="0.5"
              number={config.loopHoleDiameter}
              onChange={(value) => onChange({ ...config, loopHoleDiameter: value })}
            />
            <RangeControl
              label="Parede da Argola"
              unit="mm"
              min="1.2"
              max="4"
              step="0.1"
              number={config.loopWallThickness}
              onChange={(value) => onChange({ ...config, loopWallThickness: value })}
            />
          </>
        )}
      </section>

      {/* 05. Cores */}
      <section className="space-y-4 pt-4 border-t border-[var(--surface-container-high)]">
        <SectionTitle icon={<Palette className="w-3.5 h-3.5 text-[#632CE5]" />}>
          06. Cores do Modelo
        </SectionTitle>

        <div className="grid grid-cols-2 gap-2">
          <ColorField
            label="1. Bloco"
            value={config.baseColor}
            onChange={(color) => onChange({ ...config, baseColor: color })}
          />
          <ColorField
            label={config.nameLayerCount > 1 ? `${config.nameLayerCount + 1}. Nome (topo)` : '2. Nome em Relevo'}
            value={config.reliefColor}
            onChange={(color) => onChange({ ...config, reliefColor: color })}
          />
          {config.nameLayerCount === 2 && (
            <ColorField
              label="2. Camada de base do nome"
              value={config.reliefColor2 ?? '#F9FAFB'}
              onChange={(color) => onChange({ ...config, reliefColor2: color })}
            />
          )}
          {config.nameLayerCount > 2 && (
            <>
              <ColorField
                label="3. Camada do meio"
                value={config.reliefColor2 ?? '#F9FAFB'}
                onChange={(color) => onChange({ ...config, reliefColor2: color })}
              />
              <ColorField
                label="2. Camada de base do nome"
                value={config.reliefColor3 ?? '#632CE5'}
                onChange={(color) => onChange({ ...config, reliefColor3: color })}
              />
            </>
          )}
        </div>
        <p className="text-[9px] text-zinc-600 leading-snug">
          Ordem das cores, de cima para baixo: nome, camada do meio e camada de base. As camadas
          extras aparecem como contornos em volta das letras.
        </p>

        <div className="space-y-2">
          <label className="text-[9px] uppercase font-bold text-zinc-600 block">
            Paletas Recomendadas
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {PENCIL_COLOR_PALETTES.map((palette) => {
              const isSelected =
                config.baseColor.toLowerCase() === palette.baseColor.toLowerCase() &&
                config.reliefColor.toLowerCase() === palette.reliefColor.toLowerCase();

              return (
                <button
                  key={palette.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      baseColor: palette.baseColor,
                      reliefColor: palette.reliefColor,
                    })
                  }
                  className={`p-2 rounded-lg border flex flex-col items-center gap-1.5 transition-all text-center ${
                    isSelected
                      ? 'border-[#632CE5] bg-[#632CE5]/10'
                      : 'border-[var(--workbench-line)] hover:border-[#632CE5]/40'
                  }`}
                >
                  <div className="flex items-center -space-x-1.5">
                    <span
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: palette.baseColor }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white shadow-sm"
                      style={{ backgroundColor: palette.reliefColor }}
                    />
                  </div>
                  <span className="text-[9px] font-black uppercase truncate w-full">
                    {palette.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dimensões & Exportação */}
      <section className="space-y-3 pt-4 border-t border-[var(--surface-container-high)]">
        <div className="p-3 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1.5">
          <span className="text-[9px] uppercase font-bold text-zinc-600 block">Dimensões 3D</span>
          <DimensionRows dimX={dimensions.dimX} dimY={dimensions.dimY} dimZ={dimensions.dimZ} />
          <div className="flex items-center justify-between">
            <span className="text-[9px] uppercase font-bold text-zinc-600">
              Volume & Peso estimado
            </span>
            <span className="text-[10px] font-mono font-bold text-[#632CE5]">
              {dimensions.volumeCm3} cm³ • ~{dimensions.weightGrams}g PLA
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[9px] uppercase font-bold text-zinc-600">
              Tempo de impressão
            </span>
            <span className="text-[10px] font-mono font-bold text-[#632CE5]">
              ~{dimensions.printTimeMinutes} min
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onQuickDownloadSTL}
          disabled={exporting !== null}
          className="btn-primary"
        >
          <Download className="w-4 h-4" />
          {exporting === 'stl' ? 'Gerando STL…' : 'Baixar STL (peças soltas)'}
        </button>

        <button
          type="button"
          onClick={onQuickDownload3MF}
          disabled={exporting !== null}
          className="btn-primary"
        >
          <Download className="w-4 h-4" />
          {exporting === '3mf' ? 'Gerando 3MF…' : 'Baixar 3MF (Multicolor)'}
        </button>
      </section>
    </aside>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h3 className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black flex items-center gap-2">
      {icon}
      {children}
    </h3>
  );
}

function RangeControl({
  label,
  unit,
  min,
  max,
  step,
  number,
  onChange,
}: {
  label: string;
  unit: string;
  min: string;
  max: string;
  step: string;
  number: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center gap-3">
        <label className="text-[9px] uppercase font-bold text-zinc-600">{label}</label>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={number}
            onChange={(event) => onChange(Number(event.target.value))}
            className="w-16 px-2 py-1 bg-white border border-[var(--surface-container-high)] rounded text-[10px] font-mono text-right text-[#632CE5] focus:outline-none focus:border-[#632CE5] transition-colors"
          />
          <span className="text-[10px] font-mono text-[#632CE5]">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={number}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg appearance-none cursor-pointer"
      />
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
}) {
  return (
    <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] flex flex-col gap-1.5">
      <span className="text-[9px] uppercase font-bold text-zinc-600">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0 p-0"
        />
        <span className="text-[10px] font-mono font-bold text-[var(--workbench-text)] uppercase">
          {value}
        </span>
      </div>
    </div>
  );
}
