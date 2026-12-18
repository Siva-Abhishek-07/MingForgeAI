'use client';

import React from 'react';
import { Clapperboard } from 'lucide-react';

export interface VideoSceneTable {
  name: string;
  columns: string[];
  rows: string[][];
}

export interface VideoScene {
  sceneTitle: string;
  narration: string;
  captions: string;
  visualType: string;
  visualData: {
    nodes?: string[];
    highlight?: string;
    definition?: string;
    analogy?: string;
    formula?: string;
    tables?: VideoSceneTable[];
  };
  terms?: { term: string; definition: string }[];
  quizQuestion?: {
    question: string;
    options: string[];
    correctAnswer: string;
    explanation?: string;
  } | null;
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

export function VideoOverviewPlayer({
  video,
}: {
  video: VideoOverviewData;
  stylePreset?: VideoStylePreset;
  initialSceneIdx?: number;
  onSceneChange?: (sceneIdx: number) => void;
}) {
  return (
    <div className="glass-card p-6 text-center space-y-3">
      <div className="w-12 h-12 mx-auto rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
        <Clapperboard className="w-6 h-6" />
      </div>
      <h3 className="text-base font-bold text-slate-100">
        {video?.title || `${video?.topic || 'Topic'} — Video Overview`}
      </h3>
      <p className="text-xs text-slate-400 max-w-md mx-auto">
        Previous video generation engine has been removed. The Generate Video controls are ready for your new video architecture.
      </p>
    </div>
  );
}
