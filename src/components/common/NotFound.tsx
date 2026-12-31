import React from 'react';
import { FileQuestion, Home } from 'lucide-react';
import { AppView } from '../../types/pdf';

interface NotFoundProps {
  onNavigate: (view: AppView) => void;
}

export const NotFound: React.FC<NotFoundProps> = ({ onNavigate }) => {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:px-6">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
        <FileQuestion className="h-8 w-8" />
      </div>
      <p className="mt-6 font-mono text-sm font-bold uppercase tracking-widest text-blue-600">
        Error 404
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-slate-900 sm:text-4xl">
        Page not found
      </h1>
      <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
        The link you followed doesn&apos;t match any Doxoryx page. It may have been
        moved, or the address was entered incorrectly.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate({ type: 'home' })}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          <Home className="h-4 w-4" />
          Back to Home
        </button>
        <button
          type="button"
          onClick={() => onNavigate({ type: 'tools' })}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Browse All 26 Tools
        </button>
      </div>
    </section>
  );
};
