/**
 * Client-side image compression to WebP (with JPEG fallback) so field photos
 * taken on modern smartphones (4-8 MB) shrink to ~120-200 KB for fast rural 3G upload.
 */

export interface TargetDimensions {
  width: number;
  height: number;
  scaled: boolean;
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxSide = 1280,
): TargetDimensions {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= maxSide) {
    return { width: w, height: h, scaled: false };
  }
  const ratio = maxSide / longest;
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
    scaled: true,
  };
}

export function formatByteSize(bytes: number, locale: 'fr' | 'en' = 'fr'): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} ${locale === 'fr' ? 'o' : 'B'}`;
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} ${locale === 'fr' ? 'Ko' : 'KB'}`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return locale === 'fr' ? `${mb.replace('.', ',')} Mo` : `${mb} MB`;
}

export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
  outputMime: string;
}

const SKIP_THRESHOLD_BYTES = 300 * 1024;
const ALLOWED_PASSTHROUGH = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function decodeImageSource(
  file: File,
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        width: bmp.width,
        height: bmp.height,
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
        close: () => bmp.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        close: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image decode failed'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

export async function compressImageToWebp(
  file: File,
  options?: { maxSide?: number; webpQuality?: number; jpegQuality?: number },
): Promise<CompressedImageResult> {
  const maxSide = options?.maxSide ?? 1280;
  const webpQuality = options?.webpQuality ?? 0.82;
  const jpegQuality = options?.jpegQuality ?? 0.85;
  const originalBytes = file.size;

  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return { file, originalBytes, finalBytes: file.size, compressed: false, outputMime: file.type };
  }

  let decoded: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  try {
    decoded = await decodeImageSource(file);
    const target = computeTargetDimensions(decoded.width, decoded.height, maxSide);

    if (!target.scaled && originalBytes <= SKIP_THRESHOLD_BYTES && ALLOWED_PASSTHROUGH.has(file.type)) {
      return { file, originalBytes, finalBytes: originalBytes, compressed: false, outputMime: file.type };
    }

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, originalBytes, finalBytes: originalBytes, compressed: false, outputMime: file.type };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.draw(ctx, target.width, target.height);

    let blob = await canvasToBlob(canvas, 'image/webp', webpQuality);
    let outMime = 'image/webp';
    let ext = '.webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', jpegQuality);
      outMime = 'image/jpeg';
      ext = '.jpg';
    }

    if (!blob || (blob.size >= originalBytes && !target.scaled && ALLOWED_PASSTHROUGH.has(file.type))) {
      return { file, originalBytes, finalBytes: originalBytes, compressed: false, outputMime: file.type };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    const compressedFile = new File([blob], `${baseName}${ext}`, {
      type: outMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes,
      finalBytes: compressedFile.size,
      compressed: true,
      outputMime: outMime,
    };
  } catch {
    return { file, originalBytes, finalBytes: originalBytes, compressed: false, outputMime: file.type };
  } finally {
    decoded?.close();
  }
}
