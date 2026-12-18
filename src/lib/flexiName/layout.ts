/** Margem mínima do bloco em volta da letra (mm). */
export const MIN_BLOCK_PADDING_MM = 2.5;

/** Margem do bloco em volta da letra: garante parede para o relevo e a dobradiça. */
export function blockPaddingMm(tongueWidth: number): number {
  return Math.max(MIN_BLOCK_PADDING_MM, tongueWidth * 0.8);
}

/**
 * Degrau (mm) entre as camadas do relevo.
 * O contorno extra não pode passar da margem do bloco, senão a letra encosta na borda.
 * `baseDilationMm` é o contorno que já existe em todas as camadas (espessura da fonte).
 */
export function reliefLayerStepMm(
  layerCount: number,
  step: number,
  pad: number,
  baseDilationMm = 0
): number {
  if (layerCount <= 1) return 0;
  const maxExtraMm = Math.max(0, pad - 0.6 - baseDilationMm);
  return Math.min(Math.max(0.2, step), maxExtraMm / (layerCount - 1));
}

/**
 * Devolve o X do canto esquerdo de cada bloco.
 * Cada bloco já inclui a sua margem e fica a `gap` mm do seguinte.
 */
export function layoutBlocks(widths: number[], gap: number): number[] {
  const xs: number[] = [];
  let cursor = 0;
  for (const width of widths) {
    xs.push(cursor);
    cursor += width + gap;
  }
  return xs;
}

/** X do eixo da dobradiça entre um bloco e o seguinte. */
export function jointXMm(x: number, width: number, gap: number): number {
  return x + width + gap / 2;
}

/** Comprimento total do nome, da esquerda do primeiro bloco à direita do último. */
export function totalLengthMm(widths: number[], gap: number): number {
  if (widths.length === 0) return 0;
  return widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
}
