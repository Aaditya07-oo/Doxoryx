import React from 'react';
import { Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { CATEGORIES, TOOLS } from '../../data/tools';
import { AppView, LegalModalType, ToolId } from '../../types/pdf';
import { Logo } from './Logo';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  onOpenTool: (toolId: ToolId) => void;
  onOpenLegal: (modal: LegalModalType) => void;
  onClearSession: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onOpenTool,
  onOpenLegal,
  onClearSession,
}) => {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-14">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-4">
            <Logo />
            <p className="text-sm leading-relaxed text-slate-600 max-w-sm">
              Professional online PDF editing, conversion, optimization, and AES-256
              security — running directly inside your browser for complete document privacy.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Zero Uploads
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                <Lock className="h-3.5 w-3.5" />
                AES-256 Ready
              </span>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={onClearSession}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Session Data
              </button>
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Popular Tools
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {TOOLS.filter((t) => t.popular)
                  .slice(0, 6)
                  .map((tool) => (
                    <li key={tool.id}>
                      <button
                        type="button"
                        onClick={() => onOpenTool(tool.id)}
                        className="transition hover:text-blue-600"
                      >
                        {tool.shortName}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Categories
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {CATEGORIES.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate({ type: 'tools', category: c.id })}
                      className="transition hover:text-blue-600"
                    >
                      {c.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Product
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate({ type: 'home' })}
                    className="transition hover:text-blue-600"
                  >
                    Home
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate({ type: 'editor' })}
                    className="transition hover:text-blue-600"
                  >
                    Studio Editor
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate({ type: 'pricing' })}
                    className="transition hover:text-blue-600"
                  >
                    Pricing
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate({ type: 'tools' })}
                    className="transition hover:text-blue-600"
                  >
                    All 27 Tools
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate({ type: 'home' });
                      window.setTimeout(() => {
                        document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' });
                      }, 120);
                    }}
                    className="transition hover:text-blue-600"
                  >
                    FAQ
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Company &amp; Legal
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('about')}
                    className="transition hover:text-blue-600"
                  >
                    About
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('contact')}
                    className="transition hover:text-blue-600"
                  >
                    Contact
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('privacy')}
                    className="transition hover:text-blue-600"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terms')}
                    className="transition hover:text-blue-600"
                  >
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(new Event('pdfstudio:open-cookie-settings'))
                    }
                    className="transition hover:text-blue-600"
                  >
                    Cookie Settings
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Doxoryx. All rights reserved.</p>
          <p>Built with PDF.js, @cantoo/pdf-lib, Mammoth.js &amp; docx — 100% browser-side toolkit.</p>
        </div>
      </div>
    </footer>
  );
};
