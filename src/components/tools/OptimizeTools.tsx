import React, { useState } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import {
  compressPdf,
  compressPdfToTarget,
  CompressionLevel,
  flattenPdf,
  repairPdf,
} from '../../lib/pdf/optimizeService';
import { formatBytes, friendlyPdfError } from '../../lib/pdf/pdfEngine';
import { ProcessedResult, ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ProcessingOverlay } from '../common/ProcessingOverlay';
import { ResultCard } from '../common/ResultCard';

interface OptimizeToolsProps {
  toolId: ToolId;
  initialFile?: File;
  onOpenInEditor: (file: File) => void;
}

export const OptimizeTools: React.FC<OptimizeToolsProps> = ({
  toolId,
  initialFile,
  onOpenInEditor,
}) => {
  const [file, setFile] = useState<File | null>(initialFile || null);
  const [compLevel, setCompLevel] = useState<CompressionLevel | 'custom'>('balanced');
  const [customTargetValue, setCustomTargetValue] = useState('');
  const [customTargetUnit, setCustomTargetUnit] = useState<'KB' | 'MB'>('KB');
  const [customTargetError, setCustomTargetError] = useState<string | null>(null);
  const [flattenMode, setFlattenMode] = useState<'forms-only' | 'deep-visual'>('forms-only');

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedResult | null>(null);

  const reset = () => {
    setFile(null);
    setResult(null);
    setError(null);
  };

  if (result) {
    return <ResultCard result={result} onReset={reset} onOpenInEditor={onOpenInEditor} />;
  }
  if (processing) {
    return <ProcessingOverlay progress={progress} statusLabel={statusLabel} />;
  }
  if (!file) {
    return <FileDropzone acceptLabel="PDF file" onFilesSelected={(fs) => setFile(fs[0])} />;
  }

  const parseCustomTarget = (
    raw: string,
    unit: 'KB' | 'MB'
  ): { bytes: number } | { error: string } => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { error: 'Enter a target size (e.g. 500 for 500 KB or 2 for 2 MB).' };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { error: 'Target size must be a valid number.' };
    }
    if (num <= 0) {
      return { error: 'Target size must be greater than zero.' };
    }
    const bytes = unit === 'MB' ? num * 1024 * 1024 : num * 1024;
    if (bytes > 10 * 1024 * 1024 * 1024) {
      return { error: 'Target size is unreasonably large (max 10 GB).' };
    }
    return { bytes };
  };

  const run = async () => {
    setError(null);
    setProcessing(true);
    setProgress(10);
    setStatusLabel('Inspecting PDF...');
    try {
      let res: ProcessedResult;
      if (toolId === 'compress-pdf') {
        if (compLevel === 'custom') {
          const parsed = parseCustomTarget(customTargetValue, customTargetUnit);
          if ('error' in parsed) {
            setCustomTargetError(parsed.error);
            setProcessing(false);
            return;
          }
          setCustomTargetError(null);
          res = await compressPdfToTarget(file, parsed.bytes, (p, l) => {
            setProgress(p);
            setStatusLabel(l);
          });
        } else {
          res = await compressPdf(file, compLevel, (p, l) => {
            setProgress(p);
            setStatusLabel(l);
          });
        }
      } else if (toolId === 'repair-pdf') {
        res = await repairPdf(file, (p, l) => {
          setProgress(p);
          setStatusLabel(l);
        });
      } else {
        res = await flattenPdf(file, flattenMode, (p, l) => {
          setProgress(p);
          setStatusLabel(l);
        });
      }
      setResult(res);
    } catch (err) {
      setError(friendlyPdfError(err));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 card-shadow space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate max-w-md">{file.name}</p>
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

      {toolId === 'compress-pdf' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                id: 'lossless' as const,
                title: 'Lossless Structural',
                badge: 'Best Text',
                desc: 'Repacks object streams in place. Keeps vector text, bookmarks, attachments, and forms intact.',
              },
              {
                id: 'balanced' as const,
                title: 'Balanced (Lossy)',
                badge: 'Recommended',
                desc: 'Rasterizes pages to ~90 DPI JPEG for smaller scans & graphics. Removes selectable text and links.',
              },
              {
                id: 'maximum' as const,
                title: 'Maximum (Lossy)',
                badge: 'Smallest',
                desc: 'Aggressive ~66 DPI JPEG rasterization for tight attachment limits. Removes selectable text and links.',
              },
              {
                id: 'custom' as const,
                title: 'Custom Target Size',
                badge: 'Best-Effort',
                desc: 'Enter a target file size in KB or MB. Doxoryx tries lossless first, then stronger modes — exact size is not guaranteed.',
              },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setCompLevel(m.id);
                  setCustomTargetError(null);
                }}
                className={`rounded-2xl border-2 p-4 text-left transition ${
                  compLevel === m.id
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 mb-2">
                  {m.badge}
                </span>
                <div className="text-sm font-bold text-slate-900">{m.title}</div>
                <div className="mt-1 text-xs leading-relaxed text-slate-500">{m.desc}</div>
              </button>
            ))}
          </div>

          {compLevel === 'custom' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-2">
              <label
                htmlFor="custom-target-size"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600"
              >
                Target File Size
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="custom-target-size"
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  placeholder="e.g. 500"
                  value={customTargetValue}
                  onChange={(e) => {
                    setCustomTargetValue(e.target.value);
                    setCustomTargetError(null);
                  }}
                  className="w-32 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono"
                  aria-describedby="custom-target-hint"
                />
                <select
                  value={customTargetUnit}
                  onChange={(e) => setCustomTargetUnit(e.target.value as 'KB' | 'MB')}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  aria-label="Target size unit"
                >
                  <option value="KB">KB</option>
                  <option value="MB">MB</option>
                </select>
              </div>
              <p id="custom-target-hint" className="text-xs text-slate-500">
                Best-effort target — compression tries Lossless, then Balanced, then Maximum
                and returns the smallest safe result. Exact output size cannot be guaranteed,
                and the actual size is always shown after processing.
              </p>
              {customTargetError && (
                <p role="alert" className="text-xs font-semibold text-red-600">
                  {customTargetError}
                </p>
              )}
            </div>
          )}

          <p className="flex items-start gap-2 text-xs text-slate-500">
            <Info className="h-4 w-4 shrink-0 text-blue-500 mt-0.5" />
            We display the exact original vs. output file sizes after compression — if a small vector PDF cannot be reduced further, you will be notified honestly.
          </p>
        </div>
      )}

      {toolId === 'repair-pdf' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900 leading-relaxed">
          Repair PDF first attempts a <strong>structural rebuild</strong> (parsing tolerant
          objects and writing a fresh cross-reference table while keeping vector text intact).
          If the xref table is severely corrupted, it automatically falls back to{' '}
          <strong>visual page salvage</strong> via PDF.js.
        </div>
      )}

      {toolId === 'flatten-pdf' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {[
            {
              id: 'forms-only' as const,
              title: 'Flatten Form Fields Only',
              desc: 'Bakes interactive inputs, checkboxes, and dropdowns into static page graphics while keeping text selectable.',
            },
            {
              id: 'deep-visual' as const,
              title: 'Deep Visual Flatten',
              desc: 'Locks every page, comment, annotation, and signature permanently into non-editable flat images.',
            },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setFlattenMode(m.id)}
              className={`rounded-2xl border-2 p-4 text-left transition ${
                flattenMode === m.id
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-sm font-bold text-slate-900">{m.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-500">{m.desc}</div>
            </button>
          ))}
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
          onClick={run}
          className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {toolId === 'compress-pdf'
            ? 'Compress PDF'
            : toolId === 'repair-pdf'
            ? 'Repair & Rebuild PDF'
            : 'Flatten PDF'}
        </button>
      </div>
    </div>
  );
};
