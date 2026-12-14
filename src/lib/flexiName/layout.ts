/** Altura mínima da barra que liga as letras (mm). */
export const MIN_BAR_HEIGHT_MM = 5;

/** Altura da barra: o pino tem de caber com parede em volta. */
export function barHeightMm(pinDiameter: number): number {
  return Math.max(MIN_BAR_HEIGHT_MM, pinDiameter + 2);
}

/** Ponta da barra que sobra de cada lado da letra (mm), onde fica a dobradiça. */
export function linkTabMm(pinDiameter: number): number {
  return pinDiameter * 1.2 + 0.8;
}

/**
 * Devolve o X do canto esquerdo da tinta de cada letra.
 * Cada letra tem uma barra com `tab` mm em cada ponta e um `gap` até à seguinte.
 */
export function layoutLinks(widths: number[], tab: number, gap: number): number[] {
  const xs: number[] = [];
  let cursor = 0;
  for (const width of widths) {
    xs.push(cursor + tab);
    cursor += width + 2 * tab + gap;
  }
  return xs;
}

/** X do eixo da dobradiça entre uma letra e a seguinte. */
export function jointXMm(x: number, width: number, tab: number, gap: number): number {
  return x + width + tab + gap / 2;
}

/** Comprimento total do nome, da ponta esquerda da primeira barra à direita da última. */
export function totalLengthMm(widths: number[], tab: number, gap: number): number {
  if (widths.length === 0) return 0;
  return widths.reduce((sum, width) => sum + width + 2 * tab, 0) + gap * (widths.length - 1);
}
