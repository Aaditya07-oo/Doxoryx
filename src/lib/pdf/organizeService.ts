import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import JSZip from 'jszip';
import { ProcessedResult } from '../../types/pdf';
import { fileToUint8Array, stripExtension } from './pdfEngine';

export function parsePageRangeExpression(expr: string, totalPages: number): number[] {
  const clean = expr.replace(/\s+/g, '');
  if (!clean) return [];
  const result: number[] = [];
  const seen = new Set<number>();

  const parts = clean.split(',');
  for (const part of parts) {
    if (!part) continue;
    if (part.includes('-')) {
      const segments = part.split('-');
      if (segments.length !== 2) {
        throw new Error(`Invalid page range "${part}". Use positive numbers like 1-3, 5.`);
      }
      const [startStr, endStr] = segments;
      const start = Number(startStr);
      const end = Number(endStr);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1) {
        throw new Error(`Invalid page range "${part}". Use positive numbers like 1-3, 5.`);
      }
      if (start > end) {
        throw new Error(`Range "${part}" starts after it ends.`);
      }
      if (end > totalPages) {
        throw new Error(`Range "${part}" is out of range (document has ${totalPages} pages).`);
      }
      for (let p = start; p <= end; p++) {
        if (!seen.has(p - 1)) {
          seen.add(p - 1);
          result.push(p - 1);
        }
      }
    } else {
      const p = Number(part);
      if (!Number.isInteger(p) || p < 1 || p > totalPages) {
        throw new Error(`Page "${part}" is out of range (document has ${totalPages} pages).`);
      }
      if (!seen.has(p - 1)) {
        seen.add(p - 1);
        result.push(p - 1);
      }
    }
  }
  return result;
}

export async function mergePdfs(
  files: File[],
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  if (files.length < 2) {
    throw new Error('Please add at least 2 PDF files to merge.');
  }

  const merged = await PDFDocument.create();
  let totalOriginal = 0;

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    totalOriginal += f.size;
    onProgress?.(Math.round(((i + 0.2) / files.length) * 85), `Reading ${f.name}...`);
    const bytes = await fileToUint8Array(f);
    const src = await PDFDocument.load(bytes);
    const copied = await merged.copyPages(src, src.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
    onProgress?.(Math.round(((i + 1) / files.length) * 85), `Added ${copied.length} pages from ${f.name}`);
  }

  onProgress?.(92, 'Assembling merged PDF...');
  const outBytes = await merged.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `merged-${files.length}-documents.pdf`,
    mimeType: 'application/pdf',
    originalSize: totalOriginal,
    outputSize: blob.size,
    pageCount: merged.getPageCount(),
    canOpenInEditor: true,
    stats: [
      { label: 'Files Combined', value: `${files.length}` },
      { label: 'Total Pages', value: `${merged.getPageCount()}` },
    ],
  };
}

export interface SplitOptions {
  mode: 'all-zip' | 'ranges' | 'every-n';
  rangesText?: string;
  everyN?: number;
}

export async function splitPdf(
  file: File,
  options: SplitOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(15, 'Loading PDF document...');
  const bytes = await fileToUint8Array(file);
  const src = await PDFDocument.load(bytes);
  const totalPages = src.getPageCount();
  const baseName = stripExtension(file.name);

  if (totalPages < 1) {
    throw new Error('This PDF contains no pages.');
  }

  let groups: { label: string; indices: number[] }[] = [];

  if (options.mode === 'all-zip') {
    groups = Array.from({ length: totalPages }, (_, i) => ({
      label: `page-${i + 1}`,
      indices: [i],
    }));
  } else if (options.mode === 'every-n') {
    const n = Math.max(1, Math.floor(options.everyN || 1));
    for (let i = 0; i < totalPages; i += n) {
      const end = Math.min(i + n, totalPages);
      const idxs = [];
      for (let j = i; j < end; j++) idxs.push(j);
      groups.push({ label: `pages-${i + 1}-to-${end}`, indices: idxs });
    }
  } else {
    const raw = (options.rangesText || '').trim();
    if (!raw) throw new Error('Enter at least one page range (for example: 1-2, 3-5).');
    const chunks = raw.split(',').map((s) => s.trim()).filter(Boolean);
    groups = chunks.map((chunk, idx) => {
      const idxs = parsePageRangeExpression(chunk, totalPages);
      if (idxs.length === 0) {
        throw new Error(`Range "${chunk}" matched no pages.`);
      }
      return {
        label: `part-${idx + 1}-${chunk.replace(/[^0-9-]/g, '')}`,
        indices: idxs,
      };
    });
  }

  // If only 1 resulting PDF, return it directly
  if (groups.length === 1) {
    onProgress?.(70, 'Creating extracted PDF...');
    const outDoc = await PDFDocument.create();
    const pages = await outDoc.copyPages(src, groups[0].indices);
    pages.forEach((p) => outDoc.addPage(p));
    const outBytes = await outDoc.save({ useObjectStreams: true });
    const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
    return {
      blob,
      filename: `${baseName}-${groups[0].label}.pdf`,
      mimeType: 'application/pdf',
      originalSize: file.size,
      outputSize: blob.size,
      pageCount: pages.length,
      canOpenInEditor: true,
      stats: [
        { label: 'Output Files', value: '1 PDF' },
        { label: 'Pages Extracted', value: `${pages.length}` },
      ],
    };
  }

  // Multiple outputs -> ZIP archive
  const zip = new JSZip();
  for (let g = 0; g < groups.length; g++) {
    onProgress?.(
      20 + Math.round((g / groups.length) * 65),
      `Building split ${g + 1} of ${groups.length}...`
    );
    const outDoc = await PDFDocument.create();
    const pages = await outDoc.copyPages(src, groups[g].indices);
    pages.forEach((p) => outDoc.addPage(p));
    const outBytes = await outDoc.save({ useObjectStreams: true });
    zip.file(`${baseName}-${groups[g].label}.pdf`, outBytes);
  }

  onProgress?.(92, 'Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    blob: zipBlob,
    filename: `${baseName}-split-${groups.length}-files.zip`,
    mimeType: 'application/zip',
    originalSize: file.size,
    outputSize: zipBlob.size,
    pageCount: totalPages,
    stats: [
      { label: 'Split Files', value: `${groups.length} PDFs` },
      { label: 'Source Pages', value: `${totalPages}` },
    ],
    notes: ['Downloaded as a ZIP archive containing each individual PDF segment.'],
  };
}

export async function removePdfPages(
  file: File,
  removeIndicesZeroBased: number[],
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(20, 'Loading PDF...');
  const bytes = await fileToUint8Array(file);
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const removeSet = new Set(removeIndicesZeroBased);
  const keepIndices = src.getPageIndices().filter((idx) => !removeSet.has(idx));

  if (keepIndices.length === 0) {
    throw new Error('You cannot remove every page. Leave at least 1 page in the document.');
  }

  onProgress?.(60, `Keeping ${keepIndices.length} of ${total} pages...`);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, keepIndices);
  copied.forEach((p) => outDoc.addPage(p));

  onProgress?.(88, 'Saving updated PDF...');
  const outBytes = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-pages-removed.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: copied.length,
    canOpenInEditor: true,
    stats: [
      { label: 'Removed', value: `${removeSet.size} pages` },
      { label: 'Remaining', value: `${copied.length} pages` },
    ],
  };
}

export async function extractPdfPages(
  file: File,
  keepIndicesZeroBased: number[],
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  if (keepIndicesZeroBased.length === 0) {
    throw new Error('Select at least one page to extract.');
  }

  onProgress?.(25, 'Loading PDF...');
  const bytes = await fileToUint8Array(file);
  const src = await PDFDocument.load(bytes);
  const outDoc = await PDFDocument.create();

  onProgress?.(60, `Extracting ${keepIndicesZeroBased.length} pages...`);
  const copied = await outDoc.copyPages(src, keepIndicesZeroBased);
  copied.forEach((p) => outDoc.addPage(p));

  onProgress?.(88, 'Saving extracted PDF...');
  const outBytes = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-extracted.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: copied.length,
    canOpenInEditor: true,
    stats: [
      { label: 'Extracted', value: `${copied.length} pages` },
      { label: 'Source Total', value: `${src.getPageCount()} pages` },
    ],
  };
}

export async function rotatePdfPages(
  file: File,
  rotationsByIndex: Record<number, number>,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(25, 'Loading PDF...');
  const bytes = await fileToUint8Array(file);
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  let rotatedCount = 0;

  pages.forEach((page, idx) => {
    const delta = rotationsByIndex[idx] || 0;
    if (delta % 360 !== 0) {
      const current = page.getRotation().angle;
      const next = ((current + delta) % 360 + 360) % 360;
      page.setRotation(degrees(next));
      rotatedCount++;
    }
  });

  if (rotatedCount === 0) {
    throw new Error('No pages have been rotated yet. Rotate at least one page before saving.');
  }

  onProgress?.(85, 'Saving rotated PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-rotated.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: pages.length,
    canOpenInEditor: true,
    stats: [
      { label: 'Pages Rotated', value: `${rotatedCount}` },
      { label: 'Total Pages', value: `${pages.length}` },
    ],
  };
}

export async function reorderPdfPages(
  file: File,
  newOrderZeroBased: number[],
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(25, 'Loading PDF...');
  const bytes = await fileToUint8Array(file);
  const src = await PDFDocument.load(bytes);
  const outDoc = await PDFDocument.create();

  onProgress?.(65, 'Reordering pages...');
  const copied = await outDoc.copyPages(src, newOrderZeroBased);
  copied.forEach((p) => outDoc.addPage(p));

  onProgress?.(88, 'Saving reordered PDF...');
  const outBytes = await outDoc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-reordered.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: copied.length,
    canOpenInEditor: true,
    stats: [{ label: 'Pages Reordered', value: `${copied.length}` }],
  };
}
