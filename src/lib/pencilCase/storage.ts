import { PencilCaseProject, SavedPencilCaseEntry } from '../../types/pencilCase';
import { DEFAULT_KEYCHAIN, DEFAULT_LED_BAY } from './presets';

const STORAGE_KEY = 'studio3d_pencil_case_saved_v1';

// Projetos antigos guardavam o estilo da fonte e os ícones SVG do estojo.
const LEGACY_FONTS: Record<string, string> = {
  rounded: 'Fredoka',
  bold: 'Montserrat',
  playful: 'Chewy',
  script: 'Pacifico',
};
const LEGACY_SYMBOLS: Record<string, string> = {
  cloud: 'butterfly',
  dino: 'dino',
  star: 'star',
  heart: 'heart',
  rocket: 'star',
  bear: 'heart',
};

function migrateLegacyProject(project: PencilCaseProject): PencilCaseProject {
  const rawName = project.name as PencilCaseProject['name'] & {
    fontStyle?: string;
    boldness?: number;
  };
  const rawIcon = project.lidIcon as PencilCaseProject['lidIcon'] & { presetId?: string };
  const name = { ...rawName };
  const lidIcon = { ...rawIcon };

  if (!name.fontFamily && name.fontStyle) {
    name.fontFamily = LEGACY_FONTS[name.fontStyle] || 'Fredoka';
  }
  if (typeof name.fontWeightScale !== 'number') {
    name.fontWeightScale = 1.4;
  }
  delete name.fontStyle;
  delete name.boldness;

  if (!lidIcon.symbolId) {
    lidIcon.symbolId = LEGACY_SYMBOLS[lidIcon.presetId || ''] || 'heart';
  }
  delete lidIcon.presetId;

  return { ...project, name, lidIcon };
}

export function loadSavedPencilCases(): SavedPencilCaseEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedPencilCaseEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.updatedAt === 'number' &&
          item.project &&
          typeof item.project === 'object'
      )
      .map((item) => ({
        ...item,
        project: migrateLegacyProject({
          ...item.project,
          ledBay: { ...DEFAULT_LED_BAY, ...(item.project.ledBay || {}) },
          keychain: { ...DEFAULT_KEYCHAIN, ...(item.project.keychain || {}) },
        }),
      }));
  } catch {
    return [];
  }
}

export function savePencilCasesList(entries: SavedPencilCaseEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function upsertSavedPencilCase(
  label: string,
  project: PencilCaseProject,
  existingId?: string
): SavedPencilCaseEntry[] {
  const list = loadSavedPencilCases();
  const cleanName = label.trim() || project.name.text.trim() || 'Estojo sem nome';
  const clone: PencilCaseProject = JSON.parse(JSON.stringify(project));

  if (existingId) {
    const idx = list.findIndex((item) => item.id === existingId);
    if (idx !== -1) {
      list[idx] = {
        ...list[idx],
        name: cleanName,
        updatedAt: Date.now(),
        project: clone,
      };
      savePencilCasesList(list);
      return [...list];
    }
  }

  const newEntry: SavedPencilCaseEntry = {
    id: `case_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    updatedAt: Date.now(),
    project: clone,
  };
  const next = [newEntry, ...list].slice(0, 24);
  savePencilCasesList(next);
  return next;
}

export function deleteSavedPencilCase(id: string): SavedPencilCaseEntry[] {
  const next = loadSavedPencilCases().filter((item) => item.id !== id);
  savePencilCasesList(next);
  return next;
}

const LAST_SESSION_KEY = 'studio3d_pencil_case_last_session_v1';

export function loadLastPencilCaseSession(
  fallback: PencilCaseProject
): PencilCaseProject {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LAST_SESSION_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const merged: PencilCaseProject = {
      ...fallback,
      ...parsed,
      dimensions: { ...fallback.dimensions, ...(parsed.dimensions || {}) },
      name: { ...fallback.name, ...(parsed.name || {}) },
      lidIcon: { ...fallback.lidIcon, ...(parsed.lidIcon || {}) },
      colors: { ...fallback.colors, ...(parsed.colors || {}) },
      svg: { ...fallback.svg, ...(parsed.svg || {}) },
      ledBay: {
        ...DEFAULT_LED_BAY,
        ...(fallback.ledBay || {}),
        ...(parsed.ledBay || {}),
      },
      keychain: {
        ...DEFAULT_KEYCHAIN,
        ...(fallback.keychain || {}),
        ...(parsed.keychain || {}),
      },
    };
    // Projetos antigos: estilo de fonte e ícones SVG viram fonte e símbolos do Chaveiro.
    if (parsed.name?.fontStyle && !parsed.name?.fontFamily) {
      merged.name.fontFamily = LEGACY_FONTS[parsed.name.fontStyle] || fallback.name.fontFamily;
    }
    if (typeof parsed.name?.fontWeightScale !== 'number') {
      merged.name.fontWeightScale = fallback.name.fontWeightScale;
    }
    if (!parsed.lidIcon?.symbolId) {
      merged.lidIcon.symbolId = LEGACY_SYMBOLS[parsed.lidIcon?.presetId || ''] || fallback.lidIcon.symbolId;
    }
    delete (merged.name as unknown as Record<string, unknown>).fontStyle;
    delete (merged.name as unknown as Record<string, unknown>).boldness;
    delete (merged.lidIcon as unknown as Record<string, unknown>).presetId;

    // Older saves placed the name left of center to make room for the icon.
    // Center the name and move the icon to the right edge, as the presets do now.
    const legacyPairs: [number, number][] = [
      [-14, 52], [-14, 54], [-24, 52], [-20, 54], [-12, 46], [-22, 46], [-18, 52],
    ];
    if (
      legacyPairs.some(
        ([nx, ix]) => parsed.name?.offsetX === nx && parsed.lidIcon?.offsetX === ix
      )
    ) {
      merged.name = { ...merged.name, offsetX: 0 };
      merged.lidIcon = {
        ...merged.lidIcon,
        offsetX: Math.min(64, Math.max(62, merged.lidIcon.offsetX + 10)),
        scale: Math.min(merged.lidIcon.scale, 0.62),
      };
    }
    if (merged.shapeMode === 'name_contour' && merged.lidType === 'slide') {
      merged.lidType = 'snap';
    } else if (merged.lidType === 'slide') {
      merged.shapeMode = 'rounded_rect';
      const c = merged.dimensions.lidClearance;
      merged.dimensions.lidClearance =
        typeof c === 'number' && Number.isFinite(c)
          ? Math.max(0.2, Math.min(0.3, c))
          : 0.25;
    }
    return merged;
  } catch {
    return fallback;
  }
}

export function saveLastPencilCaseSession(project: PencilCaseProject): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(project));
  } catch {
    // Ignore quota errors
  }
}
