export type { Model3DDimensions } from './pencilTopper';

export interface FlexiNameConfig {
  /** Nome; os espaços são removidos porque cada letra é uma peça. */
  text: string;
  /** Família de letras, igual à do Chaveiro com Nome. */
  fontFamily: string;
  /** Altura da fonte das letras (mm). */
  letterHeight: number;
  /** Espessura do bloco de cada letra (mm). */
  bodyThickness: number;
  /** Altura do relevo por cima do bloco (mm). */
  reliefThickness: number;
  /** Cor do bloco. */
  baseColor: string;
  /** Cor da camada de topo do nome. */
  reliefColor: string;
  /** Cor da camada do meio do nome (com 3 camadas). */
  reliefColor2?: string;
  /** Cor da camada de base do nome (com 2 ou 3 camadas). */
  reliefColor3?: string;
  /** Camadas do relevo (1 a 3). */
  nameLayerCount: number;
  /** Degrau (mm) entre os contornos das camadas do nome. */
  nameLayerStep: number;
  /** Folga entre letras vizinhas (mm). */
  jointGap: number;
  /** Diâmetro do pino da dobradiça (mm). */
  pinDiameter: number;
  loopEnabled: boolean;
  loopHoleDiameter: number;
  loopWallThickness: number;
}

export interface FlexiReliefLayer {
  name: string;
  geometry: import('three').BufferGeometry;
  color: string;
}

export interface FlexiLink {
  name: string;
  /** Bloco da letra, já com as dobradiças. */
  block: import('three').BufferGeometry;
  /** Camadas do relevo, da base (mais larga) para o topo. */
  relief: FlexiReliefLayer[];
}

export interface GeneratedFlexiName {
  links: FlexiLink[];
  dimensions: import('./pencilTopper').Model3DDimensions;
}
