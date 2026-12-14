export type { Model3DDimensions } from './pencilTopper';

export interface FlexiNameConfig {
  /** Nome; os espaços são removidos porque cada letra é uma peça. */
  text: string;
  /** Altura das maiúsculas (mm). */
  letterHeight: number;
  /** Espessura da peça (mm). */
  bodyThickness: number;
  /** Folga entre letras vizinhas (mm). */
  jointGap: number;
  /** Diâmetro do pino da dobradiça (mm). */
  pinDiameter: number;
  loopEnabled: boolean;
  loopHoleDiameter: number;
  loopWallThickness: number;
  baseColor: string;
}

export interface GeneratedFlexiName {
  links: { name: string; geometry: import('three').BufferGeometry }[];
  dimensions: import('./pencilTopper').Model3DDimensions;
}
