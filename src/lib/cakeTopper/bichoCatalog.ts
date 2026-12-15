export interface BichoDef {
  id: string;
  label: string;
  /** SVG em `public/bichinhos/` — é o mesmo arquivo usado no desenho e na miniatura. */
  url: string;
}

/** Bichinhos disponíveis: desenho completo (bicho + placa do nome), por cor. */
export const BICHOS: BichoDef[] = [
  { id: "elefante", label: "Elefante", url: "/bichinhos/elefante.svg" },
  { id: "girafa", label: "Girafa", url: "/bichinhos/girafa.svg" },
  { id: "hipopotamo", label: "Hipopótamo", url: "/bichinhos/hipopotamo.svg" },
  { id: "leao", label: "Leão", url: "/bichinhos/leao.svg" },
  { id: "panda", label: "Panda", url: "/bichinhos/panda.svg" },
  { id: "raposa", label: "Raposa", url: "/bichinhos/raposa.svg" },
  { id: "tigre", label: "Tigre", url: "/bichinhos/tigre.svg" },
  { id: "zebra", label: "Zebra", url: "/bichinhos/zebra.svg" },
];

export function getBicho(id?: string | null): BichoDef | null {
  if (!id) return null;
  return BICHOS.find((bicho) => bicho.id === id) ?? null;
}

const svgCache = new Map<string, string>();

/**
 * Lê o SVG do bicho de `public/bichinhos/`. O Vite não permite importar `?raw`
 * de `public/`, então o arquivo é buscado uma vez e guardado em cache.
 */
export async function loadBichoSvg(id: string): Promise<string | null> {
  const bicho = getBicho(id);
  if (!bicho) return null;
  const cached = svgCache.get(bicho.id);
  if (cached != null) return cached;
  try {
    const response = await fetch(bicho.url);
    if (!response.ok) return null;
    const text = await response.text();
    svgCache.set(bicho.id, text);
    return text;
  } catch {
    return null;
  }
}
