/**
 * Compresses an image File client-side via an offscreen canvas to max 800px width,
 * outputting WebP (with JPEG fallback) at 0.75 quality for compact encrypted IndexedDB storage.
 */
export async function compressPhotoFile(
  file: File,
  maxWidth = 800,
  quality = 0.75
): Promise<Blob> {
  const { width, height, draw, cleanup } = await loadDrawableImage(file);

  try {
    const scale = width > maxWidth ? maxWidth / width : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(targetWidth, targetHeight);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        draw(ctx, targetWidth, targetHeight);
        try {
          const webp = await canvas.convertToBlob({
            type: 'image/webp',
            quality,
          });
          if (webp.type === 'image/webp' && webp.size > 0) {
            return webp;
          }
        } catch {
          // Fallback to JPEG below
        }
        return await canvas.convertToBlob({
          type: 'image/jpeg',
          quality,
        });
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    draw(ctx, targetWidth, targetHeight);

    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
      return webpBlob;
    }
    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (!jpegBlob) {
      throw new Error('Failed to encode compressed photo.');
    }
    return jpegBlob;
  } finally {
    cleanup();
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

async function loadDrawableImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    w: number,
    h: number
  ) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode selected image.'));
    el.src = objectUrl;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
