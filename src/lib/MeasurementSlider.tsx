import React from 'react';
import { formatMeasurement } from '../utils/units';

interface MeasurementSliderProps {
  id: string;
  label: string;
  valueMm: number;
  minMm: number;
  maxMm: number;
  stepMm: number;
  unit: 'mm' | 'in';
  accentColor?: string;
  textColor?: string;
  className?: string;
  onChangeMm: (value: number) => void;
}

export const MeasurementSlider: React.FC<MeasurementSliderProps> = ({
  id,
  label,
  valueMm,
  minMm,
  maxMm,
  stepMm,
  unit,
  accentColor = 'accent-emerald-500',
  textColor = 'text-emerald-400',
  className = '',
  onChangeMm,
}) => {
  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[11px] font-medium text-neutral-300">
          {label}
        </label>
        <span className={`text-[11px] font-mono tabular-nums font-bold ${textColor}`}>
          {formatMeasurement(valueMm, unit)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={minMm}
        max={maxMm}
        step={stepMm}
        value={valueMm}
        onChange={(e) => onChangeMm(Number(e.target.value))}
        className={`w-full h-1.5 bg-neutral-800 rounded-lg cursor-pointer ${accentColor}`}
      />
    </div>
  );
};
