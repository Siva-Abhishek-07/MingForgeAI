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

export type VideoStylePreset = 'chalkboard' | 'editorial' | 'tech-grid' | 'vibrant';

const STYLE_THEMES: Record<
  VideoStylePreset,
  { bg: string; grid: string; text: string; accent: string; secondary: string; card: string }
> = {
  chalkboard: {
    bg: '#142e1f',
    grid: 'rgba(255, 255, 255, 0.06)',
    text: '#fefce8',
    accent: '#facc15',
    secondary: '#86efac',
    card: '#1c422c',
  },
  editorial: {
    bg: '#faf6ef',
    grid: 'rgba(24, 24, 27, 0.06)',
    text: '#18181b',
    accent: '#ea580c',
    secondary: '#7e22ce',
    card: '#ffffff',
  },
  'tech-grid': {
    bg: '#090f1e',
    grid: 'rgba(56, 189, 248, 0.09)',
    text: '#f8fafc',
    accent: '#f97316',
    secondary: '#38bdf8',
    card: '#131d36',
  },
  vibrant: {
    bg: '#14092a',
    grid: 'rgba(168, 85, 247, 0.14)',
    text: '#ffffff',
    accent: '#fb923c',
    secondary: '#e879f9',
    card: '#231147',
  },
};

function drawPerson(
  ctx: CanvasRenderingContext2D,
  {
    x,
    y,
    scale = 1,
    shirtColor,
    skinColor,
    hairColor,
    isSpeaking,
    blink,
    pointAngle = -0.3,
    headTilt = 0,
    leftArmAngle = 0.25,
    hasPointer = false,
    pointerColor = '#facc15',
    isChild = false,
  }: {
    x: number;
    y: number;
    scale?: number;
    shirtColor: string;
    skinColor: string;
    hairColor: string;
    isSpeaking: boolean;
    blink: boolean;
    pointAngle?: number;
    headTilt?: number;
    leftArmAngle?: number;
    hasPointer?: boolean;
    pointerColor?: string;
    isChild?: boolean;
  }
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Subtle drop shadow under character
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, isChild ? 72 : 84, 28, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs (subtle walking stance)
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, isChild ? 58 : 70);
  ctx.lineTo(-13, isChild ? 70 : 82);
  ctx.moveTo(10, isChild ? 58 : 70);
  ctx.lineTo(13, isChild ? 70 : 82);
  ctx.stroke();

  // Back / Left arm
  ctx.save();
  ctx.translate(-18, 28);
  ctx.rotate(leftArmAngle);
  ctx.strokeStyle = shirtColor;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-10, 26);
  ctx.stroke();
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(-11, 29, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Torso / shirt
  ctx.fillStyle = shirtColor;
  ctx.beginPath();
  ctx.roundRect(-24, 18, 48, isChild ? 44 : 56, 14);
  ctx.fill();

  // White collar accent for teacher
  if (!isChild) {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-10, 18);
    ctx.lineTo(0, 28);
    ctx.lineTo(10, 18);
    ctx.closePath();
    ctx.fill();
  }

  // Pointing arm + optional pointer stick
  ctx.save();
  ctx.translate(18, 28);
  ctx.rotate(pointAngle);
  ctx.strokeStyle = shirtColor;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(38, -8);
  ctx.stroke();
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(41, -9, 6, 0, Math.PI * 2);
  ctx.fill();

  if (hasPointer) {
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(43, -10);
    ctx.lineTo(84, -20);
    ctx.stroke();

    ctx.fillStyle = pointerColor;
    ctx.beginPath();
    ctx.arc(86, -21, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Head with natural tilt
  ctx.save();
  ctx.translate(0, -6);
  ctx.rotate(headTilt);

  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(0, 0, isChild ? 20 : 23, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = hairColor;
  ctx.beginPath();
  ctx.arc(0, -6, isChild ? 20 : 23, Math.PI, 0);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#0f172a';
  if (blink) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(-4, -2);
    ctx.moveTo(4, -2);
    ctx.lineTo(10, -2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-7, -2, 2.7, 0, Math.PI * 2);
    ctx.arc(7, -2, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated speaking mouth
  ctx.fillStyle = '#9f1239';
  if (isSpeaking) {
    ctx.beginPath();
    ctx.ellipse(0, 9, 5.5, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 7, 5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

export function VideoOverviewPlayer({
  video,
  stylePreset = 'chalkboard',
}: {
  video: VideoOverviewData;
  stylePreset?: VideoStylePreset;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);

  const [sceneIdx, setSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [elapsedInScene, setElapsedInScene] = useState(0);
  const [narrationOn, setNarrationOn] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);
  const [voiceStatus, setVoiceStatus] = useState<string>('');
  const [isSpeakingNow, setIsSpeakingNow] = useState(false);

  const scenes = video.scenes || [];
  const currentScene = scenes[sceneIdx];
  const sceneDuration = Math.max(5, currentScene?.duration || 12);
  const theme = STYLE_THEMES[stylePreset] || STYLE_THEMES.chalkboard;

  function playSoftCue() {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      gain.gain.setValueAtTime(0.04, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {}
  }

  function stopSpeech() {
    setIsSpeakingNow(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function pickNaturalVoice(voices: SpeechSynthesisVoice[], targetLang: string) {
    const langMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(targetLang));
    const pool = langMatches.length > 0 ? langMatches : voices;

    const scoreVoice = (v: SpeechSynthesisVoice) => {
      const n = v.name.toLowerCase();
      if (n.includes('natural') || n.includes('online')) return 100;
      if (n.includes('google')) return 85;
      if (/aria|jenny|guy|neerja|prabhat|samantha|daniel|rishi|zira/.test(n)) return 65;
      if (!v.localService) return 50;
      return 10;
    };

    return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
  }

  function speakScene(scene: VideoScene | undefined) {
    if (!narrationOn || !scene) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceStatus('Speech unavailable on this browser');
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      synth.resume();

      const rawText = scene.narration || scene.captions || scene.sceneTitle;
      const cleanText = rawText.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim();

      const utter = new SpeechSynthesisUtterance(cleanText);
      utterRef.current = utter; // Prevent Chrome GC from cutting off speech
      utter.volume = 1;
      utter.pitch = 1.04;
      utter.rate = Math.max(0.5, Math.min(2, speed * 0.96));

      const targetLang = video.language === 'Hindi' ? 'hi' : video.language === 'Telugu' ? 'te' : 'en';
      const matched = pickNaturalVoice(synth.getVoices(), targetLang);
      if (matched) utter.voice = matched;

      utter.onstart = () => {
        setIsSpeakingNow(true);
        setVoiceStatus(`Audio: ${matched?.name || 'System Voice'}`);
      };
      utter.onend = () => setIsSpeakingNow(false);
      utter.onerror = () => {
        setIsSpeakingNow(false);
        setVoiceStatus('Tap Play again to enable audio');
      };

      synth.speak(utter);
    } catch {
      setVoiceStatus('Audio unavailable');
    }
  }

  useEffect(() => {
    setSceneIdx(0);
    setElapsedInScene(0);
    setPlaying(false);
    stopSpeech();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    return () => stopSpeech();
  }, [video.title]);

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
            playSoftCue();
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

  // 60fps HTML5 Canvas renderer with real-life animated Tutor / Child characters
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentScene) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const logicalW = 960;
    const logicalH = 360;
    const pixelScale = Math.max(2, Math.min(3, typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2));
    if (canvas.width !== logicalW * pixelScale || canvas.height !== logicalH * pixelScale) {
      canvas.width = logicalW * pixelScale;
      canvas.height = logicalH * pixelScale;
    }

    const w = logicalW;
    const h = logicalH;
    ctx.save();
    ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const progress = Math.min(1, elapsedInScene / sceneDuration);
    const nodes = currentScene.visualData?.nodes || [video.topic];
    const activeNodeIdx = Math.min(nodes.length - 1, Math.floor(progress * nodes.length));
    const mouthOpen = (playing || isSpeakingNow) && Math.sin(elapsedInScene * 14) > 0;
    const blink = Math.floor(elapsedInScene * 1.5) % 9 === 0 && (elapsedInScene * 1.5) % 1 < 0.15;

    // 1. Background per style
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);

    if (stylePreset === 'chalkboard') {
      // Classroom wall + green blackboard on the right
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#142e1f';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(190, 20, w - 210, h - 40, 10);
      ctx.fill();
      ctx.stroke();
    } else if (stylePreset === 'editorial') {
      // Warm study room + desk at bottom
      ctx.fillStyle = '#faf6ef';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e7dcc8';
      ctx.fillRect(0, h - 55, w, 55);
    } else if (stylePreset === 'tech-grid') {
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      const offset = (elapsedInScene * 18) % 40;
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
    } else if (stylePreset === 'vibrant') {
      const orbX = w * 0.6 + Math.sin(elapsedInScene * 1.2) * 80;
      const grad = ctx.createRadialGradient(orbX, h * 0.45, 10, orbX, h * 0.45, 210);
      grad.addColorStop(0, 'rgba(232, 121, 249, 0.28)');
      grad.addColorStop(1, 'rgba(20, 9, 42, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Real-Life Moving Characters + Ambient Particles!
    for (let p = 0; p < 16; p++) {
      const px = ((p * 97 + elapsedInScene * (12 + (p % 4) * 5)) % w);
      const py = ((p * 61 + Math.sin(elapsedInScene + p) * 14) % h);
      ctx.fillStyle = stylePreset === 'editorial' ? 'rgba(234,88,12,0.12)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(px, py, 2 + (p % 2), 0, Math.PI * 2);
      ctx.fill();
    }

    const walkCycle = playing ? elapsedInScene * 2.2 : 0.4;
    const teacherGlideX = 88 + Math.sin(walkCycle * 0.6) * 24;
    const walkBob = playing ? Math.abs(Math.sin(walkCycle * 2.2)) * 4 : 0;
    const headTilt = Math.sin(elapsedInScene * 2.1) * 0.06;
    const leftArmAngle = 0.2 + Math.sin(elapsedInScene * 2.8) * 0.18;
    const pointAngle = -0.35 + (activeNodeIdx * 0.12) + Math.sin(elapsedInScene * 3.2) * 0.1;

    if (stylePreset === 'editorial') {
      // Mentor moving & explaining to a nodding child/student
      drawPerson(ctx, {
        x: teacherGlideX - 10,
        y: 228 - walkBob,
        scale: 1.05,
        shirtColor: '#ea580c',
        skinColor: '#f1c27d',
        hairColor: '#1e293b',
        isSpeaking: mouthOpen,
        blink,
        pointAngle,
        headTilt,
        leftArmAngle,
        hasPointer: true,
        pointerColor: '#7e22ce',
      });
      drawPerson(ctx, {
        x: 168,
        y: 248,
        scale: 0.85,
        shirtColor: '#7e22ce',
        skinColor: '#f1c27d',
        hairColor: '#334155',
        isSpeaking: false,
        blink,
        pointAngle: 0.35,
        headTilt: Math.sin(elapsedInScene * 1.8) * 0.08,
        isChild: true,
      });
    } else {
      // Teacher walking & gesturing at blackboard / AI stage
      drawPerson(ctx, {
        x: teacherGlideX,
        y: 228 - walkBob,
        scale: 1.12,
        shirtColor: stylePreset === 'chalkboard' ? '#0284c7' : '#f97316',
        skinColor: '#f1c27d',
        hairColor: '#1e293b',
        isSpeaking: mouthOpen,
        blink,
        pointAngle,
        headTilt,
        leftArmAngle,
        hasPointer: true,
        pointerColor: theme.accent,
      });
    }

    // 3. Board / Stage Content (shifted right so teacher never overlaps)
    const boardLeft = 215;
    const boardW = w - boardLeft - 25;
    const boardCenterX = boardLeft + boardW / 2;
    const fontFamily = stylePreset === 'chalkboard' ? 'Georgia, serif' : 'system-ui, sans-serif';

    ctx.fillStyle = theme.accent;
    ctx.font = `bold 12px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      `SCENE ${sceneIdx + 1} / ${scenes.length}  •  ${currentScene.visualType.toUpperCase()}`,
      boardLeft + 16,
      50
    );

    // Scene transition envelope: crisp fade/slide in over first 0.45s, subtle fade-out in last 0.25s
    const timeRemaining = Math.max(0, sceneDuration - elapsedInScene);
    const enterAlpha = Math.min(1, elapsedInScene / 0.35);
    const exitAlpha = timeRemaining < 0.25 ? Math.max(0.15, timeRemaining / 0.25) : 1;
    const sceneAlpha = enterAlpha * exitAlpha;
    const easeOutBack = (t: number) => {
      const clamped = Math.max(0, Math.min(1, t));
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
    };
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

    const titleSlide = (1 - easeOutCubic(elapsedInScene / 0.4)) * 14;
    ctx.save();
    ctx.globalAlpha = sceneAlpha;
    ctx.fillStyle = theme.text;
    ctx.font = `800 22px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(currentScene.sceneTitle, boardCenterX, 88 + titleSlide, boardW - 32);
    ctx.restore();

    // 4. Concept Nodes on the Board with staggered spring-pop & glowing pulse halo
    const count = Math.min(3, nodes.length);
    const cardW = count <= 2 ? 210 : 180;
    const cardH = 66;
    const gap = 28;
    const totalW = count * cardW + (count - 1) * gap;
    const startX = boardCenterX - totalW / 2;
    const centerY = 185;

    for (let i = 0; i < count; i++) {
      const x = startX + i * (cardW + gap);
      const isActive = i === activeNodeIdx;
      const nodeDelay = i * 0.18;
      const popRaw = Math.max(0, Math.min(1, (elapsedInScene - nodeDelay) / 0.48));
      const popScale = elapsedInScene < nodeDelay ? 0.01 : easeOutBack(popRaw);
      const nodeAlpha = sceneAlpha * Math.min(1, Math.max(0, (elapsedInScene - nodeDelay) / 0.25));
      const bounce = isActive ? Math.sin(elapsedInScene * 4) * 4 : 0;
      const activeScale = isActive ? 1 + Math.sin(elapsedInScene * 5) * 0.035 : 1;
      const combinedScale = popScale * activeScale;
      const y = centerY - cardH / 2 + bounce;

      if (i < count - 1) {
        const arrowProg = Math.max(0, Math.min(1, progress * count - i));
        const lineStart = x + cardW + 4;
        const lineEnd = lineStart + (gap - 8) * easeOutCubic(arrowProg);
        ctx.save();
        ctx.globalAlpha = sceneAlpha;
        ctx.strokeStyle = theme.secondary;
        ctx.lineWidth = 2.5;
        if (stylePreset === 'chalkboard') ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(lineStart, centerY);
        ctx.lineTo(lineEnd, centerY);
        ctx.stroke();
        ctx.setLineDash([]);
        if (arrowProg > 0.25) {
          ctx.fillStyle = theme.secondary;
          ctx.beginPath();
          ctx.moveTo(lineEnd + 2, centerY);
          ctx.lineTo(lineEnd - 5, centerY - 4);
          ctx.lineTo(lineEnd - 5, centerY + 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      const radius = stylePreset === 'vibrant' ? 28 : stylePreset === 'editorial' ? 6 : 12;
      const cxNode = x + cardW / 2;
      const cyNode = y + cardH / 2;

      ctx.save();
      ctx.globalAlpha = nodeAlpha;
      ctx.translate(cxNode, cyNode);
      ctx.scale(combinedScale, combinedScale);

      // Glowing pulse halo around active concept card
      if (isActive && popRaw > 0.6) {
        const pulse = (Math.sin(elapsedInScene * 5) + 1) * 0.5;
        ctx.save();
        ctx.globalAlpha = nodeAlpha * (0.28 - pulse * 0.14);
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 4 + pulse * 4;
        ctx.beginPath();
        ctx.roundRect(-cardW / 2 - 4, -cardH / 2 - 4, cardW + 8, cardH + 8, radius + 3);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = isActive ? theme.accent : theme.card;
      ctx.strokeStyle = isActive ? theme.text : theme.secondary;
      ctx.lineWidth = isActive ? 2.5 : 1.5;
      if (stylePreset === 'chalkboard') ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, radius);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isActive ? '#ffffff' : theme.text;
      ctx.font = `${isActive ? '700' : '600'} 13px ${fontFamily}`;
      ctx.textAlign = 'center';
      const label = nodes[i].length > 21 ? `${nodes[i].slice(0, 19)}…` : nodes[i];
      ctx.fillText(label, 0, 4, cardW - 14);
      ctx.restore();
    }

    if (currentScene.visualData?.definition) {
      const defProg = easeOutCubic((elapsedInScene - 0.35) / 0.45);
      const defSlide = (1 - defProg) * 16;
      ctx.save();
      ctx.globalAlpha = sceneAlpha * defProg;
      ctx.fillStyle = theme.card;
      ctx.strokeStyle = theme.secondary;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boardCenterX - 240, 260 + defSlide, 480, 42, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = `500 12.5px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(currentScene.visualData.definition.slice(0, 74), boardCenterX, 286 + defSlide, 455);
      ctx.restore();
    }
    ctx.restore();
  }, [currentScene, elapsedInScene, isSpeakingNow, playing, sceneDuration, sceneIdx, scenes.length, stylePreset, theme, video.topic]);

  function handlePlayPause() {
    if (playing) {
      setPlaying(false);
      stopSpeech();
    } else {
      setPlaying(true);
      playSoftCue();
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
    playSoftCue();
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
        <canvas ref={canvasRef} width={1920} height={720} className="w-full h-auto block" />
        <span className="absolute top-2.5 right-3 px-2 py-0.5 rounded bg-black/60 border border-slate-700 text-[10px] font-bold text-orange-300">
          HD 1080p+
        </span>

        {showCaptions && (
          <div className="px-4 py-2.5 bg-black/75 border-t border-slate-800 text-center text-xs sm:text-sm text-slate-100">
            {currentScene.captions || currentScene.narration}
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
          {voiceStatus && <span className="text-[11px] text-[var(--text-muted)] ml-1">{voiceStatus}</span>}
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
              if (!next) {
                stopSpeech();
                setVoiceStatus('Voice muted');
              } else if (playing) {
                speakScene(currentScene);
              }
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
