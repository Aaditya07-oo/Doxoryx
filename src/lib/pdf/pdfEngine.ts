import * as pdfjsLib from 'pdfjs-dist';
import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from '../../data/tools';

// Configure PDF.js worker using local offline-friendly asset copied to /public.
// Resolves relative to the initial document URL so root hosting, subpaths,
// and Capacitor Android WebView builds all locate pdf.worker.min.mjs reliably.
const rawBase = import.meta.env.BASE_URL || './';
const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
const workerPath =
  typeof window !== 'undefined'
    ? new URL(`${normalizedBase}pdf.worker.min.mjs`, window.location.href).href
    : `${normalizedBase}pdf.worker.min.mjs`;
pdfjsLib.GlobalWorkerOptions.workerSrc = workerPath;

export { pdfjsLib };

// Session registry so temporary object URLs can be revoked on demand or unload.
const activeObjectUrls = new Set<string>();

export function trackObjectUrl(url: string): string {
  activeObjectUrls.add(url);
  return url;
}

export function revokeObjectUrl(url: string): void {
  if (activeObjectUrls.has(url)) {
    URL.revokeObjectURL(url);
    activeObjectUrls.delete(url);
  }
}

export function clearSessionObjectUrls(): number {
  const count = activeObjectUrls.size;
  activeObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  activeObjectUrls.clear();
  return count;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    clearSessionObjectUrls();
  });
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  return `${val.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function stripExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '') || 'document';
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'doxoryx-output';
}

/**
 * Triggers a clean browser file download.
 * Structured as a single helper so Capacitor Filesystem/Share can be plugged in later.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const safeName = sanitizeFilename(filename);
  const url = trackObjectUrl(URL.createObjectURL(blob));
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke shortly after click triggers browser download stream
  window.setTimeout(() => revokeObjectUrl(url), 10_000);
}

export async function fileToUint8Array(file: File): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  return new Uint8Array(buf);
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Performs extension, MIME, size, and magic-byte header validation to protect
 * against mislabeled or unsafe uploads.
 */
export async function validateFileHeader(
  file: File,
  acceptedTypes: string[],
  maxBytes: number = MAX_FILE_SIZE_BYTES
): Promise<ValidationResult> {
  if (!file) return { valid: false, error: 'No file provided.' };
  if (file.size === 0) return { valid: false, error: `"${file.name}" is empty (0 bytes).` };
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `"${file.name}" is ${formatBytes(file.size)}, which exceeds the ${MAX_FILE_SIZE_MB} MB browser limit.`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const extMatches = acceptedTypes.some((t) =>
    t.startsWith('.') ? lowerName.endsWith(t.toLowerCase()) : file.type === t
  );

  if (!extMatches) {
    return {
      valid: false,
      error: `"${file.name}" is not a supported file type for this tool.`,
    };
  }

  // Read first 16 bytes for magic signature verification
  try {
    const headerBuf = await file.slice(0, 16).arrayBuffer();
    const h = new Uint8Array(headerBuf);

    const expectsPdfOnly = acceptedTypes.every((t) => t.includes('pdf'));
    if (expectsPdfOnly) {
      // Allow PDF header anywhere in the first 1024 bytes per PDF spec
      const scanBuf = await file.slice(0, 1024).arrayBuffer();
      const text = new TextDecoder('latin1').decode(scanBuf);
      if (!text.includes('%PDF-')) {
        return {
          valid: false,
          error: `"${file.name}" does not contain a valid PDF header (%PDF-). It may be corrupted or not a real PDF.`,
        };
      }
    }

    const expectsDocx = acceptedTypes.some((t) => t.includes('docx') || t.includes('wordprocessingml'));
    if (expectsDocx) {
      // DOCX is a ZIP container: PK\x03\x04
      if (!(h[0] === 0x50 && h[1] === 0x4b && (h[2] === 0x03 || h[2] === 0x05))) {
        return {
          valid: false,
          error: `"${file.name}" is not a valid .docx document archive. Older binary .doc files should be resaved as .docx first.`,
        };
      }
    }

    const expectsOnlyImages = acceptedTypes.every(
      (t) =>
        t.startsWith('image/') ||
        ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif', '.heic', '.heif'].includes(t)
    );
    if (expectsOnlyImages) {
      const isJpeg = h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
      const isPng = h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47;
      const isWebp =
        h[0] === 0x52 &&
        h[1] === 0x49 &&
        h[2] === 0x46 &&
        h[3] === 0x46 &&
        h[8] === 0x57 &&
        h[9] === 0x45 &&
        h[10] === 0x42 &&
        h[11] === 0x50;
      const isBmp = h[0] === 0x42 && h[1] === 0x4d; // 'BM'
      const isGif = h[0] === 0x47 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x38; // 'GIF8'
      // HEIC/HEIF are ISO-BMFF files: bytes 4-7 = 'ftyp', brand at 8-11
      const isHeic =
        h[4] === 0x66 &&
        h[5] === 0x74 &&
        h[6] === 0x79 &&
        h[7] === 0x70 &&
        ((h[8] === 0x68 && h[9] === 0x65 && (h[10] === 0x69 || h[10] === 0x76) && (h[11] === 0x63 || h[11] === 0x78)) ||
          (h[8] === 0x6d && h[9] === 0x69 && h[10] === 0x66 && h[11] === 0x31) ||
          (h[8] === 0x6d && h[9] === 0x73 && h[10] === 0x66 && h[11] === 0x31));
      if (!isJpeg && !isPng && !isWebp && !isBmp && !isGif && !isHeic) {
        return {
          valid: false,
          error: `"${file.name}" does not match a valid JPG, PNG, WebP, BMP, GIF, or HEIC image signature.`,
        };
      }
      const lowerAccepted = acceptedTypes.map((t) => t.toLowerCase());
      const allowsJpeg = lowerAccepted.some(
        (t) => t === 'image/jpeg' || t === '.jpg' || t === '.jpeg'
      );
      const allowsPng = lowerAccepted.some((t) => t === 'image/png' || t === '.png');
      const allowsWebp = lowerAccepted.some((t) => t === 'image/webp' || t === '.webp');
      const allowsBmp = lowerAccepted.some((t) => t === 'image/bmp' || t === '.bmp');
      const allowsGif = lowerAccepted.some((t) => t === 'image/gif' || t === '.gif');
      const allowsHeic = lowerAccepted.some(
        (t) => t === 'image/heic' || t === 'image/heif' || t === '.heic' || t === '.heif'
      );
      const matchesTool =
        (isJpeg && allowsJpeg) ||
        (isPng && allowsPng) ||
        (isWebp && allowsWebp) ||
        (isBmp && allowsBmp) ||
        (isGif && allowsGif) ||
        (isHeic && allowsHeic);
      if (!matchesTool) {
        const detected = isJpeg
          ? 'JPEG'
          : isPng
          ? 'PNG'
          : isWebp
          ? 'WebP'
          : isBmp
          ? 'BMP'
          : isGif
          ? 'GIF'
          : 'HEIC/HEIF';
        return {
          valid: false,
          error: `"${file.name}" is actually a ${detected} image, which is not supported by this tool.`,
        };
      }
    }
  } catch {
    return { valid: false, error: `Could not read "${file.name}". Please try selecting it again.` };
  }

  return { valid: true };
}

/**
 * Safely loads a PDF document with PDF.js.
 * Always passes a cloned Uint8Array so worker transfers don't detach caller buffers.
 */
export async function loadPdfJsDocument(
  bytes: Uint8Array,
  password?: string
): Promise<pdfjsLib.PDFDocumentProxy> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    password,
    useSystemFonts: true,
    isEvalSupported: false,
  });
  return loadingTask.promise;
}

/**
 * Renders a single PDF page to a data URL thumbnail for fast visual grids.
 */
export async function renderPageThumbnail(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 220,
  extraRotation = 0
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseRotation = (page.rotate + extraRotation) % 360;
  const unscaledViewport = page.getViewport({ scale: 1, rotation: baseRotation });
  const scale = targetWidth / unscaledViewport.width;
  const viewport = page.getViewport({ scale, rotation: baseRotation });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  // Release GPU backing store eagerly on mobile devices
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    width: unscaledViewport.width,
    height: unscaledViewport.height,
  };
}

/**
 * Renders a PDF page onto a supplied canvas element at the specified scale.
 * Exposes the in-flight RenderTask immediately via options.onRenderTask so callers
 * can cancel rapid zoom/page-switch renders before completion.
 */
export async function renderPageToCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
  extraRotation = 0,
  options?: {
    onRenderTask?: (task: pdfjsLib.RenderTask) => void;
    signal?: AbortSignal;
  }
): Promise<{ width: number; height: number; renderTask: pdfjsLib.RenderTask } | null> {
  if (options?.signal?.aborted) return null;
  const page = await pdfDoc.getPage(pageNumber);
  if (options?.signal?.aborted) return null;

  const rotation = (page.rotate + extraRotation) % 360;
  const viewport = page.getViewport({ scale, rotation });

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  const renderTask = page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  });
  options?.onRenderTask?.(renderTask);

  await renderTask.promise;
  return { width: viewport.width, height: viewport.height, renderTask };
}

/**
 * Helper to check if a PDF.js or @cantoo/pdf-lib error represents an encrypted
 * document prompt or wrong password (without hijacking unrelated validation errors).
 */
export function isPasswordError(err: unknown): { needsPassword: boolean; incorrect: boolean } {
  const e = err as { name?: string; code?: number; message?: string };
  if (e?.name === 'PasswordException') {
    return {
      needsPassword: true,
      incorrect: e.code === 2, // INCORRECT_PASSWORD
    };
  }
  if (e?.name === 'EncryptedPDFError') {
    return { needsPassword: true, incorrect: false };
  }
  const msg = String(e?.message || '').toLowerCase();
  if (
    msg.includes('incorrect password') ||
    msg.includes('wrong password')
  ) {
    return { needsPassword: true, incorrect: true };
  }
  if (
    msg.includes('input document to `pdfdocument.load` is encrypted') ||
    msg.includes('is encrypted') ||
    msg.includes('no password given') ||
    msg.includes('password required') ||
    msg.includes('failed to decrypt')
  ) {
    return { needsPassword: true, incorrect: false };
  }
  return { needsPassword: false, incorrect: false };
}

/**
 * Generates an understandable user-facing error message from PDF/JS errors.
 */
export function friendlyPdfError(err: unknown): string {
  const pw = isPasswordError(err);
  if (pw.incorrect) return 'The password you entered is incorrect. Please check it and try again.';
  if (pw.needsPassword) {
    return 'This PDF is password-protected. Please unlock it first using the Unlock PDF tool (if you are authorized to modify it).';
  }
  const msg = (err instanceof Error ? err.message : String(err)).trim();
  if (msg.toLowerCase().includes('invalid pdf structure')) {
    return 'This file appears to have a damaged PDF structure. Try running it through the Repair PDF tool first.';
  }
  return msg || 'An unexpected error occurred while processing your file.';
}

/**
 * Sanitize Unicode text to safe WinAnsi characters so standard PDF fonts
 * never throw encoding errors when exporting text. Returns the count of
 * unsupported characters removed so callers can surface honest warnings.
 */
export function sanitizeWinAnsiWithReport(input: string): {
  text: string;
  strippedCount: number;
} {
  const normalized = input
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2122/g, '(TM)')
    .replace(/\u20AC/g, 'EUR');

  let strippedCount = 0;
  const text = normalized.replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, () => {
    strippedCount++;
    return '';
  });
  return { text, strippedCount };
}

export function sanitizeWinAnsi(input: string): string {
  return sanitizeWinAnsiWithReport(input).text;
}

/**
 * Encodes an HTML canvas to raw image bytes via canvas.toBlob (avoids base64 fetch overhead).
 */
export async function canvasToImageBytes(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  quality?: number
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode canvas image.'))),
      mime,
      mime === 'image/jpeg' ? quality : undefined
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}
