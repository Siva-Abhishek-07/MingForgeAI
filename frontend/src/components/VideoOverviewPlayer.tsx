'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Captions,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getToken } from '@/lib/api';

const PROD_API_URL = 'https://mingforgeai.onrender.com/api';

function resolveApiUrl(path: string) {
  const envUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const isLocalOrLan =
    host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.');
  const fallback = isLocalOrLan ? `http://${host}:5000/api` : PROD_API_URL;
  const base = (envUrl && !/localhost|127\.0\.0\.1/i.test(envUrl) ? envUrl : isLocalOrLan ? envUrl || fallback : PROD_API_URL).replace(
    /\/+$/,
    ''
  );
  const apiBase = base.endsWith('/api') ? base : `${base}/api`;
  return `${apiBase}${path.startsWith('/') ? path : `/${path}`}`;
}

export interface NoteGroup {
  points: string[];
  narrationSegment?: string;
}

export interface FlowBlock {
  id: string;
  label: string;
  detail?: string;
  narrationSegment?: string;
}

export interface VideoScene {
  sceneNumber?: number;
  sceneType?: 'textbook_diagram' | 'animated_flowchart' | 'board_teacher' | string;
  sceneTitle: string;
  narration: string;
  captions: string;
  subtitleText?: string;
  duration: number;
  noteGroups?: NoteGroup[];
  flowBlocks?: FlowBlock[];
  calloutLabel?: string;
  panZoomFocus?: string;
  chapterReference?: string;
  pageReference?: string;
  supportingPassageIds?: string[];
  assetUrl?: string;
  assetSource?: string;
  diagramAsset?: {
    assetUrl: string;
    caption?: string;
    bookTitle?: string;
    edition?: string;
    chapterTitle?: string;
    pageNumber?: number | null;
  };
}

export interface VideoOverviewData {
  title: string;
  subject: string;
  topic: string;
  level?: string;
  durationMinutes: number;
  language: string;
  verificationStatus?: 'Textbook verified' | 'Partially verified' | 'Not verified' | string;
  verificationSummary?: string;
  matchedBook?: {
    title?: string;
    bookTitle?: string;
    edition?: string;
    authors?: string[];
  } | null;
  sourceReferences?: Array<{
    bookTitle?: string;
    edition?: string;
    chapterReference?: string;
    pageReference?: string;
  }>;
  scenes: VideoScene[];
}

export type VideoStylePreset = 'chalkboard' | 'editorial' | 'tech-grid' | 'vibrant';

function drawClassroomTeacher(
  ctx: CanvasRenderingContext2D,
  {
    x,
    y,
    isWriting,
    isSpeaking,
    elapsed,
    pointY,
  }: { x: number; y: number; isWriting: boolean; isSpeaking: boolean; elapsed: number; pointY: number }
) {
  ctx.save();
  ctx.translate(x, y);

  // Subtle shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 185, 62, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Torso
  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.roundRect(-42, -10, 84, 125, 22);
  ctx.fill();

  // Collar
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-18, -10);
  ctx.lineTo(0, 16);
  ctx.lineTo(18, -10);
  ctx.closePath();
  ctx.fill();

  // Writing / Pointing arm toward board
  const writeWiggle = isWriting ? Math.sin(elapsed * 12) * 14 : Math.sin(elapsed * 3) * 5;
  ctx.strokeStyle = '#f1c27d';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(36, 15);
  ctx.lineTo(118 + writeWiggle, pointY - y);
  ctx.stroke();

  // Chalk / Marker in hand
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(124 + writeWiggle, pointY - y, 7, 0, Math.PI * 2);
  ctx.fill();

  // Head
  const headNod = isSpeaking ? Math.sin(elapsed * 4) * 0.05 : -0.06;
  ctx.save();
  ctx.translate(0, -52);
  ctx.rotate(headNod);

  ctx.fillStyle = '#f1c27d';
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, -10, 39, Math.PI, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-12, -2, 4, 0, Math.PI * 2);
  ctx.arc(14, -2, 4, 0, Math.PI * 2);
  ctx.fill();

  // Mouth
  if (isSpeaking) {
    const open = 3 + Math.abs(Math.sin(elapsed * 14)) * 6;
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.ellipse(2, 16, 8, open, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(2, 14, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

export function VideoOverviewPlayer({
  video,
}: {
  video: VideoOverviewData;
  stylePreset?: VideoStylePreset;
  initialSceneIdx?: number;
  onSceneChange?: (sceneIdx: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const scenes = video?.scenes || [];
  const [sceneIdx, setSceneIdx] = useState(0);
  const [beatIdx, setBeatIdx] = useState(0);
  const [beatProgress, setBeatProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [elapsedInScene, setElapsedInScene] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [narrationOn, setNarrationOn] = useState(true);
  const [volume, setVolume] = useState(0.9);
  const [showCaptions, setShowCaptions] = useState(true);
  const [recording, setRecording] = useState(false);
  const [showSourcesDrawer, setShowSourcesDrawer] = useState(false);
  const [, setAssetsLoadedTick] = useState(0);

  const currentScene = scenes[sceneIdx];
  const sceneDuration = Math.max(8, currentScene?.duration || 16);

  function getSceneBeats(sc?: VideoScene): { text: string }[] {
    if (!sc) return [];
    if (sc.sceneType === 'animated_flowchart' && sc.flowBlocks && sc.flowBlocks.length > 0) {
      return sc.flowBlocks.map((b) => ({
        text: (b.narrationSegment || `${b.label}. ${b.detail || ''}`).replace(/[*_`#]/g, '').trim(),
      }));
    }
    if ((sc.sceneType || 'board_teacher') === 'board_teacher' && sc.noteGroups && sc.noteGroups.length > 0) {
      return sc.noteGroups.map((g) => ({
        text: (g.narrationSegment || g.points.join('. ')).replace(/[*_`#]/g, '').trim(),
      }));
    }
    return [{ text: (sc.narration || sc.captions || sc.sceneTitle).replace(/[*_`#]/g, '').trim() }];
  }

  const currentBeats = getSceneBeats(currentScene);
  const activeBeatText = currentBeats[beatIdx]?.text || currentScene?.captions || currentScene?.narration || '';

  // Preload protected diagram images for textbook_diagram scenes
  useEffect(() => {
    const token = getToken();
    scenes.forEach((sc) => {
      const url = sc.diagramAsset?.assetUrl;
      if (!url || imageCacheRef.current.has(url)) return;
      fetch(resolveApiUrl(url), {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
        .then((r) => (r.ok ? r.blob() : null))
        .then((blob) => {
          if (!blob) return;
          const img = new window.Image();
          img.onload = () => {
            imageCacheRef.current.set(url, img);
            setAssetsLoadedTick((t) => t + 1);
          };
          img.src = URL.createObjectURL(blob);
        })
        .catch(() => {});
    });
  }, [scenes]);

  function stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function advanceBeatOrScene() {
    const beats = getSceneBeats(scenes[sceneIdx]);
    if (beatIdx < beats.length - 1) {
      setBeatIdx((b) => b + 1);
      setBeatProgress(0);
    } else if (sceneIdx < scenes.length - 1) {
      setSceneIdx((s) => s + 1);
      setBeatIdx(0);
      setBeatProgress(0);
      setElapsedInScene(0);
    } else {
      setPlaying(false);
      stopSpeech();
    }
  }

  // Audio-driven beat synchronization: board text advances ONLY when the tutor finishes speaking that exact beat
  useEffect(() => {
    if (!playing || !currentScene) {
      stopSpeech();
      return;
    }

    const beats = getSceneBeats(currentScene);
    const beat = beats[beatIdx];
    if (!beat) {
      advanceBeatOrScene();
      return;
    }

    let cancelled = false;
    const canSpeak =
      narrationOn &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      beat.text.length > 0;

    if (canSpeak) {
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const utter = new SpeechSynthesisUtterance(beat.text);
        utterRef.current = utter;
        utter.volume = volume;
        utter.rate = Math.max(0.5, Math.min(2, speed));
        const langPrefix = video.language === 'Hindi' ? 'hi' : video.language === 'Telugu' ? 'te' : 'en';
        const match = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(langPrefix));
        if (match) utter.voice = match;

        utter.onboundary = (e) => {
          if (cancelled || !beat.text.length) return;
          setBeatProgress(Math.min(1, Math.max(0.05, e.charIndex / beat.text.length)));
        };
        utter.onend = () => {
          if (!cancelled) advanceBeatOrScene();
        };
        utter.onerror = () => {
          if (!cancelled) {
            setTimeout(() => {
              if (!cancelled) advanceBeatOrScene();
            }, 3500);
          }
        };
        synth.speak(utter);
      } catch {}
    } else {
      const perBeatMs = Math.max(3500, Math.round((sceneDuration / Math.max(1, beats.length) / speed) * 1000));
      const t = setTimeout(() => {
        if (!cancelled) advanceBeatOrScene();
      }, perBeatMs);
      return () => {
        cancelled = true;
        clearTimeout(t);
      };
    }

    return () => {
      cancelled = true;
      stopSpeech();
    };
  }, [playing, sceneIdx, beatIdx, narrationOn, speed, volume]);

  // Smooth animation clock for character motion & visual progress within the active beat
  useEffect(() => {
    if (!playing || !currentScene) return;
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed;
      last = now;
      setElapsedInScene((prev) => prev + dt);
      setBeatProgress((prev) => Math.min(1, prev + dt / 5.5));
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, currentScene, speed]);

  // 1920x1080 (1080p 16:9) Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentScene) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1920;
    const H = 1080;
    const progress = Math.min(1, elapsedInScene / sceneDuration);

    // Classroom dark slate board background
    ctx.fillStyle = '#132a20';
    ctx.fillRect(0, 0, W, H);

    // Subtle board frame
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, W - 18, H - 18);

    // Header badge + Scene Title
    ctx.fillStyle = '#fb923c';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `SCENE ${sceneIdx + 1} OF ${scenes.length}  •  1080p HD  •  ${(currentScene.sceneType || 'board_teacher').replace(/_/g, ' ').toUpperCase()}`,
      72,
      78
    );

    ctx.fillStyle = '#fefce8';
    ctx.font = '800 46px system-ui, sans-serif';
    ctx.fillText(currentScene.sceneTitle.slice(0, 62), 72, 138);

    const sType = currentScene.sceneType || 'board_teacher';

    if (sType === 'textbook_diagram' && currentScene.diagramAsset?.assetUrl) {
      // 1. COMPOSITE ORIGINAL TEXTBOOK DIAGRAM WITH SMOOTH PAN/ZOOM & CALLOUT
      const img = imageCacheRef.current.get(currentScene.diagramAsset.assetUrl);
      const boxX = 72;
      const boxY = 178;
      const boxW = 1220;
      const boxH = 820;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 18);
      ctx.fill();

      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(boxX + 8, boxY + 8, boxW - 16, boxH - 16, 12);
        ctx.clip();

        const zoomFactor = 1 + Math.sin(progress * Math.PI) * 0.14;
        const scale = Math.min((boxW - 32) / img.width, (boxH - 32) / img.height) * zoomFactor;
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = boxX + (boxW - dw) / 2;
        const dy = boxY + (boxH - dh) / 2;
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#334155';
        ctx.font = '600 28px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Loading textbook diagram...', boxX + boxW / 2, boxY + boxH / 2);
      }

      // Callout Explanation Card on right
      const cardX = 1330;
      const cardY = 178;
      const cardW = 520;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, 380, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(currentScene.calloutLabel || 'TEXTBOOK FIGURE FOCUS', cardX + 28, cardY + 52);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '500 24px system-ui, sans-serif';
      const words = (currentScene.captions || currentScene.narration || '').split(' ');
      let line = '';
      let ly = cardY + 105;
      for (const w of words) {
        if ((line + w).length > 36) {
          ctx.fillText(line, cardX + 28, ly);
          line = `${w} `;
          ly += 36;
          if (ly > cardY + 340) break;
        } else {
          line += `${w} `;
        }
      }
      if (line && ly <= cardY + 340) ctx.fillText(line, cardX + 28, ly);

      drawClassroomTeacher(ctx, {
        x: 1580,
        y: 780,
        isWriting: false,
        isSpeaking: playing,
        elapsed: elapsedInScene,
        pointY: 560,
      });
    } else if (sType === 'animated_flowchart') {
      // 2. STEP-BY-STEP TEACHER-DRAWN FLOWCHART (LOCKED TO ACTIVE AUDIO BEAT)
      const blocks = currentScene.flowBlocks || [];
      const activeIdx = Math.min(Math.max(0, blocks.length - 1), beatIdx);
      const blockW = 300;
      const blockH = 140;
      const gap = 58;
      const startX = 330;
      const centerY = 470;

      for (let i = 0; i <= activeIdx && i < blocks.length; i++) {
        const bx = startX + i * (blockW + gap);
        const by = centerY - blockH / 2;
        const isCurrent = i === activeIdx;

        if (i > 0) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(bx - gap + 6, centerY);
          ctx.lineTo(bx - 10, centerY);
          ctx.stroke();
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.moveTo(bx - 4, centerY);
          ctx.lineTo(bx - 18, centerY - 10);
          ctx.lineTo(bx - 18, centerY + 10);
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = isCurrent ? '#ea580c' : '#1e3a2f';
        ctx.strokeStyle = isCurrent ? '#fde047' : '#86efac';
        ctx.lineWidth = isCurrent ? 5 : 3;
        ctx.beginPath();
        ctx.roundRect(bx, by, blockW, blockH, 20);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(blocks[i].label.slice(0, 22), bx + blockW / 2, by + 62);
        if (blocks[i].detail) {
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '500 20px system-ui, sans-serif';
          ctx.fillText(blocks[i].detail!.slice(0, 28), bx + blockW / 2, by + 104);
        }
      }

      if (blocks[activeIdx]) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.roundRect(330, 650, 1460, 140, 18);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`Drawing & Explaining Block ${activeIdx + 1}: ${blocks[activeIdx].label}`, 366, 700);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '500 24px system-ui, sans-serif';
        ctx.fillText((blocks[activeIdx].narrationSegment || '').slice(0, 95), 366, 748);
      }

      drawClassroomTeacher(ctx, {
        x: 170,
        y: 660,
        isWriting: playing && beatProgress < 0.35,
        isSpeaking: playing,
        elapsed: elapsedInScene,
        pointY: centerY,
      });
    } else {
      // 3. DEFAULT BOARD TEACHER (LOCKED TO ACTIVE AUDIO BEAT: WRITE -> PAUSE & EXPLAIN)
      const groups =
        currentScene.noteGroups && currentScene.noteGroups.length > 0
          ? currentScene.noteGroups
          : [{ points: [currentScene.sceneTitle, currentScene.captions || video.topic], narrationSegment: currentScene.narration }];

      const currentGIdx = Math.min(groups.length - 1, beatIdx);
      const isWritingPhase = beatProgress < 0.35;

      let cursorY = 230;
      for (let g = 0; g <= currentGIdx; g++) {
        const pts = groups[g].points || [];
        const visiblePts = g < currentGIdx ? pts.length : Math.max(1, Math.ceil((Math.min(0.35, beatProgress) / 0.35) * pts.length));

        for (let p = 0; p < Math.min(pts.length, visiblePts); p++) {
          ctx.fillStyle = g === currentGIdx ? '#fde047' : '#e2e8f0';
          ctx.font = 'bold 34px Georgia, serif';
          ctx.textAlign = 'left';
          ctx.fillText(`•  ${pts[p].slice(0, 68)}`, 360, cursorY);
          cursorY += 72;
        }
        cursorY += 28;
      }

      const statusText = isWritingPhase
        ? 'Teacher is writing key notes on the board...'
        : `Teacher explains: "${(groups[currentGIdx]?.narrationSegment || currentScene.narration).slice(0, 88)}"`;
      ctx.fillStyle = isWritingPhase ? 'rgba(251, 146, 60, 0.2)' : 'rgba(16, 185, 129, 0.22)';
      ctx.beginPath();
      ctx.roundRect(350, 830, 1480, 95, 16);
      ctx.fill();
      ctx.fillStyle = '#fefce8';
      ctx.font = '600 26px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(statusText, 385, 887);

      drawClassroomTeacher(ctx, {
        x: 175,
        y: 660,
        isWriting: playing && isWritingPhase,
        isSpeaking: playing && !isWritingPhase,
        elapsed: elapsedInScene,
        pointY: Math.min(720, Math.max(240, cursorY - 60)),
      });
    }
  }, [beatIdx, beatProgress, currentScene, elapsedInScene, playing, sceneDuration, sceneIdx, scenes.length, video.topic]);

  async function handleDownloadWebm() {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    try {
      setRecording(true);
      setSceneIdx(0);
      setElapsedInScene(0);
      setPlaying(true);

      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(video.topic || 'mindforge-lesson').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-1080p.webm`;
        a.click();
        URL.revokeObjectURL(url);
        setRecording(false);
      };
      recorder.start();
      const recordMs = Math.min(20000, Math.max(6000, sceneDuration * 1000));
      setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, recordMs);
    } catch {
      setRecording(false);
    }
  }

  if (!currentScene) {
    return (
      <div className="glass-card p-6 text-center text-xs text-slate-400">
        No scenes planned yet. Submit a prompt above to generate your 1080p HD educational video.
      </div>
    );
  }

  const totalProgress = ((sceneIdx + elapsedInScene / sceneDuration) / Math.max(1, scenes.length)) * 100;
  const vStatus = video.verificationStatus || 'Not verified';
  const isVerified = vStatus.toLowerCase() === 'textbook verified';
  const isPartial = vStatus.toLowerCase() === 'partially verified';

  return (
    <div ref={containerRef} className="glass-card overflow-hidden">
      {/* Textbook Verification & Matched Book Header */}
      <div className="px-4 py-2.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold border ${
              isVerified
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : isPartial
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-slate-700/40 border-slate-600 text-slate-300'
            }`}
          >
            {isVerified ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
            {vStatus}
          </span>
          {(video.matchedBook?.title || video.matchedBook?.bookTitle) && (
            <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
              <BookOpen className="w-3.5 h-3.5 text-orange-400" />
              {video.matchedBook.title || video.matchedBook.bookTitle}
              {video.matchedBook.edition ? ` (${video.matchedBook.edition})` : ''}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowSourcesDrawer((s) => !s)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 hover:border-orange-400 text-slate-300 font-semibold cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 text-orange-400" />
          Sources & Transcript
          {showSourcesDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div className="relative bg-black">
        <canvas ref={canvasRef} width={1920} height={1080} className="w-full aspect-video block" />
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-black/70 border border-slate-700 text-[10px] font-bold text-orange-300 flex items-center gap-1">
          <Video className="w-3 h-3" /> 1080p 16:9 HD
        </span>
        {showCaptions && (
          <div className="px-4 py-2.5 bg-black/85 border-t border-slate-800 text-center text-xs sm:text-sm text-slate-100">
            {activeBeatText}
          </div>
        )}
      </div>

      <div className="h-1.5 w-full bg-slate-800">
        <div
          className="h-full bg-gradient-to-r from-orange-500 to-purple-500 transition-all duration-75"
          style={{ width: `${Math.min(100, totalProgress)}%` }}
        />
      </div>

      <div className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (playing) {
                setPlaying(false);
                stopSpeech();
              } else {
                setPlaying(true);
              }
            }}
            className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSceneIdx(0);
              setBeatIdx(0);
              setBeatProgress(0);
              setElapsedInScene(0);
              setPlaying(true);
            }}
            className="p-2 rounded-xl border border-slate-700 cursor-pointer"
            title="Restart"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sceneIdx === 0 && beatIdx === 0}
            onClick={() => {
              if (beatIdx > 0) {
                setBeatIdx((b) => b - 1);
                setBeatProgress(0);
              } else {
                const prev = Math.max(0, sceneIdx - 1);
                setSceneIdx(prev);
                setBeatIdx(0);
                setBeatProgress(0);
                setElapsedInScene(0);
              }
            }}
            className="p-2 rounded-xl border border-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sceneIdx >= scenes.length - 1 && beatIdx >= currentBeats.length - 1}
            onClick={() => advanceBeatOrScene()}
            className="p-2 rounded-xl border border-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 border border-slate-700 p-1 rounded-xl">
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  speed === sp ? 'bg-orange-500 text-white' : 'text-slate-400'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 border border-slate-700 px-2 py-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                const nxt = !narrationOn;
                setNarrationOn(nxt);
                if (!nxt) stopSpeech();
              }}
              className="cursor-pointer"
            >
              {narrationOn ? <Volume2 className="w-4 h-4 text-orange-400" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={narrationOn ? volume : 0}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="w-14 accent-orange-500 cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCaptions((c) => !c)}
            className={`p-2 rounded-xl border cursor-pointer ${
              showCaptions ? 'bg-purple-500/20 border-purple-500 text-purple-300' : 'border-slate-700'
            }`}
          >
            <Captions className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={recording}
            onClick={handleDownloadWebm}
            className="px-3 py-2 rounded-xl border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {recording ? 'Recording 1080p...' : 'Download WebM'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!containerRef.current) return;
              if (document.fullscreenElement) document.exitFullscreen();
              else containerRef.current.requestFullscreen().catch(() => {});
            }}
            className="p-2 rounded-xl border border-slate-700 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showSourcesDrawer && (
        <div className="border-t border-slate-800/80 p-4 space-y-3 text-xs bg-slate-900/40">
          {video.verificationSummary && (
            <div className="text-slate-300 font-medium">{video.verificationSummary}</div>
          )}
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {scenes.map((sc, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setSceneIdx(idx);
                  setBeatIdx(0);
                  setElapsedInScene(0);
                }}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  idx === sceneIdx
                    ? 'border-orange-500/60 bg-orange-500/10'
                    : 'border-slate-800 hover:border-slate-700 bg-slate-900/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-200">
                  <span>
                    Scene {sc.sceneNumber || idx + 1}: {sc.sceneTitle}
                  </span>
                  <span className="text-[11px] font-normal text-orange-300">
                    {[sc.chapterReference, sc.pageReference].filter(Boolean).join(' • ') ||
                      (sc.diagramAsset?.pageNumber ? `Page ${sc.diagramAsset.pageNumber}` : 'General')}
                  </span>
                </div>
                <p className="mt-1 text-slate-400 leading-relaxed">{sc.narration}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
