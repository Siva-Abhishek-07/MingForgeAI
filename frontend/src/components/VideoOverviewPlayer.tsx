'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Download,
  Captions,
} from 'lucide-react';

export interface VideoScene {
  sceneTitle: string;
  narration: string;
  captions: string;
  visualType: 'intro' | 'flow' | 'phases' | 'comparison' | 'timeline' | 'summary';
  visualData: {
    nodes?: string[];
    highlight?: string;
    definition?: string;
  };
  animationInstructions?: string;
  duration: number;
}

export interface VideoOverviewData {
  title: string;
  subject: string;
  topic: string;
  level: string;
  durationMinutes: number;
  language: string;
  introduction?: string;
  objectives?: string[];
  scenes: VideoScene[];
  summary?: string;
  keyTakeaways?: string[];
}

export type VideoStylePreset = 'tech-grid' | 'chalkboard' | 'editorial' | 'vibrant';

const STYLE_THEMES: Record<
  VideoStylePreset,
  { bg: string; grid: string; text: string; accent: string; secondary: string; card: string }
> = {
  'tech-grid': {
    bg: '#090f1e',
    grid: 'rgba(148, 163, 184, 0.08)',
    text: '#f8fafc',
    accent: '#f97316',
    secondary: '#a855f7',
    card: '#1e293b',
  },
  chalkboard: {
    bg: '#132a1c',
    grid: 'rgba(255, 255, 255, 0.05)',
    text: '#fefce8',
    accent: '#facc15',
    secondary: '#4ade80',
    card: '#1b3b28',
  },
  editorial: {
    bg: '#fafaf9',
    grid: 'rgba(24, 24, 27, 0.06)',
    text: '#18181b',
    accent: '#ea580c',
    secondary: '#7e22ce',
    card: '#ffffff',
  },
  vibrant: {
    bg: '#120b24',
    grid: 'rgba(168, 85, 247, 0.1)',
    text: '#f8fafc',
    accent: '#fb923c',
    secondary: '#38bdf8',
    card: '#1f143b',
  },
};

export function VideoOverviewPlayer({
  video,
  stylePreset = 'tech-grid',
}: {
  video: VideoOverviewData;
  stylePreset?: VideoStylePreset;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sceneIdx, setSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [elapsedInScene, setElapsedInScene] = useState(0);
  const [narrationOn, setNarrationOn] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);

  const scenes = video.scenes || [];
  const currentScene = scenes[sceneIdx];
  const sceneDuration = Math.max(5, currentScene?.duration || 12);
  const theme = STYLE_THEMES[stylePreset] || STYLE_THEMES['tech-grid'];

  function stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function speakScene(scene: VideoScene | undefined) {
    if (!narrationOn || !scene || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    stopSpeech();
    const utter = new SpeechSynthesisUtterance(scene.narration || scene.captions);
    utter.rate = speed;
    utter.lang = video.language === 'Hindi' ? 'hi-IN' : video.language === 'Telugu' ? 'te-IN' : 'en-US';
    window.speechSynthesis.speak(utter);
  }

  useEffect(() => {
    setSceneIdx(0);
    setElapsedInScene(0);
    setPlaying(false);
    stopSpeech();
    return () => stopSpeech();
  }, [video.title]);

  // Playback timeline loop
  useEffect(() => {
    if (!playing || !currentScene) return;
    const tickMs = 50;
    const interval = setInterval(() => {
      setElapsedInScene((prev) => {
        const next = prev + (tickMs / 1000) * speed;
        if (next >= sceneDuration) {
          if (sceneIdx < scenes.length - 1) {
            const nextIdx = sceneIdx + 1;
            setSceneIdx(nextIdx);
            speakScene(scenes[nextIdx]);
            return 0;
          } else {
            setPlaying(false);
            stopSpeech();
            return sceneDuration;
          }
        }
        return next;
      });
    }, tickMs);
    return () => clearInterval(interval);
  }, [playing, sceneIdx, speed, sceneDuration, currentScene, scenes]);

  // 60fps Lemo-Opuscar-inspired HTML5 Canvas renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentScene) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const progress = Math.min(1, elapsedInScene / sceneDuration);
    const nodes = currentScene.visualData?.nodes || [video.topic];
    const activeNodeIdx = Math.min(nodes.length - 1, Math.floor(progress * nodes.length));

    // Background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle animated grid
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    const offset = (elapsedInScene * 12) % 40;
    for (let x = -40 + offset; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Scene badge
    ctx.fillStyle = theme.accent;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`SCENE ${sceneIdx + 1} / ${scenes.length}  •  ${currentScene.visualType.toUpperCase()}`, 32, 36);

    // Animated kinetic scene title
    const titleAlpha = Math.min(1, elapsedInScene * 2.5);
    ctx.save();
    ctx.globalAlpha = titleAlpha;
    ctx.fillStyle = theme.text;
    ctx.font = '800 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(currentScene.sceneTitle, w / 2, 92, w - 80);
    ctx.restore();

    // Draw animated nodes & connectors
    const count = Math.min(4, nodes.length);
    const cardW = count <= 2 ? 240 : 185;
    const cardH = 74;
    const gap = 36;
    const totalW = count * cardW + (count - 1) * gap;
    const startX = (w - totalW) / 2;
    const centerY = 195;

    for (let i = 0; i < count; i++) {
      const x = startX + i * (cardW + gap);
      const isActive = i === activeNodeIdx;
      const bounce = isActive ? Math.sin(elapsedInScene * 4) * 4 : 0;
      const y = centerY - cardH / 2 + bounce;

      // Connector arrow to next node
      if (i < count - 1) {
        const arrowProg = Math.max(0, Math.min(1, (progress * count) - i));
        ctx.strokeStyle = theme.secondary;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x + cardW + 4, centerY);
        ctx.lineTo(x + cardW + 4 + (gap - 8) * arrowProg, centerY);
        ctx.stroke();
      }

      // Node card
      ctx.fillStyle = isActive ? theme.accent : theme.card;
      ctx.strokeStyle = isActive ? theme.text : theme.secondary;
      ctx.lineWidth = isActive ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 14);
      ctx.fill();
      ctx.stroke();

      // Node text
      ctx.fillStyle = isActive ? '#ffffff' : theme.text;
      ctx.font = isActive ? '700 15px system-ui, sans-serif' : '600 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = nodes[i].length > 22 ? `${nodes[i].slice(0, 20)}…` : nodes[i];
      ctx.fillText(label, x + cardW / 2, y + cardH / 2 + 5, cardW - 16);
    }

    // Definition / highlight banner
    if (currentScene.visualData?.definition) {
      ctx.fillStyle = theme.card;
      ctx.strokeStyle = theme.secondary;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(w / 2 - 280, 275, 560, 44, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(currentScene.visualData.definition.slice(0, 82), w / 2, 302, 530);
    }
  }, [currentScene, elapsedInScene, sceneDuration, sceneIdx, scenes.length, theme, video.topic]);

  function handlePlayPause() {
    if (playing) {
      setPlaying(false);
      stopSpeech();
    } else {
      setPlaying(true);
      speakScene(currentScene);
    }
  }

  function goToScene(nextIdx: number) {
    const clamped = Math.max(0, Math.min(scenes.length - 1, nextIdx));
    setSceneIdx(clamped);
    setElapsedInScene(0);
    if (playing) speakScene(scenes[clamped]);
    else stopSpeech();
  }

  function handleRestart() {
    setSceneIdx(0);
    setElapsedInScene(0);
    setPlaying(true);
    speakScene(scenes[0]);
  }

  function handleFullscreen() {
    if (!containerRef.current) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current.requestFullscreen().catch(() => {});
  }

  function handleExportHtml() {
    const safeTitle = video.title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${safeTitle}</title>
<style>body{font-family:system-ui,sans-serif;background:${theme.bg};color:${theme.text};padding:32px;max-width:860px;margin:auto}
.scene{background:${theme.card};border:1px solid ${theme.secondary};border-radius:12px;padding:20px;margin:16px 0}
h1{color:${theme.accent}}h2{color:${theme.secondary};margin-top:0}</style></head>
<body><h1>${safeTitle}</h1><p>${video.subject} • ${video.level} • ${video.durationMinutes} min</p>
${scenes
  .map(
    (s, i) =>
      `<div class="scene"><h2>Scene ${i + 1}: ${s.sceneTitle}</h2><p>${s.narration}</p><div><strong>Key:</strong> ${
        s.visualData?.highlight || ''
      }</div></div>`
  )
  .join('')}
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${video.topic.replace(/[^a-z0-9]+/gi, '_')}_overview.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!currentScene) return null;

  const totalProgress =
    ((sceneIdx + elapsedInScene / sceneDuration) / Math.max(1, scenes.length)) * 100;

  return (
    <div ref={containerRef} className="glass-card overflow-hidden">
      <div className="relative bg-[#090f1e] border-b border-slate-800">
        <canvas ref={canvasRef} width={960} height={360} className="w-full h-auto block" />

        {showCaptions && (
          <div className="px-4 py-2.5 bg-black/75 border-t border-slate-800 text-center text-xs sm:text-sm text-slate-100">
            {currentScene.captions || currentScene.narration}
          </div>
        )}
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-800">
        <div
          className="h-full bg-gradient-to-r from-orange-500 to-purple-500 transition-all duration-75"
          style={{ width: `${Math.min(100, totalProgress)}%` }}
        />
      </div>

      {/* Controls */}
      <div className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePlayPause}
            className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer"
            aria-label="Restart"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sceneIdx === 0}
            onClick={() => goToScene(sceneIdx - 1)}
            className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer"
            aria-label="Previous scene"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sceneIdx === scenes.length - 1}
            onClick={() => goToScene(sceneIdx + 1)}
            className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer"
            aria-label="Next scene"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[var(--bg-secondary)] p-1 rounded-xl border border-[var(--border-subtle)]">
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  speed === sp ? 'bg-orange-500 text-white' : 'text-[var(--text-muted)]'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !narrationOn;
              setNarrationOn(next);
              if (!next) stopSpeech();
              else if (playing) speakScene(currentScene);
            }}
            className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer"
            aria-label="Toggle voice narration"
            title={narrationOn ? 'Mute narration' : 'Enable narration'}
          >
            {narrationOn ? <Volume2 className="w-4 h-4 text-orange-400" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowCaptions((c) => !c)}
            className={`p-2 rounded-xl border cursor-pointer ${
              showCaptions
                ? 'bg-purple-500/20 border-purple-500/40 text-purple-300'
                : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)]'
            }`}
            aria-label="Toggle captions"
          >
            <Captions className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleExportHtml}
            className="px-3 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> HTML
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer"
            aria-label="Fullscreen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
