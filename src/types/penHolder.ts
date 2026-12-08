export type { Model3DDimensions } from './pencilTopper';
import type { Model3DDimensions } from './pencilTopper';

export interface PenHolderConfig {
  text: string;
  fontFamily: string;
  customFontName?: string;
  customFontBase64?: string;
  letterHeight: number;
  letterSpacing: number;
  fontWeightScale: number;

  /** Dilatação da silhueta do nome (mm) — define a "gordura" da peça. */
  outlineSize: number;
  /** Banda colorida no topo das paredes (mm). */
  rimThickness: number;

  /** Altura do extrude (mm). */
  cupHeight: number;
  wallThickness: number;
  floorThickness: number;

  /** 'tray' (padrão) = extrusão do nome com células; 'cup' = copo no formato do nome. */
  layout?: 'tray' | 'cup';
  /** Profundidade (Y) da peça, da frente para trás (mm). */
  trayDepth?: number;
  /** Altura extra das paredes traseiras/células acima da silhueta do nome (mm). */
  extraHeight?: number;
  /** Largura mínima de cada célula (mm); letras estreitas se juntam à vizinha. */
  minCellWidth?: number;

  baseColor: string;
  reliefColor: string;
  /** Cor da camada do meio do nome (usada quando nameLayerCount > 2). */
  reliefColor2?: string;
  /** Cor da camada de base do nome (usada quando nameLayerCount > 1). */
  reliefColor3?: string;
  /** Quantas camadas de cor o nome tem (1–3); cada extra vira um contorno em volta do nome. */
  nameLayerCount?: number;
  /** Degrau de dilatação entre as camadas do nome (mm). */
  nameLayerStep?: number;
}

export interface PenHolderDimensions extends Model3DDimensions {
  nameWidthMm: number;
  /** Quantas cascas disjuntas a silhueta gerou (letras separadas = peças separadas). */
  bodyCount: number;
  /** Margem interna efetiva da cavidade (outlineSize − cavityDilation), mm. */
  cavityMarginMm: number;
}

export interface GeneratedPenHolder {
  corpoMesh: import('three').Mesh;
  /** Camada de topo do nome (a última cor). */
  rimMesh: import('three').Mesh;
  /** Todas as camadas do nome, da base (mais larga) ao topo. */
  rimMeshes: import('three').Mesh[];
  dimensions: PenHolderDimensions;
}
