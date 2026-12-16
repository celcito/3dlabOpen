import * as THREE from 'three';
import { LampLightEffect } from '../types/lamp';

export interface LampLightEffectPreset {
  id: LampLightEffect;
  label: string;
  shortLabel: string;
  description: string;
  usesPrimaryColor: boolean;
  usesSecondaryColor: boolean;
  swatchBackground: string;
}

export const LAMP_LIGHT_EFFECT_PRESETS: LampLightEffectPreset[] = [
  {
    id: 'static',
    label: 'Cor Fixa',
    shortLabel: 'Fixa',
    description: 'Luz contínua na cor escolhida',
    usesPrimaryColor: true,
    usesSecondaryColor: false,
    swatchBackground: 'linear-gradient(90deg, #FFB347, #FDE68A)',
  },
  {
    id: 'rainbow',
    label: 'Arco-Íris',
    shortLabel: 'Arco-Íris',
    description: 'Ciclo contínuo de todo o espectro RGB',
    usesPrimaryColor: false,
    usesSecondaryColor: false,
    swatchBackground:
      'linear-gradient(90deg, #EF4444, #F59E0B, #22C55E, #06B6D4, #3B82F6, #A855F7, #EC4899)',
  },
  {
    id: 'gradient_fade',
    label: '2 Cores',
    shortLabel: '2 Cores',
    description: 'Transição suave entre duas cores',
    usesPrimaryColor: true,
    usesSecondaryColor: true,
    swatchBackground: 'linear-gradient(90deg, #FFB347, #A78BFA)',
  },
  {
    id: 'breathe',
    label: 'Respiração',
    shortLabel: 'Respiração',
    description: 'Pulso orgânico de brilho e profundidade',
    usesPrimaryColor: true,
    usesSecondaryColor: false,
    swatchBackground: 'linear-gradient(90deg, #1E1B4B, #38BDF8, #1E1B4B)',
  },
  {
    id: 'aurora',
    label: 'Aurora RGB',
    shortLabel: 'Aurora',
    description: 'Ondas entre ciano, esmeralda e violeta',
    usesPrimaryColor: false,
    usesSecondaryColor: false,
    swatchBackground: 'linear-gradient(90deg, #38BDF8, #34D399, #A78BFA, #F472B6)',
  },
  {
    id: 'candle',
    label: 'Chama Viva',
    shortLabel: 'Chama',
    description: 'Oscilação natural estilo vela ou lareira',
    usesPrimaryColor: true,
    usesSecondaryColor: false,
    swatchBackground: 'linear-gradient(90deg, #EA580C, #FBBF24, #F97316)',
  },
  {
    id: 'party_step',
    label: 'Ciclo RGB',
    shortLabel: 'Ciclo RGB',
    description: 'Troca rítmica por cores vibrantes',
    usesPrimaryColor: false,
    usesSecondaryColor: false,
    swatchBackground:
      'linear-gradient(90deg, #EF4444 0%, #EF4444 25%, #22C55E 25%, #22C55E 50%, #3B82F6 50%, #3B82F6 75%, #EC4899 75%)',
  },
];

// Pre-allocated palettes & scratch colors for zero-GC per-frame animation
const AURORA_STOPS = [
  new THREE.Color('#38BDF8'),
  new THREE.Color('#34D399'),
  new THREE.Color('#A78BFA'),
  new THREE.Color('#F472B6'),
  new THREE.Color('#60A5FA'),
];

const PARTY_STOPS = [
  new THREE.Color('#EF4444'),
  new THREE.Color('#F59E0B'),
  new THREE.Color('#22C55E'),
  new THREE.Color('#06B6D4'),
  new THREE.Color('#3B82F6'),
  new THREE.Color('#A855F7'),
  new THREE.Color('#EC4899'),
];

const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _warmEmber = new THREE.Color('#FF6B1A');
const _hslScratch = { h: 0, s: 0, l: 0 };

function smoothstep01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Computes real-time RGB color and intensity multiplier without allocating new objects.
 * Designed for software & hardware WebGL loops driven by integrated elapsed seconds.
 */
export function computeAnimatedRgbState(
  effect: LampLightEffect,
  phaseTimeSec: number,
  primaryHex: string,
  secondaryHex: string,
  outColor: THREE.Color
): { intensityMultiplier: number } {
  switch (effect) {
    case 'rainbow': {
      const hue = ((phaseTimeSec * 0.14) % 1 + 1) % 1;
      outColor.setHSL(hue, 0.94, 0.56);
      return { intensityMultiplier: 1.0 };
    }

    case 'gradient_fade': {
      _colorA.set(primaryHex);
      _colorB.set(secondaryHex);
      const blend = 0.5 - 0.5 * Math.cos(phaseTimeSec * Math.PI * 0.55);
      outColor.copy(_colorA).lerp(_colorB, blend);
      return { intensityMultiplier: 1.0 };
    }

    case 'breathe': {
      _colorA.set(primaryHex);
      _colorA.getHSL(_hslScratch);
      const wave = 0.5 - 0.5 * Math.cos(phaseTimeSec * 1.6);
      const intensityMultiplier = 0.22 + 0.96 * wave;
      // Slightly enrich saturation at low brightness for realistic LED dimming feel
      const sat = Math.min(1, _hslScratch.s + (1 - wave) * 0.12);
      const light = Math.max(0.32, Math.min(0.68, _hslScratch.l * (0.85 + 0.2 * wave)));
      outColor.setHSL(_hslScratch.h, sat, light);
      return { intensityMultiplier };
    }

    case 'aurora': {
      const scaled = ((phaseTimeSec * 0.36) % AURORA_STOPS.length + AURORA_STOPS.length) % AURORA_STOPS.length;
      const idxA = Math.floor(scaled);
      const idxB = (idxA + 1) % AURORA_STOPS.length;
      const frac = 0.5 - 0.5 * Math.cos((scaled - idxA) * Math.PI);
      outColor.copy(AURORA_STOPS[idxA]).lerp(AURORA_STOPS[idxB], frac);
      const shimmer = 0.9 + 0.14 * Math.sin(phaseTimeSec * 1.9 + 0.6);
      return { intensityMultiplier: shimmer };
    }

    case 'candle': {
      _colorA.set(primaryHex);
      const flicker =
        0.82 +
        0.11 * Math.sin(phaseTimeSec * 5.7) +
        0.07 * Math.sin(phaseTimeSec * 11.3 + 1.1) +
        0.05 * Math.cos(phaseTimeSec * 17.9 + 2.4);
      const emberMix = Math.max(0, Math.min(0.45, (1.0 - flicker) * 1.6));
      outColor.copy(_colorA).lerp(_warmEmber, emberMix);
      return { intensityMultiplier: Math.max(0.55, Math.min(1.18, flicker)) };
    }

    case 'party_step': {
      const beatRate = phaseTimeSec * 1.25;
      const total = PARTY_STOPS.length;
      const wrapped = ((beatRate % total) + total) % total;
      const idxA = Math.floor(wrapped);
      const idxB = (idxA + 1) % total;
      const local = wrapped - idxA;
      // Hold each vivid color for 72% of the beat, then transition smoothly over 28%
      const transition = local < 0.72 ? 0 : smoothstep01((local - 0.72) / 0.28);
      outColor.copy(PARTY_STOPS[idxA]).lerp(PARTY_STOPS[idxB], transition);
      const pulse = local < 0.18 ? 1.12 - local * 0.5 : 1.0;
      return { intensityMultiplier: pulse };
    }

    case 'static':
    default: {
      outColor.set(primaryHex);
      return { intensityMultiplier: 1.0 };
    }
  }
}
