import { PDFDocument, PDFFont, StandardFonts, rgb } from '@cantoo/pdf-lib';
import {
  Document as DocxDocument,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { ProcessedResult } from '../../types/pdf';
import {
  canvasToImageBytes,
  fileToUint8Array,
  loadPdfJsDocument,
  sanitizeWinAnsiWithReport,
  stripExtension,
  trackObjectUrl,
} from './pdfEngine';

export interface ImagesToPdfOptions {
  pageSize: 'fit' | 'a4' | 'letter';
  orientation: 'auto' | 'portrait' | 'landscape';
  margin: 'none' | 'small' | 'medium';
}

const PAGE_DIMS = {
  a4: { w: 595.28, h: 841.89 },
  letter: { w: 612, h: 792 },
};

/**
 * Reads EXIF Orientation tag (0x0112) from a JPEG buffer's APP1 segment.
 * Returns 1 when absent or unreadable.
 */
function getJpegExifOrientation(bytes: Uint8Array): number {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  while (offset + 4 < bytes.length) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xffe1) {
      const len = view.getUint16(offset, false);
      const exifStart = offset + 2;
      if (
        exifStart + 6 <= bytes.length &&
        bytes[exifStart] === 0x45 && // E
        bytes[exifStart + 1] === 0x78 && // x
        bytes[exifStart + 2] === 0x69 && // i
        bytes[exifStart + 3] === 0x66 && // f
        bytes[exifStart + 4] === 0x00 &&
        bytes[exifStart + 5] === 0x00
      ) {
        const tiff = exifStart + 6;
        if (tiff + 8 > bytes.length) return 1;
        const little = view.getUint16(tiff, false) === 0x4949;
        const ifdOffset = view.getUint32(tiff + 4, little);
        const dirStart = tiff + ifdOffset;
        if (dirStart + 2 > bytes.length) return 1;
        const entries = view.getUint16(dirStart, little);
        for (let i = 0; i < entries; i++) {
          const entry = dirStart + 2 + i * 12;
          if (entry + 12 > bytes.length) break;
          if (view.getUint16(entry, little) === 0x0112) {
            return view.getUint16(entry + 8, little) || 1;
          }
        }
      }
      offset += len;
    } else if ((marker & 0xff00) !== 0xff00) {
      break;
    } else if (marker === 0xffda) {
      break;
    } else {
      const len = view.getUint16(offset, false);
      offset += len;
    }
  }
  return 1;
}

async function loadImageToEmbeddable(
  file: File
): Promise<{ bytes: Uint8Array; isPng: boolean; width: number; height: number }> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg =
    rawBytes.length >= 3 &&
    rawBytes[0] === 0xff &&
    rawBytes[1] === 0xd8 &&
    rawBytes[2] === 0xff;
  const isPng =
    rawBytes.length >= 4 &&
    rawBytes[0] === 0x89 &&
    rawBytes[1] === 0x50 &&
    rawBytes[2] === 0x4e &&
    rawBytes[3] === 0x47;
  const exifOrientation = isJpeg ? getJpegExifOrientation(rawBytes) : 1;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode image "${file.name}".`));
      el.src = objectUrl;
    });

    // Fast lossless path for PNG and normally oriented JPEG
    if ((isJpeg && exifOrientation === 1) || isPng) {
      return {
        bytes: rawBytes,
        isPng,
        width: img.naturalWidth,
        height: img.naturalHeight,
      };
    }

    // Re-encode WebP or EXIF-rotated JPEG via canvas so orientation matches browser display
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.naturalWidth);
    canvas.height = Math.max(1, img.naturalHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    if (isJpeg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const outBytes = isJpeg
      ? await canvasToImageBytes(canvas, 'image/jpeg', 0.92)
      : await canvasToImageBytes(canvas, 'image/png');
    canvas.width = 0;
    canvas.height = 0;
    return {
      bytes: outBytes,
      isPng: !isJpeg,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function imagesToPdf(
  files: File[],
  options: ImagesToPdfOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  if (files.length === 0) throw new Error('Add at least one image to convert.');

  const doc = await PDFDocument.create();
  let totalOriginal = 0;
  const marginPt = options.margin === 'none' ? 0 : options.margin === 'small' ? 20 : 42;

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    totalOriginal += f.size;
    onProgress?.(
      10 + Math.round((i / files.length) * 80),
      `Embedding image ${i + 1} of ${files.length}: ${f.name}...`
    );

    const decoded = await loadImageToEmbeddable(f);
    const embedded = decoded.isPng
      ? await doc.embedPng(decoded.bytes)
      : await doc.embedJpg(decoded.bytes);

    let pageW = decoded.width + marginPt * 2;
    let pageH = decoded.height + marginPt * 2;

    if (options.pageSize !== 'fit') {
      const base = PAGE_DIMS[options.pageSize];
      const isImgLandscape = decoded.width > decoded.height;
      const useLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && isImgLandscape);
      pageW = useLandscape ? base.h : base.w;
      pageH = useLandscape ? base.w : base.h;
    }

    const page = doc.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - marginPt * 2);
    const availH = Math.max(10, pageH - marginPt * 2);

    const scale = Math.min(availW / decoded.width, availH / decoded.height);
    const drawW = decoded.width * scale;
    const drawH = decoded.height * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  onProgress?.(94, 'Finalizing PDF document...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename:
      files.length === 1
        ? `${stripExtension(files[0].name)}.pdf`
        : `images-to-pdf-${files.length}-pages.pdf`,
    mimeType: 'application/pdf',
    originalSize: totalOriginal,
    outputSize: blob.size,
    pageCount: files.length,
    canOpenInEditor: true,
    stats: [
      { label: 'Images Converted', value: `${files.length}` },
      { label: 'Page Size', value: options.pageSize.toUpperCase() },
    ],
  };
}

export interface RenderedPageImage {
  pageNumber: number;
  dataUrl: string;
  blob: Blob;
  filename: string;
  width: number;
  height: number;
}

export async function pdfToImages(
  file: File,
  format: 'jpeg' | 'png',
  options: { scale: number; quality: number },
  onProgress?: (pct: number, label: string) => void
): Promise<{ images: RenderedPageImage[]; zipResult: ProcessedResult }> {
  onProgress?.(10, 'Opening PDF document...');
  const bytes = await fileToUint8Array(file);
  const pdfDoc = await loadPdfJsDocument(bytes);
  const baseName = stripExtension(file.name);
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';

  const images: RenderedPageImage[] = [];
  const zip = new JSZip();

  try {
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      onProgress?.(
        12 + Math.round((p / pdfDoc.numPages) * 72),
        `Rendering page ${p} of ${pdfDoc.numPages} to ${ext.toUpperCase()}...`
      );
      const page = await pdfDoc.getPage(p);
      const vp = page.getViewport({ scale: options.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error(`Failed to encode page ${p}.`))),
          mime,
          format === 'jpeg' ? options.quality : undefined
        );
      });
      const previewUrl = trackObjectUrl(URL.createObjectURL(blob));
      const fname = `${baseName}-page-${String(p).padStart(2, '0')}.${ext}`;
      const arrBuf = await blob.arrayBuffer();
      zip.file(fname, arrBuf);

      images.push({
        pageNumber: p,
        dataUrl: previewUrl,
        blob,
        filename: fname,
        width: canvas.width,
        height: canvas.height,
      });

      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    void pdfDoc.destroy().catch(() => {});
  }

  onProgress?.(90, 'Bundling images into ZIP archive...');
  const zipBlob =
    images.length === 1
      ? images[0].blob
      : await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });

  return {
    images,
    zipResult: {
      blob: zipBlob,
      filename:
        images.length === 1
          ? images[0].filename
          : `${baseName}-${ext}-pages.zip`,
      mimeType: images.length === 1 ? mime : 'application/zip',
      originalSize: file.size,
      outputSize: zipBlob.size,
      pageCount: images.length,
      stats: [
        { label: 'Exported Pages', value: `${images.length}` },
        { label: 'Format', value: `${ext.toUpperCase()} (${options.scale}×)` },
      ],
    },
  };
}

const ALLOWED_PREVIEW_TAGS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'br', 'hr',
  'ul', 'ol', 'li', 'blockquote',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'img', 'a', 'span', 'code', 'pre', 'sub', 'sup',
]);

const DROP_ENTIRELY_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta',
]);

/**
 * Sanitizes Mammoth-generated HTML with a strict tag, attribute, and URL scheme
 * allowlist before rendering in the browser preview pane.
 */
export function sanitizePreviewHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, 'text/html');

  const sanitizeNode = (node: Node): void => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        node.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName.toLowerCase();

      if (DROP_ENTIRELY_TAGS.has(tag)) {
        node.removeChild(el);
        continue;
      }

      sanitizeNode(el);

      if (!ALLOWED_PREVIEW_TAGS.has(tag)) {
        // Unwrap disallowed wrapper elements while preserving sanitized children
        while (el.firstChild) {
          node.insertBefore(el.firstChild, el);
        }
        node.removeChild(el);
        continue;
      }

      // Strip all attributes except tightly allowlisted safe ones
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith('on') || name === 'style' || name === 'srcdoc' || name === 'formaction') {
          el.removeAttribute(attr.name);
          continue;
        }
        if (tag === 'a' && name === 'href') {
          const safeHref = /^(https?:|mailto:)/i.test(val);
          if (!safeHref) el.removeAttribute(attr.name);
          else el.setAttribute('rel', 'noopener noreferrer');
          continue;
        }
        if (tag === 'img' && name === 'src') {
          const safeSrc = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val);
          if (!safeSrc) el.removeAttribute(attr.name);
          continue;
        }
        if (tag === 'img' && (name === 'alt' || name === 'title')) continue;
        if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) {
          if (!/^\d+$/.test(val)) el.removeAttribute(attr.name);
          continue;
        }
        el.removeAttribute(attr.name);
      }
    }
  };

  sanitizeNode(parsed.body);
  return parsed.body.innerHTML;
}

/**
 * Verifies that a ZIP-based upload actually contains DOCX OOXML structure
 * ([Content_Types].xml and word/document.xml) before parsing with Mammoth.
 */
async function assertValidDocxArchive(buf: ArrayBuffer, filename: string): Promise<void> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw new Error(`"${filename}" is not a readable .docx archive. It may be corrupted or an older binary .doc file.`);
  }
  const hasContentTypes = Boolean(zip.file('[Content_Types].xml'));
  const hasDocumentXml = Boolean(zip.file('word/document.xml'));
  if (!hasContentTypes || !hasDocumentXml) {
    throw new Error(
      `"${filename}" is a ZIP container, not a valid Word (.docx) document (missing word/document.xml).`
    );
  }
}

export async function extractDocxPreviewHtml(
  file: File
): Promise<{ html: string; messages: string[] }> {
  const buf = await file.arrayBuffer();
  await assertValidDocxArchive(buf, file.name);
  const result = await mammoth.convertToHtml({ arrayBuffer: buf });
  return {
    html: sanitizePreviewHtml(result.value),
    messages: result.messages.map((m) => m.message),
  };
}

function extractTextWithBreaks(el: Element, preserveWhitespace = false): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent || '');
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const childEl = node as Element;
      const t = childEl.tagName.toLowerCase();
      if (t === 'br') {
        parts.push('\n');
        return;
      }
      if (t === 'ul' || t === 'ol') return;
      for (const c of Array.from(childEl.childNodes)) {
        walk(c);
      }
    }
  };
  walk(el);
  const joined = parts.join('');
  return preserveWhitespace ? joined : joined.replace(/[ \t\r]+/g, ' ').trim();
}

function wrapSingleLineToLines(
  cleanLine: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const trimmed = cleanLine.trim();
  if (!trimmed) return [];
  const words = trimmed.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(slice + ch, fontSize) <= maxWidth) {
            slice += ch;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function wrapTextToLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  onStripped?: (count: number) => void
): string[] {
  const sanitized = sanitizeWinAnsiWithReport(text);
  if (sanitized.strippedCount > 0) onStripped?.(sanitized.strippedCount);
  const rawLines = sanitized.text.split('\n');
  const out: string[] = [];
  for (const rl of rawLines) {
    const norm = rl.replace(/\s+/g, ' ').trim();
    if (!norm) continue;
    out.push(...wrapSingleLineToLines(norm, font, fontSize, maxWidth));
  }
  return out;
}

export async function wordToPdf(
  file: File,
  options: { pageSize: 'a4' | 'letter'; marginPt: number },
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(18, 'Validating & parsing DOCX structure...');
  const buf = await file.arrayBuffer();
  await assertValidDocxArchive(buf, file.name);
  const { value: html, messages } = await mammoth.convertToHtml({ arrayBuffer: buf });

  onProgress?.(45, 'Laying out vector PDF pages...');
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const dims = PAGE_DIMS[options.pageSize];
  const margin = options.marginPt;
  const contentW = dims.w - margin * 2;
  const printableH = dims.h - margin * 2;
  const ink = rgb(0.08, 0.11, 0.18);
  const muted = rgb(0.38, 0.44, 0.53);
  const borderCol = rgb(0.84, 0.87, 0.91);

  let page = doc.addPage([dims.w, dims.h]);
  let cursorY = dims.h - margin;
  let strippedChars = 0;
  let skippedImages = 0;
  let hasMergedTableCells = false;
  let drawnContentCount = 0;

  const trackStripped = (count: number) => {
    strippedChars += count;
  };

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < margin) {
      page = doc.addPage([dims.w, dims.h]);
      cursorY = dims.h - margin;
    }
  };

  const drawEmbeddedImage = async (imgEl: Element) => {
    const src = imgEl.getAttribute('src');
    if (!src || !src.startsWith('data:image/')) {
      skippedImages++;
      return;
    }
    try {
      const imgRes = await fetch(src);
      const imgBlob = await imgRes.blob();
      const imgBytes = new Uint8Array(await imgBlob.arrayBuffer());
      const emb =
        imgBytes.length >= 4 &&
        imgBytes[0] === 0x89 &&
        imgBytes[1] === 0x50 &&
        imgBytes[2] === 0x4e &&
        imgBytes[3] === 0x47
          ? await doc.embedPng(imgBytes)
          : imgBytes.length >= 3 &&
            imgBytes[0] === 0xff &&
            imgBytes[1] === 0xd8 &&
            imgBytes[2] === 0xff
          ? await doc.embedJpg(imgBytes)
          : null;
      if (!emb) {
        skippedImages++;
        return;
      }
      const scale = Math.min(1, contentW / emb.width, Math.min(320, printableH - 20) / emb.height);
      const iw = emb.width * scale;
      const ih = emb.height * scale;
      ensureSpace(ih + 12);
      page.drawImage(emb, { x: margin, y: cursorY - ih, width: iw, height: ih });
      cursorY -= ih + 12;
      drawnContentCount++;
    } catch {
      skippedImages++;
    }
  };

  const drawWrappedBlock = (
    text: string,
    opts: {
      font: PDFFont;
      size: number;
      lineGap: number;
      spaceAfter: number;
      indent?: number;
      prefix?: string;
      color?: ReturnType<typeof rgb>;
    }
  ) => {
    const indent = opts.indent || 0;
    const availW = Math.max(80, contentW - indent);
    const lines = wrapTextToLines(text, opts.font, opts.size, availW, trackStripped);
    if (lines.length === 0) return;

    lines.forEach((line, idx) => {
      ensureSpace(opts.size + opts.lineGap);
      if (idx === 0 && opts.prefix) {
        page.drawText(opts.prefix, {
          x: margin + Math.max(0, indent - 14),
          y: cursorY - opts.size,
          size: opts.size,
          font: bold,
          color: opts.color || ink,
        });
      }
      page.drawText(line, {
        x: margin + indent,
        y: cursorY - opts.size,
        size: opts.size,
        font: opts.font,
        color: opts.color || ink,
      });
      cursorY -= opts.size + opts.lineGap;
    });
    cursorY -= opts.spaceAfter;
    drawnContentCount++;
  };

  const walkList = (listEl: Element, ordered: boolean, depth: number) => {
    const directItems = Array.from(listEl.children).filter(
      (c) => c.tagName.toLowerCase() === 'li'
    );
    directItems.forEach((li, liIdx) => {
      const ownText = extractTextWithBreaks(li);
      if (ownText) {
        drawWrappedBlock(ownText, {
          font: regular,
          size: 10.2,
          lineGap: 4.2,
          spaceAfter: 3.5,
          indent: 20 + Math.min(depth, 4) * 16,
          prefix: ordered ? `${liIdx + 1}.` : '-',
        });
      }
      // Recurse into direct nested lists without duplicating parent text
      for (const child of Array.from(li.children)) {
        const ct = child.tagName.toLowerCase();
        if (ct === 'ul' || ct === 'ol') {
          walkList(child, ct === 'ol', depth + 1);
        }
      }
    });
    if (depth === 0) cursorY -= 5;
  };

  const parser = new DOMParser();
  const parsedDom = parser.parseFromString(html, 'text/html');
  const bodyNodes = Array.from(parsedDom.body.children);

  if (bodyNodes.length === 0 && parsedDom.body.textContent?.trim()) {
    drawWrappedBlock(parsedDom.body.textContent, {
      font: regular,
      size: 10.5,
      lineGap: 4.5,
      spaceAfter: 8,
    });
  }

  for (let i = 0; i < bodyNodes.length; i++) {
    const el = bodyNodes[i];
    const tag = el.tagName.toLowerCase();
    onProgress?.(
      45 + Math.round((i / Math.max(bodyNodes.length, 1)) * 42),
      'Generating PDF typography & layout...'
    );

    if (tag === 'img') {
      await drawEmbeddedImage(el);
    } else if (tag === 'h1') {
      cursorY -= 6;
      drawWrappedBlock(extractTextWithBreaks(el), {
        font: bold,
        size: 20,
        lineGap: 6,
        spaceAfter: 10,
      });
    } else if (tag === 'h2') {
      cursorY -= 4;
      drawWrappedBlock(extractTextWithBreaks(el), {
        font: bold,
        size: 15.5,
        lineGap: 5,
        spaceAfter: 8,
      });
    } else if (tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      drawWrappedBlock(extractTextWithBreaks(el), {
        font: bold,
        size: tag === 'h3' ? 12.5 : 11,
        lineGap: 4,
        spaceAfter: 6,
      });
    } else if (tag === 'p' || tag === 'div' || tag === 'figure') {
      const imgs = Array.from(el.querySelectorAll('img'));
      const textOnly = extractTextWithBreaks(el);
      if (textOnly) {
        const isAllBold =
          el.children.length === 1 &&
          (el.children[0].tagName.toLowerCase() === 'strong' ||
            el.children[0].tagName.toLowerCase() === 'b') &&
          extractTextWithBreaks(el.children[0]) === textOnly;
        const isAllItalic =
          el.children.length === 1 &&
          (el.children[0].tagName.toLowerCase() === 'em' ||
            el.children[0].tagName.toLowerCase() === 'i') &&
          extractTextWithBreaks(el.children[0]) === textOnly;
        drawWrappedBlock(textOnly, {
          font: isAllBold ? bold : isAllItalic ? italic : regular,
          size: 10.5,
          lineGap: 4.8,
          spaceAfter: 8,
        });
      }
      for (const imgEl of imgs) {
        await drawEmbeddedImage(imgEl);
      }
    } else if (tag === 'pre') {
      const preText = extractTextWithBreaks(el, true);
      drawWrappedBlock(preText, {
        font: regular,
        size: 9.2,
        lineGap: 3.8,
        spaceAfter: 8,
        indent: 8,
        color: muted,
      });
    } else if (tag === 'ul' || tag === 'ol') {
      walkList(el, tag === 'ol', 0);
      for (const imgEl of Array.from(el.querySelectorAll('img'))) {
        await drawEmbeddedImage(imgEl);
      }
    } else if (tag === 'blockquote') {
      const quoteText = extractTextWithBreaks(el);
      if (quoteText) {
        const lines = wrapTextToLines(quoteText, italic, 10, contentW - 22, trackStripped);
        lines.forEach((ln) => {
          ensureSpace(16);
          page.drawLine({
            start: { x: margin + 6, y: cursorY },
            end: { x: margin + 6, y: cursorY - 14.5 },
            thickness: 2,
            color: rgb(0.145, 0.388, 0.922),
          });
          page.drawText(ln, {
            x: margin + 16,
            y: cursorY - 10,
            size: 10,
            font: italic,
            color: muted,
          });
          cursorY -= 14.5;
        });
        cursorY -= 8;
        drawnContentCount++;
      }
    } else if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      for (const tr of trs) {
        const cells = Array.from(tr.querySelectorAll('th, td'));
        if (cells.length === 0) continue;
        if (cells.some((c) => c.hasAttribute('colspan') || c.hasAttribute('rowspan'))) {
          hasMergedTableCells = true;
        }
        const colW = contentW / cells.length;
        const isHeader = cells.some((c) => c.tagName.toLowerCase() === 'th');
        const cellFont = isHeader ? bold : regular;
        const wrappedCells = cells.map((c) =>
          wrapTextToLines(
            extractTextWithBreaks(c),
            cellFont,
            9.2,
            Math.max(30, colW - 10),
            trackStripped
          )
        );
        const lineHeight = 13;
        const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
        const maxLinesPerPage = Math.max(1, Math.floor((printableH - 12) / lineHeight));

        // Chunk rows that exceed a single page height so text never overflows off-page
        let lineOffset = 0;
        while (lineOffset < maxLines) {
          const chunkCount = Math.min(maxLinesPerPage, maxLines - lineOffset);
          const rowH = chunkCount * lineHeight + 10;
          ensureSpace(rowH);

          cells.forEach((_, ci) => {
            const cx = margin + ci * colW;
            page.drawRectangle({
              x: cx,
              y: cursorY - rowH,
              width: colW,
              height: rowH,
              color: isHeader && lineOffset === 0 ? rgb(0.94, 0.96, 1) : rgb(1, 1, 1),
              borderColor: borderCol,
              borderWidth: 0.6,
            });
            const slice = wrappedCells[ci].slice(lineOffset, lineOffset + chunkCount);
            slice.forEach((ln, li) => {
              page.drawText(ln, {
                x: cx + 5,
                y: cursorY - 12 - li * lineHeight,
                size: 9.2,
                font: cellFont,
                color: ink,
              });
            });
          });
          cursorY -= rowH;
          lineOffset += chunkCount;
        }
        drawnContentCount++;
      }
      for (const imgEl of Array.from(el.querySelectorAll('img'))) {
        await drawEmbeddedImage(imgEl);
      }
      cursorY -= 10;
    } else if (tag === 'hr') {
      ensureSpace(12);
      cursorY -= 4;
      page.drawLine({
        start: { x: margin, y: cursorY },
        end: { x: dims.w - margin, y: cursorY },
        thickness: 0.7,
        color: borderCol,
      });
      cursorY -= 8;
    } else {
      const txt = extractTextWithBreaks(el);
      if (txt) {
        drawWrappedBlock(txt, {
          font: regular,
          size: 10.5,
          lineGap: 4.5,
          spaceAfter: 8,
        });
      }
    }
  }

  if (drawnContentCount === 0 && strippedChars > 0) {
    throw new Error(
      `This document contains ${strippedChars} non-Latin/Unicode character(s) that cannot be rendered with standard PDF fonts. Full Unicode/CJK/RTL font embedding is not bundled yet.`
    );
  }

  onProgress?.(94, 'Writing vector PDF...');
  const outBytes = await doc.save({ useObjectStreams: true });
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  const warnings: string[] = [];
  if (strippedChars > 0) {
    warnings.push(
      `${strippedChars} unsupported character(s) (non-Latin/emoji) were omitted because standard PDF fonts support Latin/WinAnsi text only.`
    );
  }
  if (skippedImages > 0) {
    warnings.push(
      `${skippedImages} embedded image(s) used an unsupported format (e.g. WebP/GIF/SVG/EMF) and were skipped.`
    );
  }

  const warningsCount = messages.length;
  return {
    blob,
    filename: `${stripExtension(file.name)}.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: doc.getPageCount(),
    canOpenInEditor: true,
    warning: warnings.length > 0 ? warnings.join(' ') : undefined,
    stats: [
      { label: 'Output Pages', value: `${doc.getPageCount()}` },
      { label: 'Format', value: 'Selectable Vector PDF' },
    ],
    notes: [
      'Converted locally using Mammoth.js + vector PDF layout. Headings, paragraphs, nested lists, tables, and embedded PNG/JPEG images are preserved.',
      ...(hasMergedTableCells
        ? ['Note: Merged table cells (colspan/rowspan) were simplified into equal-width columns.']
        : []),
      ...(warningsCount > 0
        ? [`Note: ${warningsCount} minor DOCX style element(s) used standard fallback typography.`]
        : ['Custom fonts, mixed inline bold/italic runs, hyperlinks, floating shapes, and headers/footers may simplify slightly compared to Microsoft Word.']),
    ],
  };
}

interface PositionedTextRun {
  str: string;
  x: number;
  y: number;
  fontSize: number;
}

export async function pdfToWord(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(12, 'Reading PDF text streams...');
  const bytes = await fileToUint8Array(file);
  const pdfDoc = await loadPdfJsDocument(bytes);

  const paragraphs: Paragraph[] = [];
  let totalCharsExtracted = 0;

  // Gather font sizes across pages to determine median body size
  const allFontSizes: number[] = [];
  const pageLinesList: { lineText: string; fontSize: number; gapAbove: number }[][] = [];
  const numPages = pdfDoc.numPages;

  try {
    for (let p = 1; p <= numPages; p++) {
      onProgress?.(
        15 + Math.round((p / numPages) * 55),
        `Extracting text layout from page ${p} of ${numPages}...`
      );
      const page = await pdfDoc.getPage(p);
      const content = await page.getTextContent();

      const runs: PositionedTextRun[] = [];
      for (const item of content.items) {
        if ('str' in item && item.str.trim()) {
          const fontSize = Math.max(
            6,
            Math.round(Math.hypot(item.transform[0], item.transform[1]) * 10) / 10
          );
          runs.push({
            str: item.str,
            x: item.transform[4],
            y: item.transform[5],
            fontSize,
          });
          allFontSizes.push(fontSize);
          totalCharsExtracted += item.str.trim().length;
        }
      }

      // Group runs into visual horizontal lines by Y coordinate tolerance
      runs.sort((a, b) => b.y - a.y || a.x - b.x);
      const grouped: { y: number; runs: PositionedTextRun[] }[] = [];
      for (const r of runs) {
        const tolerance = Math.max(3, r.fontSize * 0.45);
        const existing = grouped.find((g) => Math.abs(g.y - r.y) <= tolerance);
        if (existing) {
          existing.runs.push(r);
        } else {
          grouped.push({ y: r.y, runs: [r] });
        }
      }

      grouped.sort((a, b) => b.y - a.y);
      const lines: { lineText: string; fontSize: number; gapAbove: number }[] = [];
      let prevY: number | null = null;

      for (const g of grouped) {
        g.runs.sort((a, b) => a.x - b.x);
        let lineText = '';
        for (let i = 0; i < g.runs.length; i++) {
          const cur = g.runs[i];
          if (i > 0) {
            const prev = g.runs[i - 1];
            // Estimate gap between runs
            const approxPrevEnd = prev.x + prev.str.length * prev.fontSize * 0.45;
            if (cur.x - approxPrevEnd > prev.fontSize * 0.25 && !lineText.endsWith(' ')) {
              lineText += ' ';
            }
          }
          lineText += cur.str;
        }
        const avgFontSize =
          g.runs.reduce((acc, r) => acc + r.fontSize, 0) / Math.max(1, g.runs.length);
        const gapAbove = prevY === null ? 0 : prevY - g.y;
        prevY = g.y;

        const trimmed = lineText.replace(/\s+/g, ' ').trim();
        if (trimmed) {
          lines.push({ lineText: trimmed, fontSize: avgFontSize, gapAbove });
        }
      }
      pageLinesList.push(lines);
    }
  } finally {
    void pdfDoc.destroy().catch(() => {});
  }

  if (totalCharsExtracted === 0) {
    throw new Error(
      'No selectable text was found in this PDF. It appears to be a scanned image-only document. Browser-side OCR is not included — use PDF to JPG/PNG to export page images instead.'
    );
  }

  // Median body font size
  const sortedSizes = [...allFontSizes].sort((a, b) => a - b);
  const medianSize = sortedSizes[Math.floor(sortedSizes.length / 2)] || 11;

  onProgress?.(78, 'Building editable Word (.docx) document...');

  pageLinesList.forEach((lines, pageIdx) => {
    if (pageIdx > 0) {
      paragraphs.push(new Paragraph({ children: [new PageBreak()] }));
    }

    let currentParaText = '';
    let currentParaIsHeading: 0 | 1 | 2 = 0;

    const flush = () => {
      if (!currentParaText.trim()) return;
      if (currentParaIsHeading === 1) {
        paragraphs.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 180, after: 100 },
            children: [new TextRun({ text: currentParaText.trim(), bold: true })],
          })
        );
      } else if (currentParaIsHeading === 2) {
        paragraphs.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 140, after: 80 },
            children: [new TextRun({ text: currentParaText.trim(), bold: true })],
          })
        );
      } else {
        paragraphs.push(
          new Paragraph({
            spacing: { after: 110 },
            children: [new TextRun({ text: currentParaText.trim() })],
          })
        );
      }
      currentParaText = '';
      currentParaIsHeading = 0;
    };

    for (const ln of lines) {
      const headingLevel: 0 | 1 | 2 =
        ln.fontSize >= medianSize * 1.55
          ? 1
          : ln.fontSize >= medianSize * 1.22
          ? 2
          : 0;

      const isBullet =
        ln.lineText.startsWith('•') ||
        ln.lineText.startsWith('- ') ||
        ln.lineText.startsWith('* ');

      const startsNewParagraph =
        headingLevel !== currentParaIsHeading ||
        ln.gapAbove > ln.fontSize * 1.7 ||
        isBullet;

      if (startsNewParagraph) flush();
      currentParaIsHeading = headingLevel;
      currentParaText += (currentParaText ? ' ' : '') + ln.lineText;
    }
    flush();
  });

  const docxDoc = new DocxDocument({
    creator: 'Doxoryx',
    title: stripExtension(file.name),
    sections: [{ properties: {}, children: paragraphs }],
  });

  onProgress?.(92, 'Packaging .docx archive...');
  const docxBlob = await Packer.toBlob(docxDoc);

  return {
    blob: docxBlob,
    filename: `${stripExtension(file.name)}.docx`,
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    originalSize: file.size,
    outputSize: docxBlob.size,
    pageCount: numPages,
    canOpenInEditor: false,
    stats: [
      { label: 'Source Pages', value: `${numPages}` },
      { label: 'Extracted Characters', value: totalCharsExtracted.toLocaleString() },
    ],
    notes: [
      'Real text and inferred headings were exported into a standards-compliant .docx file.',
      'Limitation: Complex multi-column layouts, embedded vector drawings, and custom graphic tables are simplified. Scanned pages require OCR.',
    ],
  };
}
