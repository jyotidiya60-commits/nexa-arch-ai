import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Eraser, PenTool, Trash2, Undo2, X } from 'lucide-react';
import type { AttachmentImage } from '../types/chat';

interface SketchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAttach: (image: AttachmentImage) => void;
}

const BRUSH_COLORS = [
  { label: 'Ink Black', value: '#0f172a', swatchClass: 'bg-slate-900' },
  { label: 'Blueprint Blue', value: '#0284c7', swatchClass: 'bg-sky-600' },
  { label: 'Slate Gray', value: '#64748b', swatchClass: 'bg-slate-500' },
  { label: 'Forest Green', value: '#059669', swatchClass: 'bg-emerald-600' },
  { label: 'Coral Red', value: '#e11d48', swatchClass: 'bg-rose-600' },
  { label: 'Warm Amber', value: '#d97706', swatchClass: 'bg-amber-600' },
];

const BRUSH_SIZES = [
  { label: 'Fine', value: 2.5 },
  { label: 'Medium', value: 5.5 },
  { label: 'Bold', value: 11 },
];

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 600;
const MAX_HISTORY = 20;

export function SketchModal({ isOpen, onClose, onAttach }: SketchModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<string[]>([]);

  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [color, setColor] = useState(BRUSH_COLORS[0].value);
  const [size, setSize] = useState(BRUSH_SIZES[1].value);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  const fillWhiteBackground = useCallback((ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.restore();
  }, []);

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const snapshot = canvas.toDataURL('image/png');
      historyRef.current.push(snapshot);
      if (historyRef.current.length > MAX_HISTORY) {
        historyRef.current.shift();
      }
      setCanUndo(historyRef.current.length > 1);
    } catch {
      // Ignore snapshot failures
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    fillWhiteBackground(ctx);
    historyRef.current = [canvas.toDataURL('image/png')];
    setHasStrokes(false);
    setCanUndo(false);
    setTool('pen');
  }, [fillWhiteBackground, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const getCanvasPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const point = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPointRef.current = point;

    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = tool === 'eraser' ? '#ffffff' : color;
    const radius = (tool === 'eraser' ? size * 2.4 : size) / 2;
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    setHasStrokes(true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPointRef.current) return;

    e.preventDefault();
    const point = getCanvasPoint(e);
    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.lineWidth = tool === 'eraser' ? size * 2.4 : size;
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
  };

  const finishStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    pushHistory();
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length <= 1) return;

    historyRef.current.pop();
    const previous = historyRef.current[historyRef.current.length - 1];
    const img = new Image();
    img.onload = () => {
      fillWhiteBackground(ctx);
      ctx.drawImage(img, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      setCanUndo(historyRef.current.length > 1);
      setHasStrokes(historyRef.current.length > 1);
    };
    img.src = previous;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    fillWhiteBackground(ctx);
    historyRef.current = [canvas.toDataURL('image/png')];
    setHasStrokes(false);
    setCanUndo(false);
  };

  const handleAttach = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) return;
    const dataUrl = canvas.toDataURL('image/png');
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    const now = Date.now();
    onAttach({
      id: `sketch-${now}`,
      name: `sketch-${new Date(now).toISOString().slice(11, 19).replace(/:/g, '')}.png`,
      mimeType: 'image/png',
      data: base64,
      previewUrl: dataUrl,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm dark:bg-slate-950/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sketch-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.22)] dark:border-slate-800 dark:bg-[#0f1629] dark:shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-[#132238] dark:text-sky-400">
              <PenTool className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="sketch-modal-title"
                className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Sketch / Draw
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Draw a quick floor plan, diagram, or visual idea to attach to your message
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            aria-label="Close sketch pad"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-2.5 dark:border-slate-800 dark:bg-[#0b1120]">
          <div className="flex flex-wrap items-center gap-3">
            {/* Pen / Eraser */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#131b30]">
              <button
                type="button"
                onClick={() => setTool('pen')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  tool === 'pen'
                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Pen</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('eraser')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  tool === 'eraser'
                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Eraser</span>
              </button>
            </div>

            {/* Colors */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Brush color">
              {BRUSH_COLORS.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  onClick={() => {
                    setColor(swatch.value);
                    setTool('pen');
                  }}
                  title={swatch.label}
                  aria-label={swatch.label}
                  aria-pressed={tool === 'pen' && color === swatch.value}
                  className={`h-6 w-6 rounded-full border transition-transform cursor-pointer ${swatch.swatchClass} ${
                    tool === 'pen' && color === swatch.value
                      ? 'scale-110 border-sky-500 ring-2 ring-sky-500/35'
                      : 'border-slate-300 hover:scale-105 dark:border-slate-600'
                  }`}
                />
              ))}
            </div>

            {/* Brush Size */}
            <div className="flex items-center gap-1" role="group" aria-label="Brush size">
              {BRUSH_SIZES.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setSize(preset.value)}
                  aria-pressed={size === preset.value}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    size === preset.value
                      ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-[#131b30] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              title="Undo last stroke"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={!hasStrokes}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#131b30] dark:text-rose-400 dark:hover:bg-rose-500/15 cursor-pointer"
              title="Clear canvas"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        {/* Drawing Surface */}
        <div className="bg-slate-100 p-3 sm:p-4 dark:bg-[#070b14]">
          <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-inner dark:border-slate-700">
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              onPointerLeave={finishStroke}
              className="block h-auto w-full touch-none cursor-crosshair bg-white"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131b30] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAttach}
            disabled={!hasStrokes}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(56,189,248,0.22)] transition-all hover:from-sky-400 hover:to-purple-500 disabled:opacity-40 disabled:shadow-none cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Attach Sketch</span>
          </button>
        </div>
      </div>
    </div>
  );
}
