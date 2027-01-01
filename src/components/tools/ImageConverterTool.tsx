import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  FileArchive,
  ImagePlus,
  Info,
  X,
} from 'lucide-react';
import { TOOL_MAP } from '../../data/tools';
import {
  BatchConversionResult,
  convertImagesBatch,
  getImageOutputFormat,
  IMAGE_OUTPUT_FORMATS,
  ImageOutputFormat,
  isGifFile,
} from '../../lib/image/imageService';
import {
  downloadBlob,
  formatBytes,
  friendlyPdfError,
  revokeObjectUrl,
  trackObjectUrl,
  validateFileHeader,
} from '../../lib/pdf/pdfEngine';
import { ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ProcessingOverlay } from '../common/ProcessingOverlay';

interface ImageConverterToolProps {
  toolId: ToolId;
  initialFile?: File;
}

interface QueueItem {
  file: File;
  previewUrl: string;
}

export const ImageConverterTool: React.FC<ImageConverterToolProps> = ({
  toolId,
  initialFile,
}) => {
  const tool = TOOL_MAP[toolId];

  const [queue, setQueue] = useState<QueueItem[]>(() =>
    initialFile
      ? [{ file: initialFile, previewUrl: trackObjectUrl(URL.createObjectURL(initialFile)) }]
      : []
  );
  const [format, setFormat] = useState<ImageOutputFormat>('jpeg');
  const [quality, setQuality] = useState(0.9);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [batch, setBatch] = useState<BatchConversionResult | null>(null);

  const queueRef = useRef<QueueItem[]>(queue);
  queueRef.current = queue;
  const batchRef = useRef<BatchConversionResult | null>(batch);
  batchRef.current = batch;

  useEffect(() => {
    return () => {
      queueRef.current.forEach((item) => revokeObjectUrl(item.previewUrl));
      batchRef.current?.results.forEach((r) => revokeObjectUrl(r.previewUrl));
    };
  }, []);

  const resetAll = () => {
    queue.forEach((item) => revokeObjectUrl(item.previewUrl));
    batch?.results.forEach((r) => revokeObjectUrl(r.previewUrl));
    setQueue([]);
    setBatch(null);
    setError(null);
  };

  const addImages = (files: File[]) => {
    const items = files.map((f) => ({
      file: f,
      previewUrl: trackObjectUrl(URL.createObjectURL(f)),
    }));
    setQueue((prev) => [...prev, ...items]);
    setError(null);
  };

  const hasGif = queue.some((item) => isGifFile(item.file));
  const formatMeta = getImageOutputFormat(format);

  if (processing) {
    return <ProcessingOverlay progress={progress} statusLabel={statusLabel} />;
  }

  // ---- RESULT VIEW ----
  if (batch) {
    const { results, failures, zipBlob, zipFilename } = batch;
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 card-shadow">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {results.length} image{results.length === 1 ? '' : 's'} converted to{' '}
                {formatMeta.label}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {failures.length > 0
                  ? `${failures.length} file${failures.length === 1 ? '' : 's'} could not be converted.`
                  : 'All files converted successfully.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {zipBlob && results.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadBlob(zipBlob, zipFilename)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <FileArchive className="h-4 w-4" />
                  Download ZIP ({results.length})
                </button>
              )}
              <button
                type="button"
                onClick={resetAll}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-slate-300"
              >
                Convert More Images
              </button>
            </div>
          </div>
        </div>

        {failures.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-2">
              Skipped files
            </h3>
            <ul className="space-y-1.5">
              {failures.map((f) => (
                <li key={f.sourceName} className="text-sm text-amber-900">
                  <span className="font-semibold">{f.sourceName}</span> — {f.error}
                </li>
              ))}
            </ul>
          </div>
        )}

        {results.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {results.map((r) => (
              <div
                key={r.filename}
                className="rounded-xl border border-slate-200 p-2 bg-slate-50/60"
              >
                <div className="aspect-[4/3] rounded-lg overflow-hidden bg-white flex items-center justify-center">
                  <img
                    src={r.previewUrl}
                    alt={r.filename}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="mt-2 px-0.5">
                  <p className="text-[11px] font-bold text-slate-700 truncate" title={r.filename}>
                    {r.filename}
                  </p>
                  <p className="text-[10px] font-mono text-slate-500">
                    {r.originalWidth}×{r.originalHeight} → {r.width}×{r.height} ·{' '}
                    {formatBytes(r.originalSize, 0)} → {formatBytes(r.outputSize, 0)}
                  </p>
                  {r.scaledDown && (
                    <p className="mt-0.5 text-[10px] font-semibold text-amber-600">
                      Image was resized to fit browser limits.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadBlob(r.blob, r.filename)}
                    className="mt-1.5 inline-flex w-full items-center justify-center gap-1 rounded-md bg-blue-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ---- EMPTY STATE ----
  if (queue.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs sm:text-sm text-blue-800">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
          <span>
            Convert images directly — no PDF required. Supports JPG, PNG, WebP, BMP, GIF,
            and HEIC/HEIF (HEIC decoding depends on your browser — Safari on Apple devices
            supports it). GIF files are converted to a <strong>static image</strong>; animation
            is not preserved.
          </span>
        </div>
        <FileDropzone
          multiple
          acceptedTypes={tool.acceptedTypes}
          acceptLabel={tool.acceptLabel}
          showSampleButton={false}
          onFilesSelected={addImages}
        />
      </div>
    );
  }

  // ---- QUEUE + OPTIONS ----
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 card-shadow space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {queue.length} image{queue.length === 1 ? '' : 's'} ready to convert
          </h2>
          <p className="text-xs text-slate-500">
            Choose an output format, then convert all images at once.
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

      {hasGif && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs sm:text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            GIF animation is not preserved — each GIF is converted to a single static
            image (first frame).
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-5">
        <div>
          <label
            htmlFor="img-output-format"
            className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-2"
          >
            Output Format
          </label>
          <select
            id="img-output-format"
            value={format}
            onChange={(e) => setFormat(e.target.value as ImageOutputFormat)}
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm"
          >
            {IMAGE_OUTPUT_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
                {f.lossy ? ' (lossy)' : ' (lossless)'}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label
            htmlFor="img-quality"
            className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-2"
          >
            {formatMeta.lossy
              ? `Quality (${Math.round(quality * 100)}%)`
              : 'Quality — not applicable'}
          </label>
          {formatMeta.lossy ? (
            <input
              id="img-quality"
              type="range"
              min={0.4}
              max={1}
              step={0.01}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full mt-2.5"
              aria-valuetext={`${Math.round(quality * 100)}%`}
            />
          ) : (
            <p className="text-xs text-slate-500 pt-2">
              {formatMeta.label} is lossless — no quality setting applies.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {queue.map((item, idx) => (
          <div
            key={`${item.file.name}-${idx}`}
            className="relative rounded-xl border border-slate-200 bg-slate-50/70 p-2"
          >
            <button
              type="button"
              onClick={() => {
                revokeObjectUrl(item.previewUrl);
                setQueue((q) => q.filter((_, i) => i !== idx));
              }}
              aria-label={`Remove ${item.file.name}`}
              className="absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow hover:bg-red-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <div className="aspect-[4/3] rounded-lg overflow-hidden bg-white flex items-center justify-center">
              <img
                src={item.previewUrl}
                alt={item.file.name}
                className="h-full w-full object-contain"
              />
            </div>
            <p className="mt-1.5 truncate text-[10px] font-mono font-semibold text-slate-500 px-0.5">
              {item.file.name} · {formatBytes(item.file.size, 0)}
            </p>
          </div>
        ))}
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
            setProgress(5);
            setStatusLabel('Preparing image conversion...');
            try {
              const batchResult = await convertImagesBatch(
                queue.map((i) => i.file),
                format,
                quality,
                (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                }
              );
              // Queue previews are no longer needed once results exist
              queue.forEach((item) => revokeObjectUrl(item.previewUrl));
              setQueue([]);
              setBatch(batchResult);
            } catch (err) {
              setError(friendlyPdfError(err));
            } finally {
              setProcessing(false);
            }
          }}
          className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Convert {queue.length} Image{queue.length === 1 ? '' : 's'} to{' '}
          {formatMeta.label}
        </button>
      </div>
    </div>
  );
};
