import React from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { CATEGORY_MAP, TOOL_MAP, TOOLS } from '../../data/tools';
import { AppView, ToolId } from '../../types/pdf';
import { ToolIcon } from '../common/ToolIcon';

interface ToolWorkspaceProps {
  toolId: ToolId;
  onNavigate: (view: AppView) => void;
  onOpenTool: (toolId: ToolId) => void;
  children: React.ReactNode;
}

export const ToolWorkspace: React.FC<ToolWorkspaceProps> = ({
  toolId,
  onNavigate,
  onOpenTool,
  children,
}) => {
  const tool = TOOL_MAP[toolId];
  const cat = CATEGORY_MAP[tool.category];
  const related = TOOLS.filter((t) => t.category === tool.category && t.id !== toolId).slice(0, 4);

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] py-8 sm:py-12">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        {/* Top Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={() => onNavigate({ type: 'tools', category: tool.category })}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-blue-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to {cat.label}
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Processed locally — zero uploads
          </span>
        </div>

        {/* Tool Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center gap-4">
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${cat.bgClass} ${cat.textClass} border ${cat.borderClass}`}
          >
            <ToolIcon name={tool.icon} className="h-7 w-7" />
          </div>
          <div>
            <div className={`text-xs font-bold uppercase tracking-wider ${cat.textClass}`}>
              {cat.label}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {tool.name}
            </h1>
            <p className="mt-1 text-sm sm:text-base text-slate-600 max-w-2xl">
              {tool.description}
            </p>
          </div>
        </div>

        {/* Main Tool Content */}
        <div>{children}</div>

        {/* Related Tools in Category */}
        {related.length > 0 && (
          <div className="mt-14 pt-8 border-t border-slate-200">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4">
              More {cat.label} Tools
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {related.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenTool(r.id)}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left transition hover:border-blue-300 hover:bg-blue-50/40"
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${cat.bgClass} ${cat.textClass}`}>
                    <ToolIcon name={r.icon} className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {r.shortName}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
