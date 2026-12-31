import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import {
  addPageNumbersToPdf,
  addWatermarkToPdf,
  PageNumberOptions,
  WatermarkOptions,
} from '../../lib/pdf/editService';
import {
  fileToUint8Array,
  formatBytes,
  friendlyPdfError,
  loadPdfJsDocument,
  renderPageThumbnail,
} from '../../lib/pdf/pdfEngine';
import { ProcessedResult, ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ProcessingOverlay } from '../common/ProcessingOverlay';
import { ResultCard } from '../common/ResultCard';

interface EditQuickToolsProps {
  toolId: ToolId;
  initialFile?: File;
  onOpenInEditor: (file: File) => void;
}

export const EditQuickTools: React.FC<EditQuickToolsProps> = ({
  toolId,
  initialFile,
  onOpenInEditor,
}) => {
  const [file, setFile] = useState<File | null>(initialFile || null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pageAspect, setPageAspect] = useState<number>(595 / 842);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Watermark state
  const [wm, setWm] = useState<WatermarkOptions>({
    text: 'CONFIDENTIAL',
    fontSize: 46,
    opacity: 0.25,
    rotation: 38,
    color: '#2563EB',
    position: 'center',
    pagesRange: 'all',
  });

  // Page numbers state
  const [pn, setPn] = useState<PageNumberOptions>({
    position: 'bottom-center',
    format: 'page-x-of-y',
    fontSize: 11,
    margin: 26,
    startFrom: 1,
    skipFirstPage: false,
    color: '#475569',
  });

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedResult | null>(null);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoadingPreview(true);
    setError(null);
    (async () => {
      let doc: Awaited<ReturnType<typeof loadPdfJsDocument>> | null = null;
      try {
        const bytes = await fileToUint8Array(file);
        if (cancelled) return;
        doc = await loadPdfJsDocument(bytes);
        if (cancelled) return;
        setTotalPages(doc.numPages);
        const thumb = await renderPageThumbnail(doc, 1, 420);
        if (!cancelled) {
          setPreviewUrl(thumb.dataUrl);
          if (thumb.width > 0 && thumb.height > 0) {
            setPageAspect(thumb.width / thumb.height);
          }
        }
      } catch (err) {
        if (!cancelled) setError(friendlyPdfError(err));
      } finally {
        if (doc) void doc.destroy().catch(() => {});
        if (!cancelled) setLoadingPreview(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const reset = () => {
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
  };

  if (result) {
    return (
      <ResultCard result={result} onReset={reset} onOpenInEditor={onOpenInEditor} />
    );
  }
  if (processing) {
    return <ProcessingOverlay progress={progress} statusLabel={statusLabel} />;
  }
  if (!file) {
    return <FileDropzone acceptLabel="PDF file" onFilesSelected={(fs) => setFile(fs[0])} />;
  }

  const runApply = async () => {
    setError(null);
    setProcessing(true);
    setProgress(10);
    setStatusLabel('Preparing PDF...');
    try {
      const res =
        toolId === 'add-watermark'
          ? await addWatermarkToPdf(file, wm, (p, l) => {
              setProgress(p);
              setStatusLabel(l);
            })
          : await addPageNumbersToPdf(file, pn, (p, l) => {
              setProgress(p);
              setStatusLabel(l);
            });
      setResult(res);
    } catch (err) {
      setError(friendlyPdfError(err));
    } finally {
      setProcessing(false);
    }
  };

  const sampleNumberLabel = () => {
    const num = pn.startFrom;
    const total = pn.startFrom + Math.max(0, totalPages - 1 - (pn.skipFirstPage ? 1 : 0));
    if (pn.format === 'number') return `${num}`;
    if (pn.format === 'page-x') return `Page ${num}`;
    if (pn.format === 'x-of-y') return `${num} / ${total}`;
    return `Page ${num} of ${total}`;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Live Preview Panel */}
      <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-100 p-6 flex flex-col items-center justify-center min-h-[380px]">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">
          Live Page 1 Preview ({totalPages} pages total)
        </div>
        {loadingPreview ? (
          <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
        ) : (
          <div
            className="relative w-full max-w-[330px] bg-white paper-shadow overflow-hidden"
            style={{ aspectRatio: pageAspect, maxHeight: '420px' }}
          >
            {previewUrl && (
              <img
                src={previewUrl}
                alt="PDF page 1 preview"
                className="w-full h-full object-contain"
              />
            )}

            {toolId === 'add-watermark' && wm.text.trim() && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center">
                {wm.position === 'tile' ? (
                  <div className="grid grid-cols-2 gap-10">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <span
                        key={i}
                        style={{
                          color: wm.color,
                          opacity: wm.opacity,
                          fontSize: `${Math.max(10, wm.fontSize * 0.42)}px`,
                          transform: `rotate(${-wm.rotation}deg)`,
                        }}
                        className="font-bold whitespace-nowrap"
                      >
                        {wm.text}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span
                    style={{
                      color: wm.color,
                      opacity: wm.opacity,
                      fontSize: `${Math.max(12, wm.fontSize * 0.54)}px`,
                      transform: `rotate(${-wm.rotation}deg)`,
                      position: 'absolute',
                      top:
                        wm.position === 'top'
                          ? '14%'
                          : wm.position === 'bottom'
                          ? '82%'
                          : '50%',
                      translate: '0 -50%',
                    }}
                    className="font-bold tracking-wide whitespace-nowrap"
                  >
                    {wm.text}
                  </span>
                )}
              </div>
            )}

            {toolId === 'add-page-numbers' && (
              <div
                style={{
                  position: 'absolute',
                  color: pn.color,
                  fontSize: `${Math.max(9, pn.fontSize * 0.9)}px`,
                  top: pn.position.startsWith('top') ? `${Math.max(10, pn.margin * 0.55)}px` : undefined,
                  bottom: pn.position.startsWith('bottom') ? `${Math.max(10, pn.margin * 0.55)}px` : undefined,
                  left: pn.position.endsWith('left')
                    ? `${Math.max(10, pn.margin * 0.55)}px`
                    : pn.position.endsWith('center')
                    ? '50%'
                    : undefined,
                  right: pn.position.endsWith('right') ? `${Math.max(10, pn.margin * 0.55)}px` : undefined,
                  transform: pn.position.endsWith('center') ? 'translateX(-50%)' : undefined,
                }}
                className="font-medium whitespace-nowrap"
              >
                {pn.skipFirstPage ? '(skipped on page 1)' : sampleNumberLabel()}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Configuration Controls */}
      <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 card-shadow space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{file.name}</p>
            <p className="text-xs text-slate-500 font-mono">{formatBytes(file.size)}</p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline"
          >
            Change PDF
          </button>
        </div>

        {toolId === 'add-watermark' ? (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Watermark Text
              </label>
              <input
                type="text"
                value={wm.text}
                onChange={(e) => setWm({ ...wm, text: e.target.value })}
                placeholder="CONFIDENTIAL"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Font Size ({wm.fontSize}pt)
                </label>
                <input
                  type="range"
                  min={18}
                  max={96}
                  value={wm.fontSize}
                  onChange={(e) => setWm({ ...wm, fontSize: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Opacity ({Math.round(wm.opacity * 100)}%)
                </label>
                <input
                  type="range"
                  min={0.05}
                  max={0.85}
                  step={0.05}
                  value={wm.opacity}
                  onChange={(e) => setWm({ ...wm, opacity: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Angle ({wm.rotation}°)
                </label>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  value={wm.rotation}
                  onChange={(e) => setWm({ ...wm, rotation: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Color</label>
                <div className="flex items-center gap-2 pt-1">
                  {['#2563EB', '#7C3AED', '#DC2626', '#475569', '#0F172A'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setWm({ ...wm, color: hex })}
                      className={`h-6 w-6 rounded-full border-2 ${
                        wm.color === hex ? 'border-slate-900 scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Position
                </label>
                <select
                  value={wm.position}
                  onChange={(e) =>
                    setWm({
                      ...wm,
                      position: e.target.value as WatermarkOptions['position'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="center">Center</option>
                  <option value="top">Top</option>
                  <option value="bottom">Bottom</option>
                  <option value="tile">Tiled Pattern</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Apply To
                </label>
                <select
                  value={wm.pagesRange}
                  onChange={(e) =>
                    setWm({
                      ...wm,
                      pagesRange: e.target.value as 'all' | 'first',
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="all">All Pages</option>
                  <option value="first">First Page Only</option>
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Position
                </label>
                <select
                  value={pn.position}
                  onChange={(e) =>
                    setPn({
                      ...pn,
                      position: e.target.value as PageNumberOptions['position'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-center">Top Center</option>
                  <option value="top-right">Top Right</option>
                  <option value="top-left">Top Left</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Number Format
                </label>
                <select
                  value={pn.format}
                  onChange={(e) =>
                    setPn({
                      ...pn,
                      format: e.target.value as PageNumberOptions['format'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="number">1, 2, 3</option>
                  <option value="page-x">Page 1</option>
                  <option value="x-of-y">1 / {totalPages}</option>
                  <option value="page-x-of-y">Page 1 of {totalPages}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Start From
                </label>
                <input
                  type="number"
                  min={1}
                  value={pn.startFrom}
                  onChange={(e) =>
                    setPn({ ...pn, startFrom: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Font Size
                </label>
                <input
                  type="number"
                  min={8}
                  max={28}
                  value={pn.fontSize}
                  onChange={(e) =>
                    setPn({ ...pn, fontSize: Math.max(8, Number(e.target.value) || 11) })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Margin (pt)
                </label>
                <input
                  type="number"
                  min={10}
                  max={80}
                  value={pn.margin}
                  onChange={(e) =>
                    setPn({ ...pn, margin: Math.max(10, Number(e.target.value) || 26) })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={pn.skipFirstPage}
                onChange={(e) => setPn({ ...pn, skipFirstPage: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Skip cover / first page
            </label>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={runApply}
          className="w-full rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          {toolId === 'add-watermark' ? 'Apply Watermark & Save' : 'Add Page Numbers & Save'}
        </button>
      </div>
    </div>
  );
};
