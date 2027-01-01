import JSZip from 'jszip';
import {
  stripExtension,
  trackObjectUrl,
} from '../pdf/pdfEngine';

export type ImageOutputFormat = 'jpeg' | 'png' | 'webp' | 'bmp';

export interface ImageOutputFormatMeta {
  id: ImageOutputFormat;
  label: string;
  mime: string;
  ext: string;
  lossy: boolean;
}

export const IMAGE_OUTPUT_FORMATS: ImageOutputFormatMeta[] = [
  { id: 'jpeg', label: 'JPG (JPEG)', mime: 'image/jpeg', ext: 'jpg', lossy: true },
  { id: 'png', label: 'PNG', mime: 'image/png', ext: 'png', lossy: false },
  { id: 'webp', label: 'WebP', mime: 'image/webp', ext: 'webp', lossy: true },
  { id: 'bmp', label: 'BMP', mime: 'image/bmp', ext: 'bmp', lossy: false },
];

export function getImageOutputFormat(id: ImageOutputFormat): ImageOutputFormatMeta {
  return IMAGE_OUTPUT_FORMATS.find((f) => f.id === id) ?? IMAGE_OUTPUT_FORMATS[0];
}

/**
 * Upper bound for decoded pixel dimensions. Very large images are scaled down
 * proportionally so canvas allocation stays within safe browser memory limits.
 */
const MAX_CANVAS_DIMENSION = 12000;

const HEIC_EXTENSIONS = ['.heic', '.heif'];

function isHeicFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    HEIC_EXTENSIONS.some((ext) => lower.endsWith(ext)) ||
    file.type === 'image/heic' ||
    file.type === 'image/heif'
  );
}

export function isGifFile(file: File): boolean {
  return file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
}

async function decodeImage(file: File): Promise<ImageBitmap> {
  try {
    // imageOrientation: 'from-image' applies EXIF rotation where supported
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try {
      return await createImageBitmap(file);
    } catch (err) {
      if (isHeicFile(file)) {
        throw new Error(
          'This browser cannot decode HEIC/HEIF images. HEIC decoding is only available in some browsers (e.g. Safari on Apple devices). Please convert the file to JPG or PNG first.'
        );
      }
      throw new Error(
        `"${file.name}" could not be decoded as an image. The file may be corrupted or use an unsupported encoding.`
      );
    }
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image.'))),
      mime,
      quality
    );
  });
}

export interface ImageConversionResult {
  sourceName: string;
  filename: string;
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalSize: number;
  outputSize: number;
  wasGif: boolean;
  scaledDown: boolean;
}

export interface ImageConversionFailure {
  sourceName: string;
  error: string;
}

export interface BatchConversionResult {
  results: ImageConversionResult[];
  failures: ImageConversionFailure[];
  zipBlob: Blob | null;
  zipFilename: string;
}

/**
 * Converts a single image file to the requested output format entirely
 * client-side via createImageBitmap + canvas. GIF input yields a static
 * image (first frame); animation is never preserved.
 */
export async function convertOneImage(
  file: File,
  format: ImageOutputFormat,
  quality: number,
  onProgress?: (pct: number, label: string) => void
): Promise<ImageConversionResult> {
  onProgress?.(10, `Decoding "${file.name}"...`);
  const meta = getImageOutputFormat(format);
  const bitmap = await decodeImage(file);

  try {
    let srcW = bitmap.width;
    let srcH = bitmap.height;
    if (srcW < 1 || srcH < 1) {
      throw new Error(`"${file.name}" has invalid image dimensions.`);
    }

    const maxDim = Math.max(srcW, srcH);
    const scaledDown = maxDim > MAX_CANVAS_DIMENSION;
    const drawScale = scaledDown ? MAX_CANVAS_DIMENSION / maxDim : 1;
    const outW = Math.max(1, Math.round(srcW * drawScale));
    const outH = Math.max(1, Math.round(srcH * drawScale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    // JPEG has no alpha channel — composite onto white to avoid black backgrounds
    if (meta.mime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, outW, outH);

    onProgress?.(60, `Encoding "${file.name}" as ${meta.label}...`);

    let blob: Blob;
    if (meta.mime === 'image/bmp') {
      // BMP encoding is not supported by every browser's canvas implementation.
      // Verify the encoder actually produced BMP rather than a PNG fallback.
      const candidate = await canvasToBlob(canvas, 'image/bmp');
      if (candidate.type !== 'image/bmp') {
        throw new Error(
          'BMP encoding is not supported by this browser. Please choose JPG, PNG, or WebP as the output format instead.'
        );
      }
      blob = candidate;
    } else {
      blob = await canvasToBlob(
        canvas,
        meta.mime,
        meta.lossy ? Math.min(1, Math.max(0.1, quality)) : undefined
      );
      // Guard against silent fallback to PNG for unsupported lossy types
      if (blob.type !== meta.mime && meta.mime !== 'image/jpeg') {
        throw new Error(
          `${meta.label} encoding is not supported by this browser. Please choose a different output format.`
        );
      }
    }

    canvas.width = 0;
    canvas.height = 0;

    const filename = `${stripExtension(file.name)}.${meta.ext}`;
    return {
      sourceName: file.name,
      filename,
      blob,
      previewUrl: trackObjectUrl(URL.createObjectURL(blob)),
      width: outW,
      height: outH,
      originalWidth: srcW,
      originalHeight: srcH,
      originalSize: file.size,
      outputSize: blob.size,
      wasGif: isGifFile(file),
      scaledDown,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Converts a batch of images sequentially (browser-safe memory usage),
 * collecting per-file successes and failures, then bundles all successful
 * outputs into a single ZIP archive for one-click download.
 */
export async function convertImagesBatch(
  files: File[],
  format: ImageOutputFormat,
  quality: number,
  onProgress?: (pct: number, label: string) => void
): Promise<BatchConversionResult> {
  const results: ImageConversionResult[] = [];
  const failures: ImageConversionFailure[] = [];
  const total = files.length;

  for (let i = 0; i < total; i++) {
    const file = files[i];
    const base = Math.round((i / total) * 90);
    try {
      const res = await convertOneImage(
        file,
        format,
        quality,
        (p, l) => onProgress?.(base + Math.round((p / 100) * (90 / total)), l)
      );
      results.push(res);
    } catch (err) {
      failures.push({
        sourceName: file.name,
        error: err instanceof Error ? err.message : 'Conversion failed.',
      });
    }
  }

  // De-duplicate output filenames (e.g. photo.png + photo.jpg both -> photo.jpg)
  // so ZIP entries and downloads never silently overwrite each other.
  const usedNames = new Set<string>();
  for (const r of results) {
    let candidate = r.filename;
    let n = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const dot = r.filename.lastIndexOf('.');
      const base = dot > 0 ? r.filename.slice(0, dot) : r.filename;
      const ext = dot > 0 ? r.filename.slice(dot) : '';
      candidate = `${base}-${n}${ext}`;
      n++;
    }
    usedNames.add(candidate.toLowerCase());
    r.filename = candidate;
  }

  let zipBlob: Blob | null = null;
  const zipFilename = 'doxoryx-converted-images.zip';
  if (results.length > 0) {
    onProgress?.(93, 'Bundling results into ZIP archive...');
    const zip = new JSZip();
    for (const r of results) {
      zip.file(r.filename, await r.blob.arrayBuffer());
    }
    zipBlob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/zip',
      compression: 'STORE',
    });
  }

  onProgress?.(100, 'Conversion complete.');
  return { results, failures, zipBlob, zipFilename };
}

