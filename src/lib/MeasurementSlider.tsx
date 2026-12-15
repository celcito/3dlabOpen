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
  accentColor?: string; // e.g. 'accent-sky-500'
  textColor?: string; // e.g. 'text-sky-400'
  precisionIn?: number;
  precisionMm?: number;
  helperText?: string;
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
  accentColor = 'accent-sky-500',
  textColor = 'text-sky-400',
  precisionIn = 2,
  precisionMm = 1,
  helperText,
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
      onChangeMm(Number(val.toFixed(1)));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <label htmlFor={id} className="font-medium text-neutral-400">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <span className={`font-mono ${textColor} font-semibold text-xs`}>
            {formatMeasurement(valueMm, unit, isInch ? precisionIn : precisionMm)}
          </span>
          {isInch && (
            <span className="text-[10px] text-neutral-500 font-mono">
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
          className={`flex-1 ${accentColor} h-1.5 bg-neutral-800 rounded-lg cursor-pointer`}
        />
        <div className="relative w-16 shrink-0">
          <input
            type="number"
            min={displayMin}
            max={displayMax}
            step={displayStep}
            value={displayVal}
            onChange={handleNumberChange}
            className="w-full text-right font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-200 focus:border-sky-500 focus:outline-hidden"
          />
        </div>
      </div>

      {helperText && (
        <p className="text-[10px] text-neutral-400 leading-tight">{helperText}</p>
      )}
    </div>
  );
};
