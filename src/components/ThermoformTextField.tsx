import React, { useState } from 'react';
import { Type } from 'lucide-react';
import type { ThermoformConfig } from '../types/thermoform';
import { getAvailableFonts, loadFont } from '../lib/cookie-cutter/textToShape';
import { textToConnectedSvg, type TextFontLike } from '../lib/thermoform/textOutline';

interface ThermoformTextFieldProps {
  config: ThermoformConfig;
  onChange: (newConfig: ThermoformConfig) => void;
}

/** Texto → forma do kit (letras unidas num único contorno, vira `svgPathData`). */
export const ThermoformTextField: React.FC<ThermoformTextFieldProps> = ({ config, onChange }) => {
  const fonts = getAvailableFonts();
  const [text, setText] = useState('');
  const [fontName, setFontName] = useState(fonts[0]);
  const [bridge, setBridge] = useState(0.04);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const font = (await loadFont(fontName)) as TextFontLike;
      const svg = textToConnectedSvg(font, text, bridge);
      if (svg) onChange({ ...config, svgPathData: svg });
      else setError('Não foi possível gerar a forma deste texto.');
    } catch {
      setError('Falha ao carregar a fonte.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 p-3 rounded-lg border border-[var(--workbench-line)]">
      <span className="flex items-center gap-1.5 text-[9px] uppercase font-bold text-zinc-600">
        <Type className="w-3 h-3" /> Texto como forma
      </span>
      <input
        type="text"
        value={text}
        maxLength={24}
        placeholder="Ex.: AMOR"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && apply()}
        className="w-full px-2 py-1.5 bg-white border border-[var(--surface-container-high)] rounded text-[11px] focus:outline-none focus:border-[#632CE5]"
      />
      <div className="grid grid-cols-2 gap-2">
        <select
          value={fontName}
          onChange={(e) => setFontName(e.target.value)}
          className="px-2 py-1.5 bg-white border border-[var(--surface-container-high)] rounded text-[10px]"
        >
          {fonts.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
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
      </div>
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
