/**
 * Converts a raster image (PNG with transparent alpha or black/white) into an SVG string.
 */
export async function convertImageFileToSvg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        canvas.width = w;
        canvas.height = h;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        // Trace non-transparent or dark pixels as rectangles/voxels
        // Then build an SVG with combined rectangles
        const rects: Array<{ x: number; y: number; w: number; h: number }> = [];

        // Scan scanlines and merge horizontal runs of solid pixels
        for (let y = 0; y < h; y++) {
          let startX = -1;
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];

            // Is pixel considered part of the foreground art?
            // Alpha > 40 AND not pure white
            const isSolid = a > 40 && !(r > 240 && g > 240 && b > 240 && a > 240);

            if (isSolid) {
              if (startX === -1) startX = x;
            } else {
              if (startX !== -1) {
                rects.push({ x: startX, y, w: x - startX, h: 1 });
                startX = -1;
              }
            }
          }
          if (startX !== -1) {
            rects.push({ x: startX, y, w: w - startX, h: 1 });
          }
        }

        // Build SVG path
        const pathData = rects
          .map(r => `M${r.x},${r.y} h${r.w} v${r.h} h-${r.w} Z`)
          .join(' ');

        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
  <path d="${pathData}" fill="#E2A829" />
</svg>`;

        resolve(svg);
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
