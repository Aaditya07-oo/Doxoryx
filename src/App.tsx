import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { Loader2, ShieldCheck } from 'lucide-react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { CookieConsent } from './components/common/CookieConsent';
import { LegalModals } from './components/common/LegalModals';
import { NotFound } from './components/common/NotFound';
import { AboutSection } from './components/home/AboutSection';
import { HomePage } from './components/home/HomePage';
import { PricingSection } from './components/home/PricingSection';
import { Footer } from './components/layout/Footer';
import { Navbar } from './components/layout/Navbar';
import { AllToolsPage } from './components/tools/AllToolsPage';
import { ToolWorkspace } from './components/tools/ToolWorkspace';
import { CATEGORY_MAP, TOOL_MAP } from './data/tools';
import { clearSessionObjectUrls } from './lib/pdf/pdfEngine';
import {
  AppView,
  EditorToolMode,
  LegalModalType,
  ToolCategoryId,
  ToolDefinition,
  ToolId,
} from './types/pdf';

// Lazy-load heavy PDF processing workspaces & Studio Editor for optimal first load speed
const PdfEditor = React.lazy(() =>
  import('./components/editor/PdfEditor').then((m) => ({ default: m.PdfEditor }))
);
const OrganizeTools = React.lazy(() =>
  import('./components/tools/OrganizeTools').then((m) => ({ default: m.OrganizeTools }))
);
const EditQuickTools = React.lazy(() =>
  import('./components/tools/EditQuickTools').then((m) => ({ default: m.EditQuickTools }))
);
const ConvertTools = React.lazy(() =>
  import('./components/tools/ConvertTools').then((m) => ({ default: m.ConvertTools }))
);
const ImageConverterTool = React.lazy(() =>
  import('./components/tools/ImageConverterTool').then((m) => ({ default: m.ImageConverterTool }))
);
const OptimizeTools = React.lazy(() =>
  import('./components/tools/OptimizeTools').then((m) => ({ default: m.OptimizeTools }))
);
const SecurityTools = React.lazy(() =>
  import('./components/tools/SecurityTools').then((m) => ({ default: m.SecurityTools }))
);

const SITE_NAME = 'Doxoryx';
const DEFAULT_DESCRIPTION =
  'Professional PDF and document tools — 27 free tools to edit, merge, split, compress, convert, sign, and protect PDFs entirely in your browser. No uploads, no account, AES-256 ready.';

function seoForView(view: AppView): { title: string; description: string } {
  switch (view.type) {
    case 'home':
      return {
        title: `${SITE_NAME} — Professional PDF & Document Tools`,
        description:
          'Professional PDF and document tools. Edit, merge, split, compress, convert, sign, and protect PDFs privately right in your browser — zero uploads required.',
      };
    case 'tools':
      return {
        title: view.category
          ? `${CATEGORY_MAP[view.category]?.label ?? 'Tools'} — ${SITE_NAME}`
          : `All 27 Tools — ${SITE_NAME}`,
        description:
          'Browse the complete Doxoryx toolkit: merge, split, rotate, compress, convert, sign, watermark, and AES-256 protect PDFs — all processed locally in your browser.',
      };
    case 'pricing':
      return {
        title: `Pricing — ${SITE_NAME}`,
        description:
          'Every Doxoryx browser tool is free. No watermarks, no sign-ups, no upload fees — processing runs on your device.',
      };
    case 'about':
      return {
        title: `About — ${SITE_NAME}`,
        description:
          'Learn how Doxoryx delivers professional PDF and document tools with 100% client-side processing powered by PDF.js, @cantoo/pdf-lib, Mammoth.js and docx.',
      };
    case 'notfound':
      return {
        title: `Page Not Found — ${SITE_NAME}`,
        description: DEFAULT_DESCRIPTION,
      };
    case 'tool': {
      const def = TOOL_MAP[view.toolId];
      return {
        title: def ? `${def.name} — ${SITE_NAME}` : `PDF Tool — ${SITE_NAME}`,
        description: def ? def.description : DEFAULT_DESCRIPTION,
      };
    }
    case 'editor':
      return {
        title: `Studio Editor — ${SITE_NAME}`,
        description:
          'Edit PDFs visually in your browser: add text, images, signatures, highlights, shapes and drawings, then export — all locally, nothing uploaded.',
      };
  }
}

const LazyLoader: React.FC = () => (
  <div className="flex flex-col items-center justify-center py-24 text-slate-500">
    <Loader2 className="h-7 w-7 animate-spin text-blue-600 mb-3" />
    <span className="text-sm font-medium">Loading PDF workspace...</span>
  </div>
);

const VALID_EDITOR_MODES = new Set<EditorToolMode>([
  'select',
  'text',
  'highlight',
  'draw',
  'rect',
  'ellipse',
  'line',
  'arrow',
  'image',
  'signature',
  'whiteout',
]);

function viewToHash(view: AppView): string {
  switch (view.type) {
    case 'home':
      return '#/';
    case 'tools':
      return view.category ? `#/tools/${view.category}` : '#/tools';
    case 'pricing':
      return '#/pricing';
    case 'about':
      return '#/about';
    case 'notfound':
      return '#/404';
    case 'tool':
      return `#/tool/${view.toolId}`;
    case 'editor':
      return view.initialTool && view.initialTool !== 'select'
        ? `#/editor/${view.initialTool}`
        : '#/editor';
  }
}

const isAppHash = (hash: string) =>
  hash === '' || hash === '#' || hash.startsWith('#/');

function hashToView(rawHash: string): AppView {
  const path = rawHash.replace(/^#/, '').replace(/^\/+|\/+$/g, '');
  if (!path) return { type: 'home' };

  const [section, param] = path.split('/');
  if (section === 'tools') {
    if (param && param in CATEGORY_MAP) {
      return { type: 'tools', category: param as ToolCategoryId };
    }
    return { type: 'tools' };
  }
  if (section === 'pricing') return { type: 'pricing' };
  if (section === 'about') return { type: 'about' };
  if (section === '404') return { type: 'notfound' };
  if (section === 'editor') {
    const mode = param as EditorToolMode | undefined;
    return {
      type: 'editor',
      initialTool: mode && VALID_EDITOR_MODES.has(mode) ? mode : 'select',
    };
  }
  if (section === 'tool') {
    if (param && param in TOOL_MAP) {
      const toolId = param as ToolId;
      const def = TOOL_MAP[toolId];
      if (def.isEditorMode) {
        return { type: 'editor', initialTool: def.isEditorMode };
      }
      return { type: 'tool', toolId };
    }
    return { type: 'notfound' };
  }
  return { type: 'notfound' };
}

export function App() {
  const [view, setView] = useState<AppView>(() => {
    if (typeof window === 'undefined') return { type: 'home' };
    return isAppHash(window.location.hash)
      ? hashToView(window.location.hash)
      : { type: 'home' };
  });
  const currentHashRef = useRef<string>(viewToHash(view));
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);
  const [sessionToast, setSessionToast] = useState<string | null>(null);

  useEffect(() => {
    const seo = seoForView(view);
    document.title = seo.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (meta) meta.content = seo.description;
  }, [view]);

  const navigate = useCallback((next: AppView) => {
    const nextHash = viewToHash(next);
    currentHashRef.current = nextHash;
    setView(next);
    if (typeof window !== 'undefined' && window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/');
    }
    const onHashChange = () => {
      const incoming = window.location.hash || '#/';
      // Ignore in-page anchor hashes (e.g. #main-content) — let the browser
      // handle their scroll/focus natively.
      if (!isAppHash(incoming)) return;
      if (incoming === currentHashRef.current) return;
      const parsed = hashToView(incoming);
      currentHashRef.current = viewToHash(parsed);
      setView(parsed);
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openTool = useCallback(
    (toolId: ToolId, initialFile?: File) => {
      const def = TOOL_MAP[toolId];
      if (!def) return;
      if (def.isEditorMode) {
        navigate({
          type: 'editor',
          initialFile,
          initialTool: def.isEditorMode,
        });
      } else {
        navigate({
          type: 'tool',
          toolId,
          initialFile,
        });
      }
    },
    [navigate]
  );

  const handleSelectTool = useCallback(
    (tool: ToolDefinition) => {
      openTool(tool.id);
    },
    [openTool]
  );

  const handleQuickPdfUpload = useCallback(
    (file: File, target?: ToolId | 'editor') => {
      if (!target || target === 'editor') {
        navigate({ type: 'editor', initialFile: file, initialTool: 'select' });
        return;
      }
      openTool(target, file);
    },
    [navigate, openTool]
  );

  const handleOpenFileInEditor = useCallback(
    (file: File) => {
      navigate({ type: 'editor', initialFile: file, initialTool: 'select' });
    },
    [navigate]
  );

  const handleClearSession = useCallback(() => {
    const count = clearSessionObjectUrls();
    setSessionToast(
      count > 0
        ? `Session cleared — revoked ${count} temporary file reference${count === 1 ? '' : 's'}.`
        : 'Session clean — no temporary file URLs active in memory.'
    );
    window.setTimeout(() => setSessionToast(null), 4000);
  }, []);

  const renderToolContent = (toolId: ToolId, initialFile?: File) => {
    const def = TOOL_MAP[toolId];
    switch (def.category) {
      case 'organize':
        return (
          <OrganizeTools
            key={toolId}
            toolId={toolId}
            initialFile={initialFile}
            onOpenInEditor={handleOpenFileInEditor}
          />
        );
      case 'edit':
        return (
          <EditQuickTools
            key={toolId}
            toolId={toolId}
            initialFile={initialFile}
            onOpenInEditor={handleOpenFileInEditor}
          />
        );
      case 'convert':
        if (toolId === 'image-converter') {
          return (
            <ImageConverterTool
              key={toolId}
              toolId={toolId}
              initialFile={initialFile}
            />
          );
        }
        return (
          <ConvertTools
            key={toolId}
            toolId={toolId}
            initialFile={initialFile}
            onOpenInEditor={handleOpenFileInEditor}
          />
        );
      case 'optimize':
        return (
          <OptimizeTools
            key={toolId}
            toolId={toolId}
            initialFile={initialFile}
            onOpenInEditor={handleOpenFileInEditor}
          />
        );
      case 'security':
        return (
          <SecurityTools
            key={toolId}
            toolId={toolId}
            initialFile={initialFile}
            onOpenInEditor={handleOpenFileInEditor}
          />
        );
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-blue-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        <Navbar
          currentView={view}
          onNavigate={navigate}
          onOpenTool={(id) => openTool(id)}
        />

        {sessionToast && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{sessionToast}</span>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
          <ErrorBoundary
            resetKey={viewToHash(view)}
            onGoHome={() => navigate({ type: 'home' })}
          >
            {view.type === 'home' && (
              <HomePage
                onSelectTool={handleSelectTool}
                onQuickPdfUpload={handleQuickPdfUpload}
                onNavigate={navigate}
              />
            )}

            {view.type === 'tools' && (
              <AllToolsPage
                initialCategory={view.category}
                onSelectTool={handleSelectTool}
              />
            )}

            {view.type === 'pricing' && (
              <PricingSection onNavigate={navigate} onOpenLegal={setLegalModal} />
            )}

            {view.type === 'about' && <AboutSection onNavigate={navigate} />}

            {view.type === 'notfound' && <NotFound onNavigate={navigate} />}

            {view.type === 'tool' && (
              <ToolWorkspace
                toolId={view.toolId}
                onNavigate={navigate}
                onOpenTool={(id) => openTool(id)}
              >
                <Suspense fallback={<LazyLoader />}>
                  {renderToolContent(view.toolId, view.initialFile)}
                </Suspense>
              </ToolWorkspace>
            )}

            {view.type === 'editor' && (
              <Suspense fallback={<LazyLoader />}>
                <PdfEditor
                  initialFile={view.initialFile}
                  initialTool={view.initialTool}
                  onExit={() => navigate({ type: 'home' })}
                />
              </Suspense>
            )}
          </ErrorBoundary>
        </main>

        {view.type !== 'editor' && (
          <Footer
            onNavigate={navigate}
            onOpenTool={(id) => openTool(id)}
            onOpenLegal={setLegalModal}
            onClearSession={handleClearSession}
          />
        )}

        <LegalModals active={legalModal} onClose={() => setLegalModal(null)} />
        <CookieConsent />
      </div>
    </MotionConfig>
  );
}

export default App;
