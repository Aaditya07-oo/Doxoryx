import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Download,
  ImagePlus,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import { TOOL_MAP } from '../../data/tools';
import {
  extractDocxPreviewHtml,
  imagesToPdf,
  ImagesToPdfOptions,
  pdfToImages,
  pdfToWord,
  RenderedPageImage,
  wordToPdf,
} from '../../lib/pdf/convertService';
import {
  downloadBlob,
  formatBytes,
  friendlyPdfError,
  revokeObjectUrl,
  trackObjectUrl,
  validateFileHeader,
} from '../../lib/pdf/pdfEngine';
import { ProcessedResult, ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ProcessingOverlay } from '../common/ProcessingOverlay';
import { ResultCard } from '../common/ResultCard';

interface ConvertToolsProps {
  toolId: ToolId;
  initialFile?: File;
  onOpenInEditor: (file: File) => void;
}

interface ImageQueueItem {
  file: File;
  previewUrl: string;
}

export const ConvertTools: React.FC<ConvertToolsProps> = ({
  toolId,
  initialFile,
  onOpenInEditor,
}) => {
  const tool = TOOL_MAP[toolId];
  const isImagesToPdf =
    toolId === 'jpg-to-pdf' || toolId === 'png-to-pdf' || toolId === 'images-to-pdf';
  const isPdfToImages = toolId === 'pdf-to-jpg' || toolId === 'pdf-to-png';

  // Images -> PDF
  const [imgQueue, setImgQueue] = useState<ImageQueueItem[]>([]);
  const [imgOpts, setImgOpts] = useState<ImagesToPdfOptions>({
    pageSize: 'a4',
    orientation: 'auto',
    margin: 'small',
  });

  // Single file for PDF -> Images / Word <-> PDF
  const [file, setFile] = useState<File | null>(
    !isImagesToPdf ? initialFile || null : null
  );

  // PDF -> Images options & gallery result
  const [dpiScale, setDpiScale] = useState(2);
  const [jpgQuality, setJpgQuality] = useState(0.88);
  const [renderedImages, setRenderedImages] = useState<RenderedPageImage[]>([]);

  // Word -> PDF preview
  const [docxPreviewHtml, setDocxPreviewHtml] = useState<string>('');
  const [loadingDocxPreview, setLoadingDocxPreview] = useState(false);
  const [docxPageSize, setDocxPageSize] = useState<'a4' | 'letter'>('a4');

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedResult | null>(null);

  // Keep latest queue & rendered image URLs in refs so object URLs are revoked on reset/unmount
  const imgQueueRef = useRef<ImageQueueItem[]>(imgQueue);
  imgQueueRef.current = imgQueue;
  const renderedImagesRef = useRef<RenderedPageImage[]>(renderedImages);
  renderedImagesRef.current = renderedImages;
  useEffect(() => {
    return () => {
      imgQueueRef.current.forEach((item) => revokeObjectUrl(item.previewUrl));
      renderedImagesRef.current.forEach((img) => revokeObjectUrl(img.dataUrl));
    };
  }, []);

  // Load DOCX HTML preview when selected
  useEffect(() => {
    if (toolId !== 'word-to-pdf' || !file) return;
    let cancelled = false;
    setLoadingDocxPreview(true);
    setDocxPreviewHtml('');
    setError(null);
    extractDocxPreviewHtml(file)
      .then((res) => {
        if (!cancelled) setDocxPreviewHtml(res.html);
      })
      .catch((err) => {
        if (!cancelled) setError(friendlyPdfError(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingDocxPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [toolId, file]);

  const resetAll = () => {
    imgQueue.forEach((item) => revokeObjectUrl(item.previewUrl));
    renderedImages.forEach((img) => revokeObjectUrl(img.dataUrl));
    setImgQueue([]);
    setFile(null);
    setRenderedImages([]);
    setDocxPreviewHtml('');
    setResult(null);
    setError(null);
  };

  const addImages = (files: File[]) => {
    const items = files.map((f) => ({
      file: f,
      previewUrl: trackObjectUrl(URL.createObjectURL(f)),
    }));
    setImgQueue((prev) => [...prev, ...items]);
    setError(null);
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= imgQueue.length) return;
    const copy = [...imgQueue];
    const [m] = copy.splice(idx, 1);
    copy.splice(target, 0, m);
    setImgQueue(copy);
  };

  if (processing) {
    return <ProcessingOverlay progress={progress} statusLabel={statusLabel} />;
  }

  // Custom result view for PDF -> JPG / PNG showing downloadable gallery + ZIP
  if (result && isPdfToImages && renderedImages.length > 0) {
    return (
      <div className="space-y-6">
        <ResultCard result={result} onReset={resetAll} />
        {renderedImages.length > 1 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 card-shadow">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4">
              Individual Page Downloads ({renderedImages.length})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {renderedImages.map((img) => (
                <div
                  key={img.pageNumber}
                  className="rounded-xl border border-slate-200 p-2 bg-slate-50/60"
                >
                  <div className="aspect-[3/4] rounded-lg overflow-hidden bg-white flex items-center justify-center">
                    <img
                      src={img.dataUrl}
                      alt={`Page ${img.pageNumber}`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-bold font-mono text-slate-600">
                      P{img.pageNumber} · {formatBytes(img.blob.size, 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadBlob(img.blob, img.filename)}
                      className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                    >
                      <Download className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (result) {
    return (
      <ResultCard result={result} onReset={resetAll} onOpenInEditor={onOpenInEditor} />
    );
  }

  // IMAGES / JPG / PNG TO PDF
  if (isImagesToPdf) {
    if (imgQueue.length === 0) {
      return (
        <FileDropzone
          multiple
          acceptedTypes={tool.acceptedTypes}
          acceptLabel={tool.acceptLabel}
          showSampleButton={false}
          onFilesSelected={addImages}
        />
      );
    }

    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 card-shadow space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {imgQueue.length} image{imgQueue.length === 1 ? '' : 's'} ready to convert
            </h2>
            <p className="text-xs text-slate-500">
              Reorder pages using the arrows before generating your PDF.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 cursor-pointer hover:bg-blue-100">
            <ImagePlus className="h-3.5 w-3.5" />
            Add More
            <input
              type="file"
              multiple
              accept={tool.acceptedTypes.join(',')}
              className="hidden"
              onChange={async (e) => {
                const picked = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                if (!picked.length) return;
                setError(null);
                const valid: File[] = [];
                const errs: string[] = [];
                for (const f of picked) {
                  const check = await validateFileHeader(f, tool.acceptedTypes);
                  if (check.valid) valid.push(f);
                  else if (check.error) errs.push(check.error);
                }
                if (errs.length > 0) {
                  setError(
                    errs.length === 1
                      ? errs[0]
                      : `${errs[0]} (+${errs.length - 1} more invalid file${errs.length === 2 ? '' : 's'})`
                  );
                }
                if (valid.length) addImages(valid);
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {imgQueue.map((item, idx) => (
            <div
              key={`${item.file.name}-${idx}`}
              className="relative rounded-xl border border-slate-200 bg-slate-50/70 p-2"
            >
              <button
                type="button"
                onClick={() => {
                  revokeObjectUrl(item.previewUrl);
                  setImgQueue((q) => q.filter((_, i) => i !== idx));
                }}
                aria-label="Remove image"
                className="absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow hover:bg-red-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <div className="aspect-[3/4] rounded-lg overflow-hidden bg-white flex items-center justify-center">
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="mt-2 flex items-center justify-between gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveImage(idx, -1)}
                  className="rounded border border-slate-200 bg-white p-1 disabled:opacity-30"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <span className="text-[10px] font-mono font-bold text-slate-500">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  disabled={idx === imgQueue.length - 1}
                  onClick={() => moveImage(idx, 1)}
                  className="rounded border border-slate-200 bg-white p-1 disabled:opacity-30"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-5">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">Page Size</label>
            <select
              value={imgOpts.pageSize}
              onChange={(e) =>
                setImgOpts({
                  ...imgOpts,
                  pageSize: e.target.value as ImagesToPdfOptions['pageSize'],
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="a4">A4 (210 × 297 mm)</option>
              <option value="letter">US Letter (8.5 × 11 in)</option>
              <option value="fit">Fit to Image Dimensions</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">Orientation</label>
            <select
              disabled={imgOpts.pageSize === 'fit'}
              value={imgOpts.orientation}
              onChange={(e) =>
                setImgOpts({
                  ...imgOpts,
                  orientation: e.target.value as ImagesToPdfOptions['orientation'],
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50"
            >
              <option value="auto">Auto (Match Image)</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1.5">Margin</label>
            <select
              value={imgOpts.margin}
              onChange={(e) =>
                setImgOpts({
                  ...imgOpts,
                  margin: e.target.value as ImagesToPdfOptions['margin'],
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="none">No Margin (Full Bleed)</option>
              <option value="small">Small (20 pt)</option>
              <option value="medium">Medium (42 pt)</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={async () => {
              setError(null);
              setProcessing(true);
              setProgress(10);
              setStatusLabel('Preparing images...');
              try {
                const res = await imagesToPdf(
                  imgQueue.map((i) => i.file),
                  imgOpts,
                  (p, l) => {
                    setProgress(p);
                    setStatusLabel(l);
                  }
                );
                imgQueue.forEach((item) => revokeObjectUrl(item.previewUrl));
                setImgQueue([]);
                setResult(res);
              } catch (err) {
                setError(friendlyPdfError(err));
              } finally {
                setProcessing(false);
              }
            }}
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Convert {imgQueue.length} Image{imgQueue.length === 1 ? '' : 's'} to PDF
          </button>
        </div>
      </div>
    );
  }

  // Empty state for PDF -> Images, Word -> PDF, PDF -> Word
  if (!file) {
    return (
      <div className="space-y-4">
        {toolId === 'pdf-to-word' && (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs sm:text-sm text-blue-800">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
            <span>
              <strong>Honest conversion note:</strong> Works best on digital text-based PDFs.
              Headings, paragraphs, and page breaks are reconstructed into a genuine .docx file.
              Scanned image-only PDFs are flagged because browser-side OCR is not included.
            </span>
          </div>
        )}
        <FileDropzone
          acceptedTypes={tool.acceptedTypes}
          acceptLabel={tool.acceptLabel}
          showSampleButton={toolId !== 'word-to-pdf'}
          onFilesSelected={(fs) => setFile(fs[0])}
        />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 card-shadow space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate max-w-md">{file.name}</p>
          <p className="text-xs text-slate-500 font-mono">{formatBytes(file.size)}</p>
        </div>
        <button
          type="button"
          onClick={resetAll}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline"
        >
          Change file
        </button>
      </div>

      {/* PDF -> JPG / PNG OPTIONS */}
      {isPdfToImages && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-2">
              Output Resolution
            </label>
            <select
              value={dpiScale}
              onChange={(e) => setDpiScale(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm"
            >
              <option value={1}>Standard (1× — compact)</option>
              <option value={1.5}>High (1.5× — balanced)</option>
              <option value={2}>Very High (2× — crisp)</option>
              <option value={3}>Print Ready (3× — large files)</option>
            </select>
          </div>
          {toolId === 'pdf-to-jpg' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-2">
                JPEG Quality ({Math.round(jpgQuality * 100)}%)
              </label>
              <input
                type="range"
                min={0.45}
                max={0.98}
                step={0.01}
                value={jpgQuality}
                onChange={(e) => setJpgQuality(Number(e.target.value))}
                className="w-full mt-2"
              />
            </div>
          )}
        </div>
      )}

      {/* WORD -> PDF LIVE PREVIEW */}
      {toolId === 'word-to-pdf' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Page Size:
              <select
                value={docxPageSize}
                onChange={(e) => setDocxPageSize(e.target.value as 'a4' | 'letter')}
                className="ml-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-normal normal-case"
              >
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
            </label>
            <span className="text-xs text-slate-500">
              Exports selectable vector PDF typography
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-6 thin-scrollbar">
            {loadingDocxPreview ? (
              <div className="flex items-center justify-center py-8 text-slate-500 gap-2 text-sm">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                Parsing DOCX content preview...
              </div>
            ) : docxPreviewHtml ? (
              <div
                className="prose prose-sm max-w-none text-slate-700 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2 [&_p]:mb-2 [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-200 [&_th]:p-1.5"
                dangerouslySetInnerHTML={{ __html: docxPreviewHtml }}
              />
            ) : (
              <p className="text-xs text-slate-400">Preview unavailable for this file.</p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={async () => {
            setError(null);
            setProcessing(true);
            setProgress(8);
            setStatusLabel('Starting local conversion...');
            try {
              if (isPdfToImages) {
                const { images, zipResult } = await pdfToImages(
                  file,
                  toolId === 'pdf-to-jpg' ? 'jpeg' : 'png',
                  { scale: dpiScale, quality: jpgQuality },
                  (p, l) => {
                    setProgress(p);
                    setStatusLabel(l);
                  }
                );
                setRenderedImages(images);
                setResult(zipResult);
              } else if (toolId === 'word-to-pdf') {
                const res = await wordToPdf(
                  file,
                  { pageSize: docxPageSize, marginPt: 50 },
                  (p, l) => {
                    setProgress(p);
                    setStatusLabel(l);
                  }
                );
                setResult(res);
              } else {
                const res = await pdfToWord(file, (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                });
                setResult(res);
              }
            } catch (err) {
              setError(friendlyPdfError(err));
            } finally {
              setProcessing(false);
            }
          }}
          className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {toolId === 'pdf-to-jpg'
            ? 'Convert to JPG Images'
            : toolId === 'pdf-to-png'
            ? 'Convert to PNG Images'
            : toolId === 'word-to-pdf'
            ? 'Convert DOCX to PDF'
            : 'Convert PDF to Word (.docx)'}
        </button>
      </div>
    </div>
  );
};
