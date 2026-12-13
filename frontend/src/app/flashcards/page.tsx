'use client';

import React, { useEffect, useState } from 'react';
import { Layers, RotateCw, CheckCircle2, AlertCircle, ChevronRight, ChevronLeft } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, EmptyState } from '@/components/StatusStates';
import { apiFetch } from '@/lib/api';

export default function FlashcardsPage() {
  const [cards, setCards] = useState<any[]>([]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [statusMap, setStatusMap] = useState<Record<string, 'known' | 'review'>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await apiFetch<{ subjects: any[]; concepts: any[] }>('/materials/meta/subjects');
        const generated = (res.concepts || []).map((c) => ({
          id: c._id,
          topic: c.name,
          subject: c.subjectName,
          front: `What is the core idea behind "${c.name}"?`,
          back: c.description || `Review key definitions, invariants, and exam applications for ${c.name}.`,
        }));
        setCards(generated);
      } catch {
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const current = cards[idx];

  return (
    <AppShell requiredRole="student">
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Quick Revision Cards</h1>
          <p className="text-sm text-slate-400 mt-1">
            Flip through key concepts from your uploaded materials and mark what needs more revision.
          </p>
        </div>

        {loading && <LoadingCard message="Preparing your revision flashcards..." />}
        {!loading && cards.length === 0 && (
          <EmptyState
            title="No flashcards yet"
            description="Upload study materials or load demo data to generate revision cards."
          />
        )}

        {!loading && current && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Card {idx + 1} of {cards.length} • {current.subject}
              </span>
              {statusMap[current.id] && (
                <span
                  className={`px-2.5 py-0.5 rounded-full font-semibold ${
                    statusMap[current.id] === 'known'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {statusMap[current.id] === 'known' ? 'Known' : 'Needs Revision'}
                </span>
              )}
            </div>

            <div
              onClick={() => setFlipped(!flipped)}
              className="glass-card p-8 min-h-[240px] flex flex-col items-center justify-center text-center cursor-pointer space-y-4 transition hover:border-orange-500/40"
            >
              <div className="flex items-center gap-1.5 text-xs text-orange-400 font-semibold">
                <Layers className="w-4 h-4" />
                {flipped ? 'Answer / Key Takeaway' : current.topic}
              </div>
              <p className="text-lg font-bold leading-snug">
                {flipped ? current.back : current.front}
              </p>
              <span className="text-xs text-slate-400 flex items-center gap-1 pt-2">
                <RotateCw className="w-3.5 h-3.5" /> Click card to flip
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setStatusMap((p) => ({ ...p, [current.id]: 'known' }))}
                  className="px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Known
                </button>
                <button
                  onClick={() => setStatusMap((p) => ({ ...p, [current.id]: 'review' }))}
                  className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <AlertCircle className="w-4 h-4" /> Needs Revision
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  disabled={idx === 0}
                  onClick={() => {
                    setFlipped(false);
                    setIdx((i) => Math.max(0, i - 1));
                  }}
                  className="p-2 rounded-xl bg-slate-800/70 disabled:opacity-40 cursor-pointer"
                  aria-label="Previous card"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  disabled={idx === cards.length - 1}
                  onClick={() => {
                    setFlipped(false);
                    setIdx((i) => Math.min(cards.length - 1, i + 1));
                  }}
                  className="p-2 rounded-xl bg-slate-800/70 disabled:opacity-40 cursor-pointer"
                  aria-label="Next card"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
