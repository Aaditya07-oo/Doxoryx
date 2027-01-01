import { PDFDocument } from '@cantoo/pdf-lib';
import { ProcessedResult } from '../../types/pdf';
import {
  canvasToImageBytes,
  fileToUint8Array,
  formatBytes,
  isPasswordError,
  loadPdfJsDocument,
  stripExtension,
} from './pdfEngine';

export type CompressionLevel = 'lossless' | 'balanced' | 'maximum';

async function compressLossless(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(15, 'Analyzing PDF size and streams...');
  const bytes = await fileToUint8Array(file);

  const outDoc = await PDFDocument.load(bytes, { updateMetadata: false });
  onProgress?.(70, 'Re-packing object streams losslessly...');
  const outBytes = await outDoc.save({ useObjectStreams: true, addDefaultPage: false });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
  const savedBytes = file.size - blob.size;
  const savedPct = file.size > 0 ? Math.round((savedBytes / file.size) * 100) : 0;

  return {
    blob,
    filename: `${stripExtension(file.name)}-compressed.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: outDoc.getPageCount(),
    canOpenInEditor: true,
    warning:
      savedBytes <= 0
        ? 'This PDF is already tightly optimized for lossless storage. Try Balanced or Maximum mode to rasterize and shrink page imagery.'
        : undefined,
    notes: [
      'Saved in place with object streams — preserves bookmarks, outlines, attachments, metadata, and interactive form fields.',
    ],
    stats: [
      { label: 'Mode', value: 'Lossless' },
      {
        label: savedBytes >= 0 ? 'Size Reduction' : 'Size Delta',
        value: savedBytes >= 0 ? `-${savedPct}% (${formatBytes(savedBytes)})` : `+${formatBytes(Math.abs(savedBytes))}`,
      },
    ],
  };
}

async function compressRaster(
  file: File,
  level: 'balanced' | 'maximum',
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  const scale = level === 'balanced' ? 1.25 : 0.92;
  const quality = level === 'balanced' ? 0.68 : 0.44;
  onProgress?.(15, 'Analyzing PDF size and streams...');
  const bytes = await fileToUint8Array(file);
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();

  try {
    for (let p = 1; p <= pdfJsDoc.numPages; p++) {
      onProgress?.(
        15 + Math.round((p / pdfJsDoc.numPages) * 72),
        `Compressing page ${p} of ${pdfJsDoc.numPages}...`
      );
      const page = await pdfJsDoc.getPage(p);
      const origVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const jpgBytes = await canvasToImageBytes(canvas, 'image/jpeg', quality);
      canvas.width = 0;
      canvas.height = 0;

      const img = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([origVp.width, origVp.height]);
      outPage.drawImage(img, {
        x: 0,
        y: 0,
        width: origVp.width,
        height: origVp.height,
      });
    }
  } finally {
    void pdfJsDoc.destroy().catch(() => {});
  }

  onProgress?.(92, 'Assembling compressed PDF...');
  const outBytes = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
  const savedBytes = file.size - blob.size;
  const savedPct = file.size > 0 ? Math.round((savedBytes / file.size) * 100) : 0;

  return {
    blob,
    filename: `${stripExtension(file.name)}-compressed.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: outDoc.getPageCount(),
    canOpenInEditor: true,
    warning:
      savedBytes <= 0
        ? 'Vector-only PDFs are often smaller than rasterized pages. Keep the original or use Lossless mode if this output grew.'
        : undefined,
    notes: [
      `${level === 'balanced' ? 'Balanced' : 'Maximum'} mode rasterizes every page into a JPEG image to optimize embedded graphics and scans. Selectable/searchable text, links, bookmarks, form fields, and annotations are removed — the output is image-based, not editable PDF content.`,
    ],
    stats: [
      { label: 'Mode', value: level === 'balanced' ? 'Balanced' : 'Maximum' },
      {
        label: savedBytes >= 0 ? 'Size Reduction' : 'Size Delta',
        value: savedBytes >= 0 ? `-${savedPct}% (${formatBytes(savedBytes)})` : `+${formatBytes(Math.abs(savedBytes))}`,
      },
    ],
  };
}

export async function compressPdf(
  file: File,
  level: CompressionLevel,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  if (level === 'lossless') {
    return compressLossless(file, onProgress);
  }
  return compressRaster(file, level, onProgress);
}

/**
 * Best-effort compression toward a user-specified target file size.
 * Tries lossless first (preserves text/structure), then Balanced and Maximum
 * rasterization. Returns the smallest safe result and is honest in `warning`
 * when the exact target cannot be reached — it never pads output to hit a size.
 */
export async function compressPdfToTarget(
  file: File,
  targetBytes: number,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  const targetLabel = formatBytes(targetBytes);
  const mapProgress =
    (lo: number, hi: number) =>
    (p: number, l: string) =>
      onProgress?.(lo + Math.round(((hi - lo) * p) / 100), l);

  const applyCustomMeta = (
    res: ProcessedResult,
    modeLabel: string,
    extraNote?: string,
    warningOverride?: string
  ): ProcessedResult => {
    const savedBytes = (res.originalSize ?? 0) - res.outputSize;
    const savedPct =
      res.originalSize && res.originalSize > 0
        ? Math.round((savedBytes / res.originalSize) * 100)
        : 0;
    return {
      ...res,
      warning: warningOverride ?? res.warning,
      notes: [...(res.notes ?? []), ...(extraNote ? [extraNote] : [])],
      stats: [
        { label: 'Mode', value: `Custom Target — ${modeLabel}` },
        { label: 'Target Size', value: targetLabel },
        {
          label: 'Actual Output',
          value: formatBytes(res.outputSize),
        },
        {
          label: savedBytes >= 0 ? 'Size Reduction' : 'Size Delta',
          value:
            savedBytes >= 0
              ? `-${savedPct}% (${formatBytes(savedBytes)})`
              : `+${formatBytes(Math.abs(savedBytes))}`,
        },
      ],
    };
  };

  // Attempt 1: lossless — preferred because it keeps text selectable & structure intact
  onProgress?.(5, `Attempting lossless compression (target ${targetLabel})...`);
  const lossless = await compressLossless(file, mapProgress(5, 30));
  if (lossless.outputSize <= targetBytes) {
    return applyCustomMeta(
      lossless,
      'Lossless',
      `Target of ${targetLabel} was met with lossless compression — bookmarks, metadata, and selectable text are fully preserved.`
    );
  }

  // Attempt 2: balanced lossy rasterization
  onProgress?.(32, `Lossless output is ${formatBytes(lossless.outputSize)} — trying Balanced mode...`);
  const balanced = await compressRaster(file, 'balanced', mapProgress(30, 65));
  if (balanced.outputSize <= targetBytes) {
    return applyCustomMeta(
      balanced,
      'Balanced',
      `Target of ${targetLabel} required lossy rasterization. Pages were recompressed as images, so selectable text and links were removed to reach the requested size.`,
      'Lossy mode was needed to approach your target size — text is no longer selectable and links/annotations were removed.'
    );
  }

  // Attempt 3: maximum rasterization
  onProgress?.(67, `Still above target — trying Maximum mode...`);
  const maximum = await compressRaster(file, 'maximum', mapProgress(65, 95));
  if (maximum.outputSize <= targetBytes) {
    return applyCustomMeta(
      maximum,
      'Maximum',
      `Target of ${targetLabel} required aggressive lossy rasterization. Pages were recompressed as images at reduced resolution, so selectable text, links, forms, and annotations were removed to reach the requested size.`,
      'Maximum lossy mode was needed to reach your target size — text is no longer selectable and interactive content was removed.'
    );
  }

  // Target unreachable: keep whichever of the three attempts produced the smallest safe output
  const candidates: { res: ProcessedResult; mode: string }[] = [
    { res: lossless, mode: 'Lossless' },
    { res: balanced, mode: 'Balanced' },
    { res: maximum, mode: 'Maximum' },
  ];
  const best = candidates.reduce((a, b) => (b.res.outputSize < a.res.outputSize ? b : a));
  const bestIsLossless = best.res === lossless;

  return applyCustomMeta(
    best.res,
    best.mode,
    bestIsLossless
      ? undefined
      : `Even Maximum compression could not reach ${targetLabel} without making pages unreadable. This is the smallest safe result Doxoryx could produce.`,
    `Target of ${targetLabel} could not be reached. The smallest safe output is ${formatBytes(best.res.outputSize)}${bestIsLossless ? '' : ` (${best.mode} mode)`}. Going smaller would damage readability — no artificial padding or over-compression was applied.`
  );
}

export async function repairPdf(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(18, 'Inspecting cross-reference table and objects...');
  const bytes = await fileToUint8Array(file);

  // Detect encrypted PDFs before Attempt 1 uses ignoreEncryption: true
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    if (isPasswordError(err).needsPassword) {
      throw new Error(
        'This PDF is password-protected. Unlock it first using the Unlock PDF tool before running Repair PDF.'
      );
    }
  }

  // Attempt 1: Structural rebuild using tolerant pdf-lib options
  try {
    const tolerantDoc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      throwOnInvalidObject: false,
      warnOnInvalidObjects: false,
      updateMetadata: false,
    });
    const rebuilt = await PDFDocument.create();
    const total = tolerantDoc.getPageCount();
    let recovered = 0;

    for (let i = 0; i < total; i++) {
      onProgress?.(
        25 + Math.round((i / Math.max(total, 1)) * 55),
        `Rebuilding page ${i + 1} of ${total}...`
      );
      try {
        const [copied] = await rebuilt.copyPages(tolerantDoc, [i]);
        rebuilt.addPage(copied);
        recovered++;
      } catch {
        // Skip individually corrupted page object
      }
    }

    if (recovered > 0) {
      onProgress?.(90, 'Writing & verifying repaired PDF...');
      const outBytes = await rebuilt.save({ useObjectStreams: true });
      const verified = await PDFDocument.load(outBytes, { updateMetadata: false });
      if (verified.getPageCount() < 1) {
        throw new Error('Repaired PDF verification failed (0 readable pages).');
      }
      const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
      return {
        blob,
        filename: `${stripExtension(file.name)}-repaired.pdf`,
        mimeType: 'application/pdf',
        originalSize: file.size,
        outputSize: blob.size,
        pageCount: recovered,
        canOpenInEditor: true,
        warning:
          recovered < total
            ? `${total - recovered} severely damaged page(s) could not be recovered (${recovered} of ${total} recovered).`
            : undefined,
        stats: [
          { label: 'Recovery Strategy', value: 'Structural Rebuild' },
          { label: 'Pages Recovered', value: `${recovered} / ${total}` },
        ],
        notes: [
          'Rebuilt a fresh PDF object catalog and cross-reference (xref) table while preserving vector text and fonts.',
          'Note: Rebuilding pages into a fresh PDF may omit document-level bookmarks, attachments, or interactive form structures.',
        ],
      };
    }
  } catch {
    // Fall through to PDF.js visual salvage mode
  }

  // Attempt 2: Salvage readable pages via PDF.js renderer
  onProgress?.(45, 'Structure damaged — attempting visual page recovery...');
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const totalSalvagePages = pdfJsDoc.numPages;
  const salvagedDoc = await PDFDocument.create();
  let salvagedPages = 0;

  try {
    for (let p = 1; p <= totalSalvagePages; p++) {
      onProgress?.(
        45 + Math.round((p / totalSalvagePages) * 45),
        `Salvaging page ${p} of ${totalSalvagePages}...`
      );
      try {
        const page = await pdfJsDoc.getPage(p);
        const origVp = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
        const jpgBytes = await canvasToImageBytes(canvas, 'image/jpeg', 0.88);
        canvas.width = 0;
        canvas.height = 0;

        const img = await salvagedDoc.embedJpg(jpgBytes);
        const outPage = salvagedDoc.addPage([origVp.width, origVp.height]);
        outPage.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
        salvagedPages++;
      } catch {
        // Skip completely unreadable page
      }
    }
  } finally {
    void pdfJsDoc.destroy().catch(() => {});
  }

  if (salvagedPages === 0) {
    throw new Error('Could not salvage any readable pages from this file. It may be severely truncated or encrypted.');
  }

  const outBytes = await salvagedDoc.save({ useObjectStreams: true });
  const verifiedSalvage = await PDFDocument.load(outBytes, { updateMetadata: false });
  if (verifiedSalvage.getPageCount() < 1) {
    throw new Error('Salvaged PDF verification failed (0 readable pages).');
  }
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
  return {
    blob,
    filename: `${stripExtension(file.name)}-repaired.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: salvagedPages,
    canOpenInEditor: true,
    warning:
      salvagedPages < totalSalvagePages
        ? `${totalSalvagePages - salvagedPages} page(s) could not be salvaged (${salvagedPages} of ${totalSalvagePages} recovered as images).`
        : 'Visual salvage rasterizes pages into images — selectable text and links were not preserved.',
    stats: [
      { label: 'Recovery Strategy', value: 'Visual Salvage' },
      { label: 'Pages Salvaged', value: `${salvagedPages} / ${totalSalvagePages}` },
    ],
    notes: [
      'Original PDF tables were severely damaged, so pages were reconstructed visually into a fresh valid PDF.',
    ],
  };
}

export async function flattenPdf(
  file: File,
  mode: 'forms-only' | 'deep-visual',
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(20, 'Loading PDF document...');
  const bytes = await fileToUint8Array(file);

  if (mode === 'forms-only') {
    const doc = await PDFDocument.load(bytes);
    const form = doc.getForm();
    const fieldCount = form.getFields().length;
    onProgress?.(60, `Flattening ${fieldCount} interactive form fields...`);
    form.flatten();
    const outBytes = await doc.save({ useObjectStreams: true });
    const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
    return {
      blob,
      filename: `${stripExtension(file.name)}-flattened.pdf`,
      mimeType: 'application/pdf',
      originalSize: file.size,
      outputSize: blob.size,
      pageCount: doc.getPageCount(),
      canOpenInEditor: true,
      stats: [
        { label: 'Flatten Mode', value: 'Form Fields' },
        { label: 'Fields Flattened', value: `${fieldCount}` },
      ],
      notes:
        fieldCount === 0
          ? ['No editable AcroForm fields were detected. Choose Deep Visual Flatten to burn sticky annotations and comments into static pages.']
          : [`Locked ${fieldCount} form field${fieldCount === 1 ? '' : 's'} into static page content.`],
    };
  }

  // Deep Visual Flatten: renders pages + annotations to static flat PDF
  const pdfJsDoc = await loadPdfJsDocument(bytes);
  const outDoc = await PDFDocument.create();

  try {
    for (let p = 1; p <= pdfJsDoc.numPages; p++) {
      onProgress?.(
        20 + Math.round((p / pdfJsDoc.numPages) * 68),
        `Flattening page ${p} of ${pdfJsDoc.numPages}...`
      );
      const page = await pdfJsDoc.getPage(p);
      const origVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1.8 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const jpgBytes = await canvasToImageBytes(canvas, 'image/jpeg', 0.9);
      canvas.width = 0;
      canvas.height = 0;

      const img = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([origVp.width, origVp.height]);
      outPage.drawImage(img, {
        x: 0,
        y: 0,
        width: origVp.width,
        height: origVp.height,
      });
    }
  } finally {
    void pdfJsDoc.destroy().catch(() => {});
  }

  onProgress?.(92, 'Saving flattened PDF...');
  const outBytes = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
  return {
    blob,
    filename: `${stripExtension(file.name)}-flattened.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: outDoc.getPageCount(),
    canOpenInEditor: true,
    stats: [
      { label: 'Flatten Mode', value: 'Deep Visual' },
      { label: 'Pages Flattened', value: `${outDoc.getPageCount()}` },
    ],
    notes: [
      'Every page, form input, and visual annotation has been baked into non-editable static imagery.',
    ],
  };
}
