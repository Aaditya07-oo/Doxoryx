import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Eraser,
  FileSignature,
  Highlighter,
  ImagePlus,
  Loader2,
  Minus,
  MousePointer2,
  PanelLeft,
  PenTool,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { exportAnnotatedPdf } from '../../lib/pdf/editService';
import {
  downloadBlob,
  fileToUint8Array,
  friendlyPdfError,
  loadPdfJsDocument,
  pdfjsLib,
  renderPageThumbnail,
  renderPageToCanvas,
  validateFileHeader,
} from '../../lib/pdf/pdfEngine';
import {
  DrawAnnotation,
  EditorAnnotation,
  EditorToolMode,
  HighlightAnnotation,
  ImageAnnotation,
  Point,
  ShapeAnnotation,
  TextAnnotation,
  WhiteoutAnnotation,
} from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { SignatureModal } from './SignatureModal';

interface PdfEditorProps {
  initialFile?: File;
  initialTool?: EditorToolMode;
  onExit: () => void;
}

const COLOR_SWATCHES = [
  '#0F172A',
  '#2563EB',
  '#7C3AED',
  '#DC2626',
  '#059669',
  '#D97706',
  '#FACC15',
];

const HIGHLIGHT_SWATCHES = ['#FDE047', '#86EFAC', '#93C5FD', '#F9A8D4', '#C4B5FD'];

const STROKE_TOOLS = new Set<string>(['draw', 'rect', 'ellipse', 'line', 'arrow']);

function uid(): string {
  return `ann_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

export const PdfEditor: React.FC<PdfEditorProps> = ({
  initialFile,
  initialTool = 'select',
  onExit,
}) => {
  const [file, setFile] = useState<File | null>(initialFile || null);
  const [sourceBytes, setSourceBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [sidebarOpen, setSidebarOpen] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );
  const [zoom, setZoom] = useState(1.15);
  const [pagePixelSize, setPagePixelSize] = useState({ width: 612, height: 792 });
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editor Tool & Properties
  const [tool, setTool] = useState<EditorToolMode>(initialTool);
  const [color, setColor] = useState(
    initialTool === 'highlight' ? '#FDE047' : '#0F172A'
  );
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [fontSize, setFontSize] = useState(16);
  const [fontFamily, setFontFamily] = useState<'Helvetica' | 'Times' | 'Courier'>('Helvetica');
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [opacity, setOpacity] = useState(initialTool === 'highlight' ? 0.38 : 1);

  // Annotations + Undo/Redo History
  const [annotations, setAnnotations] = useState<EditorAnnotation[]>([]);
  const [past, setPast] = useState<EditorAnnotation[][]>([]);
  const [future, setFuture] = useState<EditorAnnotation[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Live drawing / dragging state
  const [draftAnn, setDraftAnn] = useState<EditorAnnotation | null>(null);
  const dragRef = useRef<
    | {
        kind: 'move';
        id: string;
        pointerId: number;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        wasSelected: boolean;
        hasMoved: boolean;
        snapshot: EditorAnnotation[];
      }
    | {
        kind: 'move-draw';
        id: string;
        pointerId: number;
        startX: number;
        startY: number;
        origPoints: Point[];
        hasMoved: boolean;
        snapshot: EditorAnnotation[];
      }
    | {
        kind: 'resize';
        id: string;
        pointerId: number;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origW: number;
        origH: number;
        aspect?: number;
        hasMoved: boolean;
        snapshot: EditorAnnotation[];
      }
    | null
  >(null);

  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [showImagePrompt, setShowImagePrompt] = useState(initialTool === 'image');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const activeRenderPromiseRef = useRef<Promise<void>>(Promise.resolve());

  // Mirror history state in refs so undo/redo/commit stay 100% pure under StrictMode
  const annotationsRef = useRef<EditorAnnotation[]>(annotations);
  const pastRef = useRef<EditorAnnotation[][]>(past);
  const futureRef = useRef<EditorAnnotation[][]>(future);
  const textEditSnapshotRef = useRef<{ id: string; prevText: string; snapshot: EditorAnnotation[] } | null>(null);
  const strokeSnapshotPushedRef = useRef(false);

  annotationsRef.current = annotations;
  pastRef.current = past;
  futureRef.current = future;

  const commitAnnotations = useCallback((next: EditorAnnotation[]) => {
    const nextPast = [...pastRef.current.slice(-49), annotationsRef.current];
    pastRef.current = nextPast;
    futureRef.current = [];
    annotationsRef.current = next;
    setPast(nextPast);
    setFuture([]);
    setAnnotations(next);
  }, []);

  const pushSnapshot = useCallback((snapshot: EditorAnnotation[]) => {
    const nextPast = [...pastRef.current.slice(-49), snapshot];
    pastRef.current = nextPast;
    futureRef.current = [];
    setPast(nextPast);
    setFuture([]);
  }, []);

  const updateAnnotationsLive = useCallback((updater: (prev: EditorAnnotation[]) => EditorAnnotation[]) => {
    const next = updater(annotationsRef.current);
    annotationsRef.current = next;
    setAnnotations(next);
  }, []);

  const undo = useCallback(() => {
    const currentPast = pastRef.current;
    if (currentPast.length === 0) return;
    const prev = currentPast[currentPast.length - 1];
    const nextPast = currentPast.slice(0, -1);
    const nextFuture = [annotationsRef.current, ...futureRef.current.slice(0, 49)];
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    annotationsRef.current = prev;
    setPast(nextPast);
    setFuture(nextFuture);
    setAnnotations(prev);
    setSelectedId(null);
    setEditingTextId(null);
    textEditSnapshotRef.current = null;
  }, []);

  const redo = useCallback(() => {
    const currentFuture = futureRef.current;
    if (currentFuture.length === 0) return;
    const next = currentFuture[0];
    const nextFuture = currentFuture.slice(1);
    const nextPast = [...pastRef.current.slice(-49), annotationsRef.current];
    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    annotationsRef.current = next;
    setPast(nextPast);
    setFuture(nextFuture);
    setAnnotations(next);
    setSelectedId(null);
    setEditingTextId(null);
    textEditSnapshotRef.current = null;
  }, []);

  const enterTextEdit = useCallback((ann: TextAnnotation, isFresh = false) => {
    if (!isFresh) {
      textEditSnapshotRef.current = {
        id: ann.id,
        prevText: ann.text,
        snapshot: annotationsRef.current,
      };
    } else {
      textEditSnapshotRef.current = null;
    }
    setSelectedId(ann.id);
    setEditingTextId(ann.id);
  }, []);

  const finishTextEdit = useCallback(
    (id: string) => {
      setEditingTextId((cur) => (cur === id ? null : cur));
      const target = annotationsRef.current.find((a) => a.id === id);
      const editInfo = textEditSnapshotRef.current;
      textEditSnapshotRef.current = null;

      if (target && target.type === 'text' && target.text.trim() === '') {
        const cleaned = annotationsRef.current.filter((a) => a.id !== id);
        if (editInfo && editInfo.id === id) {
          pushSnapshot(editInfo.snapshot);
        }
        annotationsRef.current = cleaned;
        setAnnotations(cleaned);
        setSelectedId((sel) => (sel === id ? null : sel));
        return;
      }

      if (
        editInfo &&
        editInfo.id === id &&
        target &&
        target.type === 'text' &&
        target.text !== editInfo.prevText
      ) {
        pushSnapshot(editInfo.snapshot);
      }
    },
    [pushSnapshot]
  );

  // Focus & select default placeholder text cleanly whenever a textarea mounts
  useEffect(() => {
    if (!editingTextId) return;
    const raf = requestAnimationFrame(() => {
      const el = textAreaRef.current;
      if (!el) return;
      el.focus();
      if (el.value === 'Type text here') {
        el.select();
      } else {
        const end = el.value.length;
        el.setSelectionRange(end, end);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [editingTextId]);

  // Switch sensible default opacity & color when selecting highlight vs others
  const handleSelectTool = (nextTool: EditorToolMode) => {
    setExportError(null);
    if (nextTool === 'image') {
      setShowImagePrompt(false);
      imageInputRef.current?.click();
      return;
    }
    if (nextTool === 'signature') {
      setSignatureModalOpen(true);
      return;
    }
    setShowImagePrompt(false);
    setTool(nextTool);
    if (nextTool === 'highlight') {
      setColor('#FDE047');
      setOpacity(0.38);
    } else if (nextTool === 'whiteout') {
      setOpacity(1);
    } else {
      if (HIGHLIGHT_SWATCHES.includes(color) && tool === 'highlight') {
        setColor('#0F172A');
      }
      setOpacity(1);
    }
    if (nextTool !== 'select') {
      setSelectedId(null);
      if (editingTextId) finishTextEdit(editingTextId);
    }
  };

  // Load initial file or picked file
  useEffect(() => {
    if (!file) {
      setPdfDoc(null);
      setSourceBytes(null);
      setNumPages(0);
      return;
    }
    let cancelled = false;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;
    setLoadingDoc(true);
    setLoadError(null);
    setPdfDoc(null);
    setSourceBytes(null);
    setNumPages(0);
    setThumbnails({});
    setAnnotations([]);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setCurrentPage(1);

    (async () => {
      try {
        const bytes = await fileToUint8Array(file);
        if (cancelled) return;
        const doc = await loadPdfJsDocument(bytes);
        if (cancelled) {
          void doc.destroy().catch(() => {});
          return;
        }
        loadedDoc = doc;
        setSourceBytes(bytes);
        setPdfDoc(doc);
        setNumPages(doc.numPages);

        // Fit-to-screen initial zoom for mobile viewports
        const firstPage = await doc.getPage(1);
        if (cancelled) return;
        const vp = firstPage.getViewport({ scale: 1 });
        const availW = Math.max(300, window.innerWidth - (window.innerWidth >= 900 ? 320 : 48));
        const fitZoom = Math.min(1.25, Math.max(0.55, availW / vp.width));
        setZoom(Math.round(fitZoom * 20) / 20);

        // Automatically open signature modal if user launched from "Sign PDF"
        if (initialTool === 'signature') {
          setSignatureModalOpen(true);
        } else if (initialTool === 'image') {
          // Browsers block programmatic file pickers outside a direct user gesture,
          // so show a prominent inline button to launch the image picker cleanly.
          setTool('select');
          setShowImagePrompt(true);
        }

        // Render thumbnails progressively
        for (let p = 1; p <= doc.numPages; p++) {
          if (cancelled) break;
          const thumb = await renderPageThumbnail(doc, p, 160);
          if (!cancelled) {
            setThumbnails((prev) => ({ ...prev, [p]: thumb.dataUrl }));
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(friendlyPdfError(err));
        }
      } finally {
        if (!cancelled) setLoadingDoc(false);
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore cancel
        }
        renderTaskRef.current = null;
      }
      if (loadedDoc) {
        void loadedDoc.destroy().catch(() => {});
        loadedDoc = null;
      }
    };
  }, [file, initialTool]);

  // Render active page on canvas whenever page or zoom changes.
  // Cancels any in-flight render and awaits its settlement so PDF.js never
  // executes two concurrent render() calls on the same <canvas>.
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    const canvasEl = canvasRef.current;
    const controller = new AbortController();
    let localTask: pdfjsLib.RenderTask | null = null;

    if (renderTaskRef.current) {
      try {
        renderTaskRef.current.cancel();
      } catch {
        // ignore cancel
      }
    }

    const previous = activeRenderPromiseRef.current;
    const currentPromise = (async () => {
      await previous.catch(() => {});
      if (controller.signal.aborted) return;

      try {
        const res = await renderPageToCanvas(
          pdfDoc,
          currentPage,
          canvasEl,
          zoom,
          0,
          {
            signal: controller.signal,
            onRenderTask: (task) => {
              localTask = task;
              renderTaskRef.current = task;
            },
          }
        );
        if (!controller.signal.aborted && res) {
          setPagePixelSize({ width: res.width, height: res.height });
        }
      } catch (err) {
        const name = (err as { name?: string })?.name;
        const msg = (err as { message?: string })?.message || '';
        if (
          name !== 'RenderingCancelledException' &&
          !controller.signal.aborted &&
          !msg.toLowerCase().includes('destroyed')
        ) {
          console.error(err);
        }
      } finally {
        if (localTask && renderTaskRef.current === localTask) {
          renderTaskRef.current = null;
        }
      }
    })();

    activeRenderPromiseRef.current = currentPromise;

    return () => {
      controller.abort();
      if (localTask) {
        try {
          localTask.cancel();
        } catch {
          // ignore cancel
        }
      }
    };
  }, [pdfDoc, currentPage, zoom, loadingDoc]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingTextId) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        commitAnnotations(annotationsRef.current.filter((a) => a.id !== selectedId));
        setSelectedId(null);
      } else if (e.key === 'Escape') {
        setTool('select');
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, selectedId, editingTextId, commitAnnotations]);

  const getNormalizedPoint = (e: React.PointerEvent): Point => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleOverlayMouseDown = (e: React.MouseEvent) => {
    // Prevent browser focus transfer from stealing focus away from a newly mounted <textarea>
    if (tool === 'text' && e.target === overlayRef.current) {
      e.preventDefault();
    }
  };

  const handleOverlayPointerDown = (e: React.PointerEvent) => {
    if (e.target !== overlayRef.current) return;
    if (editingTextId) {
      finishTextEdit(editingTextId);
    }

    const pt = getNormalizedPoint(e);
    const pageIndex = currentPage - 1;

    if (tool === 'select') {
      setSelectedId(null);
      return;
    }

    if (tool === 'text') {
      e.preventDefault();
      const id = uid();
      const newText: TextAnnotation = {
        id,
        pageIndex,
        type: 'text',
        x: Math.min(0.85, pt.x),
        y: Math.min(0.95, pt.y),
        text: 'Type text here',
        color,
        opacity,
        fontSize,
        fontFamily,
        bold: isBold,
        italic: isItalic,
      };
      commitAnnotations([...annotationsRef.current, newText]);
      enterTextEdit(newText, true);
      setTool('select');
      return;
    }

    overlayRef.current?.setPointerCapture(e.pointerId);

    if (tool === 'draw') {
      const draw: DrawAnnotation = {
        id: uid(),
        pageIndex,
        type: 'draw',
        points: [pt],
        color,
        opacity,
        strokeWidth,
      };
      setDraftAnn(draw);
    } else if (tool === 'highlight') {
      const hl: HighlightAnnotation = {
        id: uid(),
        pageIndex,
        type: 'highlight',
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color,
        opacity,
      };
      setDraftAnn(hl);
    } else if (tool === 'whiteout') {
      const wo: WhiteoutAnnotation = {
        id: uid(),
        pageIndex,
        type: 'whiteout',
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color: '#FFFFFF',
        opacity: 1,
      };
      setDraftAnn(wo);
    } else if (
      tool === 'rect' ||
      tool === 'ellipse' ||
      tool === 'line' ||
      tool === 'arrow'
    ) {
      const sh: ShapeAnnotation = {
        id: uid(),
        pageIndex,
        type: tool,
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color,
        opacity,
        strokeWidth,
      };
      setDraftAnn(sh);
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent) => {
    const pt = getNormalizedPoint(e);

    if (dragRef.current) {
      const d = dragRef.current;
      const dx = pt.x - d.startX;
      const dy = pt.y - d.startY;
      if (!d.hasMoved) {
        if (Math.hypot(dx, dy) < 0.004) return;
        d.hasMoved = true;
        pushSnapshot(d.snapshot);
        try {
          overlayRef.current?.setPointerCapture(d.pointerId);
        } catch {
          // ignore if pointer capture unavailable
        }
      }
      updateAnnotationsLive((prev) =>
        prev.map((a) => {
          if (a.id !== d.id) return a;
          if (d.kind === 'move' && 'x' in a && 'y' in a) {
            const maxX = 'width' in a ? Math.max(0, 1 - Math.abs(a.width)) : 0.96;
            const maxY = 'height' in a ? Math.max(0, 1 - Math.abs(a.height)) : 0.96;
            const nextX =
              a.type === 'line' || a.type === 'arrow'
                ? Math.max(0, Math.min(0.98, d.origX + dx))
                : Math.max(0, Math.min(maxX, d.origX + dx));
            const nextY =
              a.type === 'line' || a.type === 'arrow'
                ? Math.max(0, Math.min(0.98, d.origY + dy))
                : Math.max(0, Math.min(maxY, d.origY + dy));
            return { ...a, x: nextX, y: nextY };
          }
          if (d.kind === 'move-draw' && a.type === 'draw') {
            const xs = d.origPoints.map((p) => p.x);
            const ys = d.origPoints.map((p) => p.y);
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            const clampedDx = Math.max(-minX, Math.min(1 - maxX, dx));
            const clampedDy = Math.max(-minY, Math.min(1 - maxY, dy));
            return {
              ...a,
              points: d.origPoints.map((p) => ({
                x: p.x + clampedDx,
                y: p.y + clampedDy,
              })),
            };
          }
          if (d.kind === 'resize' && 'width' in a && 'height' in a) {
            const maxW = Math.max(0.03, 1 - d.origX);
            const maxH = Math.max(0.02, 1 - d.origY);
            let nextW = Math.max(0.03, Math.min(maxW, d.origW + dx));
            let nextH: number;
            if (d.aspect) {
              const pageRatio = pagePixelSize.width / Math.max(1, pagePixelSize.height);
              nextH = (nextW * pageRatio) / d.aspect;
              if (nextH > maxH) {
                nextH = maxH;
                nextW = Math.max(0.03, (nextH * d.aspect) / Math.max(0.01, pageRatio));
              }
            } else {
              nextH = Math.max(0.02, Math.min(maxH, d.origH + dy));
            }
            return { ...a, width: nextW, height: nextH };
          }
          return a;
        })
      );
      return;
    }

    if (!draftAnn) return;

    if (draftAnn.type === 'draw') {
      setDraftAnn({ ...draftAnn, points: [...draftAnn.points, pt] });
    } else if (
      draftAnn.type === 'highlight' ||
      draftAnn.type === 'whiteout' ||
      draftAnn.type === 'rect' ||
      draftAnn.type === 'ellipse' ||
      draftAnn.type === 'line' ||
      draftAnn.type === 'arrow'
    ) {
      setDraftAnn({
        ...draftAnn,
        width: pt.x - draftAnn.x,
        height: pt.y - draftAnn.y,
      });
    }
  };

  const handleOverlayPointerUp = () => {
    if (dragRef.current) {
      const d = dragRef.current;
      dragRef.current = null;
      // Clicking an already-selected text box without dragging enters edit mode
      if (d.kind === 'move' && !d.hasMoved && d.wasSelected) {
        const ann = annotationsRef.current.find((a) => a.id === d.id);
        if (ann && ann.type === 'text') {
          enterTextEdit(ann);
        }
      }
      return;
    }
    if (!draftAnn) return;

    let normalized: EditorAnnotation | null = draftAnn;
    if (draftAnn.type === 'draw') {
      if (draftAnn.points.length < 2) normalized = null;
    } else if (
      draftAnn.type === 'highlight' ||
      draftAnn.type === 'whiteout' ||
      draftAnn.type === 'rect' ||
      draftAnn.type === 'ellipse'
    ) {
      const x = draftAnn.width < 0 ? draftAnn.x + draftAnn.width : draftAnn.x;
      const y = draftAnn.height < 0 ? draftAnn.y + draftAnn.height : draftAnn.y;
      const w = Math.abs(draftAnn.width);
      const h = Math.abs(draftAnn.height);
      if (w < 0.01 && h < 0.01) normalized = null;
      else normalized = { ...draftAnn, x, y, width: w, height: h };
    } else if (draftAnn.type === 'line' || draftAnn.type === 'arrow') {
      if (Math.hypot(draftAnn.width, draftAnn.height) < 0.015) normalized = null;
    }

    if (normalized) {
      commitAnnotations([...annotationsRef.current, normalized]);
      setSelectedId(normalized.id);
    }
    setDraftAnn(null);
  };

  const startMove = (e: React.PointerEvent, ann: EditorAnnotation) => {
    if (tool !== 'select' || editingTextId === ann.id) return;
    if (!('x' in ann)) return;
    e.stopPropagation();
    const wasSelected = selectedId === ann.id;
    setSelectedId(ann.id);
    const pt = getNormalizedPoint(e);
    dragRef.current = {
      kind: 'move',
      id: ann.id,
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
      origX: ann.x,
      origY: ann.y,
      wasSelected,
      hasMoved: false,
      snapshot: annotationsRef.current,
    };
  };

  const startMoveDraw = (e: React.PointerEvent, ann: DrawAnnotation) => {
    if (tool !== 'select') return;
    e.stopPropagation();
    setSelectedId(ann.id);
    const pt = getNormalizedPoint(e);
    dragRef.current = {
      kind: 'move-draw',
      id: ann.id,
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
      origPoints: ann.points.map((p) => ({ ...p })),
      hasMoved: false,
      snapshot: annotationsRef.current,
    };
  };

  const startResize = (
    e: React.PointerEvent,
    ann: EditorAnnotation,
    aspect?: number
  ) => {
    if (!('width' in ann)) return;
    e.stopPropagation();
    const pt = getNormalizedPoint(e);
    dragRef.current = {
      kind: 'resize',
      id: ann.id,
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
      aspect,
      hasMoved: false,
      snapshot: annotationsRef.current,
    };
  };

  const insertImageOrSignature = (
    dataUrl: string,
    aspectRatio: number,
    kind: 'image' | 'signature'
  ) => {
    const id = uid();
    const widthNorm = kind === 'signature' ? 0.28 : 0.34;
    const heightNorm =
      (widthNorm * (pagePixelSize.width / Math.max(1, pagePixelSize.height))) /
      Math.max(0.2, aspectRatio);
    const ann: ImageAnnotation = {
      id,
      pageIndex: currentPage - 1,
      type: kind,
      x: 0.32,
      y: kind === 'signature' ? 0.65 : 0.25,
      width: widthNorm,
      height: Math.min(0.6, heightNorm),
      dataUrl,
      aspectRatio,
      color: '#000000',
      opacity: 1,
    };
    commitAnnotations([...annotationsRef.current, ann]);
    setSelectedId(id);
    setShowImagePrompt(false);
    setTool('select');
  };

  const handleImageFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setExportError(null);

    const check = await validateFileHeader(f, [
      'image/png',
      'image/jpeg',
      '.png',
      '.jpg',
      '.jpeg',
    ]);
    if (!check.valid) {
      setExportError(check.error || 'Please choose a valid PNG or JPG image.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setExportError('Could not read the selected image file.');
    };
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onerror = () => {
        setExportError('The selected image could not be decoded. Try a different PNG or JPG file.');
      };
      img.onload = () => {
        insertImageOrSignature(
          dataUrl,
          img.naturalWidth / Math.max(1, img.naturalHeight),
          'image'
        );
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(f);
  };

  const handleExportPdf = async () => {
    if (!sourceBytes || !file) return;
    setExporting(true);
    setExportError(null);
    setExportToast(null);
    try {
      const res = await exportAnnotatedPdf(sourceBytes, file.name, annotations);
      downloadBlob(res.blob, res.filename);
      setExportToast(`Saved "${res.filename}" (${annotations.length} edit${annotations.length === 1 ? '' : 's'})`);
      window.setTimeout(() => setExportToast(null), 5000);
    } catch (err) {
      setExportError(friendlyPdfError(err));
    } finally {
      setExporting(false);
    }
  };

  const selectedAnn = annotations.find((a) => a.id === selectedId) || null;
  const isHighlightContext = tool === 'highlight' || selectedAnn?.type === 'highlight';
  const showColorSwatches =
    tool === 'highlight' ||
    tool === 'text' ||
    STROKE_TOOLS.has(tool) ||
    (selectedAnn !== null &&
      selectedAnn.type !== 'whiteout' &&
      selectedAnn.type !== 'image' &&
      selectedAnn.type !== 'signature');
  const isStrokeSelected =
    selectedAnn !== null && STROKE_TOOLS.has(selectedAnn.type);
  const showStrokeSlider = STROKE_TOOLS.has(tool) || isStrokeSelected;
  const activeStrokeWidth =
    selectedAnn && 'strokeWidth' in selectedAnn ? selectedAnn.strokeWidth : strokeWidth;
  const pageAnnotations = [
    ...annotations.filter((a) => a.pageIndex === currentPage - 1),
    ...(draftAnn && draftAnn.pageIndex === currentPage - 1 ? [draftAnn] : []),
  ];

  // Empty state if no file loaded
  if (!file) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] px-4 py-12 sm:py-16">
        <div className="mx-auto max-w-3xl">
          <button
            type="button"
            onClick={onExit}
            className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Doxoryx
          </button>

          <div className="text-center mb-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200 px-3 py-1 text-xs font-bold uppercase tracking-wider text-violet-700 mb-3">
              Studio PDF Editor
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900">
              Open a PDF to start editing
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600">
              Add text, highlight passages, draw freehand ink or shapes, insert images,
              and sign documents right in your browser.
            </p>
          </div>

          <FileDropzone
            acceptedTypes={['application/pdf', '.pdf']}
            acceptLabel="PDF file"
            onFilesSelected={(files) => setFile(files[0])}
            title="Drop your PDF into the Studio Editor"
            buttonLabel="Choose PDF"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] bg-[#EEF2F6] overflow-hidden">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
        onChange={handleImageFilePicked}
        className="hidden"
      />

      {/* TOP STUDIO TOOLBAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-4 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onExit}
            title="Exit Editor"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title="Toggle page thumbnails"
            className={`rounded-lg p-2 transition shrink-0 ${
              sidebarOpen
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 max-w-[140px] sm:max-w-[240px]">
              {file.name}
            </p>
            <p className="text-[11px] text-slate-500 font-mono">
              {annotations.length} edit{annotations.length === 1 ? '' : 's'} · {numPages} page
              {numPages === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {/* Center Undo/Redo + Zoom + Page Nav */}
        <div className="flex items-center gap-1 sm:gap-2">
          <div className="flex items-center border-r border-slate-200 pr-2 mr-1">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={undo}
              title="Undo (Ctrl+Z)"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={redo}
              title="Redo (Ctrl+Shift+Z)"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-1 border-r border-slate-200 pr-2 mr-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, Math.round((z - 0.15) * 100) / 100))}
              title="Zoom out"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="w-12 text-center text-xs font-semibold font-mono text-slate-700">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.15) * 100) / 100))}
              title="Zoom in"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold font-mono text-slate-700 px-1">
              {currentPage}/{numPages || 1}
            </span>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting || !sourceBytes}
          onClick={handleExportPdf}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-60"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">Download PDF</span>
          <span className="sm:hidden">Save</span>
        </button>
      </div>

      {/* TOOL SELECTION BAR */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 py-1.5 shrink-0 thin-scrollbar">
        {[
          { id: 'select' as const, label: 'Select', icon: MousePointer2 },
          { id: 'text' as const, label: 'Add Text', icon: Type },
          { id: 'highlight' as const, label: 'Highlight', icon: Highlighter },
          { id: 'draw' as const, label: 'Draw', icon: PenTool },
          { id: 'rect' as const, label: 'Rectangle', icon: Square },
          { id: 'ellipse' as const, label: 'Circle', icon: Circle },
          { id: 'line' as const, label: 'Line', icon: Minus },
          { id: 'arrow' as const, label: 'Arrow', icon: ArrowUpRight },
          { id: 'whiteout' as const, label: 'Whiteout', icon: Eraser },
          { id: 'image' as const, label: 'Image', icon: ImagePlus },
          { id: 'signature' as const, label: 'Sign', icon: FileSignature },
        ].map((item) => {
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTool(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white hover:text-blue-700'
              }`}
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}

        {/* Contextual Properties */}
        <div className="ml-auto flex shrink-0 items-center gap-3 pl-4 border-l border-slate-200">
          {showColorSwatches && (
            <div className="flex items-center gap-1">
              {(isHighlightContext ? HIGHLIGHT_SWATCHES : COLOR_SWATCHES).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    setColor(hex);
                    if (
                      selectedAnn &&
                      selectedAnn.type !== 'whiteout' &&
                      selectedAnn.type !== 'image' &&
                      selectedAnn.type !== 'signature'
                    ) {
                      commitAnnotations(
                        annotationsRef.current.map((a) =>
                          a.id === selectedAnn.id ? { ...a, color: hex } : a
                        )
                      );
                    }
                  }}
                  aria-label={`Color ${hex}`}
                  className={`h-5 w-5 rounded-full border-2 transition ${
                    (selectedAnn?.color || color) === hex
                      ? 'border-blue-600 scale-110'
                      : 'border-white shadow-sm'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}

          {(tool === 'text' || selectedAnn?.type === 'text') && (
            <div className="flex items-center gap-1.5">
              <select
                value={
                  selectedAnn?.type === 'text' ? selectedAnn.fontFamily : fontFamily
                }
                onChange={(e) => {
                  const fam = e.target.value as 'Helvetica' | 'Times' | 'Courier';
                  setFontFamily(fam);
                  if (selectedAnn?.type === 'text') {
                    commitAnnotations(
                      annotationsRef.current.map((a) =>
                        a.id === selectedAnn.id ? { ...a, fontFamily: fam } : a
                      )
                    );
                  }
                }}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
              >
                <option value="Helvetica">Sans</option>
                <option value="Times">Serif</option>
                <option value="Courier">Mono</option>
              </select>
              <input
                type="number"
                min={8}
                max={64}
                value={selectedAnn?.type === 'text' ? selectedAnn.fontSize : fontSize}
                onChange={(e) => {
                  const val = Math.max(8, Math.min(64, Number(e.target.value) || 16));
                  setFontSize(val);
                  if (selectedAnn?.type === 'text') {
                    commitAnnotations(
                      annotationsRef.current.map((a) =>
                        a.id === selectedAnn.id ? { ...a, fontSize: val } : a
                      )
                    );
                  }
                }}
                className="w-12 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-mono text-slate-700"
                title="Font size"
              />
              <button
                type="button"
                onClick={() => {
                  const next = selectedAnn?.type === 'text' ? !selectedAnn.bold : !isBold;
                  setIsBold(next);
                  if (selectedAnn?.type === 'text') {
                    commitAnnotations(
                      annotationsRef.current.map((a) =>
                        a.id === selectedAnn.id ? { ...a, bold: next } : a
                      )
                    );
                  }
                }}
                className={`rounded-md px-2 py-1 text-xs font-bold border ${
                  (selectedAnn?.type === 'text' ? selectedAnn.bold : isBold)
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                B
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = selectedAnn?.type === 'text' ? !selectedAnn.italic : !isItalic;
                  setIsItalic(next);
                  if (selectedAnn?.type === 'text') {
                    commitAnnotations(
                      annotationsRef.current.map((a) =>
                        a.id === selectedAnn.id ? { ...a, italic: next } : a
                      )
                    );
                  }
                }}
                className={`rounded-md px-2 py-1 text-xs italic border ${
                  (selectedAnn?.type === 'text' ? selectedAnn.italic : isItalic)
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                I
              </button>
            </div>
          )}

          {showStrokeSlider && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Stroke</span>
              <input
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={activeStrokeWidth}
                onPointerDown={() => {
                  strokeSnapshotPushedRef.current = false;
                }}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setStrokeWidth(val);
                  if (selectedAnn && 'strokeWidth' in selectedAnn) {
                    if (!strokeSnapshotPushedRef.current) {
                      pushSnapshot(annotationsRef.current);
                      strokeSnapshotPushedRef.current = true;
                    }
                    updateAnnotationsLive((prev) =>
                      prev.map((a) =>
                        a.id === selectedAnn.id && 'strokeWidth' in a
                          ? { ...a, strokeWidth: val }
                          : a
                      )
                    );
                  }
                }}
                onPointerUp={() => {
                  strokeSnapshotPushedRef.current = false;
                }}
                className="w-20"
              />
            </div>
          )}

          {selectedAnn && (
            <button
              type="button"
              onClick={() => {
                commitAnnotations(annotationsRef.current.filter((a) => a.id !== selectedAnn.id));
                setSelectedId(null);
                if (editingTextId === selectedAnn.id) setEditingTextId(null);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Feedback Notifications */}
      {showImagePrompt && !loadingDoc && !loadError && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-violet-50 border-b border-violet-200 text-violet-900 text-xs font-semibold px-4 py-2 shrink-0">
          <span>Select a PNG or JPG image to place onto page {currentPage}.</span>
          <button
            type="button"
            onClick={() => {
              setShowImagePrompt(false);
              imageInputRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Choose Image
          </button>
          <button
            type="button"
            onClick={() => setShowImagePrompt(false)}
            className="text-violet-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {exportToast && (
        <div className="bg-emerald-600 text-white text-xs font-semibold px-4 py-2 text-center shrink-0">
          {exportToast}
        </div>
      )}
      {exportError && (
        <div className="flex items-center justify-center gap-2 bg-red-600 text-white text-xs font-semibold px-4 py-2 shrink-0">
          <AlertCircle className="h-3.5 w-3.5" />
          {exportError}
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Thumbnails Sidebar */}
        {sidebarOpen && (
          <aside className="absolute md:static inset-y-0 left-0 w-44 sm:w-48 shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-3 space-y-3 thin-scrollbar z-20 md:z-10 shadow-xl md:shadow-none">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Pages ({numPages})
            </div>
            {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => {
              const active = p === currentPage;
              const pageEdits = annotations.filter((a) => a.pageIndex === p - 1).length;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  className={`group w-full rounded-xl border-2 p-1.5 transition text-center ${
                    active
                      ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-slate-100 flex items-center justify-center">
                    {thumbnails[p] ? (
                      <img
                        src={thumbnails[p]}
                        alt={`Page ${p}`}
                        className="h-full w-full object-contain bg-white"
                      />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                    )}
                    {pageEdits > 0 && (
                      <span className="absolute top-1 right-1 rounded-full bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                        {pageEdits}
                      </span>
                    )}
                  </div>
                  <div
                    className={`mt-1 text-[11px] font-semibold font-mono ${
                      active ? 'text-blue-700' : 'text-slate-500'
                    }`}
                  >
                    Page {p}
                  </div>
                </button>
              );
            })}
          </aside>
        )}

        {/* Canvas Viewport */}
        <main className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start thin-scrollbar">
          {loadingDoc ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-600">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mb-3" />
              <p className="text-sm font-medium">Rendering PDF locally...</p>
            </div>
          ) : loadError ? (
            <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
              <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900">Unable to open PDF</p>
              <p className="mt-1.5 text-xs text-slate-600">{loadError}</p>
              <button
                type="button"
                onClick={() => setFile(null)}
                className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Choose another file
              </button>
            </div>
          ) : (
            <div
              className="relative bg-white paper-shadow rounded-sm select-none shrink-0"
              style={{
                width: pagePixelSize.width,
                height: pagePixelSize.height,
              }}
            >
              <canvas ref={canvasRef} className="block" />

              {/* Annotation Interaction Layer */}
              <div
                ref={overlayRef}
                onMouseDown={handleOverlayMouseDown}
                onPointerDown={handleOverlayPointerDown}
                onPointerMove={handleOverlayPointerMove}
                onPointerUp={handleOverlayPointerUp}
                onPointerCancel={handleOverlayPointerUp}
                className={`absolute inset-0 touch-canvas ${
                  tool === 'select'
                    ? 'cursor-default'
                    : tool === 'text'
                    ? 'cursor-text'
                    : 'cursor-crosshair'
                }`}
              >
                {/* SVG layer for freehand ink, lines, arrows */}
                <svg
                  className="pointer-events-none absolute inset-0 w-full h-full"
                  viewBox={`0 0 ${pagePixelSize.width} ${pagePixelSize.height}`}
                >
                  {pageAnnotations.map((ann) => {
                    const W = pagePixelSize.width;
                    const H = pagePixelSize.height;
                    const isSelected = ann.id === selectedId;

                    if (ann.type === 'draw') {
                      const d = ann.points
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x * W} ${p.y * H}`)
                        .join(' ');
                      const xs = ann.points.map((p) => p.x * W);
                      const ys = ann.points.map((p) => p.y * H);
                      const pad = 6;
                      return (
                        <g key={ann.id}>
                          <path
                            d={d}
                            fill="none"
                            stroke={ann.color}
                            strokeWidth={ann.strokeWidth * zoom}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeOpacity={ann.opacity}
                          />
                          {isSelected && (
                            <rect
                              x={Math.min(...xs) - pad}
                              y={Math.min(...ys) - pad}
                              width={Math.max(8, Math.max(...xs) - Math.min(...xs) + pad * 2)}
                              height={Math.max(8, Math.max(...ys) - Math.min(...ys) + pad * 2)}
                              fill="none"
                              stroke="#2563EB"
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                            />
                          )}
                          {tool === 'select' && (
                            <path
                              d={d}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={Math.max(14, ann.strokeWidth * zoom + 10)}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              style={{ pointerEvents: 'stroke', cursor: 'move' }}
                              onPointerDown={(e) => startMoveDraw(e, ann)}
                            />
                          )}
                        </g>
                      );
                    }
                    if (ann.type === 'line' || ann.type === 'arrow') {
                      const x1 = ann.x * W;
                      const y1 = ann.y * H;
                      const x2 = (ann.x + ann.width) * W;
                      const y2 = (ann.y + ann.height) * H;
                      const angle = Math.atan2(y2 - y1, x2 - x1);
                      const headLen = Math.max(10, ann.strokeWidth * 4.5) * zoom;
                      const pad = 6;
                      return (
                        <g key={ann.id} strokeOpacity={ann.opacity}>
                          <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={ann.color}
                            strokeWidth={ann.strokeWidth * zoom}
                            strokeLinecap="round"
                          />
                          {ann.type === 'arrow' && (
                            <>
                              <line
                                x1={x2}
                                y1={y2}
                                x2={x2 - headLen * Math.cos(angle - Math.PI / 6)}
                                y2={y2 - headLen * Math.sin(angle - Math.PI / 6)}
                                stroke={ann.color}
                                strokeWidth={ann.strokeWidth * zoom}
                                strokeLinecap="round"
                              />
                              <line
                                x1={x2}
                                y1={y2}
                                x2={x2 - headLen * Math.cos(angle + Math.PI / 6)}
                                y2={y2 - headLen * Math.sin(angle + Math.PI / 6)}
                                stroke={ann.color}
                                strokeWidth={ann.strokeWidth * zoom}
                                strokeLinecap="round"
                              />
                            </>
                          )}
                          {isSelected && (
                            <rect
                              x={Math.min(x1, x2) - pad}
                              y={Math.min(y1, y2) - pad}
                              width={Math.max(10, Math.abs(x2 - x1) + pad * 2)}
                              height={Math.max(10, Math.abs(y2 - y1) + pad * 2)}
                              fill="none"
                              stroke="#2563EB"
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                              strokeOpacity={1}
                            />
                          )}
                          {tool === 'select' && (
                            <line
                              x1={x1}
                              y1={y1}
                              x2={x2}
                              y2={y2}
                              stroke="transparent"
                              strokeWidth={Math.max(16, ann.strokeWidth * zoom + 10)}
                              strokeLinecap="round"
                              style={{ pointerEvents: 'stroke', cursor: 'move' }}
                              onPointerDown={(e) => startMove(e, ann)}
                            />
                          )}
                        </g>
                      );
                    }
                    return null;
                  })}
                </svg>

                {/* HTML interactive layer for Text, Highlights, Whiteout, Rect, Ellipse, Image, Signature */}
                {pageAnnotations.map((ann) => {
                  const isSelected = ann.id === selectedId;

                  if (ann.type === 'text') {
                    const isEditing = editingTextId === ann.id;
                    return (
                      <div
                        key={ann.id}
                        onPointerDown={(e) => startMove(e, ann)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          enterTextEdit(ann);
                        }}
                        style={{
                          position: 'absolute',
                          left: `${ann.x * 100}%`,
                          top: `${ann.y * 100}%`,
                          color: ann.color,
                          opacity: ann.opacity,
                          fontSize: `${ann.fontSize * zoom}px`,
                          lineHeight: 1.25,
                          fontFamily:
                            ann.fontFamily === 'Times'
                              ? 'Georgia, serif'
                              : ann.fontFamily === 'Courier'
                              ? '"JetBrains Mono", monospace'
                              : 'Inter, sans-serif',
                          fontWeight: ann.bold ? 700 : 400,
                          fontStyle: ann.italic ? 'italic' : 'normal',
                        }}
                        className={`rounded px-1 -ml-1 whitespace-pre-wrap ${
                          tool !== 'select'
                            ? 'pointer-events-none'
                            : isEditing
                            ? 'cursor-text select-text'
                            : 'cursor-move'
                        } ${
                          isSelected
                            ? 'ring-2 ring-blue-500 bg-blue-500/5'
                            : 'hover:ring-1 hover:ring-blue-300'
                        }`}
                      >
                        {isEditing ? (
                          <textarea
                            ref={textAreaRef}
                            autoFocus
                            value={ann.text}
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                finishTextEdit(ann.id);
                              }
                            }}
                            onChange={(e) =>
                              updateAnnotationsLive((prev) =>
                                prev.map((a) =>
                                  a.id === ann.id ? { ...a, text: e.target.value } : a
                                )
                              )
                            }
                            onBlur={() => finishTextEdit(ann.id)}
                            rows={Math.max(1, ann.text.split('\n').length)}
                            style={{
                              fontSize: 'inherit',
                              lineHeight: 'inherit',
                              fontFamily: 'inherit',
                              fontWeight: 'inherit',
                              fontStyle: 'inherit',
                              color: 'inherit',
                            }}
                            className="bg-white/95 outline-none border border-blue-400 rounded px-1 min-w-[140px] resize select-text cursor-text"
                          />
                        ) : (
                          ann.text
                        )}
                      </div>
                    );
                  }

                  if (ann.type === 'highlight' || ann.type === 'whiteout') {
                    const left = ann.width < 0 ? ann.x + ann.width : ann.x;
                    const top = ann.height < 0 ? ann.y + ann.height : ann.y;
                    return (
                      <div
                        key={ann.id}
                        onPointerDown={(e) => startMove(e, ann)}
                        style={{
                          position: 'absolute',
                          left: `${left * 100}%`,
                          top: `${top * 100}%`,
                          width: `${Math.abs(ann.width) * 100}%`,
                          height: `${Math.abs(ann.height) * 100}%`,
                          backgroundColor: ann.type === 'whiteout' ? '#FFFFFF' : ann.color,
                          opacity: ann.type === 'whiteout' ? 1 : ann.opacity,
                        }}
                        className={`${tool !== 'select' ? 'pointer-events-none ' : ''}${
                          isSelected
                            ? 'ring-2 ring-blue-500'
                            : ann.type === 'whiteout'
                            ? 'ring-1 ring-slate-200'
                            : ''
                        }`}
                      >
                        {isSelected && (
                          <div
                            onPointerDown={(e) => startResize(e, ann)}
                            className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 rounded-full bg-blue-600 border-2 border-white cursor-nwse-resize"
                          />
                        )}
                      </div>
                    );
                  }

                  if (ann.type === 'rect' || ann.type === 'ellipse') {
                    const left = ann.width < 0 ? ann.x + ann.width : ann.x;
                    const top = ann.height < 0 ? ann.y + ann.height : ann.y;
                    return (
                      <div
                        key={ann.id}
                        onPointerDown={(e) => startMove(e, ann)}
                        style={{
                          position: 'absolute',
                          left: `${left * 100}%`,
                          top: `${top * 100}%`,
                          width: `${Math.abs(ann.width) * 100}%`,
                          height: `${Math.abs(ann.height) * 100}%`,
                          border: `${ann.strokeWidth * zoom}px solid ${ann.color}`,
                          borderRadius: ann.type === 'ellipse' ? '9999px' : '2px',
                          opacity: ann.opacity,
                        }}
                        className={`${tool !== 'select' ? 'pointer-events-none ' : ''}${
                          isSelected ? 'ring-2 ring-blue-500 ring-offset-2' : ''
                        }`}
                      >
                        {isSelected && (
                          <div
                            onPointerDown={(e) => startResize(e, ann)}
                            className="absolute -right-2 -bottom-2 h-3.5 w-3.5 rounded-full bg-blue-600 border-2 border-white cursor-nwse-resize"
                          />
                        )}
                      </div>
                    );
                  }

                  if (ann.type === 'image' || ann.type === 'signature') {
                    return (
                      <div
                        key={ann.id}
                        onPointerDown={(e) => startMove(e, ann)}
                        style={{
                          position: 'absolute',
                          left: `${ann.x * 100}%`,
                          top: `${ann.y * 100}%`,
                          width: `${ann.width * 100}%`,
                          height: `${ann.height * 100}%`,
                        }}
                        className={`cursor-move ${
                          tool !== 'select' ? 'pointer-events-none ' : ''
                        }${
                          isSelected
                            ? 'ring-2 ring-blue-500 ring-offset-1'
                            : 'hover:ring-1 hover:ring-blue-300'
                        }`}
                      >
                        <img
                          src={ann.dataUrl}
                          alt={ann.type}
                          draggable={false}
                          className="h-full w-full object-contain pointer-events-none"
                        />
                        {isSelected && (
                          <div
                            onPointerDown={(e) => startResize(e, ann, ann.aspectRatio)}
                            className="absolute -right-2 -bottom-2 h-4 w-4 rounded-full bg-blue-600 border-2 border-white shadow cursor-nwse-resize"
                          />
                        )}
                      </div>
                    );
                  }

                  return null;
                })}
              </div>
            </div>
          )}
        </main>
      </div>

      <SignatureModal
        open={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        onInsert={(dataUrl, aspect) => insertImageOrSignature(dataUrl, aspect, 'signature')}
      />
    </div>
  );
};
