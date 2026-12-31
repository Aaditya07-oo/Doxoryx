import React, { useState } from 'react';
import { Cpu, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import { AppView } from '../../types/pdf';

interface AboutSectionProps {
  onNavigate: (view: AppView) => void;
}

export const AboutSection: React.FC<AboutSectionProps> = ({ onNavigate }) => {
  const [photoFailed, setPhotoFailed] = useState(false);

  return (
    <section className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
      <div className="max-w-3xl">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200 px-3.5 py-1 text-xs font-semibold text-violet-700 mb-4">
          About Doxoryx
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
          Built to make professional PDF tools fast, honest, and private by default.
        </h1>
        <p className="mt-4 text-base text-slate-600 leading-relaxed">
          Most web-based PDF utilities require uploading sensitive invoices, legal
          agreements, or ID scans to remote servers just to rotate a page or add a
          signature. Doxoryx takes a different approach: every core engine runs
          client-side inside your browser tab.
        </p>
      </div>

      {/* FOUNDER PROFILE */}
      <div className="mt-12 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 card-shadow">
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:items-start sm:text-left">
          {photoFailed ? (
            <div
              aria-hidden="true"
              className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-2xl font-extrabold text-white shadow-md shadow-blue-600/20"
            >
              AC
            </div>
          ) : (
            <img
              src={`${import.meta.env.BASE_URL}founder.jpg`}
              alt="Aditya Choudhary, Founder and Creator"
              onError={() => setPhotoFailed(true)}
              className="h-20 w-20 shrink-0 rounded-2xl object-cover shadow-md shadow-slate-900/10"
            />
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h2 className="text-xl font-extrabold text-slate-900">Aditya Choudhary</h2>
              <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-blue-700">
                Founder &amp; Creator
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 max-w-2xl">
              Aditya Choudhary is the founder and creator of Doxoryx. He built the
              project to make professional-grade PDF tools freely available directly in
              the browser — with all processing running locally on the user&apos;s device,
              no uploads, no accounts, and no server-side document storage.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-5">
        {[
          {
            icon: Cpu,
            title: 'Modular Browser Engines',
            text: 'Powered by Mozilla PDF.js for Web Worker rendering, @cantoo/pdf-lib for structural manipulation and ISO 32000-2 encryption, Mammoth.js for DOCX parsing, docx for OOXML generation, and JSZip for batch archives.',
            tint: 'bg-blue-50 text-blue-600',
          },
          {
            icon: ShieldCheck,
            title: 'Zero Hidden Claims',
            text: 'We show real original vs. output file sizes, distinguish between digital text-based PDFs and scanned documents, and never pretend an unsupported operation succeeded.',
            tint: 'bg-emerald-50 text-emerald-600',
          },
          {
            icon: Lock,
            title: 'Security First',
            text: 'Uploaded files undergo magic-byte header validation before parsing. Doxoryx executes zero server document uploads, strips hidden XMP metadata on request, and revokes temporary Blob URLs when you clear your session.',
            tint: 'bg-indigo-50 text-indigo-600',
          },
          {
            icon: Smartphone,
            title: 'Capacitor & Android Ready',
            text: 'All PDF processing logic lives in pure TypeScript service modules separated from React UI components. The app compiles cleanly to static web assets ready to wrap with Capacitor for Google Play distribution.',
            tint: 'bg-violet-50 text-violet-600',
          },
        ].map((card) => (
          <div
            key={card.title}
            className="rounded-2xl border border-slate-200 bg-white p-6 card-shadow"
          >
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.tint} mb-4`}
            >
              <card.icon className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">{card.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{card.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 rounded-2xl border border-blue-200 bg-blue-50/60 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Ready to test the full toolkit?
          </h3>
          <p className="text-sm text-slate-600 mt-1">
            Open your own PDF or generate a sample multi-page report right in your browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ type: 'editor' })}
          className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 shrink-0"
        >
          Open Studio Editor
        </button>
      </div>
    </section>
  );
};
