import { parse, type Font } from 'opentype.js';

export interface FontOption {
  id: string;
  name: string;
  url: string;
}

export const BUILTIN_FONTS: FontOption[] = [
  { id: 'Anton', name: 'Anton (Recomendado)', url: '/fonts/Anton.ttf' },
  { id: 'BebasNeue', name: 'Bebas Neue (Condensado)', url: '/fonts/BebasNeue.ttf' },
  { id: 'Oswald', name: 'Oswald (Moderno)', url: '/fonts/Oswald.ttf' },
  { id: 'Poppins', name: 'Poppins (Geométrico / Redondo)', url: '/fonts/Poppins.ttf' },
];

// In-memory cache for parsed opentype fonts
const fontCache = new Map<string, Font>();

/**
 * Load and parse a font by ID or URL.
 */
export async function loadFont(fontId: string, customBuffer?: ArrayBuffer | null): Promise<Font> {
  if (customBuffer) {
    const customKey = `custom_${fontId}`;
    if (fontCache.has(customKey)) {
      return fontCache.get(customKey)!;
    }
    const font = parse(customBuffer);
    fontCache.set(customKey, font);
    return font;
  }

  if (fontCache.has(fontId)) {
    return fontCache.get(fontId)!;
  }

  const option = BUILTIN_FONTS.find(f => f.id === fontId) || BUILTIN_FONTS[0];
  const response = await fetch(option.url);
  if (!response.ok) {
    throw new Error(`Falha ao carregar fonte ${option.name}`);
  }
  const buffer = await response.arrayBuffer();
  const font = parse(buffer);
  fontCache.set(fontId, font);
  return font;
}

/**
 * Read uploaded font file (TTF / OTF) into an ArrayBuffer.
 */
export async function parseUploadedFontFile(file: File): Promise<{ name: string; buffer: ArrayBuffer; font: Font }> {
  const buffer = await file.arrayBuffer();
  const font = parse(buffer);
  const name = font.names.fontFamily?.en || file.name.replace(/\.[^/.]+$/, '');
  return { name, buffer, font };
}
