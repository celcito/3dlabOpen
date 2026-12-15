import type { KeychainConfig } from "../../types/keychain";
import { DEFAULT_KEYCHAIN_CONFIG } from "../keychain/presets";
import type { TopperConfig } from "./cakeTopperGeometry";

/**
 * Config do chaveiro usada só para gerar o texto 3D da placa principal: mesma
 * fonte, peso, contorno, corpo, relevo, camadas e espaçamentos das plaquinhas
 * de nome — sem argola nem símbolo.
 */
/** Fator (≤ 1) para o texto caber na largura útil da placa, como no bicho. */
export function plateTextFitScale(textWidthMm: number, plateWidthMm: number): number {
  if (!(textWidthMm > 0) || !(plateWidthMm > 0)) return 1;
  return Math.min(1, (plateWidthMm * 0.88) / textWidthMm);
}

export function plateTextConfig(
  topper: TopperConfig,
  text: string = topper.text,
  heightMm: number = topper.fontSize
): KeychainConfig {
  const relief = topper.textReliefColor || topper.textColor;
  return {
    ...DEFAULT_KEYCHAIN_CONFIG,
    text,
    fontFamily: topper.textFontFamily,
    customFontName: topper.textCustomFontName,
    customFontBase64: topper.textCustomFontBase64,
    letterHeight: heightMm,
    letterSpacing: topper.letterSpacing,
    fontWeightScale: topper.textFontWeightScale,
    outlineSize: topper.textOutlineSize,
    bodyThickness: topper.textBodyThickness,
    reliefThickness: topper.textThickness,
    nameLineSpacing: topper.textLineSpacing,
    baseColor: topper.textColor,
    reliefColor: relief,
    reliefColor2: topper.textReliefColor2 || relief,
    reliefColor3: topper.textReliefColor3 || relief,
    nameLayerCount: topper.textLayerCount,
    nameLayerStep: topper.textLayerStep,
    symbolId: "none",
    symbolPosition: "right",
    symbolSeparated: false,
    loopEnabled: false,
    tagShape: undefined,
  };
}
