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
import { AnimatedRealWorldEntity } from '@/components/AnimatedRealWorldEntity';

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
  objective?: string;
  sceneType?: 'textbook_diagram' | 'animated_flowchart' | 'board_teacher' | string;
  animationStyle?: string;
  theme?: string;
  cameraMotion?: string;
  transition?: string;
  sceneTitle: string;
  narration: string;
  captions: string;
  subtitleText?: string;
  duration: number;
  visualData?: Record<string, any>;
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
  presentationMode?: 'neso_whiteboard' | 'handwriting' | string;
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

function drawWritingPen(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number) {
  ctx.save();
  const bob = Math.sin(elapsed * 18) * 3;
  ctx.translate(x, y + bob);
  ctx.rotate(-0.55);

  // Pen nib
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(14, -26);
  ctx.lineTo(-14, -26);
  ctx.closePath();
  ctx.fill();

  // Metallic collar
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-14, -40, 28, 14);

  // Pen barrel (blue/gold)
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.roundRect(-15, -180, 30, 140, 8);
  ctx.fill();

  // Pen clip
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(10, -165, 6, 65);
  ctx.restore();
}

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
  const [hoverSec, setHoverSec] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [, setAssetsLoadedTick] = useState(0);

  const currentScene = scenes[sceneIdx];
  const sceneDuration = Math.max(8, currentScene?.duration || 16);

  function getSceneBeats(sc?: VideoScene): { text: string }[] {
    if (!sc) return [];
    const vd = sc.visualData || {};
    if (Array.isArray(vd.htmlAnimation?.nodes) && vd.htmlAnimation.nodes.length > 0) {
      return vd.htmlAnimation.nodes.map((n: any) => ({
        text: String(n.narrationSegment || `${n.title || ''}. ${n.detail || ''}`).replace(/[*_`#]/g, '').trim(),
      }));
    }
    if (Array.isArray(vd.frames) && vd.frames.length > 0) {
      return vd.frames.map((f: any) => ({
        text: String(f.narrationSegment || f.note || sc.narration).replace(/[*_`#]/g, '').trim(),
      }));
    }
    if (Array.isArray(vd.stages) && vd.stages.length > 0) {
      return vd.stages.map((st: any) => ({
        text: String(st.narrationSegment || `${st.title || ''}. ${st.detail || ''}`).replace(/[*_`#]/g, '').trim(),
      }));
    }
    if (Array.isArray(vd.steps) && vd.steps.length > 0) {
      return vd.steps.map((st: any) => ({
        text: String(st.narrationSegment || st.label || st.equation || sc.narration).replace(/[*_`#]/g, '').trim(),
      }));
    }
    if ((sc.animationStyle === 'animated_flowchart' || sc.sceneType === 'animated_flowchart') && sc.flowBlocks && sc.flowBlocks.length > 0) {
      return sc.flowBlocks.map((b) => ({
        text: (b.narrationSegment || `${b.label}. ${b.detail || ''}`).replace(/[*_`#]/g, '').trim(),
      }));
    }
    if (sc.noteGroups && sc.noteGroups.length > 0) {
      return sc.noteGroups.map((g) => ({
        text: (g.narrationSegment || g.points.join('. ')).replace(/[*_`#]/g, '').trim(),
      }));
    }
    return [{ text: (sc.narration || sc.captions || sc.sceneTitle).replace(/[*_`#]/g, '').trim() }];
  }

  const currentBeats = getSceneBeats(currentScene);
  const activeBeatText = currentBeats[beatIdx]?.text || currentScene?.captions || currentScene?.narration || '';

  // Preload protected diagram images and OpenAI supporting visuals
  useEffect(() => {
    const token = getToken();
    scenes.forEach((sc) => {
      [sc.diagramAsset?.assetUrl, sc.assetUrl].forEach((url) => {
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

  // 1920x1080 (1080p 16:9) Adaptive Multi-Style Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentScene) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1920;
    const H = 1080;
    const progress = Math.min(1, elapsedInScene / sceneDuration);
    const animStyle = currentScene.animationStyle || currentScene.sceneType || 'board_teacher';
    const isHandwriting =
      video.presentationMode === 'handwriting' || currentScene.theme === 'notebook_paper';
    const themeKey = isHandwriting ? 'notebook_paper' : currentScene.theme || 'neso_whiteboard';
    const isLightSlide = themeKey === 'neso_whiteboard' || themeKey === 'notebook_paper';
    const vd = currentScene.visualData || {};

    const THEME_PALETTES: Record<
      string,
      { bg: string; bg2: string; frame: string; accent: string; title: string; subtitle: string; grid?: string }
    > = {
      neso_whiteboard: {
        bg: '#f8fafc',
        bg2: '#ffffff',
        frame: '#cbd5e1',
        accent: '#2563eb',
        title: '#0f172a',
        subtitle: '#475569',
      },
      notebook_paper: {
        bg: '#fffdf7',
        bg2: '#fefce8',
        frame: '#d6d3d1',
        accent: '#dc2626',
        title: '#b91c1c',
        subtitle: '#1e3a8a',
      },
      chalkboard: { bg: '#132a20', bg2: '#0c1f17', frame: '#78350f', accent: '#fb923c', title: '#fefce8', subtitle: '#cbd5e1' },
      blueprint: { bg: '#0f172a', bg2: '#1e293b', frame: '#0284c7', accent: '#38bdf8', title: '#f0f9ff', subtitle: '#cbd5e1', grid: 'rgba(56,189,248,0.08)' },
      lab_dark: { bg: '#111827', bg2: '#1f2937', frame: '#f59e0b', accent: '#fbbf24', title: '#fef3c7', subtitle: '#cbd5e1', grid: 'rgba(251,191,36,0.06)' },
      bio_emerald: { bg: '#062c22', bg2: '#0b3b2e', frame: '#10b981', accent: '#34d399', title: '#ecfdf5', subtitle: '#cbd5e1', grid: 'rgba(52,211,153,0.07)' },
      matrix_code: { bg: '#090d16', bg2: '#111827', frame: '#8b5cf6', accent: '#a78bfa', title: '#f5f3ff', subtitle: '#cbd5e1', grid: 'rgba(167,139,250,0.07)' },
      clean_studio: { bg: '#1e293b', bg2: '#0f172a', frame: '#64748b', accent: '#f97316', title: '#f8fafc', subtitle: '#cbd5e1' },
    };
    const pal = THEME_PALETTES[themeKey] || THEME_PALETTES.neso_whiteboard;

    ctx.save();
    // Scene entry transition (first 0.45s)
    const entryT = Math.min(1, elapsedInScene / 0.45);
    const trans = currentScene.transition || 'fade';
    if (trans === 'slide' && entryT < 1) {
      ctx.translate((1 - entryT) * 140, 0);
      ctx.globalAlpha = entryT;
    } else if (trans === 'zoom' && entryT < 1) {
      const s = 0.94 + entryT * 0.06;
      ctx.translate(W / 2, H / 2);
      ctx.scale(s, s);
      ctx.translate(-W / 2, -H / 2);
      ctx.globalAlpha = entryT;
    } else if (entryT < 1) {
      ctx.globalAlpha = entryT;
    }

    // Dynamic themed gradient background
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, pal.bg);
    grad.addColorStop(1, pal.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Optional engineering/scientific grid
    if (pal.grid) {
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      for (let gx = 60; gx < W; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 60; gy < H; gy += 60) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
    }

    // Ruled Notebook Paper lines + double red margin for HANDWRITING mode
    if (isHandwriting) {
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 2;
      for (let ry = 180; ry < H - 40; ry += 58) {
        ctx.beginPath();
        ctx.moveTo(40, ry);
        ctx.lineTo(W - 40, ry);
        ctx.stroke();
      }
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(150, 0);
      ctx.lineTo(150, H);
      ctx.moveTo(160, 0);
      ctx.lineTo(160, H);
      ctx.stroke();
    }

    // Subtle themed frame
    ctx.strokeStyle = pal.frame;
    ctx.lineWidth = isLightSlide ? 8 : 14;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const headerX = isHandwriting ? 195 : 72;
    // Header badge + Scene Title
    ctx.fillStyle = pal.accent;
    ctx.font = isHandwriting ? 'bold 24px "Comic Sans MS", cursive' : 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      isHandwriting
        ? `Page ${sceneIdx + 1}/${scenes.length}  •  Handwritten Notes`
        : `SCENE ${sceneIdx + 1} OF ${scenes.length}  •  ${(video.subject || 'Lecture').toUpperCase()}`,
      headerX,
      70
    );

    ctx.fillStyle = pal.title;
    ctx.font = isHandwriting
      ? 'bold 46px "Segoe Script", "Comic Sans MS", cursive'
      : '800 44px system-ui, sans-serif';
    ctx.fillText(currentScene.sceneTitle.slice(0, 62), headerX, 130);

    if (isHandwriting) {
      // Hand-drawn red underline under title
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(headerX, 146);
      ctx.lineTo(Math.min(W - 100, headerX + currentScene.sceneTitle.length * 24), 146);
      ctx.stroke();
    }

    if (currentScene.objective && !isHandwriting) {
      ctx.fillStyle = pal.subtitle;
      ctx.font = '500 22px system-ui, sans-serif';
      ctx.fillText(`Goal: ${currentScene.objective.slice(0, 95)}`, headerX, 168);
    }

    const sType = currentScene.sceneType || 'board_teacher';

    if ((animStyle === 'textbook_diagram' || sType === 'textbook_diagram') && currentScene.diagramAsset?.assetUrl) {
      // 1. COMPOSITE ORIGINAL TEXTBOOK DIAGRAM WITH SMOOTH PAN/ZOOM & CALLOUT
      const img = imageCacheRef.current.get(currentScene.diagramAsset.assetUrl);
      const boxX = 72;
      const boxY = 192;
      const boxW = 1220;
      const boxH = 800;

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

      const cardX = 1330;
      const cardY = 192;
      const cardW = 520;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, 380, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.accent;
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
    } else if (animStyle === 'table_transform') {
      // 2. DBMS TABLE TRANSFORMATION RENDERER
      const beforeHeaders: string[] = Array.isArray(vd.beforeHeaders) ? vd.beforeHeaders : ['ID', 'Name', 'Course'];
      const beforeRows: any[][] = Array.isArray(vd.beforeRows) ? vd.beforeRows : [['101', 'Aarav', 'DBMS'], ['101', 'Aarav', 'OS']];
      const afterTables: any[] = Array.isArray(vd.afterTables) ? vd.afterTables : [];
      const steps: any[] = Array.isArray(vd.steps) ? vd.steps : [];
      const activeStep = Math.min(Math.max(0, steps.length - 1), beatIdx);
      const showNormalized = beatIdx > 0 || beatProgress > 0.35 || steps.length <= 1;

      const drawGridTable = (x: number, y: number, w: number, title: string, headers: string[], rows: any[][], highlightDup: boolean) => {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.strokeStyle = highlightDup ? '#f97316' : '#10b981';
        ctx.lineWidth = 3;
        const rowH = 54;
        const totalH = 56 + (rows.length + 1) * rowH;
        ctx.beginPath();
        ctx.roundRect(x, y, w, totalH, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = highlightDup ? '#fb923c' : '#34d399';
        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(String(title).slice(0, 38), x + 20, y + 38);

        const colW = w / Math.max(1, headers.length);
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(x + 2, y + 54, w - 4, rowH);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 21px system-ui, sans-serif';
        headers.forEach((h, ci) => ctx.fillText(String(h).slice(0, 14), x + 16 + ci * colW, y + 88));

        rows.slice(0, 4).forEach((row, ri) => {
          const ry = y + 54 + (ri + 1) * rowH;
          if (highlightDup && ri === 1) {
            ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
            ctx.fillRect(x + 2, ry, w - 4, rowH);
          }
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '500 20px system-ui, sans-serif';
          (Array.isArray(row) ? row : []).forEach((cell, ci) => {
            ctx.fillText(String(cell).slice(0, 14), x + 16 + ci * colW, ry + 34);
          });
        });
      };

      drawGridTable(72, 220, 740, vd.beforeTitle || 'Before Normalization', beforeHeaders, beforeRows, true);

      // Animated transformation arrow
      const arrowPulse = 0.65 + 0.35 * Math.sin(elapsedInScene * 4);
      ctx.strokeStyle = `rgba(56, 189, 248, ${arrowPulse})`;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(840, 420);
      ctx.lineTo(960, 420);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(980, 420);
      ctx.lineTo(950, 404);
      ctx.lineTo(950, 436);
      ctx.closePath();
      ctx.fill();

      if (showNormalized && afterTables.length > 0) {
        afterTables.slice(0, 2).forEach((tbl, ti) => {
          drawGridTable(1010, 210 + ti * 290, 820, tbl.name || `Normalized Table ${ti + 1}`, tbl.headers || [], tbl.rows || [], false);
        });
      }

      if (steps[activeStep]) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.beginPath();
        ctx.roundRect(72, 830, 1770, 110, 16);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(steps[activeStep].label || `Step ${activeStep + 1}`, 104, 875);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '500 22px system-ui, sans-serif';
        ctx.fillText(String(steps[activeStep].narrationSegment || currentScene.narration).slice(0, 110), 104, 916);
      }
    } else if (animStyle === 'array_simulation') {
      // 3. CS ARRAY & ALGORITHM SIMULATION RENDERER
      const arr: any[] = Array.isArray(vd.array) && vd.array.length > 0 ? vd.array : [4, 9, 15, 23, 31, 42, 58];
      const frames: any[] = Array.isArray(vd.frames) && vd.frames.length > 0 ? vd.frames : [{ low: 0, mid: Math.floor(arr.length / 2), high: arr.length - 1, note: currentScene.captions }];
      const frame = frames[Math.min(frames.length - 1, beatIdx)] || frames[0];
      const boxW = Math.min(180, Math.floor(1560 / arr.length) - 18);
      const totalW = arr.length * (boxW + 18);
      const startX = (W - totalW) / 2;
      const boxY = 390;

      if (vd.target !== undefined) {
        ctx.fillStyle = 'rgba(139, 92, 246, 0.25)';
        ctx.strokeStyle = '#a78bfa';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(72, 220, 360, 74, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f5f3ff';
        ctx.font = 'bold 28px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`Target: ${vd.target}`, 100, 267);
      }

      arr.forEach((val, idx) => {
        const bx = startX + idx * (boxW + 18);
        const inRange = typeof frame.low === 'number' && typeof frame.high === 'number' ? idx >= frame.low && idx <= frame.high : true;
        const isMid = idx === frame.mid || (Array.isArray(frame.highlightIndices) && frame.highlightIndices.includes(idx));

        ctx.fillStyle = isMid ? '#7c3aed' : inRange ? '#1e293b' : 'rgba(30,41,59,0.35)';
        ctx.strokeStyle = isMid ? '#fde047' : inRange ? '#8b5cf6' : '#475569';
        ctx.lineWidth = isMid ? 6 : 3;
        ctx.beginPath();
        ctx.roundRect(bx, boxY, boxW, 130, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = inRange || isMid ? '#ffffff' : '#64748b';
        ctx.font = 'bold 40px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(val), bx + boxW / 2, boxY + 78);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 20px monospace';
        ctx.fillText(`[${idx}]`, bx + boxW / 2, boxY + 165);

        const tags: string[] = [];
        if (idx === frame.low) tags.push('LOW');
        if (idx === frame.mid) tags.push('MID');
        if (idx === frame.high) tags.push('HIGH');
        if (tags.length > 0) {
          ctx.fillStyle = idx === frame.mid ? '#fde047' : '#38bdf8';
          ctx.font = 'bold 22px system-ui, sans-serif';
          ctx.fillText(tags.join('/'), bx + boxW / 2, boxY - 26);
        }
      });

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.roundRect(120, 700, 1680, 140, 18);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Step ${beatIdx + 1}: ${frame.note || 'Tracing pointers'}`, 156, 752);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '500 24px system-ui, sans-serif';
      ctx.fillText(String(frame.narrationSegment || currentScene.narration).slice(0, 108), 156, 800);
    } else if (animStyle === 'magnetic_flux') {
      // 4. ELECTRICAL TRANSFORMER & ANIMATED MAGNETIC FLUX RENDERER
      const steps: any[] = Array.isArray(vd.steps) ? vd.steps : [];
      const activeStep = Math.min(Math.max(0, steps.length - 1), beatIdx);

      // Laminated iron core frame
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 44;
      ctx.strokeRect(520, 260, 880, 420);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 6;
      ctx.strokeRect(498, 238, 924, 464);

      // Animated magnetic flux loops inside core
      const fluxPhase = elapsedInScene * 3.5;
      const fluxAlpha = 0.45 + 0.45 * Math.abs(Math.sin(fluxPhase));
      ctx.strokeStyle = `rgba(56, 189, 248, ${fluxAlpha})`;
      ctx.lineWidth = 5;
      ctx.setLineDash([22, 16]);
      ctx.lineDashOffset = -elapsedInScene * 90;
      ctx.strokeRect(520, 260, 880, 420);
      ctx.setLineDash([]);

      // Primary & Secondary Coils
      const drawCoils = (cx: number, turns: number, color: string, label: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 8;
        for (let t = 0; t < Math.min(10, turns); t++) {
          const cy = 310 + t * 34;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 46, 14, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = color;
        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, cx, 750);
      };
      drawCoils(520, Number(vd.primaryTurns) || 6, '#fb923c', `Primary Winding (${vd.primaryTurns || 6}T)`);
      drawCoils(1400, Number(vd.secondaryTurns) || 9, '#34d399', `Secondary Winding (${vd.secondaryTurns || 9}T)`);

      // Live AC Sine Wave on left
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let wx = 0; wx <= 280; wx += 6) {
        const wy = 470 + Math.sin(wx * 0.045 - elapsedInScene * 5) * 70;
        if (wx === 0) ctx.moveTo(110 + wx, wy);
        else ctx.lineTo(110 + wx, wy);
      }
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('AC Input Vp(t)', 140, 370);

      if (vd.formula) {
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 30px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(vd.formula).slice(0, 56), W / 2, 480);
      }

      if (steps[activeStep]) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.beginPath();
        ctx.roundRect(120, 815, 1680, 125, 16);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(steps[activeStep].label || `Stage ${activeStep + 1}`, 156, 862);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '500 22px system-ui, sans-serif';
        ctx.fillText(String(steps[activeStep].narrationSegment || currentScene.narration).slice(0, 108), 156, 906);
      }
    } else if (animStyle === 'process_cycle') {
      // 5. BIOLOGICAL / CHEMICAL PROCESS CYCLE RENDERER
      const stages: any[] = Array.isArray(vd.stages) && vd.stages.length > 0 ? vd.stages : [{ title: currentScene.sceneTitle, detail: currentScene.captions }];
      const activeStage = Math.min(stages.length - 1, beatIdx);

      if (vd.equation) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(180, 210, 1560, 68, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ecfdf5';
        ctx.font = 'bold 28px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(vd.equation).slice(0, 76), W / 2, 254);
      }

      const cx = W / 2;
      const cy = 530;
      const radius = 215;

      // Cycle ring & moving particles
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      for (let p = 0; p < 6; p++) {
        const ang = (elapsedInScene * 1.4 + (p * Math.PI) / 3) % (Math.PI * 2);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      stages.slice(0, 4).forEach((st, idx) => {
        const ang = -Math.PI / 2 + (idx * Math.PI * 2) / Math.min(4, stages.length);
        const sx = cx + Math.cos(ang) * 370 - 190;
        const sy = cy + Math.sin(ang) * 200 - 65;
        const isCurr = idx === activeStage;

        ctx.fillStyle = isCurr ? '#059669' : 'rgba(6, 44, 34, 0.92)';
        ctx.strokeStyle = isCurr ? '#fde047' : '#34d399';
        ctx.lineWidth = isCurr ? 5 : 3;
        ctx.beginPath();
        ctx.roundRect(sx, sy, 380, 130, 18);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(st.title || `Stage ${idx + 1}`).slice(0, 26), sx + 190, sy + 52);
        ctx.fillStyle = '#d1fae5';
        ctx.font = '500 20px system-ui, sans-serif';
        ctx.fillText(String(st.detail || '').slice(0, 32), sx + 190, sy + 94);
      });

      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.roundRect(120, 845, 1680, 95, 16);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(stages[activeStage]?.narrationSegment || currentScene.narration).slice(0, 112), 156, 902);
    } else if (animStyle === 'circuit_flow') {
      // 6. CIRCUIT & CURRENT FLOW RENDERER
      const comps: string[] = Array.isArray(vd.components) && vd.components.length > 0 ? vd.components : ['Source', 'Switch', 'Resistor', 'Load'];
      const steps: any[] = Array.isArray(vd.steps) ? vd.steps : [];
      const activeStep = Math.min(Math.max(0, steps.length - 1), beatIdx);

      // Closed circuit loop
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 8;
      ctx.strokeRect(300, 280, 1320, 420);

      // Animated current dots
      for (let d = 0; d < 12; d++) {
        const perim = ((elapsedInScene * 260 + d * 290) % 3480);
        let dx = 300, dy = 280;
        if (perim < 1320) { dx = 300 + perim; dy = 280; }
        else if (perim < 1740) { dx = 1620; dy = 280 + (perim - 1320); }
        else if (perim < 3060) { dx = 1620 - (perim - 1740); dy = 700; }
        else { dx = 300; dy = 700 - (perim - 3060); }
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(dx, dy, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      comps.slice(0, 4).forEach((c, idx) => {
        const pos = [
          { x: 190, y: 440 },
          { x: 860, y: 230 },
          { x: 1510, y: 440 },
          { x: 860, y: 650 },
        ][idx];
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(pos.x, pos.y, 220, 96, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(c).slice(0, 18), pos.x + 110, pos.y + 56);
      });

      if (vd.formula) {
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 38px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(vd.formula), W / 2, 500);
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.roundRect(120, 825, 1680, 105, 16);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '500 24px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(String(steps[activeStep]?.narrationSegment || currentScene.narration).slice(0, 110), 156, 888);
    } else if (animStyle === 'formula_derivation') {
      // 7. PROGRESSIVE FORMULA DERIVATION RENDERER (ADAPTS TO HANDWRITING & NESO WHITEBOARD)
      const steps: any[] = Array.isArray(vd.steps) && vd.steps.length > 0 ? vd.steps : [{ equation: currentScene.sceneTitle, meaning: currentScene.captions }];
      const activeStep = Math.min(steps.length - 1, beatIdx);
      const startX = isHandwriting ? 200 : 120;

      steps.slice(0, activeStep + 1).forEach((st, idx) => {
        const ry = 225 + idx * 145;
        const isCurr = idx === activeStep;
        ctx.fillStyle = isHandwriting
          ? isCurr
            ? 'rgba(220, 38, 38, 0.08)'
            : 'rgba(255, 255, 255, 0.6)'
          : isLightSlide
          ? isCurr
            ? '#eff6ff'
            : '#f8fafc'
          : isCurr
          ? 'rgba(249, 115, 22, 0.18)'
          : 'rgba(15, 23, 42, 0.72)';
        ctx.strokeStyle = isHandwriting ? (isCurr ? '#dc2626' : '#1d4ed8') : isCurr ? pal.accent : isLightSlide ? '#cbd5e1' : '#334155';
        ctx.lineWidth = isCurr ? 4 : 2;
        ctx.beginPath();
        ctx.roundRect(startX, ry, W - startX - 90, 118, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isHandwriting ? '#b91c1c' : isLightSlide ? (isCurr ? '#1d4ed8' : '#0f172a') : isCurr ? '#fde047' : '#f8fafc';
        ctx.font = isHandwriting ? 'bold 34px "Segoe Script", "Comic Sans MS", cursive' : 'bold 34px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(String(st.equation || st.label || '').slice(0, 58), startX + 36, ry + 54);
        ctx.fillStyle = isHandwriting ? '#1e3a8a' : isLightSlide ? '#475569' : '#cbd5e1';
        ctx.font = isHandwriting ? 'bold 22px "Comic Sans MS", cursive' : '500 22px system-ui, sans-serif';
        ctx.fillText(String(st.meaning || st.narrationSegment || '').slice(0, 96), startX + 36, ry + 94);
      });

      if (isHandwriting && playing && beatProgress < 0.75) {
        drawWritingPen(ctx, startX + 520, 275 + activeStep * 145, elapsedInScene);
      }
    } else if (animStyle === 'animated_flowchart' || sType === 'animated_flowchart') {
      // 8. STEP-BY-STEP FLOWCHART (ADAPTS TO HANDWRITING & NESO WHITEBOARD, NO CARTOON AVATAR)
      const blocks = currentScene.flowBlocks || [];
      const activeIdx = Math.min(Math.max(0, blocks.length - 1), beatIdx);
      const count = Math.max(1, Math.min(5, blocks.length));
      const blockW = Math.min(320, Math.floor((W - (isHandwriting ? 320 : 220)) / count) - 48);
      const blockH = 150;
      const gap = 52;
      const startX = isHandwriting ? 210 : 120;
      const centerY = 460;

      for (let i = 0; i <= activeIdx && i < blocks.length; i++) {
        const bx = startX + i * (blockW + gap);
        const by = centerY - blockH / 2;
        const isCurrent = i === activeIdx;

        if (i > 0) {
          ctx.strokeStyle = isHandwriting ? '#dc2626' : isLightSlide ? '#2563eb' : '#facc15';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(bx - gap + 6, centerY);
          ctx.lineTo(bx - 10, centerY);
          ctx.stroke();
          ctx.fillStyle = isHandwriting ? '#dc2626' : isLightSlide ? '#2563eb' : '#facc15';
          ctx.beginPath();
          ctx.moveTo(bx - 4, centerY);
          ctx.lineTo(bx - 18, centerY - 10);
          ctx.lineTo(bx - 18, centerY + 10);
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = isHandwriting
          ? isCurrent
            ? 'rgba(220, 38, 38, 0.1)'
            : '#fffdf7'
          : isLightSlide
          ? isCurrent
            ? '#2563eb'
            : '#eff6ff'
          : isCurrent
          ? '#ea580c'
          : '#1e3a2f';
        ctx.strokeStyle = isHandwriting ? (isCurrent ? '#dc2626' : '#1d4ed8') : isLightSlide ? '#2563eb' : isCurrent ? '#fde047' : '#86efac';
        ctx.lineWidth = isCurrent ? 5 : 3;
        ctx.beginPath();
        ctx.roundRect(bx, by, blockW, blockH, isHandwriting ? 10 : 18);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isHandwriting ? (isCurrent ? '#b91c1c' : '#1e3a8a') : isLightSlide ? (isCurrent ? '#ffffff' : '#0f172a') : '#ffffff';
        ctx.font = isHandwriting ? 'bold 24px "Comic Sans MS", cursive' : 'bold 25px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(blocks[i].label.slice(0, 22), bx + blockW / 2, by + 62);
        if (blocks[i].detail) {
          ctx.fillStyle = isHandwriting ? '#1e3a8a' : isLightSlide ? (isCurrent ? '#dbeafe' : '#475569') : '#e2e8f0';
          ctx.font = isHandwriting ? '500 19px "Comic Sans MS", cursive' : '500 20px system-ui, sans-serif';
          ctx.fillText(blocks[i].detail!.slice(0, 28), bx + blockW / 2, by + 106);
        }
      }

      if (blocks[activeIdx]) {
        ctx.fillStyle = isHandwriting ? 'rgba(220, 38, 38, 0.08)' : isLightSlide ? '#eff6ff' : 'rgba(0,0,0,0.45)';
        ctx.strokeStyle = isHandwriting ? '#fca5a5' : isLightSlide ? '#93c5fd' : 'transparent';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(startX, 665, W - startX - 90, 140, 16);
        ctx.fill();
        if (isLightSlide) ctx.stroke();
        ctx.fillStyle = isHandwriting ? '#b91c1c' : isLightSlide ? '#1d4ed8' : '#fde047';
        ctx.font = isHandwriting ? 'bold 24px "Comic Sans MS", cursive' : 'bold 24px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`Step ${activeIdx + 1}: ${blocks[activeIdx].label}`, startX + 32, 715);
        ctx.fillStyle = isHandwriting ? '#1e3a8a' : isLightSlide ? '#0f172a' : '#f8fafc';
        ctx.font = isHandwriting ? '500 23px "Comic Sans MS", cursive' : '500 24px system-ui, sans-serif';
        ctx.fillText((blocks[activeIdx].narrationSegment || '').slice(0, 95), startX + 32, 762);
      }

      if (isHandwriting && playing && beatProgress < 0.75) {
        drawWritingPen(ctx, startX + activeIdx * (blockW + gap) + blockW * 0.75, centerY + 20, elapsedInScene);
      }
    } else {
      // 9. NESO-STYLE CLEAN WHITEBOARD OR HANDWRITTEN NOTEBOOK PEN-WRITING
      const groups =
        currentScene.noteGroups && currentScene.noteGroups.length > 0
          ? currentScene.noteGroups
          : [{ points: [currentScene.sceneTitle, currentScene.captions || video.topic], narrationSegment: currentScene.narration }];

      const currentGIdx = Math.min(groups.length - 1, beatIdx);
      const supportImg = currentScene.assetUrl ? imageCacheRef.current.get(currentScene.assetUrl) : null;
      const startX = isHandwriting ? 200 : 96;
      const maxLineChars = supportImg ? 42 : 70;

      let cursorY = 238;
      let penTipX = startX;
      let penTipY = cursorY;

      for (let g = 0; g <= currentGIdx; g++) {
        const pts = groups[g].points || [];
        const isCurrentGroup = g === currentGIdx;
        const writeFrac = isCurrentGroup ? Math.min(1, beatProgress / 0.55) : 1;
        const totalChars = pts.reduce((a, p) => a + p.slice(0, maxLineChars).length, 0);
        let charsBudget = Math.floor(totalChars * writeFrac);

        for (let p = 0; p < pts.length; p++) {
          const lineText = `${isHandwriting ? '→' : '▪'}  ${pts[p].slice(0, maxLineChars)}`;
          if (isHandwriting) {
            if (isCurrentGroup && charsBudget <= 0) break;
            const visibleChars = isCurrentGroup ? Math.min(lineText.length, charsBudget + 3) : lineText.length;
            const drawn = lineText.slice(0, visibleChars);
            charsBudget -= pts[p].slice(0, maxLineChars).length;

            ctx.font = 'bold 34px "Segoe Script", "Comic Sans MS", cursive';
            ctx.fillStyle = isCurrentGroup ? '#1d4ed8' : '#1e3a8a';
            ctx.textAlign = 'left';
            ctx.fillText(drawn, startX, cursorY);

            if (isCurrentGroup && visibleChars < lineText.length) {
              const tw = ctx.measureText(drawn).width;
              penTipX = startX + tw + 6;
              penTipY = cursorY - 6;
            } else if (isCurrentGroup) {
              penTipX = startX + ctx.measureText(drawn).width + 6;
              penTipY = cursorY - 6;
            }
            cursorY += 58;
          } else {
            // Neso Academy clean whiteboard style (no cartoon teacher!)
            if (isCurrentGroup && p > Math.max(0, Math.ceil(writeFrac * pts.length) - 1)) break;
            if (isCurrentGroup) {
              ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
              ctx.beginPath();
              ctx.roundRect(startX - 18, cursorY - 38, supportImg ? 1120 : 1720, 56, 10);
              ctx.fill();
            }
            ctx.fillStyle = isCurrentGroup ? '#dc2626' : '#2563eb';
            ctx.font = 'bold 30px system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText('▪', startX, cursorY);

            ctx.fillStyle = isCurrentGroup ? '#0f172a' : '#334155';
            ctx.font = isCurrentGroup ? 'bold 31px system-ui, sans-serif' : '500 29px system-ui, sans-serif';
            ctx.fillText(pts[p].slice(0, maxLineChars), startX + 36, cursorY);
            cursorY += 68;
          }
        }
        cursorY += isHandwriting ? 20 : 22;
      }

      if (supportImg) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(1300, 220, 540, 540, 20);
        ctx.clip();
        ctx.drawImage(supportImg, 1300, 220, 540, 540);
        ctx.restore();
      }

      // Bottom explanation callout bar
      const explainText = (groups[currentGIdx]?.narrationSegment || currentScene.narration).slice(0, 105);
      ctx.fillStyle = isHandwriting
        ? 'rgba(220, 38, 38, 0.08)'
        : isLightSlide
        ? 'rgba(37, 99, 235, 0.08)'
        : 'rgba(16, 185, 129, 0.22)';
      ctx.strokeStyle = isHandwriting ? '#fca5a5' : isLightSlide ? '#93c5fd' : 'transparent';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(startX - 10, 845, W - startX - 70, 92, 14);
      ctx.fill();
      if (isLightSlide) ctx.stroke();

      ctx.fillStyle = isHandwriting ? '#b91c1c' : isLightSlide ? '#1e40af' : '#fefce8';
      ctx.font = isHandwriting ? 'bold 25px "Comic Sans MS", cursive' : '600 25px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(explainText, startX + 22, 900);

      if (isHandwriting && playing && beatProgress < 0.75) {
        drawWritingPen(ctx, penTipX, penTipY, elapsedInScene);
      }
    }
    ctx.restore();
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

  const sceneDurations = scenes.map((s) => Math.max(8, s?.duration || 16));
  const totalDurationSec = Math.max(1, sceneDurations.reduce((a, b) => a + b, 0));
  const elapsedBeforeCurrent = sceneDurations.slice(0, sceneIdx).reduce((a, b) => a + b, 0);
  const currentGlobalSec = Math.min(totalDurationSec, elapsedBeforeCurrent + Math.min(sceneDuration, elapsedInScene));
  const totalProgress = (currentGlobalSec / totalDurationSec) * 100;

  function formatTime(sec: number) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function getSceneAtGlobalSec(targetSec: number) {
    const clamped = Math.max(0, Math.min(totalDurationSec - 0.01, targetSec));
    let acc = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = sceneDurations[i];
      if (clamped < acc + dur || i === scenes.length - 1) {
        return { idx: i, offset: Math.max(0, clamped - acc), dur };
      }
      acc += dur;
    }
    return { idx: 0, offset: 0, dur: sceneDurations[0] || 16 };
  }

  function seekToGlobalSec(targetSec: number) {
    if (scenes.length === 0) return;
    const clamped = Math.max(0, Math.min(totalDurationSec - 0.05, targetSec));
    const { idx, offset, dur } = getSceneAtGlobalSec(clamped);
    const targetBeats = getSceneBeats(scenes[idx]);
    const bCount = Math.max(1, targetBeats.length);
    const exactBeatPos = (offset / Math.max(1, dur)) * bCount;
    const nextBeatIdx = Math.min(bCount - 1, Math.floor(exactBeatPos));
    const nextBeatProg = Math.min(1, Math.max(0, exactBeatPos - nextBeatIdx));

    stopSpeech();
    setSceneIdx(idx);
    setElapsedInScene(offset);
    setBeatIdx(nextBeatIdx);
    setBeatProgress(nextBeatProg);
  }

  function seekToClientX(clientX: number) {
    const bar = timelineRef.current;
    if (!bar || scenes.length === 0) return;
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    seekToGlobalSec(pct * totalDurationSec);
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekToGlobalSec(currentGlobalSec - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekToGlobalSec(currentGlobalSec + 5);
      } else if (e.key === 'f' || e.key === 'F') {
        if (!containerRef.current) return;
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else containerRef.current.requestFullscreen().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentGlobalSec, totalDurationSec, scenes.length]);

  function updateHoverFromClientX(clientX: number) {
    const bar = timelineRef.current;
    if (!bar || scenes.length === 0) return;
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    setHoverPct(pct * 100);
    setHoverSec(pct * totalDurationSec);
  }

  const hoveredSceneInfo = hoverSec !== null ? getSceneAtGlobalSec(hoverSec) : null;
  const vStatus = video.verificationStatus || 'Not verified';
  const isVerified = vStatus.toLowerCase() === 'textbook verified';
  const isPartial = vStatus.toLowerCase() === 'partially verified';
  const isHtmlAnimation =
    video.presentationMode === 'html_animation' ||
    currentScene?.theme === 'html_stage' ||
    Boolean(currentScene?.visualData?.htmlAnimation);

  const htmlAnimSpec = (() => {
    const raw = currentScene?.visualData?.htmlAnimation;
    if (raw && Array.isArray(raw.nodes) && raw.nodes.length > 0) return raw;
    // Synthesize safe HTML animated nodes from any scene structure
    const vd = currentScene?.visualData || {};
    const nodes =
      (currentScene?.flowBlocks || []).map((b) => ({
        title: b.label,
        detail: b.detail || '',
        narrationSegment: b.narrationSegment || '',
      })) ||
      [];
    if (nodes.length > 0) return { layout: 'flow_pipeline', badge: 'Animated Flow', nodes };
    if (Array.isArray(vd.steps) && vd.steps.length > 0) {
      return {
        layout: 'flow_pipeline',
        badge: 'Step-by-Step Animation',
        nodes: vd.steps.map((s: any, i: number) => ({
          title: s.label || s.equation || `Step ${i + 1}`,
          detail: s.meaning || s.narrationSegment || '',
        })),
      };
    }
    if (Array.isArray(vd.stages) && vd.stages.length > 0) {
      return {
        layout: 'orbit_cycle',
        badge: 'Process Cycle Animation',
        centerTitle: video.topic,
        nodes: vd.stages.map((s: any) => ({ title: s.title, detail: s.detail || '' })),
      };
    }
    const pts = (currentScene?.noteGroups || []).flatMap((g) => g.points || []);
    return {
      layout: 'pulse_architecture',
      badge: 'Interactive HTML5 Animation',
      centerTitle: currentScene?.sceneTitle || video.topic,
      nodes: (pts.length > 0 ? pts : [currentScene?.captions || video.topic]).slice(0, 4).map((p, i) => ({
        title: `Concept ${i + 1}`,
        detail: p,
      })),
    };
  })();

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

      <div className="relative bg-black group/video">
        {isHtmlAnimation ? (
          <div
            onClick={() => {
              if (playing) {
                setPlaying(false);
                stopSpeech();
              } else {
                setPlaying(true);
              }
            }}
            className="w-full aspect-video relative overflow-hidden cursor-pointer bg-gradient-to-br from-slate-950 via-indigo-950/90 to-slate-900 p-6 sm:p-10 flex flex-col justify-between select-none"
          >
            {/* Animated subtle background grid & glow */}
            <div
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 20% 25%, rgba(249,115,22,0.45), transparent 45%), radial-gradient(circle at 80% 75%, rgba(168,85,247,0.45), transparent 45%), linear-gradient(rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.12) 1px, transparent 1px)',
                backgroundSize: '100% 100%, 100% 100%, 44px 44px, 44px 44px',
              }}
            />

            {/* Scene Header */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-orange-500/20 border border-orange-400/40 text-orange-300">
                  <span className="w-2 h-2 rounded-full bg-orange-400 animate-ping" />
                  HTML5 Animation • Scene {sceneIdx + 1}/{scenes.length}
                </span>
                <h3 className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-white mt-2">
                  {currentScene.sceneTitle}
                </h3>
                {currentScene.objective && (
                  <p className="text-xs sm:text-sm text-slate-300 mt-0.5">{currentScene.objective}</p>
                )}
              </div>
              {htmlAnimSpec.badge && (
                <span className="px-3 py-1 rounded-xl bg-purple-500/20 border border-purple-400/40 text-xs font-bold text-purple-200">
                  {htmlAnimSpec.badge}
                </span>
              )}
            </div>

            {/* Animated SVG Flow & Interactive Node Stage */}
            <div className="relative z-10 my-auto py-4">
              {htmlAnimSpec.centerTitle && htmlAnimSpec.layout !== 'flow_pipeline' && (
                <div className="flex justify-center mb-4">
                  <div className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-orange-500/30 to-purple-500/30 border border-orange-400/50 text-sm sm:text-base font-extrabold text-white shadow-lg animate-pulse">
                    {htmlAnimSpec.centerTitle}
                  </div>
                </div>
              )}

              <div
                className={`grid gap-3 sm:gap-4 items-center ${
                  (htmlAnimSpec.nodes || []).length <= 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : (htmlAnimSpec.nodes || []).length === 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                }`}
              >
                {(htmlAnimSpec.nodes || []).slice(0, 4).map((node: any, idx: number) => {
                  const isActive = idx === Math.min((htmlAnimSpec.nodes || []).length - 1, beatIdx);
                  const isRevealed = idx <= beatIdx;
                  return (
                    <div
                      key={idx}
                      className={`relative rounded-2xl p-3.5 sm:p-4 border transition-all duration-500 ${
                        isActive
                          ? 'bg-gradient-to-br from-orange-500/25 to-purple-600/25 border-orange-400 ring-2 ring-orange-400/60 scale-[1.03] shadow-xl shadow-orange-500/20 opacity-100 translate-y-0'
                          : isRevealed
                          ? 'bg-slate-900/80 border-slate-700 opacity-90 translate-y-0'
                          : 'bg-slate-900/40 border-slate-800/70 opacity-35 translate-y-2'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center ${
                            isActive ? 'bg-orange-500 text-white animate-bounce' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-bold uppercase text-orange-300 animate-pulse">
                            Active Step
                          </span>
                        )}
                      </div>
                      <div className="mb-2">
                        <AnimatedRealWorldEntity
                          entityType={node.entityType}
                          text={`${video.topic} ${currentScene.sceneTitle} ${node.title} ${node.detail || ''}`}
                          active={isActive}
                        />
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-white leading-snug text-center">
                        {node.title}
                      </div>
                      {node.detail && (
                        <div className="text-[11px] sm:text-xs text-slate-300 mt-1 leading-relaxed text-center">
                          {node.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative z-10 h-6" />
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            width={1920}
            height={1080}
            onClick={() => {
              if (playing) {
                setPlaying(false);
                stopSpeech();
              } else {
                setPlaying(true);
              }
            }}
            className="w-full aspect-video block cursor-pointer"
          />
        )}
        {/* Centered Play / Pause Button Overlay */}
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
          aria-label={playing ? 'Pause video' : 'Play video'}
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full bg-black/65 hover:bg-orange-500 text-white border-2 border-white/80 flex items-center justify-center shadow-2xl transition-opacity cursor-pointer ${
            playing ? 'opacity-0 group-hover/video:opacity-100' : 'opacity-100'
          }`}
        >
          {playing ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7 ml-0.5" />}
        </button>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-black/70 border border-slate-700 text-[10px] font-bold text-orange-300 flex items-center gap-1 pointer-events-none">
          <Video className="w-3 h-3" /> 1080p 16:9 HD
        </span>
        {showCaptions && activeBeatText && (
          <div
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.82)', color: '#ffffff' }}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[92%] px-4 py-2 rounded-xl border border-white/15 text-center text-xs sm:text-sm font-medium shadow-lg pointer-events-none z-10"
          >
            {activeBeatText}
          </div>
        )}
      </div>

      {/* Interactive Timeline Scrubber (2 distinct colors: completed vs remaining) */}
      <div className="px-4 pt-3 pb-1 space-y-1.5 select-none">
        <div
          ref={timelineRef}
          role="slider"
          aria-label="Video timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDurationSec)}
          aria-valuenow={Math.round(currentGlobalSec)}
          onPointerDown={(e) => {
            setIsScrubbing(true);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            seekToClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            updateHoverFromClientX(e.clientX);
            if (isScrubbing) seekToClientX(e.clientX);
          }}
          onPointerUp={() => setIsScrubbing(false)}
          onPointerLeave={() => {
            setHoverSec(null);
            setIsScrubbing(false);
          }}
          style={{ backgroundColor: '#475569' }}
          className="relative h-3 w-full rounded-full cursor-pointer group flex items-center overflow-visible"
        >
          {/* Completed duration color */}
          <div
            className="h-full rounded-l-full transition-all duration-75"
            style={{
              width: `${Math.min(100, totalProgress)}%`,
              backgroundColor: '#f97316',
            }}
          />
          {/* Scene boundary dividers */}
          {sceneDurations.slice(0, -1).map((_, idx) => {
            const leftPct = (sceneDurations.slice(0, idx + 1).reduce((a, b) => a + b, 0) / totalDurationSec) * 100;
            return (
              <span
                key={idx}
                className="absolute top-0 bottom-0 w-0.5 bg-slate-950/70 pointer-events-none"
                style={{ left: `${leftPct}%` }}
              />
            );
          })}
          {/* Scrubber thumb */}
          <span
            className="absolute w-4 h-4 rounded-full bg-orange-400 border-2 border-white shadow -translate-x-1/2 group-hover:scale-125 transition-transform pointer-events-none"
            style={{ left: `${Math.min(100, totalProgress)}%` }}
          />
          {/* Hover timestamp & scene preview */}
          {hoverSec !== null && hoveredSceneInfo && (
            <div
              className="absolute -top-9 -translate-x-1/2 px-2 py-1 rounded-md bg-slate-950 border border-slate-700 text-[10px] font-bold text-slate-100 whitespace-nowrap pointer-events-none shadow-lg z-20"
              style={{ left: `${hoverPct}%` }}
            >
              {formatTime(hoverSec)} • Scene {hoveredSceneInfo.idx + 1}:{' '}
              {(scenes[hoveredSceneInfo.idx]?.sceneTitle || '').slice(0, 26)}
            </div>
          )}
        </div>
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 tabular-nums">
          <span>
            {formatTime(currentGlobalSec)} / {formatTime(totalDurationSec)}
          </span>
          <span>
            Scene {sceneIdx + 1} of {scenes.length}
          </span>
        </div>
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
