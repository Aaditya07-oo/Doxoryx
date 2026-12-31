import React from 'react';

export const Logo: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 shadow-sm shadow-blue-600/25 shrink-0">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M6.5 3.5h7.2L18.5 8.3v10.2a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"
            fill="#FFFFFF"
            fillOpacity="0.96"
          />
          <path
            d="M13.5 3.5v4.2a1 1 0 0 0 1 1h4"
            stroke="#2563EB"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="7.8" y="11.5" width="7.8" height="2" rx="1" fill="#7C3AED" />
          <rect x="7.8" y="15.2" width="5.2" height="1.9" rx="0.95" fill="#2563EB" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-[17px] font-extrabold tracking-tight text-slate-900">
            Doxo<span className="text-blue-600">ryx</span>
          </span>
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            PDF &amp; Document Tools
          </span>
        </div>
      )}
    </div>
  );
};
