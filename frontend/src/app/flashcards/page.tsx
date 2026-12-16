'use client';

import React, { useEffect, useState } from 'react';
import { Layers, RotateCw, CheckCircle2, AlertCircle, ChevronRight, ChevronLeft, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, EmptyState, ErrorBanner } from '@/components/StatusStates';
import { apiFetch } from '@/lib/api';

export default function FlashcardsPage() {
  const [subjects, setSubjects] = useState<any[]>([]);
  const [concepts, setConcepts] = useState<any[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [countPreset, setCountPreset] = useState<'5' | '10' | '15' | '20' | 'custom'>('10');
  const [customCount, setCustomCount] = useState<string>('10');

  const [cards, setCards] = useState<any[]>([]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [statusMap, setStatusMap] = useState<Record<string, 'known' | 'review'>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadMeta() {
      try {
        setError('');
        const res = await apiFetch<{ subjects: any[]; concepts: any[] }>('/materials/meta/subjects');
        const subs = res.subjects || [];
        const cons = res.concepts || [];
        setSubjects(subs);
        setConcepts(cons);

        if (subs.length > 0) {
          const firstSubId = subs[0]._id;
          setSelectedSubjectId(firstSubId);
          const subConcepts = cons.filter((c) => c.subjectId === firstSubId);
          setSelectedTopicIds(subConcepts.map((c) => c._id));
          const cardRes = await apiFetch<{ cards: any[] }>('/materials/flashcards', {
            method: 'POST',
            body: JSON.stringify({ subjectId: firstSubId }),
          });
          setCards(cardRes.cards || []);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load subjects and topics');
      } finally {
        setLoading(false);
      }
    }
    loadMeta();
  }, []);

  const subjectTopics = concepts.filter((c) => c.subjectId === selectedSubjectId);

  function handleSubjectChange(nextSubjectId: string) {
    setSelectedSubjectId(nextSubjectId);
    setSelectedTopicIds([]);
    setCards([]);
    setIdx(0);
    setFlipped(false);
  }

  function toggleTopic(id: string) {
    setSelectedTopicIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }

  async function handleGenerateCards() {
    if (!selectedSubjectId) return;
    const finalCount = countPreset === 'custom' ? Number(customCount) : Number(countPreset);
    if (!Number.isInteger(finalCount) || finalCount < 1 || finalCount > 50) {
      setError('Number of flashcards must be a whole number between 1 and 50.');
      return;
    }
    try {
      setError('');
      setGenerating(true);
      const res = await apiFetch<{ cards: any[] }>('/materials/flashcards', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: selectedSubjectId,
          topicIds: selectedTopicIds.length > 0 ? selectedTopicIds : undefined,
          count: finalCount,
        }),
      });
      setCards(res.cards || []);
      setIdx(0);
      setFlipped(false);
    } catch (err: any) {
      setError(err.message || 'Failed to generate revision cards');
    } finally {
      setGenerating(false);
    }
  }

  const current = cards[idx];

  return (
    <AppShell requiredRole="student">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Quick Revision Cards</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Select a subject and specific topics to generate focused revision flashcards.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        {/* Subject & Topic Selector */}
        {!loading && subjects.length > 0 && (
          <div className="glass-card p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => handleSubjectChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Topics ({selectedTopicIds.length} of {subjectTopics.length} selected)
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedTopicIds(subjectTopics.map((t) => t._id))}
                    className="text-orange-400 hover:underline font-medium cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTopicIds([])}
                    className="text-[var(--text-muted)] hover:underline font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {subjectTopics.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No topics found for this subject yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                  {subjectTopics.map((t) => {
                    const checked = selectedTopicIds.includes(t._id);
                    return (
                      <label
                        key={t._id}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                          checked
                            ? 'border-orange-500/50 bg-orange-500/10 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTopic(t._id)}
                          className="accent-orange-500"
                        />
                        <span className="truncate">{t.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Number of Flashcards ({countPreset === 'custom' ? customCount || '—' : countPreset})
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setCountPreset(opt)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      countPreset === opt
                        ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {opt === 'custom' ? 'Custom' : opt}
                  </button>
                ))}
              </div>
              {countPreset === 'custom' && (
                <input
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={customCount}
                  onChange={(e) => setCustomCount(e.target.value)}
                  placeholder="1–50"
                  className="mt-1.5 w-36 px-3 py-1.5 rounded-xl border text-sm"
                />
              )}
            </div>

            <button
              type="button"
              onClick={handleGenerateCards}
              disabled={generating || subjectTopics.length === 0}
              className="btn-primary px-5 py-2 rounded-xl text-xs flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating...' : 'Generate Revision Cards'}
            </button>
          </div>
        )}

        {loading && <LoadingCard message="Preparing your revision flashcards..." />}
        {!loading && cards.length === 0 && (
          <EmptyState
            title="No flashcards generated"
            description="Select one or more topics above and click Generate Revision Cards."
          />
        )}

        {!loading && current && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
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
              <span className="text-xs text-[var(--text-muted)] flex items-center gap-1 pt-2">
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
