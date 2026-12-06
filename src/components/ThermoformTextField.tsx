import React, { useState } from 'react';
import { Type } from 'lucide-react';
import type { ThermoformConfig } from '../types/thermoform';
import { FONT_CATALOG } from '../lib/letterBox/presets';
import { textToRasterSvg } from '../lib/thermoform/textRaster';
import { FontPicker } from './FontPicker';

interface ThermoformTextFieldProps {
  config: ThermoformConfig;
  onChange: (newConfig: ThermoformConfig) => void;
}

/** Texto → forma do kit (mesma biblioteca de fontes do chaveiro; letras unidas num único contorno). */
export const ThermoformTextField: React.FC<ThermoformTextFieldProps> = ({ config, onChange }) => {
  const [text, setText] = useState('');
  const [fontFamily, setFontFamily] = useState(FONT_CATALOG[0].id);
  const [customFontName, setCustomFontName] = useState<string | undefined>();
  const [bridge, setBridge] = useState(0.04);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const svg = await textToRasterSvg(text, fontFamily, bridge);
      if (svg) onChange({ ...config, svgPathData: svg });
      else setError('Não foi possível gerar a forma deste texto.');
    } catch {
      setError('Falha ao gerar a forma. Tente outra fonte.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 p-3 rounded-lg border border-[var(--workbench-line)]">
      <span className="flex items-center gap-1.5 text-[9px] uppercase font-bold text-zinc-600">
        <Type className="w-3 h-3" /> Texto como forma
      </span>
      <textarea
        value={text}
        rows={2}
        maxLength={40}
        placeholder={'Ex.: AMOR\nEnter para uma linha abaixo'}
        onChange={(e) => setText(e.target.value)}
        className="w-full px-2 py-1.5 bg-white border border-[var(--surface-container-high)] rounded text-[11px] font-bold focus:outline-none focus:border-[#632CE5] resize-none"
      />
      <FontPicker
        fontFamily={fontFamily}
        customFontName={customFontName}
        onChange={(patch) => {
          setFontFamily(patch.fontFamily);
          setCustomFontName(patch.customFontName);
        }}
      />
      <label className="flex flex-col text-[9px] uppercase font-bold text-zinc-600">
        Ponte entre letras
        <input
          type="range"
          min={0}
          max={0.15}
          step={0.01}
          value={bridge}
          onChange={(e) => setBridge(Number(e.target.value))}
          className="accent-[#632CE5]"
        />
      </label>
      <button
        type="button"
        onClick={apply}
        disabled={busy || !text.trim()}
        className="w-full p-2 rounded-lg border border-[#632CE5]/40 text-[10px] uppercase font-bold text-[#632CE5] hover:bg-[#632CE5]/10 disabled:opacity-50"
      >
        {busy ? 'Gerando…' : 'Usar texto como forma'}
      </button>
      {error && <p className="text-[9px] text-red-600 font-bold">{error}</p>}
    </div>
  );
};
