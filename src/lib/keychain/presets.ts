import type { KeychainConfig, TagShape } from '../../types/keychain';

export { PENCIL_COLOR_PALETTES, PRESET_SYMBOLS } from '../pencilTopper/presets';

export const LOOP_HOLE_MIN = 3;
export const LOOP_HOLE_MAX = 10;
export const LOOP_WALL_MIN = 1.2;
export const LOOP_WALL_MAX = 4;
export const LOOP_GAP_MIN = 0;
export const LOOP_GAP_MAX = 4;
export const NAME_LAYER_MIN = 1;
export const NAME_LAYER_MAX = 3;
export const NAME_LAYER_STEP_MIN = 0.2;
export const NAME_LAYER_STEP_MAX = 1.5;
/** Espaçamento negativo aproxima as letras até elas se encostarem/sobreporem. */
export const LETTER_SPACING_MIN = -2.5;
export const LETTER_SPACING_MAX = 2.5;
/** Negativo empilha as linhas até a tinta de uma encostar na outra. */
export const NAME_LINE_SPACING_MIN = -6;
export const NAME_LINE_SPACING_MAX = 12;
/** Reforço opcional em volta do furo: raio extra do disco, em mm. */
export const LOOP_BOSS_EXTRA_MM = 1.2;

/** Formatos de tag oferecidos no painel (a borda da peça é o desenho). */
export const TAG_SHAPE_OPTIONS: { id: TagShape; label: string }[] = [
  { id: 'bone', label: 'Osso' },
  { id: 'fish', label: 'Peixinho' },
  { id: 'cat', label: 'Gato' },
  { id: 'dog', label: 'Cachorro' },
  { id: 'bear', label: 'Urso' },
  { id: 'rabbit', label: 'Coelho' },
];

export const DEFAULT_KEYCHAIN_CONFIG: KeychainConfig = {
  text: 'Nome',
  fontFamily: 'Montserrat',
  letterHeight: 16,
  letterSpacing: 1.8,
  fontWeightScale: 1.0,
  symbolId: 'none',
  symbolPosition: 'right',
  outlineSize: 2.8,
  bodyThickness: 3.0,
  reliefThickness: 2.0,
  baseColor: '#111827',
  reliefColor: '#FBBF24',
  reliefColor2: '#F9FAFB',
  reliefColor3: '#632CE5',
  nameLayerCount: 1,
  nameLayerStep: 0.6,
  nameLineSpacing: 2.8,
  loopEnabled: true,
  loopSide: 'left',
  loopHoleDiameter: 5,
  loopWallThickness: 2,
  loopBoss: false,
  loopLetterGap: 1.5,
  symbolGapFactor: 0.35,
  symbolSeparated: false,
};
