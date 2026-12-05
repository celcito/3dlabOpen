import { TEXT_STYLE_PRESETS } from "../textStyles";
import { KEYCHAIN_THEME_PRESETS } from "../keychain/themePresets";

export interface TopperColorPreset {
  id: string;
  name: string;
  emoji: string;
  description: string;
  /** Cor de fundo/placa (baseColor do chaveiro). */
  baseColor: string;
  /** Cor do relevo/nome (reliefColor do chaveiro). */
  reliefColor: string;
}

/**
 * Paletas de duas cores do "Chaveiro com Nome" (estilos prontos + temas),
 * reaproveitadas no topo de bolo: a base vira placa/borda/hastes e o relevo vira texto.
 * Presets com a mesma dupla de cores são descartados para não repetir o swatch.
 */
export const TOPPER_COLOR_PRESETS: TopperColorPreset[] = (() => {
  const presets: TopperColorPreset[] = [
    ...TEXT_STYLE_PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      emoji: preset.emoji,
      description: preset.description,
      baseColor: preset.baseColor,
      reliefColor: preset.reliefColor,
    })),
    ...KEYCHAIN_THEME_PRESETS.map((preset) => ({
      id: `chaveiro-${preset.id}`,
      name: preset.name,
      emoji: preset.emoji,
      description: preset.description,
      baseColor: preset.patch.baseColor,
      reliefColor: preset.patch.reliefColor,
    })),
  ];

  const seen = new Set<string>();
  return presets.filter((preset) => {
    const key = `${preset.baseColor.toLowerCase()}|${preset.reliefColor.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
})();

/** Aplica a paleta nos campos de cor da placa, deixando o tema predefinido sem seleção. */
export function colorPresetPatch(preset: TopperColorPreset) {
  return {
    plateColor: preset.baseColor,
    textColor: preset.reliefColor,
    borderColor: preset.baseColor,
    stickColor: preset.baseColor,
    // Paleta é lisa: o texto volta a ter uma cor só, como antes de um estilo 3D.
    textReliefColor: "",
    theme: "",
  };
}
