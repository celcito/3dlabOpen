/** Caixa absoluta do modelo: limites em x, y e z. */
export interface JointBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface FlexiJointInput {
  /** Espessura total do bloco (T = thickness + 2 * baseBevel). */
  totalThickness: number;
  /** Largura da língua em Y. */
  tongueWidth: number;
  /** Folga face-a-face entre os dois blocos. */
  jointGap: number;
  /** Altura do bloco (h). */
  blockHeight: number;
  /** X da face direita do bloco da esquerda (R). */
  rightFace: number;
}

export interface FlexiJointParts {
  clear: number;
  roofT: number;
  plateT: number;
  lipT: number;
  headLen: number;
  root: number;
  headW: number;
  tongue: JointBox;
  head: JointBox;
  throat: JointBox;
  chamber: JointBox;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Trava por forma da junta: a língua com cabeça nasce no bloco da esquerda e
 * entra num túnel (garganta + câmara) aberto no bloco da direita, tudo à
 * meia-espessura para não abrir sulco na face de topo.
 * Devolve só números — quem aplica a CSG é `geometry.ts`.
 */
export function computeJointParts(input: FlexiJointInput): FlexiJointParts {
  const { totalThickness: T, tongueWidth, jointGap, blockHeight, rightFace } = input;

  const clear = Math.max(0.15, tongueWidth * 0.06);
  const roofT = clamp(T * 0.22, 0.6, 1.2);
  const plateT = T - 2 * (roofT + clear);
  const lipT = 1.0;
  const headLen = 2.5;
  const root = 0.6;
  const headW = tongueWidth + 2 * (1.5 + clear);

  const jointFace = rightFace + jointGap;
  const yc = blockHeight / 2;
  const zc = T / 2;
  const plateHalf = plateT / 2;

  return {
    clear,
    roofT,
    plateT,
    lipT,
    headLen,
    root,
    headW,
    tongue: {
      x0: rightFace - root,
      x1: jointFace + lipT + clear + headLen,
      y0: yc - tongueWidth / 2,
      y1: yc + tongueWidth / 2,
      z0: zc - plateHalf,
      z1: zc + plateHalf,
    },
    head: {
      x0: jointFace + lipT + clear,
      x1: jointFace + lipT + clear + headLen,
      y0: yc - headW / 2,
      y1: yc + headW / 2,
      z0: zc - plateHalf,
      z1: zc + plateHalf,
    },
    throat: {
      x0: jointFace,
      x1: jointFace + lipT + clear,
      y0: yc - (tongueWidth / 2 + clear),
      y1: yc + (tongueWidth / 2 + clear),
      z0: zc - (plateHalf + clear),
      z1: zc + (plateHalf + clear),
    },
    chamber: {
      x0: jointFace + lipT,
      x1: jointFace + lipT + clear + headLen + clear,
      y0: yc - (headW / 2 + clear),
      y1: yc + (headW / 2 + clear),
      z0: zc - (plateHalf + clear),
      z1: zc + (plateHalf + clear),
    },
  };
}
