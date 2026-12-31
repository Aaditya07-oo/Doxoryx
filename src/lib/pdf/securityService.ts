import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { PdfMetadataInfo, ProcessedResult } from '../../types/pdf';
import { fileToUint8Array, isPasswordError, stripExtension } from './pdfEngine';

export interface ProtectOptions {
  userPassword: string;
  ownerPassword?: string;
  algorithm: 'AES-256' | 'AES-128';
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
  allowAnnotating: boolean;
  allowFillingForms: boolean;
}

export async function protectPdf(
  file: File,
  options: ProtectOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  if (!options.userPassword || options.userPassword.length < 4) {
    throw new Error('Please enter a password of at least 4 characters.');
  }
  const trimmedOwner = options.ownerPassword?.trim();
  if (trimmedOwner && trimmedOwner.length < 4) {
    throw new Error('Owner password must be at least 4 characters (or leave blank to match user password).');
  }
  if (options.algorithm === 'AES-128') {
    const hasNonLatin1 =
      /[^\x00-\xFF]/.test(options.userPassword) ||
      (trimmedOwner ? /[^\x00-\xFF]/.test(trimmedOwner) : false);
    if (hasNonLatin1) {
      throw new Error(
        'AES-128 only supports Latin-1 characters in passwords. Switch to AES-256 to use Unicode characters.'
      );
    }
  }

  onProgress?.(25, 'Reading PDF structure...');
  const bytes = await fileToUint8Array(file);
  const doc = await PDFDocument.load(bytes);

  onProgress?.(60, `Applying ${options.algorithm} encryption...`);
  doc.encrypt({
    userPassword: options.userPassword,
    ownerPassword: trimmedOwner || options.userPassword,
    algorithm: options.algorithm,
    permissions: {
      printing: options.allowPrinting ? 'highResolution' : false,
      copying: options.allowCopying,
      modifying: options.allowModifying,
      annotating: options.allowAnnotating,
      fillingForms: options.allowFillingForms,
      contentAccessibility: true,
      documentAssembly: options.allowModifying,
    },
  });

  onProgress?.(88, 'Writing encrypted PDF streams...');
  const outBytes = await doc.save({ useObjectStreams: true });
  onProgress?.(94, 'Verifying encrypted output...');
  let verifiedEncrypted = false;
  try {
    await PDFDocument.load(outBytes);
  } catch (err) {
    verifiedEncrypted = isPasswordError(err).needsPassword;
  }
  if (!verifiedEncrypted) {
    throw new Error('Encryption verification failed: the output PDF could not be confirmed as encrypted.');
  }
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-protected.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: doc.getPageCount(),
    canOpenInEditor: false,
    stats: [
      { label: 'Cipher', value: options.algorithm },
      { label: 'Pages Encrypted', value: `${doc.getPageCount()}` },
    ],
    notes: [
      'Document is encrypted with ISO 32000-2 standards-compliant cryptography inside your browser.',
      'Doxoryx does not store your password — keep it safe, as encrypted files cannot be recovered without it.',
    ],
  };
}

export async function checkPdfEncrypted(file: File): Promise<boolean> {
  try {
    const bytes = await fileToUint8Array(file);
    await PDFDocument.load(bytes);
    return false;
  } catch (err) {
    return isPasswordError(err).needsPassword;
  }
}

export async function unlockPdf(
  file: File,
  password: string,
  onProgress?: (pct: number, label: string) => void
): Promise<ProcessedResult> {
  onProgress?.(18, 'Checking document encryption...');
  const alreadyUnencrypted = !(await checkPdfEncrypted(file));
  if (alreadyUnencrypted) {
    throw new Error(
      'This PDF is not password-protected or encrypted. No unlocking is needed.'
    );
  }

  const bytes = await fileToUint8Array(file);

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      password: password || '',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      msg.includes('password') ||
      msg.includes('decrypt') ||
      msg.includes('encrypted')
    ) {
      throw new Error(
        password
          ? 'Incorrect password. Please double-check the document password and try again.'
          : 'This PDF requires an open (user) password to decrypt. Enter the authorized password above.'
      );
    }
    throw err;
  }

  onProgress?.(68, 'Removing encryption & saving unlocked copy...');
  // Re-create via copyPages so no residual /Encrypt dictionary remains
  const unlockedDoc = await PDFDocument.create();
  const copied = await unlockedDoc.copyPages(doc, doc.getPageIndices());
  copied.forEach((p) => unlockedDoc.addPage(p));

  const outBytes = await unlockedDoc.save({ useObjectStreams: true });
  onProgress?.(92, 'Verifying unlocked output...');
  const verifyUnlocked = await PDFDocument.load(outBytes, { updateMetadata: false });
  if (verifyUnlocked.isEncrypted) {
    throw new Error('Unlock verification failed: the output PDF still appears encrypted.');
  }
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    blob,
    filename: `${stripExtension(file.name)}-unlocked.pdf`,
    mimeType: 'application/pdf',
    originalSize: file.size,
    outputSize: blob.size,
    pageCount: unlockedDoc.getPageCount(),
    canOpenInEditor: true,
    stats: [
      { label: 'Encryption', value: 'Removed' },
      { label: 'Pages Saved', value: `${unlockedDoc.getPageCount()}` },
    ],
    notes: [
      'Password protection and permission flags have been removed from the exported copy.',
      'Note: Rebuilding pages into a fresh PDF may omit document-level bookmarks, attachments, or interactive form structures.',
    ],
  };
}

export async function inspectPdfMetadata(file: File): Promise<PdfMetadataInfo> {
  const bytes = await fileToUint8Array(file);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const catalog = doc.catalog;
  const hasXmp = catalog.has(PDFName.of('Metadata'));

  const creation = doc.getCreationDate();
  const mod = doc.getModificationDate();

  const headerText = new TextDecoder('latin1').decode(bytes.slice(0, 32));
  const versionMatch = headerText.match(/%PDF-(\d+\.\d+)/);

  return {
    title: doc.getTitle() || undefined,
    author: doc.getAuthor() || undefined,
    subject: doc.getSubject() || undefined,
    keywords: doc.getKeywords() || undefined,
    creator: doc.getCreator() || undefined,
    producer: doc.getProducer() || undefined,
    creationDate: creation ? creation.toISOString() : undefined,
    modificationDate: mod ? mod.toISOString() : undefined,
    hasXmpMetadata: hasXmp,
    pageCount: doc.getPageCount(),
    pdfVersion: versionMatch?.[1],
  };
}

export async function removePdfMetadata(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<{ result: ProcessedResult; fieldsRemoved: number }> {
  onProgress?.(25, 'Scanning document metadata...');
  const bytes = await fileToUint8Array(file);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });

  let removedCount = 0;
  const checkFields = [
    doc.getTitle(),
    doc.getAuthor(),
    doc.getSubject(),
    doc.getKeywords(),
    doc.getCreator(),
    doc.getProducer(),
    doc.getCreationDate(),
    doc.getModificationDate(),
  ];
  removedCount = checkFields.filter(Boolean).length;

  onProgress?.(60, 'Scrubbing Info dictionary & XMP stream...');
  // Rebuild clean document without Info dictionary or XMP Metadata stream
  const cleanDoc = await PDFDocument.create({ updateMetadata: false });
  const pages = await cleanDoc.copyPages(doc, doc.getPageIndices());
  pages.forEach((p) => cleanDoc.addPage(p));

  let xmpStreamsRemoved = 0;
  if (doc.catalog.has(PDFName.of('Metadata'))) {
    xmpStreamsRemoved++;
  }
  if (cleanDoc.catalog.has(PDFName.of('Metadata'))) {
    cleanDoc.catalog.delete(PDFName.of('Metadata'));
  }

  // Scrub page-level & image/XObject-level XMP /Metadata streams and /PieceInfo
  const metadataKey = PDFName.of('Metadata');
  const pieceInfoKey = PDFName.of('PieceInfo');
  const resourcesKey = PDFName.of('Resources');
  const xObjectKey = PDFName.of('XObject');
  let pieceInfoRemoved = 0;

  for (const page of cleanDoc.getPages()) {
    const node = page.node;
    if (node.has(metadataKey)) {
      node.delete(metadataKey);
      xmpStreamsRemoved++;
    }
    if (node.has(pieceInfoKey)) {
      node.delete(pieceInfoKey);
      pieceInfoRemoved++;
    }
    const resources = node.lookupMaybe(resourcesKey, PDFDict);
    if (!resources) continue;
    const xObjects = resources.lookupMaybe(xObjectKey, PDFDict);
    if (!xObjects) continue;
    for (const key of xObjects.keys()) {
      const obj = xObjects.lookup(key);
      if (obj && 'dict' in obj && obj.dict instanceof PDFDict) {
        if (obj.dict.has(metadataKey)) {
          obj.dict.delete(metadataKey);
          xmpStreamsRemoved++;
        }
        if (obj.dict.has(pieceInfoKey)) {
          obj.dict.delete(pieceInfoKey);
          pieceInfoRemoved++;
        }
      }
    }
  }

  removedCount += xmpStreamsRemoved + pieceInfoRemoved;

  // Clear info dictionary ref entirely
  cleanDoc.context.trailerInfo.Info = undefined;

  onProgress?.(88, 'Writing & verifying privacy-scrubbed PDF...');
  const outBytes = await cleanDoc.save({ useObjectStreams: true });
  const verifyClean = await PDFDocument.load(outBytes, { updateMetadata: false });
  const remainingInfo = [
    verifyClean.getTitle(),
    verifyClean.getAuthor(),
    verifyClean.getSubject(),
    verifyClean.getKeywords(),
    verifyClean.getCreator(),
    verifyClean.getProducer(),
  ].filter(Boolean);
  if (verifyClean.catalog.has(metadataKey) || remainingInfo.length > 0) {
    throw new Error('Metadata scrub verification failed: residual document metadata was still detected.');
  }
  const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });

  return {
    fieldsRemoved: removedCount,
    result: {
      blob,
      filename: `${stripExtension(file.name)}-no-metadata.pdf`,
      mimeType: 'application/pdf',
      originalSize: file.size,
      outputSize: blob.size,
      pageCount: cleanDoc.getPageCount(),
      canOpenInEditor: true,
      stats: [
        { label: 'Fields Scrubbed', value: `${removedCount}` },
        {
          label: 'XMP Streams',
          value: xmpStreamsRemoved > 0 ? `${xmpStreamsRemoved} removed` : 'None found',
        },
      ],
      notes: [
        'Info dictionary entries, catalog/page/image XMP /Metadata streams, and /PieceInfo dictionaries have been stripped.',
        'Note: Rebuilding pages into a clean PDF may omit document-level bookmarks, attachments, or interactive form structures.',
      ],
    },
  };
}
