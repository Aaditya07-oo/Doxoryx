import React from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';

interface ProcessingOverlayProps {
  progress: number;
  statusLabel: string;
}

export const ProcessingOverlay: React.FC<ProcessingOverlayProps> = ({
  progress,
  statusLabel,
}) => {
  const clamped = Math.max(4, Math.min(100, Math.round(progress)));
  return (
    <div className="rounded-2xl border border-blue-100 bg-white p-8 sm:p-10 text-center card-shadow">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
        <Loader2 className="h-7 w-7 animate-spin" />
      </div>
      <h3 className="text-lg font-semibold text-slate-900">Processing Locally...</h3>
      <p className="mt-1.5 text-sm text-slate-600">{statusLabel}</p>

      <div className="mx-auto mt-6 max-w-md">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-blue-600 transition-all duration-300 ease-out"
            style={{ width: `${clamped}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-xs font-medium text-slate-500 font-mono">
          <span className="inline-flex items-center gap-1 font-sans text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            On-device memory
          </span>
          <span>{clamped}%</span>
        </div>
      </div>
    </div>
  );
};
