import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Eraser, PenTool, Type, Upload } from 'lucide-react';
import { validateFileHeader } from '../../lib/pdf/pdfEngine';
import { Modal } from '../common/Modal';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (dataUrl: string, aspectRatio: number) => void;
}

const PEN_COLORS = ['#0F172A', '#1D4ED8', '#7C3AED', '#DC2626'];
const TYPE_STYLES = [
  { label: 'Classic Script', font: 'italic 58px Georgia, "Times New Roman", serif' },
  { label: 'Signature Cursive', font: '58px "Brush Script MT", "Segoe Script", cursive' },
  { label: 'Modern Editorial', font: '600 italic 48px "Plus Jakarta Sans", Inter, sans-serif' },
];

export const SignatureModal: React.FC<SignatureModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [color, setColor] = useState('#0F172A');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [hasInk, setHasInk] = useState(false);

  const [typedText, setTypedText] = useState('');
  const [styleIdx, setStyleIdx] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (open) setUploadError(null);
    if (open && tab === 'draw') {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        ctx?.clearRect(0, 0, c.width, c.height);
      }
      setHasInk(false);
    }
  }, [open, tab]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = getPos(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const c = canvasRef.current!;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const pt = getPos(e);
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeWidth * 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPtRef.current = pt;
    if (!hasInk) setHasInk(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const clearPad = () => {
    const c = canvasRef.current;
    if (!c) return;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setHasInk(false);
  };

  const trimTransparentCanvas = (source: HTMLCanvasElement): { dataUrl: string; aspect: number } => {
    const ctx = source.getContext('2d');
    if (!ctx) return { dataUrl: source.toDataURL('image/png'), aspect: 2.8 };
    const { width, height } = source;
    const data = ctx.getImageData(0, 0, width, height).data;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let found = false;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 10) {
          found = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!found) return { dataUrl: source.toDataURL('image/png'), aspect: 2.8 };

    const pad = 12;
    const cw = Math.max(10, maxX - minX + pad * 2);
    const ch = Math.max(10, maxY - minY + pad * 2);
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    out.getContext('2d')?.drawImage(source, minX - pad, minY - pad, cw, ch, 0, 0, cw, ch);
    return { dataUrl: out.toDataURL('image/png'), aspect: cw / ch };
  };

  const handleInsertDrawn = () => {
    if (!canvasRef.current || !hasInk) return;
    const { dataUrl, aspect } = trimTransparentCanvas(canvasRef.current);
    onInsert(dataUrl, aspect);
    onClose();
  };

  const handleInsertTyped = () => {
    if (!typedText.trim()) return;
    const c = document.createElement('canvas');
    c.width = 760;
    c.height = 180;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.font = TYPE_STYLES[styleIdx].font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(typedText.trim(), c.width / 2, c.height / 2);
    const { dataUrl, aspect } = trimTransparentCanvas(c);
    onInsert(dataUrl, aspect);
    onClose();
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    const check = await validateFileHeader(file, [
      'image/png',
      'image/jpeg',
      '.png',
      '.jpg',
      '.jpeg',
    ]);
    if (!check.valid) {
      setUploadError(check.error || 'Please choose a valid PNG or JPG image.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setUploadError('Could not read the selected image file.');
    };
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onerror = () => {
        setUploadError('The selected image could not be decoded. Try a different PNG or JPG file.');
      };
      img.onload = () => {
        onInsert(dataUrl, img.naturalWidth / Math.max(1, img.naturalHeight));
        onClose();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  return (
    <Modal open={open} title="Create Signature" onClose={onClose} maxWidth="max-w-xl">
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
          {[
            { id: 'draw' as const, label: 'Draw', icon: PenTool },
            { id: 'type' as const, label: 'Type', icon: Type },
            { id: 'upload' as const, label: 'Upload', icon: Upload },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Ink color swatches for draw/type */}
        {tab !== 'upload' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Ink:</span>
              {PEN_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Signature color ${hex}`}
                  className={`h-6 w-6 rounded-full border-2 transition ${
                    color === hex ? 'border-blue-500 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            {tab === 'draw' && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Width:</span>
                <input
                  type="range"
                  min={1.5}
                  max={6}
                  step={0.5}
                  value={strokeWidth}
                  onChange={(e) => setStrokeWidth(Number(e.target.value))}
                  className="w-24"
                />
              </div>
            )}
          </div>
        )}

        {tab === 'draw' && (
          <>
            <div className="relative rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 overflow-hidden">
              <canvas
                ref={canvasRef}
                width={700}
                height={240}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-44 sm:h-52 cursor-crosshair touch-canvas"
              />
              {!hasInk && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                  Draw your signature here using mouse or touch
                </div>
              )}
              <div className="pointer-events-none absolute left-6 right-6 bottom-8 border-b border-slate-300/80" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={clearPad}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </button>
              <button
                type="button"
                disabled={!hasInk}
                onClick={handleInsertDrawn}
                className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                Insert Signature
              </button>
            </div>
          </>
        )}

        {tab === 'type' && (
          <>
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Type your full name..."
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-base text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <div className="space-y-2">
              {TYPE_STYLES.map((s, idx) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setStyleIdx(idx)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 transition ${
                    styleIdx === idx
                      ? 'border-blue-500 bg-blue-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="text-2xl truncate"
                    style={{
                      color,
                      fontFamily:
                        idx === 0
                          ? 'Georgia, serif'
                          : idx === 1
                          ? '"Brush Script MT", cursive'
                          : '"Plus Jakarta Sans", sans-serif',
                      fontStyle: idx === 1 ? 'normal' : 'italic',
                      fontWeight: idx === 2 ? 600 : 400,
                    }}
                  >
                    {typedText.trim() || 'Alex Morgan'}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 shrink-0 ml-3">
                    {s.label}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!typedText.trim()}
                onClick={handleInsertTyped}
                className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                Insert Signature
              </button>
            </div>
          </>
        )}

        {tab === 'upload' && (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/20">
              <Upload className="h-8 w-8 text-blue-600 mb-3" />
              <span className="text-sm font-semibold text-slate-800">
                Choose a PNG or JPG signature image
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Transparent PNG works best for placing cleanly over signature lines.
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                onChange={handleUploadImage}
                className="hidden"
              />
            </label>
            {uploadError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
