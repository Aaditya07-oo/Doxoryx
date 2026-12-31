import {
  LineCapStyle,
  PDFDocument,
  PDFFont,
  StandardFonts,
  degrees,
  rgb,
  RGB,
} from '@cantoo/pdf-lib';
import { EditorAnnotation, ProcessedResult } from '../../types/pdf';
import { fileToUint8Array, sanitizeWinAnsiWithReport, stripExtension } from './pdfEngine';

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0
  );
}

async function dataUrlToPngOrJpgBytes(
  dataUrl: string
): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const buf = await blob.arrayBuffer();
  return {
    bytes: new Uint8Array(buf),
    isPng: blob.type.includes('png') || dataUrl.startsWith('data:image/png'),
  };
}

/**
 * Normalizes page coordinates from a visually rotated viewport (0..1 top-down)
 * back to the unrotated PDF page coordinate system (bottom-up points).
 */
function toPdfPoint(
  nx: number,
  ny: number,
  pageW: number,
  pageH: number,
  rotationDeg: number
): { x: number; y: number } {
  const rot = ((rotationDeg % 360) + 360) % 360;
  if (rot === 90) {
    return { x: ny * pageW, y: nx * pageH };
  }
  if (rot === 180) {
    return { x: (1 - nx) * pageW, y: ny * pageH };
  }
  if (rot === 270) {
    return { x: (1 - ny) * pageW, y: (1 - nx) * pageH };
  }
  return { x: nx * pageW, y: (1 - ny) * pageH };
}

export async function exportAnnotatedPdf(
  sourceBytes: Uint8Array,
  filename: string,
  annotations: EditorAnnotation[],
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(15, 'Loading base PDF document...');
  const doc = await PDFDocument.load(sourceBytes);
  const pages = doc.getPages();

  // Cache embedded fonts lazily
  const fontCache = new Map<string, PDFFont>();
  const getFont = async (family: string, bold?: boolean, italic?: boolean) => {
    const key = `${family}-${bold ? 'b' : ''}-${italic ? 'i' : ''}`;
    const existing = fontCache.get(key);
    if (existing) return existing;

    let std = StandardFonts.Helvetica;
    if (family === 'Times') {
      std = bold && italic
        ? StandardFonts.TimesRomanBoldItalic
        : bold
        ? StandardFonts.TimesRomanBold
        : italic
        ? StandardFonts.TimesRomanItalic
        : StandardFonts.TimesRoman;
    } else if (family === 'Courier') {
      std = bold && italic
        ? StandardFonts.CourierBoldOblique
        : bold
        ? StandardFonts.CourierBold
        : italic
        ? StandardFonts.CourierOblique
        : StandardFonts.Courier;
    } else {
      std = bold && italic
        ? StandardFonts.HelveticaBoldOblique
        : bold
        ? StandardFonts.HelveticaBold
        : italic
        ? StandardFonts.HelveticaOblique
        : StandardFonts.Helvetica;
    }
    const font = await doc.embedFont(std);
    fontCache.set(key, font);
    return font;
  };

  let totalStrippedChars = 0;

  for (let i = 0; i < annotations.length; i++) {
    const ann = annotations[i];
    onProgress?.(
      20 + Math.round((i / Math.max(annotations.length, 1)) * 65),
      `Baking annotation ${i + 1} of ${annotations.length}...`
    );

    const page = pages[ann.pageIndex];
    if (!page) continue;

    const { width: pw, height: ph } = page.getSize();
    const rot = ((page.getRotation().angle % 360) + 360) % 360;
    const visualW = rot === 90 || rot === 270 ? ph : pw;
    const visualH = rot === 90 || rot === 270 ? pw : ph;

    if (ann.type === 'text') {
      const font = await getFont(ann.fontFamily, ann.bold, ann.italic);
      const size = Math.max(6, ann.fontSize);
      const sanitized = sanitizeWinAnsiWithReport(ann.text);
      totalStrippedChars += sanitized.strippedCount;
      const lines = sanitized.text.split('\n');
      const lineHeight = size * 1.25;
      const color = hexToRgb(ann.color);

      lines.forEach((line, li) => {
        const pt = toPdfPoint(ann.x, ann.y, pw, ph, rot);
        // Offset baseline slightly downward in visual coordinates
        const linePt = toPdfPoint(
          ann.x,
          ann.y + ((size * 0.9 + li * lineHeight) / visualH),
          pw,
          ph,
          rot
        );
        page.drawText(line, {
          x: Number.isFinite(linePt.x) ? linePt.x : pt.x,
          y: Number.isFinite(linePt.y) ? linePt.y : pt.y,
          size,
          font,
          color,
          opacity: ann.opacity,
          rotate: degrees(rot),
        });
      });
    } else if (ann.type === 'highlight' || ann.type === 'whiteout') {
      const color = ann.type === 'whiteout' ? rgb(1, 1, 1) : hexToRgb(ann.color);
      const opacity = ann.type === 'whiteout' ? 1 : ann.opacity;
      const p1 = toPdfPoint(ann.x, ann.y, pw, ph, rot);
      const p2 = toPdfPoint(ann.x + ann.width, ann.y + ann.height, pw, ph, rot);
      page.drawRectangle({
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.abs(p2.x - p1.x),
        height: Math.abs(p2.y - p1.y),
        color,
        opacity,
      });
    } else if (ann.type === 'rect') {
      const p1 = toPdfPoint(ann.x, ann.y, pw, ph, rot);
      const p2 = toPdfPoint(ann.x + ann.width, ann.y + ann.height, pw, ph, rot);
      page.drawRectangle({
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.abs(p2.x - p1.x),
        height: Math.abs(p2.y - p1.y),
        borderColor: hexToRgb(ann.color),
        borderWidth: ann.strokeWidth,
        borderOpacity: ann.opacity,
        color: ann.fillColor ? hexToRgb(ann.fillColor) : undefined,
        opacity: ann.fillColor ? ann.opacity * 0.25 : undefined,
      });
    } else if (ann.type === 'ellipse') {
      const p1 = toPdfPoint(ann.x, ann.y, pw, ph, rot);
      const p2 = toPdfPoint(ann.x + ann.width, ann.y + ann.height, pw, ph, rot);
      page.drawEllipse({
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2,
        xScale: Math.abs(p2.x - p1.x) / 2,
        yScale: Math.abs(p2.y - p1.y) / 2,
        borderColor: hexToRgb(ann.color),
        borderWidth: ann.strokeWidth,
        borderOpacity: ann.opacity,
        color: ann.fillColor ? hexToRgb(ann.fillColor) : undefined,
        opacity: ann.fillColor ? ann.opacity * 0.25 : undefined,
      });
    } else if (ann.type === 'line' || ann.type === 'arrow') {
      const start = toPdfPoint(ann.x, ann.y, pw, ph, rot);
      const end = toPdfPoint(ann.x + ann.width, ann.y + ann.height, pw, ph, rot);
      const col = hexToRgb(ann.color);
      page.drawLine({
        start,
        end,
        thickness: ann.strokeWidth,
        color: col,
        opacity: ann.opacity,
      });

      if (ann.type === 'arrow') {
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const headLen = Math.max(10, ann.strokeWidth * 4.5);
        const left = {
          x: end.x - headLen * Math.cos(angle - Math.PI / 6),
          y: end.y - headLen * Math.sin(angle - Math.PI / 6),
        };
        const right = {
          x: end.x - headLen * Math.cos(angle + Math.PI / 6),
          y: end.y - headLen * Math.sin(angle + Math.PI / 6),
        };
        page.drawLine({ start: end, end: left, thickness: ann.strokeWidth, color: col, opacity: ann.opacity });
        page.drawLine({ start: end, end: right, thickness: ann.strokeWidth, color: col, opacity: ann.opacity });
      }
    } else if (ann.type === 'draw' && ann.points.length > 1) {
      const col = hexToRgb(ann.color);
      for (let pi = 1; pi < ann.points.length; pi++) {
        const a = toPdfPoint(ann.points[pi - 1].x, ann.points[pi - 1].y, pw, ph, rot);
        const b = toPdfPoint(ann.points[pi].x, ann.points[pi].y, pw, ph, rot);
        page.drawLine({
          start: a,
          end: b,
          thickness: ann.strokeWidth,
          color: col,
          opacity: ann.opacity,
          lineCap: LineCapStyle.Round,
        });
      }
    } else if (ann.type === 'image' || ann.type === 'signature') {
      const { bytes, isPng } = await dataUrlToPngOrJpgBytes(ann.dataUrl);
      const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      const boxW = ann.width * visualW;
      const boxH = ann.height * visualH;
      const origin = toPdfPoint(ann.x, ann.y + ann.height, pw, ph, rot);

      page.drawImage(embedded, {
        x: origin.x,
        y: origin.y,
        width: boxW,
        height: boxH,
        opacity: ann.opacity,
        rotate: degrees(rot),
      });
    }
  }

  onProgress?.(92, 'Saving edited PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(filename)}-edited.pdf`,
    mimeType: 'application/pdf',
    originalSize: sourceBytes.byteLength,
    outputSize: blob.size,
    pageCount: pages.length,
    canOpenInEditor: true,
    warning:
      totalStrippedChars > 0
        ? `${totalStrippedChars} unsupported character(s) (non-Latin/emoji) were omitted because standard PDF fonts support Latin/WinAnsi text only.`
        : undefined,
    stats: [
      { label: 'Annotations Baked', value: `${annotations.length}` },
      { label: 'Pages', value: `${pages.length}` },
    ],
  };
}

export interface WatermarkOptions {
  text: string;
  fontSize: number;
  opacity: number;
  rotation: number; // degrees
  color: string;
  position: 'center' | 'top' | 'bottom' | 'tile';
  pagesRange?: 'all' | 'first';
}

export async function addWatermarkToPdf(
  file: File,
  options: WatermarkOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  const sanitized = sanitizeWinAnsiWithReport(options.text.trim());
  const text = sanitized.text;
  if (!text) {
    throw new Error(
      sanitized.strippedCount > 0
        ? 'Watermark text contains only unsupported non-Latin/emoji characters. Standard PDF fonts support Latin/WinAnsi text.'
        : 'Enter watermark text before applying.'
    );
  }

  onProgress?.(20, 'Loading PDF document...');
  const bytes = await fileToUint8Array(file);
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const col = hexToRgb(options.color);
  const pages = doc.getPages();
  const textWidth = font.widthOfTextAtSize(text, options.fontSize);

  const targetPages = options.pagesRange === 'first' ? pages.slice(0, 1) : pages;

  targetPages.forEach((page, i) => {
    onProgress?.(
      25 + Math.round((i / Math.max(targetPages.length, 1)) * 60),
      `Stamping page ${i + 1} of ${targetPages.length}...`
    );
    const { width: pw, height: ph } = page.getSize();
    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;
    const visualW = pageRot === 90 || pageRot === 270 ? ph : pw;
    const visualH = pageRot === 90 || pageRot === 270 ? pw : ph;
    const effectiveRot = options.rotation + pageRot;
    const rad = (options.rotation * Math.PI) / 180;

    if (options.position === 'tile') {
      const stepX = Math.max(textWidth + 80, 200);
      const stepY = Math.max(options.fontSize * 3.5, 140);
      for (let vy = 0.08 * visualH; vy < visualH * 1.1; vy += stepY) {
        for (let vx = -0.1 * visualW; vx < visualW * 1.1; vx += stepX) {
          const pt = toPdfPoint(vx / visualW, vy / visualH, pw, ph, pageRot);
          page.drawText(text, {
            x: pt.x,
            y: pt.y,
            size: options.fontSize,
            font,
            color: col,
            opacity: options.opacity,
            rotate: degrees(effectiveRot),
          });
        }
      }
    } else {
      const vcy =
        options.position === 'top'
          ? visualH * 0.18
          : options.position === 'bottom'
          ? visualH * 0.86
          : visualH / 2;
      const vcx = visualW / 2;
      const vx = vcx - (textWidth / 2) * Math.cos(rad);
      const vy = vcy + (textWidth / 2) * Math.sin(rad) + options.fontSize / 3;
      const pt = toPdfPoint(vx / visualW, vy / visualH, pw, ph, pageRot);

      page.drawText(text, {
        x: pt.x,
        y: pt.y,
        size: options.fontSize,
        font,
        color: col,
        opacity: options.opacity,
        rotate: degrees(effectiveRot),
      });
    }
  });

  onProgress?.(92, 'Saving watermarked PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-watermarked.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: pages.length,
    canOpenInEditor: true,
    warning:
      sanitized.strippedCount > 0
        ? `${sanitized.strippedCount} unsupported character(s) were omitted because standard PDF fonts support Latin/WinAnsi text only.`
        : undefined,
    stats: [
      { label: 'Pages Stamped', value: `${targetPages.length}` },
      { label: 'Opacity', value: `${Math.round(options.opacity * 100)}%` },
    ],
  };
}

export interface PageNumberOptions {
  position:
    | 'bottom-center'
    | 'bottom-right'
    | 'bottom-left'
    | 'top-center'
    | 'top-right'
    | 'top-left';
  format: 'number' | 'page-x' | 'x-of-y' | 'page-x-of-y';
  fontSize: number;
  margin: number;
  startFrom: number;
  skipFirstPage: boolean;
  color: string;
}

export async function addPageNumbersToPdf(
  file: File,
  options: PageNumberOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(20, 'Loading PDF document...');
  const bytes = await fileToUint8Array(file);
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const col = hexToRgb(options.color);
  const pages = doc.getPages();
  const total = pages.length;

  const pagesNumbered = options.skipFirstPage ? Math.max(0, total - 1) : total;

  pages.forEach((page, idx) => {
    if (options.skipFirstPage && idx === 0) return;
    onProgress?.(
      25 + Math.round((idx / Math.max(total, 1)) * 60),
      `Numbering page ${idx + 1} of ${total}...`
    );

    const num = options.startFrom + (options.skipFirstPage ? idx - 1 : idx);
    const totalDisplay = options.startFrom + total - 1 - (options.skipFirstPage ? 1 : 0);

    let label = `${num}`;
    if (options.format === 'page-x') label = `Page ${num}`;
    if (options.format === 'x-of-y') label = `${num} / ${totalDisplay}`;
    if (options.format === 'page-x-of-y') label = `Page ${num} of ${totalDisplay}`;

    const { width: pw, height: ph } = page.getSize();
    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;
    const visualW = pageRot === 90 || pageRot === 270 ? ph : pw;
    const visualH = pageRot === 90 || pageRot === 270 ? pw : ph;
    const tw = font.widthOfTextAtSize(label, options.fontSize);

    let vx = visualW / 2 - tw / 2;
    if (options.position.endsWith('left')) vx = options.margin;
    if (options.position.endsWith('right')) vx = visualW - tw - options.margin;

    // Visual top-down Y baseline position
    let vy = visualH - options.margin;
    if (options.position.startsWith('top')) vy = options.margin + options.fontSize;

    const pt = toPdfPoint(vx / visualW, vy / visualH, pw, ph, pageRot);
    page.drawText(label, {
      x: pt.x,
      y: pt.y,
      size: options.fontSize,
      font,
      color: col,
      rotate: degrees(pageRot),
    });
  });

  onProgress?.(92, 'Saving numbered PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-numbered.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: total,
    canOpenInEditor: true,
    warning:
      pagesNumbered === 0
        ? 'No pages were numbered because "Skip cover / first page" is enabled on a 1-page PDF.'
        : undefined,
    stats: [
      { label: 'Pages Numbered', value: `${pagesNumbered}` },
      { label: 'Starting Index', value: `${options.startFrom}` },
    ],
  };
}
