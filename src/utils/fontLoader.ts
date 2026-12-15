import type { Font } from 'opentype.js';

export interface BuiltinFont {
  id: string;
  name: string;
  url: string;
}

/** Fontes locais disponíveis para o texto personalizado das réguas. */
export const BUILTIN_FONTS: BuiltinFont[] = [
  { id: 'Roboto', name: 'Roboto', url: '/roboto.ttf' },
  { id: 'Pricedown', name: 'Pricedown (GTA)', url: '/fonts/Pricedown Bl.otf' },
  { id: 'SEGA LOGO FONT', name: 'SEGA Logo', url: '/fonts/SEGA Logo Font.ttf' },
  { id: 'Pokemon Solid', name: 'Pokemon Solid', url: '/fonts/Pokemon Solid.ttf' },
  { id: 'Pokemon Hollow', name: 'Pokemon Hollow', url: '/fonts/Pokemon Hollow.ttf' },
  { id: 'Super Mario 256', name: 'Super Mario 256', url: '/fonts/Super Mario 256.ttf' },
];

const fontCache = new Map<string, Promise<Font | null>>();

/** Carrega e faz o parse de uma fonte local para uso no opentype.js. */
export function loadBuiltinFont(id: string): Promise<Font | null> {
  const cached = fontCache.get(id);
  if (cached) return cached;

  const promise = (async () => {
    const entry = BUILTIN_FONTS.find((f) => f.id === id) ?? BUILTIN_FONTS[0];
    if (!entry) return null;
    try {
      const res = await fetch(entry.url);
      if (!res.ok) return null;
      const buffer = await res.arrayBuffer();
      const mod: any = await import('opentype.js');
      const ot = mod.default ?? mod;
      return ot.parse(buffer) as Font;
    } catch {
      return null;
    }
  })();

  fontCache.set(id, promise);
  return promise;
}
