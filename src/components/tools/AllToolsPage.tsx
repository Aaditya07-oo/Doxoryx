import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { CATEGORIES, TOOLS } from '../../data/tools';
import { ToolCategoryId, ToolDefinition } from '../../types/pdf';
import { ToolCard } from '../home/ToolCard';

interface AllToolsPageProps {
  initialCategory?: ToolCategoryId;
  onSelectTool: (tool: ToolDefinition) => void;
}

export const AllToolsPage: React.FC<AllToolsPageProps> = ({
  initialCategory,
  onSelectTool,
}) => {
  const [category, setCategory] = useState<ToolCategoryId | 'all'>(
    initialCategory || 'all'
  );
  const [query, setQuery] = useState('');

  useEffect(() => {
    setCategory(initialCategory || 'all');
  }, [initialCategory]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS.filter((t) => {
      const catOk = category === 'all' || t.category === category;
      const qOk =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [category, query]);

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 min-h-[70vh]">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
            Doxoryx Toolkit
          </span>
          <h1 className="mt-1 text-3xl sm:text-4xl font-extrabold text-slate-900">
            All PDF Tools ({TOOLS.length})
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 max-w-xl">
            Every tool processes files locally inside your browser for instant speed and
            total privacy.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools..."
            aria-label="Search all PDF tools"
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-8">
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={`rounded-full px-4 py-2 text-xs font-semibold transition border ${
            category === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          All ({TOOLS.length})
        </button>
        {CATEGORIES.map((cat) => {
          const count = TOOLS.filter((t) => t.category === cat.id).length;
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition border ${
                active
                  ? `${cat.bgClass} ${cat.textClass} ${cat.borderClass}`
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length > 0 ? (
        category === 'all' && !query.trim() ? (
          <div className="space-y-12">
            {CATEGORIES.map((cat) => {
              const items = TOOLS.filter((t) => t.category === cat.id);
              return (
                <div key={cat.id}>
                  <div className="mb-4">
                    <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: cat.accentHex }}
                      />
                      {cat.label}
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5">{cat.description}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {items.map((t) => (
                      <ToolCard key={t.id} tool={t} onSelect={onSelectTool} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((t) => (
              <ToolCard key={t.id} tool={t} onSelect={onSelectTool} />
            ))}
          </div>
        )
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <p className="text-sm font-medium text-slate-600">
            No tools matched &ldquo;{query}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('all');
            }}
            className="mt-3 text-sm font-semibold text-blue-600 hover:underline"
          >
            Reset filters
          </button>
        </div>
      )}
    </section>
  );
};
