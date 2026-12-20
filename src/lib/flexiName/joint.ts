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
  /** Largura do bloco da direita (fêmea), para a fenda nunca atravessá-lo. */
  femaleWidth: number;
}

export interface FlexiJointParts {
  /** Profundidade do lábio que trava a asa ao puxar. */
  lipT: number;
  /** Folga em x/z entre asa e cavidade. */
  clearX: number;
  /** Raio da asa cilíndrica. */
  wingR: number;
  /** Meia-projeção da asa em y. */
  wingOuter: number;
  /** Centro da asa em x. */
  wingCx: number;
  /** Centro em y do bloco. */
  yc: number;
  /** Dedo de altura total: perfil em x/z com ponta arredondada. */
  core: {
    /** X da raiz dentro do bloco da esquerda. */
    x0: number;
    /** X do centro do arco da ponta. */
    tipCx: number;
    tipR: number;
    z0: number;
    z1: number;
    /** Meia-largura do dedo em y. */
    yHalf: number;
  };
  /** Fenda aberta no topo e na base do bloco da direita. */
  channel: JointBox;
  /** Bolsa que aloja as asas atrás do lábio. */
  cavity: JointBox;
}

/**
 * Trava por forma da junta: dedo de altura total nasce no bloco da esquerda e
 * entra na fenda aberta do bloco da direita; as asas cilíndricas atrás do lábio
 * impedem o desmonte. Proporções medidas na referência 148_flexi_keychain_name.
 * Devolve só números — quem aplica a CSG é `geometry.ts`.
 */
export function computeJointParts(input: FlexiJointInput): FlexiJointParts {
  const {
    totalThickness: T,
    tongueWidth,
    jointGap,
    blockHeight,
    rightFace,
    femaleWidth,
  } = input;

  // A fenda nunca atravessa o bloco da direita; a cavidade sempre cabe em H.
  const Tj = Math.min(T, (femaleWidth - 1.2) / 1.138);
  const W = Math.min(tongueWidth, (blockHeight / 2 - 1) / 1.114);

  const lipT = Math.max(0.35, 0.133 * Tj);
  const clearX = Math.max(0.25, 0.131 * Tj);
  const wingR = 0.236 * Tj;
  const tipR = 0.553 * Tj;

  const mouth = rightFace + jointGap;
  const yc = blockHeight / 2;
  const mid = T / 2;

  const wingCx = mouth + lipT + wingR + clearX;
  const tipCx = wingCx - 0.053 * Tj;
  const tip = tipCx + tipR;
  const fundo = tip + Math.max(0.25, 0.138 * Tj);

  const canalHalf = 0.789 * W;
  const wingOuter = 1.045 * W;
  const cavityHalf = Math.min(
    blockHeight / 2 - 0.7,
    wingOuter + Math.max(0.2, 0.069 * W)
  );
  const cavityZHalf = wingR + clearX;

  return {
    lipT,
    clearX,
    wingR,
    wingOuter,
    wingCx,
    yc,
    core: {
      x0: rightFace - 0.6,
      tipCx,
      tipR,
      z0: 0,
      z1: T,
      yHalf: W / 2,
    },
    channel: {
      x0: mouth - 1,
      x1: fundo,
      y0: yc - canalHalf,
      y1: yc + canalHalf,
      z0: -1,
      z1: T + 1,
    },
    cavity: {
      x0: mouth + lipT,
      x1: wingCx + wingR + clearX,
      y0: yc - cavityHalf,
      y1: yc + cavityHalf,
      z0: mid - cavityZHalf,
      z1: mid + cavityZHalf,
    },
  };
}
