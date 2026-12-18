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

export function VideoOverviewPlayer({ video }: { video: VideoOverviewData }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [elapsedInScene, setElapsedInScene] = useState(0);
  const [activeNodeIdx, setActiveNodeIdx] = useState(0);
  const [narrationOn, setNarrationOn] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);

  const scenes = video.scenes || [];
  const currentScene = scenes[sceneIdx];
  const sceneDuration = Math.max(5, currentScene?.duration || 12);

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

  useEffect(() => {
    if (!playing || !currentScene) return;

    const tickMs = 250;
    const interval = setInterval(() => {
      setElapsedInScene((prev) => {
        const next = prev + (tickMs / 1000) * speed;
        const nodesCount = currentScene.visualData?.nodes?.length || 1;
        setActiveNodeIdx(Math.floor((next / sceneDuration) * nodesCount) % nodesCount);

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
    setActiveNodeIdx(0);
    if (playing) speakScene(scenes[clamped]);
    else stopSpeech();
  }

  function handleRestart() {
    setSceneIdx(0);
    setElapsedInScene(0);
    setActiveNodeIdx(0);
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
<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;padding:32px;max-width:860px;margin:auto}
.scene{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:20px;margin:16px 0}
h1{color:#fb923c}h2{color:#c084fc;margin-top:0}</style></head>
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
  const nodes = currentScene.visualData?.nodes || [video.topic];

  return (
    <div ref={containerRef} className="glass-card overflow-hidden">
      {/* Animated Stage */}
      <div className="relative bg-[#090f1e] p-6 sm:p-10 min-h-[340px] flex flex-col justify-between border-b border-slate-800">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="px-2.5 py-1 rounded-full bg-orange-500/15 text-orange-400 font-semibold">
            Scene {sceneIdx + 1} of {scenes.length} • {currentScene.visualType.toUpperCase()}
          </span>
          <span className="text-[11px] text-slate-400">Animated HTML Overview • {speed}x</span>
        </div>

        {/* Center Visual Animation */}
        <div className="my-6 space-y-6 text-center">
          <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight transition-all duration-500">
            {currentScene.sceneTitle}
          </h3>

          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            {nodes.map((n, idx) => {
              const isActive = idx === activeNodeIdx;
              return (
                <React.Fragment key={idx}>
                  <div
                    className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-semibold transition-all duration-500 ${
                      isActive
                        ? 'bg-orange-500 border-orange-400 text-white scale-105 shadow-lg shadow-orange-500/25'
                        : 'bg-slate-800/80 border-slate-700 text-slate-300'
                    }`}
                  >
                    {n}
                  </div>
                  {idx < nodes.length - 1 && (
                    <span className="text-purple-400 font-bold text-lg">→</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {currentScene.visualData?.definition && (
            <div className="max-w-xl mx-auto p-3 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs text-purple-200">
              {currentScene.visualData.definition}
            </div>
          )}
        </div>

        {/* Synchronized Captions */}
        {showCaptions && (
          <div className="max-w-2xl mx-auto px-4 py-2.5 rounded-xl bg-black/60 border border-slate-800 text-center text-xs sm:text-sm text-slate-100">
            {currentScene.captions || currentScene.narration}
          </div>
        )}
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-800">
        <div
          className="h-full bg-gradient-to-r from-orange-500 to-purple-500 transition-all duration-200"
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
          {/* Speed */}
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
