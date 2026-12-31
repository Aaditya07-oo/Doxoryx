import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { CATEGORY_MAP } from '../../data/tools';
import { ToolDefinition } from '../../types/pdf';
import { ToolIcon } from '../common/ToolIcon';

interface ToolCardProps {
  tool: ToolDefinition;
  onSelect: (tool: ToolDefinition) => void;
  compact?: boolean;
}

export const ToolCard: React.FC<ToolCardProps> = ({
  tool,
  onSelect,
  compact = false,
}) => {
  const cat = CATEGORY_MAP[tool.category];

  return (
    <button
      type="button"
      onClick={() => onSelect(tool)}
      className={`group relative flex flex-col text-left rounded-2xl border border-slate-200/90 bg-white transition-all duration-200 card-shadow hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_12px_28px_-10px_rgba(37,99,235,0.16)] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <div className="flex items-start justify-between gap-3 w-full">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${cat.bgClass} ${cat.textClass} transition-transform duration-200 group-hover:scale-105`}
        >
          <ToolIcon name={tool.icon} className="h-5 w-5" />
        </div>
        <div className="flex items-center gap-1.5">
          {tool.badge && (
            <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700 border border-violet-200/70">
              {tool.badge}
            </span>
          )}
          <ArrowUpRight className="h-4 w-4 text-slate-300 transition-all duration-200 group-hover:text-blue-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </div>
      </div>

      <h3 className="mt-4 text-[15px] font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
        {tool.name}
      </h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 line-clamp-2">
        {tool.description}
      </p>
    </button>
  );
};
