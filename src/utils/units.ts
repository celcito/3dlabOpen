export type MeasurementUnit = 'mm' | 'in';

export const MM_PER_INCH = 25.4;

/**
 * Converts a canonical millimeter value to the display unit.
 */
export function mmToDisplay(mm: number, unit: MeasurementUnit, precision?: number): number {
  if (unit === 'in') {
    const val = mm / MM_PER_INCH;
    const p = precision !== undefined ? precision : 2;
    return Number(val.toFixed(p));
  }
  const p = precision !== undefined ? precision : 1;
  return Number(mm.toFixed(p));
}

/**
 * Converts a user-input display value in the given unit back to millimeters.
 */
export function displayToMm(displayVal: number, unit: MeasurementUnit): number {
  if (unit === 'in') {
    return Number((displayVal * MM_PER_INCH).toFixed(2));
  }
  return Number(displayVal.toFixed(1));
}

/**
 * Formats a millimeter value with its active unit suffix.
 */
export function formatMeasurement(mm: number, unit: MeasurementUnit, precision?: number): string {
  if (unit === 'in') {
    const val = mm / MM_PER_INCH;
    const p = precision !== undefined ? precision : 2;
    return `${val.toFixed(p)} in`;
  }
  const p = precision !== undefined ? precision : 1;
  return `${mm.toFixed(p)} mm`;
}

/**
 * Formats a measurement showing both units (e.g., "8.46 in (215 mm)" or "215 mm (8.46 in)").
 */
export function formatDualMeasurement(mm: number, unit: MeasurementUnit): string {
  const inches = (mm / MM_PER_INCH).toFixed(2);
  const mms = mm.toFixed(1);
  if (unit === 'in') {
    return `${inches} in (${mms} mm)`;
  }
  return `${mms} mm (${inches} in)`;
}
