import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileCheck2,
  RotateCcw,
} from 'lucide-react';
import { downloadBlob, formatBytes } from '../../lib/pdf/pdfEngine';
import { ProcessedResult } from '../../types/pdf';

interface ResultCardProps {
  result: ProcessedResult;
  onReset: () => void;
  onOpenInEditor?: (file: File) => void;
}

export const ResultCard: React.FC<ResultCardProps> = ({
  result,
  onReset,
  onOpenInEditor,
}) => {
  const handleDownload = () => {
    downloadBlob(result.blob, result.filename);
  };

  const handleEdit = () => {
    if (!onOpenInEditor) return;
    const f = new File([result.blob], result.filename, {
      type: result.mimeType,
    });
    onOpenInEditor(f);
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-white overflow-hidden card-shadow">
      <div className="bg-emerald-50/70 border-b border-emerald-100 px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Your file is ready
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 font-mono truncate max-w-[260px] sm:max-w-md">
              {result.filename}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Process Another
        </button>
      </div>

      <div className="p-6 sm:p-8">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {result.originalSize !== undefined && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Original Size
              </div>
              <div className="mt-1 text-base font-bold text-slate-900 font-mono">
                {formatBytes(result.originalSize)}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
              Output Size
            </div>
            <div className="mt-1 text-base font-bold text-slate-900 font-mono">
              {formatBytes(result.outputSize)}
            </div>
          </div>

          {result.stats?.map((s) => (
            <div
              key={s.label}
              className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {s.label}
              </div>
              <div className="mt-1 text-base font-bold text-slate-900 font-mono truncate">
                {s.value}
              </div>
            </div>
          ))}
        </div>

        {result.warning && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{result.warning}</span>
          </div>
        )}

        {result.notes && result.notes.length > 0 && (
          <div className="mb-6 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs sm:text-sm text-slate-600">
            {result.notes.map((n, i) => (
              <div key={i} className="flex items-start gap-2">
                <FileCheck2 className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
                <span>{n}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.99] w-full sm:w-auto"
          >
            <Download className="h-4 w-4" />
            Download {result.mimeType === 'application/zip' ? 'ZIP Archive' : 'File'}
          </button>

          {result.canOpenInEditor && onOpenInEditor && result.mimeType === 'application/pdf' && (
            <button
              type="button"
              onClick={handleEdit}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-5 py-3.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-100 w-full sm:w-auto"
            >
              <Edit3 className="h-4 w-4" />
              Open in Studio Editor
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
