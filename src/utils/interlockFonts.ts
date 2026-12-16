import { loadDraftingFont, type DraftingTextFont } from './fontLoader';
import type { InterlockModelConfig } from '../types/interlock';

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function resolveFont(
  family: string,
  customName?: string,
  base64?: string
): Promise<DraftingTextFont> {
  const buffer = base64 ? base64ToArrayBuffer(base64) : null;
  let font = await loadDraftingFont(family, buffer, customName);
  if (!font) font = await loadDraftingFont('Anton');
  if (!font) throw new Error('Fonte indisponível');
  return font;
}

/**
 * Carrega as fontes da letra inicial e do nome (catálogo, locais ou upload).
 */
export async function loadInterlockFonts(config: InterlockModelConfig): Promise<{
  fontInitial: DraftingTextFont;
  fontName: DraftingTextFont;
}> {
  const [fontInitial, fontName] = await Promise.all([
    resolveFont(config.initialFontFamily, config.initialFontCustomName, config.initialFontBase64),
    resolveFont(config.nameFontFamily, config.nameFontCustomName, config.nameFontBase64),
  ]);
  return { fontInitial, fontName };
}
