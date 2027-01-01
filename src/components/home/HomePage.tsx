import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  Cpu,
  Download,
  Edit3,
  EyeOff,
  FileUp,
  Lock,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CATEGORIES, FAQS, POPULAR_TOOLS, TOOLS } from '../../data/tools';
import { AppView, ToolCategoryId, ToolDefinition, ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ToolIcon } from '../common/ToolIcon';
import { ToolCard } from './ToolCard';

interface HomePageProps {
  onSelectTool: (tool: ToolDefinition) => void;
  onQuickPdfUpload: (file: File, targetTool?: ToolId | 'editor') => void;
  onNavigate: (view: AppView) => void;
}

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const },
};

export const HomePage: React.FC<HomePageProps> = ({
  onSelectTool,
  onQuickPdfUpload,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ToolCategoryId | 'all'>('all');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS.filter((t) => {
      const catOk = activeCategory === 'all' || t.category === activeCategory;
      const qOk =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [searchQuery, activeCategory]);

  const handleHeroDrop = (files: File[]) => {
    if (files.length === 0) return;
    setPendingFile(files[0]);
  };

  return (
    <div className="bg-[#F8FAFC]">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-white studio-grid-bg">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 h-72 w-[720px] rounded-full bg-blue-500/[0.06] blur-3xl"
        />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20">
          <div className="mx-auto max-w-3xl text-center">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-blue-50/80 px-3.5 py-1.5 text-xs font-semibold text-blue-700 mb-6"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
              <span>27 Free Tools · 100% Client-Side Privacy · Zero Watermarks</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.04 }}
              className="text-4xl sm:text-5xl lg:text-[58px] font-extrabold tracking-tight text-slate-900 leading-[1.08]"
            >
              Everything You Need to{' '}
              <span className="text-blue-600">Work with</span>{' '}
              <span className="text-violet-600">PDFs.</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.1 }}
              className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl mx-auto"
            >
              Edit, merge, split, compress, sign, convert, and AES-256 encrypt your PDF
              documents directly in your browser. Fast, private, and built for desktop and
              mobile.
            </motion.p>
          </div>

          {/* LARGE DRAG-AND-DROP UPLOAD AREA */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.14 }}
            className="mx-auto mt-10 max-w-3xl"
          >
            {!pendingFile ? (
              <FileDropzone
                acceptedTypes={['application/pdf', '.pdf']}
                acceptLabel="PDF file"
                multiple={false}
                onFilesSelected={handleHeroDrop}
                title="Drop a PDF here to edit or pick any tool"
                subtitle="Open instantly in the Studio Editor, or merge, split, compress, sign, convert, and protect without uploading to a server."
                buttonLabel="Browse Files"
                showSampleButton={false}
              />
            ) : (
              <div className="rounded-2xl border border-blue-200 bg-white p-6 sm:p-8 card-shadow">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
                      Ready to process locally
                    </p>
                    <h2 className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 truncate max-w-md">
                      {pendingFile.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 underline"
                  >
                    Choose another file
                  </button>
                </div>

                <p className="text-sm text-slate-600 mb-4">
                  Choose what you want to do with this document:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onQuickPdfUpload(pendingFile, 'editor')}
                    className="flex items-center gap-2.5 rounded-xl bg-blue-600 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-blue-700 shadow-sm"
                  >
                    <Edit3 className="h-4 w-4 shrink-0" />
                    Open in Studio Editor
                  </button>
                  {(
                    [
                      { id: 'compress-pdf', label: 'Compress PDF', icon: 'Minimize2' },
                      { id: 'split-pdf', label: 'Split / Extract', icon: 'Scissors' },
                      { id: 'add-signature', label: 'Sign PDF', icon: 'FileSignature' },
                      { id: 'protect-pdf', label: 'Protect (AES-256)', icon: 'Lock' },
                      { id: 'pdf-to-jpg', label: 'Convert to JPG', icon: 'FileDown' },
                      { id: 'pdf-to-word', label: 'PDF to Word', icon: 'FileType2' },
                      { id: 'remove-metadata', label: 'Remove Metadata', icon: 'ShieldOff' },
                      { id: 'rotate-pdf', label: 'Rotate Pages', icon: 'RotateCw' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onQuickPdfUpload(pendingFile, item.id)}
                      className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-left text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <ToolIcon name={item.icon} className="h-4 w-4 shrink-0 text-blue-600" />
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.div>

          {/* Compact Trust Strip */}
          <div className="mx-auto mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs sm:text-sm font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-indigo-600" />
              ISO 32000-2 AES-256
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-blue-600" />
              Instant On-Device Speed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <EyeOff className="h-4 w-4 text-emerald-600" />
              No Account or Upload Required
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-violet-600" />
              Desktop, Tablet &amp; Mobile
            </span>
          </div>
        </div>
      </section>

      {/* POPULAR TOOLS */}
      <motion.section {...fadeUp} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-16 pb-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Most Used Workflows
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Popular PDF Tools
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ type: 'tools' })}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-800 transition"
          >
            Browse all 27 tools
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {POPULAR_TOOLS.map((tool) => (
            <ToolCard key={tool.id} tool={tool} onSelect={onSelectTool} />
          ))}
        </div>
      </motion.section>

      {/* ALL TOOLS ORGANIZED INTO CATEGORIES */}
      <motion.section
        {...fadeUp}
        id="all-tools-section"
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14"
      >
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 lg:p-10 card-shadow">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-7 border-b border-slate-100">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Complete PDF Toolkit
              </h2>
              <p className="mt-1.5 text-sm sm:text-base text-slate-500">
                All 27 tools organized cleanly by task — click any tool to launch its dedicated workspace.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tools (e.g. merge, sign)..."
                aria-label="Search PDF tools"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          {/* Category filter pills */}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition border ${
                activeCategory === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Tools ({TOOLS.length})
            </button>
            {CATEGORIES.map((cat) => {
              const count = TOOLS.filter((t) => t.category === cat.id).length;
              const selected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition border ${
                    selected
                      ? `${cat.bgClass} ${cat.textClass} ${cat.borderClass}`
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat.label} ({count})
                </button>
              );
            })}
          </div>

          {activeCategory === 'all' && !searchQuery.trim() ? (
            <div className="mt-8 space-y-10">
              {CATEGORIES.map((cat) => {
                const catTools = TOOLS.filter((t) => t.category === cat.id);
                return (
                  <div key={cat.id}>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div>
                        <h3 className={`text-lg font-bold text-slate-900 flex items-center gap-2`}>
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: cat.accentHex }}
                          />
                          {cat.label}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                          {cat.description}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                      {catTools.map((tool) => (
                        <ToolCard
                          key={tool.id}
                          tool={tool}
                          onSelect={onSelectTool}
                          compact
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : filteredTools.length > 0 ? (
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredTools.map((tool) => (
                <ToolCard key={tool.id} tool={tool} onSelect={onSelectTool} compact />
              ))}
            </div>
          ) : (
            <div className="mt-10 rounded-2xl border border-dashed border-slate-200 py-12 text-center">
              <p className="text-sm font-medium text-slate-600">
                No tools matched &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategory('all');
                }}
                className="mt-3 text-sm font-semibold text-blue-600 hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </motion.section>

      {/* HOW IT WORKS */}
      <motion.section {...fadeUp} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="text-xs font-bold uppercase tracking-wider text-violet-600 mb-2">
            Simple Three-Step Workflow
          </div>
          <h2 className="text-3xl font-extrabold text-slate-900">How It Works</h2>
          <p className="mt-2.5 text-slate-600 text-sm sm:text-base">
            No sign-ups, no waiting queues, and no uploading confidential PDFs across the internet.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              step: '01',
              title: 'Choose a Tool & Drop Your File',
              desc: 'Select from 27 dedicated tools or the full Studio Editor. Files are checked with magic-byte validation right on your device.',
              icon: FileUp,
              accent: 'bg-blue-50 text-blue-600 border-blue-100',
            },
            {
              step: '02',
              title: 'Edit & Configure Locally',
              desc: 'Reorder thumbnails visually, add annotations or signatures, dial in compression strength, or apply AES-256 permissions in real time.',
              icon: Cpu,
              accent: 'bg-violet-50 text-violet-600 border-violet-100',
            },
            {
              step: '03',
              title: 'Download Clean Output Instantly',
              desc: 'Export your finished PDF, JPG/PNG ZIP, or DOCX directly from browser memory with real size stats and zero watermarks.',
              icon: Download,
              accent: 'bg-emerald-50 text-emerald-600 border-emerald-100',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="relative rounded-2xl border border-slate-200 bg-white p-7 card-shadow"
            >
              <div className="flex items-center justify-between mb-5">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border ${item.accent}`}
                >
                  <item.icon className="h-6 w-6" />
                </div>
                <span className="font-mono text-sm font-bold text-slate-300">
                  STEP {item.step}
                </span>
              </div>
              <h3 className="text-lg font-bold text-slate-900">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </motion.section>

      {/* PRIVACY & SECURITY SECTION */}
      <motion.section {...fadeUp} className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="rounded-3xl bg-slate-900 text-white p-8 sm:p-12 overflow-hidden relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 h-80 w-80 rounded-full bg-blue-600/20 blur-3xl"
          />
          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3.5 py-1 text-xs font-semibold text-blue-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Privacy by Architecture
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                Your documents stay on your device. Always.
              </h2>
              <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                Traditional online PDF tools upload your contracts, tax forms, and IDs to
                third-party cloud servers. Doxoryx executes PDF rendering, editing,
                conversion, and AES-256 encryption locally in your browser — there is no
                document upload server.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate({ type: 'editor' })}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Launch Private Editor
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ type: 'about' })}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  How We Protect Data
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  title: 'Zero Server Storage',
                  desc: 'Files live strictly inside volatile browser RAM and are never transmitted over the network.',
                },
                {
                  title: 'Header Validation',
                  desc: 'Every upload is checked for genuine %PDF-, PNG, JPEG, WebP, or DOCX magic bytes before parsing.',
                },
                {
                  title: 'ISO 32000-2 AES-256',
                  desc: 'Standards-compliant 256-bit encryption protects sensitive PDFs with optional granular permissions.',
                },
                {
                  title: 'Session Auto-Cleanup',
                  desc: 'Temporary Blob URLs are revoked automatically on close or immediately via Clear Session Data.',
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-2xl border border-white/10 bg-white/[0.05] p-5"
                >
                  <h3 className="text-sm font-bold text-white">{card.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {card.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.section>

      {/* FAQ SECTION */}
      <motion.section {...fadeUp} id="faq" className="mx-auto max-w-4xl scroll-mt-20 px-4 sm:px-6 lg:px-8 py-14 pb-20">
        <div className="text-center mb-10">
          <h2 className="text-3xl font-extrabold text-slate-900">
            Frequently Asked Questions
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            Honest technical details about privacy, encryption, conversion accuracy, and mobile support.
          </p>
        </div>

        <div className="space-y-3">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={faq.question}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden transition card-shadow"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                >
                  <span className="text-sm sm:text-base font-bold text-slate-900">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-blue-600' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 pt-0 text-sm leading-relaxed text-slate-600 border-t border-slate-50">
                    <div className="pt-3">{faq.answer}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </motion.section>
    </div>
  );
};
