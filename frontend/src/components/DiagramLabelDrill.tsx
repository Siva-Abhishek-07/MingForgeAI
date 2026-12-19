'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  PenTool,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { apiFetch, getToken } from '@/lib/api';

const PROD_API_URL = 'https://mingforgeai.onrender.com/api';

function resolveApiUrl(path: string) {
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const isLocalOrLan =
    host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.');
  const envUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  const fallback = isLocalOrLan ? `http://${host}:5000/api` : PROD_API_URL;
  const base = (envUrl && !/localhost|127\.0\.0\.1/i.test(envUrl) ? envUrl : isLocalOrLan ? envUrl || fallback : PROD_API_URL).replace(
    /\/+$/,
    ''
  );
  const apiBase = base.endsWith('/api') ? base : `${base}/api`;
  return `${apiBase}${path.startsWith('/') ? path : `/${path}`}`;
}

interface DrillItem {
  id: string;
  label: string;
  clue: string;
  hint: string;
}

export function DiagramLabelDrill({
  subject,
  topic,
  diagramId,
  diagramTitle,
  componentsToLabel,
  caption,
}: {
  subject: string;
  topic: string;
  diagramId?: string;
  diagramTitle?: string;
  componentsToLabel?: string[];
  caption?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [drill, setDrill] = useState<{
    diagramTitle: string;
    diagramImageUrl?: string;
    bookReference?: string;
    items: DrillItem[];
    scrambledLabels: string[];
  } | null>(null);

  const [mode, setMode] = useState<'match' | 'type'>('match');
  const [maskImage, setMaskImage] = useState(true);
  const [imgBlobUrl, setImgBlobUrl] = useState('');
  const [selectedChip, setSelectedChip] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState(false);

  async function startDrill() {
    try {
      setOpen(true);
      setLoading(true);
      setError('');
      setChecked(false);
      setAnswers({});
      setRevealedHints({});
      setSelectedChip(null);

      const res = await apiFetch<any>('/ai/diagram-drill', {
        method: 'POST',
        body: JSON.stringify({
          subject,
          topic,
          diagramId,
          diagramTitle,
          componentsToLabel,
          caption,
        }),
      });
      setDrill(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load diagram drill.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const url = drill?.diagramImageUrl;
    if (!url) return;
    let active = true;
    const token = getToken();
    fetch(resolveApiUrl(url), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || !active) return;
        const objUrl = URL.createObjectURL(blob);
        setImgBlobUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [drill?.diagramImageUrl]);

  function normalize(s: string) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function isCorrectItem(item: DrillItem) {
    const userVal = normalize(answers[item.id] || '');
    const targetVal = normalize(item.label);
    if (!userVal) return false;
    if (userVal === targetVal) return true;
    // Allow close substring match in typed recall mode
    return mode === 'type' && targetVal.length >= 4 && (userVal.includes(targetVal) || targetVal.includes(userVal));
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={startDrill}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/15 border border-purple-500/40 text-purple-300 hover:bg-purple-500/25 text-xs font-semibold cursor-pointer"
      >
        <PenTool className="w-3.5 h-3.5" />
        Practice Labelling Diagram
      </button>
    );
  }

  const scoreCount = drill ? drill.items.filter(isCorrectItem).length : 0;

  return (
    <div className="glass-card p-5 space-y-4 border border-purple-500/40">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wide text-purple-400 flex items-center gap-1.5">
            <PenTool className="w-3.5 h-3.5" />
            Interactive &ldquo;Label the Diagram&rdquo; Exam Drill
          </div>
          <div className="text-sm font-bold text-slate-100 mt-0.5">
            {drill?.diagramTitle || diagramTitle || topic}
          </div>
          {drill?.bookReference && (
            <div className="text-[11px] text-slate-400">{drill.bookReference}</div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('match');
              setChecked(false);
            }}
            className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
              mode === 'match'
                ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                : 'border-slate-700 text-slate-300'
            }`}
          >
            Match Labels
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('type');
              setChecked(false);
            }}
            className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
              mode === 'type'
                ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                : 'border-slate-700 text-slate-300'
            }`}
          >
            Type from Memory
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-2.5 py-1 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {loading && (
        <div className="text-xs text-slate-400 animate-pulse py-4">
          Preparing exam labelling drill...
        </div>
      )}
      {error && <div className="text-xs text-rose-400">{error}</div>}

      {!loading && drill && (
        <div className="space-y-4">
          {imgBlobUrl && (
            <div className="rounded-xl border border-slate-800 bg-white/95 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-700 font-semibold">
                <span>Reference Textbook Figure</span>
                <button
                  type="button"
                  onClick={() => setMaskImage((m) => !m)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-slate-100 cursor-pointer"
                >
                  {maskImage ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  {maskImage ? 'Reveal Diagram Labels' : 'Blur Diagram Labels'}
                </button>
              </div>
              <div className="overflow-hidden rounded-lg max-h-72 flex items-center justify-center bg-white">
                <img
                  src={imgBlobUrl}
                  alt={drill.diagramTitle}
                  className={`max-h-72 object-contain transition duration-300 ${
                    maskImage ? 'blur-sm scale-[1.01] select-none' : ''
                  }`}
                />
              </div>
            </div>
          )}

          {mode === 'match' && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Step 1: Click a label chip, then click the matching slot below
              </div>
              <div className="flex flex-wrap gap-2">
                {drill.scrambledLabels.map((lbl) => {
                  const used = Object.values(answers).includes(lbl);
                  const active = selectedChip === lbl;
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setSelectedChip(active ? null : lbl)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-orange-500 border-orange-400 text-white'
                          : used
                          ? 'bg-slate-800/50 border-slate-700 text-slate-500'
                          : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-purple-400'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {drill.items.map((item, idx) => {
              const userVal = answers[item.id] || '';
              const correct = checked && isCorrectItem(item);
              const wrong = checked && !isCorrectItem(item);
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    if (mode === 'match' && selectedChip && !checked) {
                      setAnswers((prev) => ({ ...prev, [item.id]: selectedChip }));
                      setSelectedChip(null);
                    }
                  }}
                  className={`p-3 rounded-xl border transition space-y-2 ${
                    correct
                      ? 'bg-emerald-500/10 border-emerald-500/50'
                      : wrong
                      ? 'bg-rose-500/10 border-rose-500/50'
                      : mode === 'match' && selectedChip
                      ? 'border-purple-500/60 bg-purple-500/5 cursor-pointer'
                      : 'border-slate-800 bg-slate-900/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                    <div className="text-slate-200 font-medium">
                      <span className="font-bold text-orange-400 mr-1.5">#{idx + 1}</span>
                      {item.clue}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRevealedHints((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                      }}
                      className="text-[11px] text-slate-400 hover:text-orange-300 flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <HelpCircle className="w-3 h-3" />
                      Hint
                    </button>
                  </div>

                  {revealedHints[item.id] && item.hint && (
                    <div className="text-[11px] text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-lg">
                      Hint: {item.hint}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {mode === 'match' ? (
                      <div className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950/60 text-xs font-bold text-slate-100 min-w-[180px]">
                        {userVal || (selectedChip ? 'Click to place selected label' : 'Select a label above')}
                      </div>
                    ) : (
                      <input
                        value={userVal}
                        disabled={checked}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="Type component label from memory..."
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950/60 text-xs text-slate-100"
                      />
                    )}
                    {checked && correct && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" /> Correct
                      </span>
                    )}
                    {checked && wrong && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400">
                        <XCircle className="w-4 h-4" /> Answer: {item.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setChecked(true);
                  setMaskImage(false);
                }}
                className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Check Labels
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnswers({});
                  setChecked(false);
                  setSelectedChip(null);
                }}
                className="px-3 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
            {checked && (
              <div className="text-xs font-extrabold text-emerald-300">
                Diagram Score: {scoreCount} / {drill.items.length}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
