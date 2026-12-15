/** Formata uma medida em mm para a unidade escolhida (mm ou polegadas). */
export function formatMeasurement(mm: number, unit: 'mm' | 'in'): string {
  if (unit === 'in') {
    return `${(mm / 25.4).toFixed(2)}"`;
  }
  return `${mm.toFixed(1)} mm`;
}
