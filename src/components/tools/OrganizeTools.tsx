import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  FilePlus2,
  FileText,
  GripVertical,
  Loader2,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractPdfPages,
  mergePdfs,
  parsePageRangeExpression,
  removePdfPages,
  reorderPdfPages,
  rotatePdfPages,
  splitPdf,
} from '../../lib/pdf/organizeService';
import {
  fileToUint8Array,
  formatBytes,
  friendlyPdfError,
  loadPdfJsDocument,
  renderPageThumbnail,
  validateFileHeader,
} from '../../lib/pdf/pdfEngine';
import { ProcessedResult, ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ProcessingOverlay } from '../common/ProcessingOverlay';
import { ResultCard } from '../common/ResultCard';

interface OrganizeToolsProps {
  toolId: ToolId;
  initialFile?: File;
  onOpenInEditor: (file: File) => void;
}

interface PageThumb {
  origIndex: number; // 0-based
  pageNumber: number; // 1-based
  dataUrl: string;
}

export const OrganizeTools: React.FC<OrganizeToolsProps> = ({
  toolId,
  initialFile,
  onOpenInEditor,
}) => {
  const [mergeFiles, setMergeFiles] = useState<File[]>(
    toolId === 'merge-pdf' && initialFile ? [initialFile] : []
  );
  const [file, setFile] = useState<File | null>(
    toolId !== 'merge-pdf' ? initialFile || null : null
  );

  const [thumbs, setThumbs] = useState<PageThumb[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [loadingThumbs, setLoadingThumbs] = useState(false);

  // Split options
  const [splitMode, setSplitMode] = useState<'all-zip' | 'ranges' | 'every-n'>('all-zip');
  const [rangesText, setRangesText] = useState('1-2');
  const [everyN, setEveryN] = useState(1);

  // Remove / Extract selection (0-based indices)
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());
  const [rangeQuickInput, setRangeQuickInput] = useState('');

  // Rotate state (0-based index -> degrees delta)
  const [rotations, setRotations] = useState<Record<number, number>>({});

  // Reorder state (array of 0-based original page indices)
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  // Execution state
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedResult | null>(null);

  // Load page thumbnails whenever single-file tool receives a file
  useEffect(() => {
    if (toolId === 'merge-pdf' || !file) return;
    let cancelled = false;
    setLoadingThumbs(true);
    setThumbs([]);
    setPageCount(0);
    setSelectedSet(new Set());
    setRotations({});
    setPageOrder([]);
    setError(null);

    (async () => {
      let doc: Awaited<ReturnType<typeof loadPdfJsDocument>> | null = null;
      try {
        const bytes = await fileToUint8Array(file);
        if (cancelled) return;
        doc = await loadPdfJsDocument(bytes);
        if (cancelled) return;
        const count = doc.numPages;
        setPageCount(count);
        setPageOrder(Array.from({ length: count }, (_, i) => i));
        setRangesText(count >= 2 ? `1-${Math.ceil(count / 2)}, ${Math.ceil(count / 2) + 1}-${count}` : '1');

        const list: PageThumb[] = [];
        for (let p = 1; p <= count; p++) {
          if (cancelled) break;
          const t = await renderPageThumbnail(doc, p, 190);
          list.push({ origIndex: p - 1, pageNumber: p, dataUrl: t.dataUrl });
          if (!cancelled && (p % 4 === 0 || p === count)) {
            setThumbs([...list]);
          }
        }
      } catch (err) {
        if (!cancelled) setError(friendlyPdfError(err));
      } finally {
        if (doc) void doc.destroy().catch(() => {});
        if (!cancelled) setLoadingThumbs(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [file, toolId]);

  const resetAll = () => {
    setFile(null);
    setMergeFiles([]);
    setThumbs([]);
    setPageCount(0);
    setSelectedSet(new Set());
    setRotations({});
    setPageOrder([]);
    setResult(null);
    setError(null);
    setProgress(0);
  };

  const runTask = async (fn: () => Promise<ProcessedResult>) => {
    setError(null);
    setProcessing(true);
    setProgress(8);
    setStatusLabel('Preparing files...');
    try {
      const res = await fn();
      setProgress(100);
      setResult(res);
    } catch (err) {
      setError(friendlyPdfError(err));
    } finally {
      setProcessing(false);
    }
  };

  if (result) {
    return (
      <ResultCard
        result={result}
        onReset={resetAll}
        onOpenInEditor={onOpenInEditor}
      />
    );
  }

  if (processing) {
    return <ProcessingOverlay progress={progress} statusLabel={statusLabel} />;
  }

  // MERGE PDF
  if (toolId === 'merge-pdf') {
    const moveFile = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= mergeFiles.length) return;
      const copy = [...mergeFiles];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      setMergeFiles(copy);
    };

    return (
      <div className="space-y-5">
        {mergeFiles.length === 0 ? (
          <FileDropzone
            multiple
            acceptLabel="PDF files"
            onFilesSelected={(fs) => setMergeFiles(fs)}
            title="Select or drop multiple PDF files to merge"
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 card-shadow space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {mergeFiles.length} PDF file{mergeFiles.length === 1 ? '' : 's'} queued
                </h2>
                <p className="text-xs text-slate-500">
                  Files are merged from top to bottom. Use arrows to reorder.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 cursor-pointer hover:bg-blue-100">
                <FilePlus2 className="h-3.5 w-3.5" />
                Add More PDFs
                <input
                  type="file"
                  multiple
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const picked = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = '';
                    if (!picked.length) return;
                    setError(null);
                    const valid: File[] = [];
                    const errs: string[] = [];
                    for (const f of picked) {
                      const check = await validateFileHeader(f, ['application/pdf', '.pdf']);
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
                    if (valid.length) setMergeFiles((prev) => [...prev, ...valid]);
                  }}
                />
              </label>
            </div>

            <div className="space-y-2">
              {mergeFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white font-mono">
                    {idx + 1}
                  </span>
                  <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {f.name}
                    </p>
                    <p className="text-xs text-slate-500 font-mono">
                      {formatBytes(f.size)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveFile(idx, -1)}
                      aria-label="Move up"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === mergeFiles.length - 1}
                      onClick={() => moveFile(idx, 1)}
                      aria-label="Move down"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMergeFiles((p) => p.filter((_, i) => i !== idx))}
                      aria-label="Remove file"
                      className="rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={resetAll}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Clear list
              </button>
              <button
                type="button"
                disabled={mergeFiles.length < 2}
                onClick={() =>
                  runTask(() =>
                    mergePdfs(mergeFiles, (p, l) => {
                      setProgress(p);
                      setStatusLabel(l);
                    })
                  )
                }
                className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                Merge {mergeFiles.length} PDFs
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Single-file empty state for Split, Remove, Extract, Rotate, Reorder
  if (!file) {
    return (
      <FileDropzone
        acceptLabel="PDF file"
        onFilesSelected={(fs) => setFile(fs[0])}
      />
    );
  }

  const toggleIndex = (idx: number) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const applyRangeQuickSelect = () => {
    setError(null);
    try {
      const idxs = parsePageRangeExpression(rangeQuickInput, pageCount || thumbs.length);
      setSelectedSet(new Set(idxs));
    } catch (err) {
      setError(friendlyPdfError(err));
    }
  };

  const handleReorderMove = (pos: number, dir: -1 | 1) => {
    const target = pos + dir;
    if (target < 0 || target >= pageOrder.length) return;
    const copy = [...pageOrder];
    const [m] = copy.splice(pos, 1);
    copy.splice(target, 0, m);
    setPageOrder(copy);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 card-shadow space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate max-w-md">{file.name}</p>
          <p className="text-xs text-slate-500 font-mono">
            {formatBytes(file.size)} · {loadingThumbs ? '...' : pageCount || thumbs.length} pages
          </p>
        </div>
        <button
          type="button"
          onClick={resetAll}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline"
        >
          Change PDF
        </button>
      </div>

      {/* SPLIT PDF CONTROLS */}
      {toolId === 'split-pdf' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: 'all-zip' as const, title: 'Every Page', desc: 'Export every single page into a ZIP archive.' },
              { id: 'ranges' as const, title: 'Custom Ranges', desc: 'Split into segments like 1-2, 3-5.' },
              { id: 'every-n' as const, title: 'Every N Pages', desc: 'Chunk evenly into fixed-size PDFs.' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSplitMode(m.id)}
                className={`rounded-xl border-2 p-4 text-left transition ${
                  splitMode === m.id
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-sm font-bold text-slate-900">{m.title}</div>
                <div className="mt-1 text-xs text-slate-500">{m.desc}</div>
              </button>
            ))}
          </div>

          {splitMode === 'ranges' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Page Ranges (comma-separated)
              </label>
              <input
                type="text"
                value={rangesText}
                onChange={(e) => setRangesText(e.target.value)}
                placeholder="e.g. 1-2, 3-5, 6"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-mono focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          )}

          {splitMode === 'every-n' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Pages per split file
              </label>
              <input
                type="number"
                min={1}
                max={Math.max(1, pageCount || thumbs.length)}
                value={everyN}
                onChange={(e) => setEveryN(Math.max(1, Number(e.target.value) || 1))}
                className="w-32 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-mono focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          )}
        </div>
      )}

      {/* REMOVE / EXTRACT QUICK BAR */}
      {(toolId === 'remove-pages' || toolId === 'extract-pages') && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-200">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={rangeQuickInput}
              onChange={(e) => setRangeQuickInput(e.target.value)}
              placeholder="Select range (e.g. 1-3, 5)"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono w-44 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={applyRangeQuickSelect}
              className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Select Range
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedSet(
                  new Set(Array.from({ length: pageCount || thumbs.length }, (_, i) => i))
                )
              }
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => setSelectedSet(new Set())}
              className="text-xs font-semibold text-slate-500 hover:underline"
            >
              Clear ({selectedSet.size})
            </button>
          </div>
        </div>
      )}

      {/* ROTATE BULK BAR */}
      {toolId === 'rotate-pdf' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3.5 border border-slate-200">
          <span className="text-xs font-semibold text-slate-600 mr-2">Rotate all pages:</span>
          <button
            type="button"
            onClick={() =>
              setRotations((prev) => {
                const next = { ...prev };
                for (let i = 0; i < (pageCount || thumbs.length); i++) {
                  next[i] = (next[i] || 0) - 90;
                }
                return next;
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            All Left 90°
          </button>
          <button
            type="button"
            onClick={() =>
              setRotations((prev) => {
                const next = { ...prev };
                for (let i = 0; i < (pageCount || thumbs.length); i++) {
                  next[i] = (next[i] || 0) + 90;
                }
                return next;
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700"
          >
            <RotateCw className="h-3.5 w-3.5" />
            All Right 90°
          </button>
          <button
            type="button"
            onClick={() => setRotations({})}
            className="ml-auto text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            Reset
          </button>
        </div>
      )}

      {/* THUMBNAIL GRID */}
      {loadingThumbs && thumbs.length === 0 ? (
        <div className="py-12 flex flex-col items-center text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-blue-600 mb-2" />
          <p className="text-xs font-medium">Rendering page thumbnails...</p>
        </div>
      ) : toolId === 'reorder-pages' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {pageOrder.map((origIdx, pos) => {
            const thumb = thumbs.find((t) => t.origIndex === origIdx);
            return (
              <div
                key={origIdx}
                draggable
                onDragStart={() => setDragIdx(pos)}
                onDragEnd={() => setDragIdx(null)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx === null || dragIdx === pos) {
                    setDragIdx(null);
                    return;
                  }
                  const copy = [...pageOrder];
                  const [moved] = copy.splice(dragIdx, 1);
                  copy.splice(pos, 0, moved);
                  setPageOrder(copy);
                  setDragIdx(null);
                }}
                className={`rounded-xl border-2 p-2 bg-white transition cursor-grab active:cursor-grabbing ${
                  dragIdx === pos ? 'border-blue-500 opacity-60' : 'border-slate-200 hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold font-mono text-slate-500">
                    <GripVertical className="h-3 w-3 text-slate-400" />
                    Pos {pos + 1}
                  </span>
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 font-mono">
                    #{origIdx + 1}
                  </span>
                </div>
                <div className="aspect-[3/4] rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center">
                  {thumb ? (
                    <img
                      src={thumb.dataUrl}
                      alt={`Page ${origIdx + 1}`}
                      className="h-full w-full object-contain bg-white"
                    />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={pos === 0}
                    onClick={() => handleReorderMove(pos, -1)}
                    className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                    aria-label="Move earlier"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={pos === pageOrder.length - 1}
                    onClick={() => handleReorderMove(pos, 1)}
                    className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                    aria-label="Move later"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {thumbs.map((t) => {
            const isSelected = selectedSet.has(t.origIndex);
            const rot = rotations[t.origIndex] || 0;
            const isRemove = toolId === 'remove-pages';
            const isExtract = toolId === 'extract-pages';
            const isRotate = toolId === 'rotate-pdf';

            return (
              <div
                key={t.origIndex}
                onClick={() => {
                  if (isRemove || isExtract) toggleIndex(t.origIndex);
                }}
                className={`relative rounded-xl border-2 p-2 transition select-none ${
                  isRemove || isExtract ? 'cursor-pointer' : ''
                } ${
                  isRemove && isSelected
                    ? 'border-red-500 bg-red-50/50'
                    : isExtract && isSelected
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="relative aspect-[3/4] rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center">
                  <img
                    src={t.dataUrl}
                    alt={`Page ${t.pageNumber}`}
                    style={{
                      transform: `rotate(${rot}deg)${Math.abs(rot % 180) === 90 ? ' scale(0.72)' : ''}`,
                    }}
                    className="h-full w-full object-contain bg-white transition-transform duration-200"
                  />
                  {isRemove && isSelected && (
                    <div className="absolute inset-0 bg-red-600/25 flex items-center justify-center">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-600 text-white shadow">
                        <Trash2 className="h-5 w-5" />
                      </span>
                    </div>
                  )}
                  {isExtract && isSelected && (
                    <div className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white shadow">
                      <Check className="h-3.5 w-3.5" />
                    </div>
                  )}
                </div>

                <div className="mt-2 flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold font-mono text-slate-600">
                    Page {t.pageNumber}
                  </span>
                  {isRotate && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setRotations((p) => ({
                            ...p,
                            [t.origIndex]: (p[t.origIndex] || 0) - 90,
                          }))
                        }
                        className="rounded border border-slate-200 p-1 hover:bg-blue-50 hover:text-blue-700"
                        title="Rotate left 90°"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRotations((p) => ({
                            ...p,
                            [t.origIndex]: (p[t.origIndex] || 0) + 90,
                          }))
                        }
                        className="rounded border border-slate-200 p-1 hover:bg-blue-50 hover:text-blue-700"
                        title="Rotate right 90°"
                      >
                        <RotateCw className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  {isRotate && rot % 360 !== 0 && (
                    <span className="text-[10px] font-mono font-bold text-blue-600">
                      {((rot % 360) + 360) % 360}°
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100">
        {toolId === 'split-pdf' && (
          <button
            type="button"
            onClick={() =>
              runTask(() =>
                splitPdf(file, { mode: splitMode, rangesText, everyN }, (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                })
              )
            }
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Split PDF Now
          </button>
        )}
        {toolId === 'remove-pages' && (
          <button
            type="button"
            disabled={selectedSet.size === 0}
            onClick={() =>
              runTask(() =>
                removePdfPages(file, Array.from(selectedSet), (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                })
              )
            }
            className="rounded-xl bg-red-600 px-6 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            Remove {selectedSet.size} Selected Page{selectedSet.size === 1 ? '' : 's'}
          </button>
        )}
        {toolId === 'extract-pages' && (
          <button
            type="button"
            disabled={selectedSet.size === 0}
            onClick={() =>
              runTask(() =>
                extractPdfPages(
                  file,
                  Array.from(selectedSet).sort((a, b) => a - b),
                  (p, l) => {
                    setProgress(p);
                    setStatusLabel(l);
                  }
                )
              )
            }
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Extract {selectedSet.size} Selected Page{selectedSet.size === 1 ? '' : 's'}
          </button>
        )}
        {toolId === 'rotate-pdf' && (
          <button
            type="button"
            onClick={() =>
              runTask(() =>
                rotatePdfPages(file, rotations, (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                })
              )
            }
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Apply Rotations &amp; Save
          </button>
        )}
        {toolId === 'reorder-pages' && (
          <button
            type="button"
            disabled={pageOrder.length < 1}
            onClick={() =>
              runTask(() =>
                reorderPdfPages(file, pageOrder, (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                })
              )
            }
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save Reordered PDF
          </button>
        )}
      </div>
    </div>
  );
};
