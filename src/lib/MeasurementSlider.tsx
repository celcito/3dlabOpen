import React from 'react';
import { MeasurementUnit, mmToDisplay, displayToMm, formatMeasurement } from '../utils/units';

interface MeasurementSliderProps {
  id: string;
  label: string;
  valueMm: number;
  minMm: number;
  maxMm: number;
  stepMm: number;
  stepIn?: number;
  unit: MeasurementUnit;
  precisionIn?: number;
  precisionMm?: number;
  helperText?: string;
  customDisplayValue?: string;
  onChangeMm: (newMm: number) => void;
}

export const MeasurementSlider: React.FC<MeasurementSliderProps> = ({
  id,
  label,
  valueMm,
  minMm,
  maxMm,
  stepMm,
  stepIn = 0.05,
  unit,
  precisionIn = 2,
  precisionMm = 1,
  helperText,
  customDisplayValue,
  onChangeMm,
}) => {
  const isInch = unit === 'in';

  // Calculate limits and current display value
  const displayVal = isInch
    ? mmToDisplay(valueMm, 'in', precisionIn)
    : mmToDisplay(valueMm, 'mm', precisionMm);

  const displayMin = isInch
    ? mmToDisplay(minMm, 'in', precisionIn)
    : minMm;

  const displayMax = isInch
    ? mmToDisplay(maxMm, 'in', precisionIn)
    : maxMm;

  const displayStep = isInch ? stepIn : stepMm;

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = Number(e.target.value);
    if (isInch) {
      const convertedMm = displayToMm(rawVal, 'in');
      onChangeMm(convertedMm);
    } else {
      onChangeMm(rawVal);
    }
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (isNaN(val)) return;
    if (isInch) {
      onChangeMm(displayToMm(val, 'in'));
    } else {
      onChangeMm(Number(val.toFixed(precisionMm)));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[9px] uppercase font-bold text-zinc-600">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[#632CE5] font-bold text-[11px]">
            {customDisplayValue ??
              formatMeasurement(valueMm, unit, isInch ? precisionIn : precisionMm)}
          </span>
          {isInch && (
            <span className="text-[10px] text-zinc-500 font-mono">
              ({valueMm} mm)
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          id={id}
          type="range"
          min={displayMin}
          max={displayMax}
          step={displayStep}
          value={displayVal}
          onChange={handleSliderChange}
          className="flex-1 accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg appearance-none cursor-pointer"
        />
        <div className="relative w-16 shrink-0">
          <input
            type="number"
            min={displayMin}
            max={displayMax}
            step={displayStep}
            value={displayVal}
            onChange={handleNumberChange}
            className="w-full text-right font-mono text-[10px] font-bold px-2 py-1 rounded bg-white border border-[var(--surface-container-high)] text-[#632CE5] focus:outline-none focus:border-[#632CE5] transition-colors"
          />
        </div>
      </div>

      {helperText && (
        <p className="text-[10px] text-[var(--on-surface-variant)] leading-tight">{helperText}</p>
      )}
    </div>
  );
};
