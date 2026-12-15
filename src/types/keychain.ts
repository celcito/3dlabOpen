export type { Model3DDimensions } from './pencilTopper';

/** Formato da tag: o desenho é a própria borda da peça, com o nome dentro. */
export type TagShape = 'bone' | 'fish' | 'cat' | 'dog' | 'bear' | 'rabbit';

export interface KeychainConfig {
  text: string;
  fontFamily: string;
  customFontName?: string;
  customFontBase64?: string;
  letterHeight: number;
  letterSpacing: number;
  fontWeightScale: number;

  symbolId: string;
  symbolPosition: 'left' | 'right' | 'both';
  /** Ícone do fim quando a posição é "ambos"; vazio = o mesmo do início. */
  symbolIdRight?: string;
  customIconUrl?: string;

  outlineSize: number;
  bodyThickness: number;
  reliefThickness: number;

  baseColor: string;
  /** Cor da camada de topo do nome. */
  reliefColor: string;
  /** Cor da camada intermediária do nome (usada com 3 camadas de nome). */
  reliefColor2?: string;
  /** Cor da camada de base do nome (usada com 2 ou 3 camadas de nome). */
  reliefColor3?: string;
  /** Camadas do nome (1 a 3). Com o corpo, o modelo chega a 4 camadas/cores. */
  nameLayerCount: number;
  /** Degrau (mm) entre os contornos das camadas do nome. */
  nameLayerStep: number;
  /** Espaçamento (mm) entre as linhas do nome quando o texto tem pulo de linha. */
  nameLineSpacing: number;

  loopEnabled: boolean;
  /** Posição da argola: lados, topo central ou base central. */
  loopSide: 'left' | 'right' | 'top' | 'bottom';
  loopHoleDiameter: number;
  loopWallThickness: number;
  /** Engrossa o disco em volta do furo (reforço para paredes finas e pontas de tag). */
  loopBoss?: boolean;
  /** Folga (mm) entre a borda do furo da argola e a letra mais próxima. */
  loopLetterGap: number;
  /** Fator de folga do ícone em relação ao tamanho da letra (1 = ícone muito afastado). */
  symbolGapFactor: number;
  /** Ícone como peça separada do nome, com argola no início do ícone e no fim do nome. */
  symbolSeparated: boolean;
  /** Corpo em formato de tag (osso, peixinho ou bicho) com o nome dentro e argola no topo. */
  tagShape?: TagShape;
}

export interface GeneratedKeychain {
  baseMesh: import('three').Mesh;
  /** Camadas do nome, da base (mais larga) para o topo (relevo visível). */
  reliefMeshes: import('three').Mesh[];
  dimensions: import('./pencilTopper').Model3DDimensions;
}
