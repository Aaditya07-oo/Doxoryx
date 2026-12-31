import React, { useState } from 'react';
import {
  ChevronDown,
  Edit3,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CATEGORIES, TOOLS } from '../../data/tools';
import { AppView, ToolCategoryId, ToolId } from '../../types/pdf';
import { ToolIcon } from '../common/ToolIcon';
import { Logo } from './Logo';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenTool: (toolId: ToolId) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  onOpenTool,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);

  const isActive = (type: AppView['type']) => currentView.type === type;

  const navLinkClass = (active: boolean) =>
    `relative px-3.5 py-2 rounded-lg text-sm font-medium transition ${
      active
        ? 'text-blue-700 bg-blue-50/80'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
    }`;

  return (
    <header
      className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md"
      onMouseLeave={() => setMegaOpen(false)}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => {
              onNavigate({ type: 'home' });
              setMobileOpen(false);
            }}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
            aria-label="Doxoryx Home"
          >
            <Logo />
          </button>

          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => onNavigate({ type: 'home' })}
              className={navLinkClass(isActive('home'))}
            >
              Home
            </button>

            <div
              className="relative"
              onMouseEnter={() => setMegaOpen(true)}
            >
              <button
                type="button"
                onClick={() => onNavigate({ type: 'tools' })}
                className={`${navLinkClass(isActive('tools') || isActive('tool'))} inline-flex items-center gap-1`}
              >
                All Tools
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    megaOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate({ type: 'pricing' })}
              className={navLinkClass(isActive('pricing'))}
            >
              Pricing
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ type: 'about' })}
              className={navLinkClass(isActive('about'))}
            >
              About
            </button>
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-3">
          <div className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            100% Local Processing
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ type: 'editor' })}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.98]"
          >
            <Edit3 className="h-4 w-4" />
            Open Editor
          </button>
        </div>

        {/* Mobile menu button */}
        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate({ type: 'editor' })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Editor
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Desktop Mega Dropdown for All Tools */}
      {megaOpen && (
        <div className="hidden md:block absolute left-0 right-0 top-16 border-b border-slate-200 bg-white shadow-xl shadow-slate-900/5">
          <div className="mx-auto max-w-7xl px-6 py-6 grid grid-cols-5 gap-5">
            {CATEGORIES.map((cat) => {
              const catTools = TOOLS.filter((t) => t.category === cat.id);
              return (
                <div key={cat.id} className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate({ type: 'tools', category: cat.id as ToolCategoryId });
                      setMegaOpen(false);
                    }}
                    className={`text-xs font-bold uppercase tracking-wider ${cat.textClass} hover:underline`}
                  >
                    {cat.label}
                  </button>
                  <ul className="space-y-1">
                    {catTools.map((tool) => (
                      <li key={tool.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenTool(tool.id);
                            setMegaOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-slate-50 hover:text-blue-700"
                        >
                          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${cat.bgClass} ${cat.textClass}`}>
                            <ToolIcon name={tool.icon} className="h-3.5 w-3.5" />
                          </span>
                          <span className="truncate">{tool.shortName}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 pb-5 pt-3 shadow-lg max-h-[80vh] overflow-y-auto">
          <div className="flex flex-col space-y-1 pb-3 border-b border-slate-100">
            {[
              { label: 'Home', view: { type: 'home' } as AppView },
              { label: 'All Tools (26)', view: { type: 'tools' } as AppView },
              { label: 'Pricing', view: { type: 'pricing' } as AppView },
              { label: 'About', view: { type: 'about' } as AppView },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  onNavigate(item.view);
                  setMobileOpen(false);
                }}
                className={`rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                  currentView.type === item.view.type
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="pt-3 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-2">
              Quick Access Categories
            </div>
            <div className="grid grid-cols-2 gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onNavigate({ type: 'tools', category: cat.id });
                    setMobileOpen(false);
                  }}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold ${cat.borderClass} ${cat.bgClass} ${cat.textClass}`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              All files processed locally on your device.
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
