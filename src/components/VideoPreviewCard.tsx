import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { GeneratedVideo } from '../types/chat';

interface VideoPreviewCardProps {
  video: GeneratedVideo;
}

function formatSeconds(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoPreviewCard({ video }: VideoPreviewCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const refImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const lastUiSyncRef = useRef(0);
  const elapsedRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [exportState, setExportState] = useState<'idle' | 'recording' | 'done'>('idle');
  const [exportNote, setExportNote] = useState<string | null>(null);

  const duration = Math.max(4, video.durationSeconds || 6);
  const scenes = useMemo(
    () =>
      video.scenes && video.scenes.length > 0
        ? video.scenes
        : [
            {
              timeRange: `0:00–0:0${duration}`,
              caption: video.title || 'Visual Concept Preview',
              visualCue: video.enhancedPrompt || video.prompt,
              cameraMove: video.cameraMotion || 'Smooth slow dolly-in',
            },
          ],
    [video, duration]
  );

  const dims = useMemo(() => {
    if (video.aspectRatio === '9:16') return { w: 450, h: 800, aspectClass: 'aspect-[9/16] max-h-[420px] mx-auto' };
    if (video.aspectRatio === '1:1') return { w: 600, h: 600, aspectClass: 'aspect-square max-h-[380px] mx-auto' };
    return { w: 800, h: 450, aspectClass: 'aspect-video w-full' };
  }, [video.aspectRatio]);

  useEffect(() => {
    const url = video.referencePreviewUrl;
    if (!url) {
      refImgRef.current = null;
      return;
    }
    let cancelled = false;
    const img = new Image();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (cancelled) return;
      refImgRef.current = img;
      drawFrame(elapsedRef.current);
    };
    img.onerror = () => {
      if (cancelled) return;
      refImgRef.current = null;
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.referencePreviewUrl]);

  const drawFrame = (timeSec: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    const progress = (timeSec % duration) / duration;
    const [c1, c2, c3] = video.palette || ['#0ea5e9', '#6366f1', '#0f172a'];

    // Background animated atmospheric gradient
    ctx.clearRect(0, 0, width, height);
    const angle = progress * Math.PI * 2;
    const gx0 = width * (0.15 + Math.cos(angle) * 0.2);
    const gy0 = height * (0.15 + Math.sin(angle) * 0.15);
    const gx1 = width * (0.85 - Math.cos(angle) * 0.2);
    const gy1 = height * (0.85 - Math.sin(angle) * 0.15);

    const grad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    grad.addColorStop(0, c3);
    grad.addColorStop(0.48, c2);
    grad.addColorStop(1, c1);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Optional attached reference image with smooth Ken Burns zoom/pan
    const refImg = refImgRef.current;
    if (refImg && refImg.naturalWidth > 0) {
      const scale = 1.06 + Math.sin(progress * Math.PI) * 0.1;
      const panX = (progress - 0.5) * width * 0.06;
      const panY = Math.sin(progress * Math.PI * 2) * height * 0.025;

      const imgRatio = refImg.naturalWidth / refImg.naturalHeight;
      const canvasRatio = width / height;
      let drawW = width * scale;
      let drawH = height * scale;
      if (imgRatio > canvasRatio) {
        drawW = drawH * imgRatio;
      } else {
        drawH = drawW / imgRatio;
      }

      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(
        refImg,
        (width - drawW) / 2 + panX,
        (height - drawH) / 2 + panY,
        drawW,
        drawH
      );
      ctx.restore();
    } else {
      // Soft moving light orbs + architectural perspective wireframe lines
      ctx.save();
      const orbX = width * (0.28 + Math.sin(progress * Math.PI * 2) * 0.24);
      const orbY = height * (0.36 + Math.cos(progress * Math.PI * 2) * 0.12);
      const orbGrad = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, width * 0.45);
      orbGrad.addColorStop(0, 'rgba(255,255,255,0.24)');
      orbGrad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
      orbGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orbGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural horizon perspective grid moving forward
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      const horizonY = height * 0.56;
      const vanishX = width * (0.5 + (progress - 0.5) * 0.14);

      for (let i = -8; i <= 8; i += 1) {
        ctx.beginPath();
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(vanishX + i * (width * 0.18), height + 10);
        ctx.stroke();
      }
      for (let r = 0; r < 6; r += 1) {
        const depth = ((r / 6 + progress * 0.9) % 1);
        const y = horizonY + depth * depth * (height - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Stylized floating volumetric panes (abstract spatial motion)
      const drift = (progress - 0.5) * 48;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.4;
      const boxW = width * 0.26;
      const boxH = height * 0.34;
      const bx = width * 0.37 - drift * 0.5;
      const by = height * 0.24;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(bx + boxW * 0.55 + drift * 0.35, by + 24, boxW * 0.72, boxH - 24);
      ctx.strokeRect(bx + boxW * 0.55 + drift * 0.35, by + 24, boxW * 0.72, boxH - 24);
      ctx.restore();
    }

    // Bottom dark vignette for crisp subtitle legibility
    const vig = ctx.createLinearGradient(0, height * 0.45, 0, height);
    vig.addColorStop(0, 'rgba(6,9,19,0)');
    vig.addColorStop(0.55, 'rgba(6,9,19,0.52)');
    vig.addColorStop(1, 'rgba(6,9,19,0.9)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Top subtle cinematic bar badge
    const sceneIdx = Math.min(scenes.length - 1, Math.floor(progress * scenes.length));
    const currentScene = scenes[sceneIdx];

    ctx.save();
    ctx.fillStyle = 'rgba(6,9,19,0.58)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(22, 20, 152, 28, 8);
    } else {
      ctx.rect(22, 20, 152, 28);
    }
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`SCENE ${sceneIdx + 1}/${scenes.length} · ${video.aspectRatio}`, 34, 38);

    // Title & active storyboard caption
    ctx.fillStyle = 'rgba(186, 230, 253, 0.92)';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.fillText((currentScene.cameraMove || video.cameraMotion).toUpperCase().slice(0, 56), 24, height - 76);

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText((currentScene.caption || video.title).slice(0, 52), 24, height - 48);

    // Wrapped short visual cue
    ctx.fillStyle = 'rgba(226,232,240,0.86)';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    const cue = (currentScene.visualCue || '').slice(0, 96);
    ctx.fillText(cue.length >= 96 ? `${cue}…` : cue, 24, height - 24);
    ctx.restore();
  };

  useEffect(() => {
    if (video.videoUrl) return;
    drawFrame(elapsedRef.current);

    if (!isPlaying) {
      lastFrameTimeRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const dt = (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;
      elapsedRef.current = (elapsedRef.current + dt) % duration;
      drawFrame(elapsedRef.current);
      if (now - lastUiSyncRef.current >= 100) {
        lastUiSyncRef.current = now;
        setElapsed(elapsedRef.current);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      lastFrameTimeRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, video, duration, scenes]);

  const activeSceneIndex = Math.min(
    scenes.length - 1,
    Math.floor(((elapsed % duration) / duration) * scenes.length)
  );

  const handleSeek = (value: number) => {
    elapsedRef.current = value;
    setElapsed(value);
    drawFrame(value);
  };

  const handleReplay = () => {
    elapsedRef.current = 0;
    setElapsed(0);
    setIsPlaying(true);
    drawFrame(0);
  };

  const handleDownloadPreview = async () => {
    if (exportState === 'recording') return;
    setExportNote(null);

    if (video.videoUrl) {
      const link = document.createElement('a');
      link.href = video.videoUrl;
      link.download = `nexa-arch-video-${Date.now()}.mp4`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setExportState('done');
      window.setTimeout(() => setExportState('idle'), 2000);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setExportNote('Direct WebM recording is not supported in this browser.');
      return;
    }

    try {
      setExportState('recording');
      setIsPlaying(true);
      elapsedRef.current = 0;
      const stream = canvas.captureStream(24);
      const recorderOptions: MediaRecorderOptions | undefined =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? { mimeType: 'video/webm;codecs=vp9' }
            : MediaRecorder.isTypeSupported('video/webm')
            ? { mimeType: 'video/webm' }
            : undefined
          : undefined;
      const recorder = recorderOptions
        ? new MediaRecorder(stream, recorderOptions)
        : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `nexa-arch-preview-${Date.now()}.webm`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        setExportState('done');
        window.setTimeout(() => setExportState('idle'), 2000);
      };

      recorder.start();
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, Math.min(duration, 6) * 1000);
    } catch {
      setExportState('idle');
      setExportNote('Could not export preview clip in this browser.');
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-700/75 dark:bg-slate-950/80">
      {/* Player Stage */}
      <div className="relative bg-slate-950">
        {video.videoUrl ? (
          <video
            src={video.videoUrl}
            controls
            playsInline
            loop
            className={`${dims.aspectClass} object-contain bg-black`}
          />
        ) : (
          <div className="relative">
            <canvas
              ref={canvasRef}
              width={dims.w}
              height={dims.h}
              onClick={() => setIsPlaying((prev) => !prev)}
              className={`${dims.aspectClass} block cursor-pointer`}
            />

            {video.isRenderingKeyframe && !video.referencePreviewUrl && (
              <div className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse" />
                <span>Rendering scene visual...</span>
              </div>
            )}

            {/* Inline Transport Controls */}
            <div className="flex items-center gap-2.5 border-t border-slate-800/90 bg-[#070B16]/95 px-3 py-2 text-slate-200">
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Replay preview"
                title="Replay"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <input
                type="range"
                min={0}
                max={duration}
                step={0.05}
                value={elapsed}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Seek video preview"
                className="h-1 flex-1 accent-sky-400 cursor-pointer"
              />

              <span className="font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
                {formatSeconds(elapsed)} / {formatSeconds(duration)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Storyboard Scene Beats */}
      {scenes.length > 1 && (
        <div className="grid grid-cols-1 divide-y divide-slate-200 border-t border-slate-200 bg-slate-50/70 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50">
          {scenes.map((scene, idx) => {
            const isCurrent = !video.videoUrl && idx === activeSceneIndex;
            return (
              <button
                key={`${scene.timeRange}-${idx}`}
                type="button"
                onClick={() => {
                  if (!video.videoUrl) {
                    handleSeek((idx / scenes.length) * duration + 0.05);
                  }
                }}
                className={`px-3 py-2 text-left transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-sky-50/90 dark:bg-sky-500/10'
                    : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/45'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{scene.timeRange}</span>
                  {isCurrent && (
                    <span className="font-sans font-semibold text-sky-600 dark:text-sky-400">
                      Playing
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                  {scene.caption}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Card Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800/80 dark:bg-slate-900/75">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-300">
            {video.title}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
            · {video.mode === 'rendered' ? 'Rendered MP4' : 'Preview Player'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleDownloadPreview}
          disabled={exportState === 'recording'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:border-indigo-400 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:border-indigo-400/70 dark:hover:bg-indigo-500/25 disabled:opacity-55 cursor-pointer whitespace-nowrap shrink-0"
        >
          {exportState === 'done' ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" />
              <span>
                {exportState === 'recording'
                  ? 'Recording clip...'
                  : video.videoUrl
                  ? 'Download Video'
                  : 'Download Clip'}
              </span>
            </>
          )}
        </button>
      </div>

      {exportNote && (
        <p className="border-t border-slate-200 bg-amber-50 px-3.5 py-1.5 text-[11px] text-amber-800 dark:border-slate-800 dark:bg-amber-500/10 dark:text-amber-200">
          {exportNote}
        </p>
      )}
    </div>
  );
}
