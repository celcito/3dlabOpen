import type { ThermoformOutline } from './outlines';

/** Contorno (mm, y-up) → SVG em milímetros (y-down), pronto para corte/laser/Inkscape. */
export function outlineToSvgMarkup(outline: ThermoformOutline): string {
  const rings = [outline.outer, ...outline.holes];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, -y);
      maxY = Math.max(maxY, -y);
    }
  }
  const f = (n: number) => Number(n.toFixed(3));
  const d = rings
    .map((ring) => `M ${ring.map(([x, y]) => `${f(x - minX)} ${f(-y - minY)}`).join(' L ')} Z`)
    .join(' ');
  const w = f(maxX - minX);
  const h = f(maxY - minY);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="#000000" stroke-width="0.1" fill-rule="evenodd"/></svg>`;
}
