'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  HelpCircle,
  Layers,
  Network,
  PenTool,
  Printer,
  RefreshCw,
  Save,
  Lightbulb,
  AlertTriangle,
  GraduationCap,
  FileText,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { TextbookDiagram } from '@/components/TextbookDiagram';
import { HandwrittenShortNotesCard, ShortNotesData } from '@/components/HandwrittenShortNotesCard';
import { MindMapCanvas } from '@/components/MindMapCanvas';
import { VideoOverviewPlayer } from '@/components/VideoOverviewPlayer';
import { FlipFlashcard } from '@/components/FlipFlashcard';
import { SyllabusPreviousPapersPanel } from '@/components/SyllabusPreviousPapersPanel';
import { apiFetch } from '@/lib/api';

type LearnTab = 'explanation' | 'notes' | 'pyq' | 'quiz' | 'flashcards' | 'mindmap' | 'animation';
type Language = 'English' | 'Telugu' | 'Hindi';

interface SelectedItem {
  unitNumber: string;
  unitTitle: string;
  topicId: string;
  topicTitle: string;
  subtopicId: string;
  subtopicTitle: string;
}

export default function SyllabusLearnWorkspacePage() {
  const params = useParams<{ syllabusId: string }>();
  const syllabusId = params.syllabusId;

  const [syllabus, setSyllabus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeIdx, setActiveIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<LearnTab>('explanation');
  const [language, setLanguage] = useState<Language>('English');

  // Content states
  const [explanation, setExplanation] = useState<any>(null);
  const [groundingInfo, setGroundingInfo] = useState<{ mode?: string; citations?: any[]; message?: string }>({});
  const [shortNotes, setShortNotes] = useState<ShortNotesData | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);

  // Action hub states
  const [quizQuestions, setQuizQuestions] = useState<any[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState('');
  const [quizFeedback, setQuizFeedback] = useState<any>(null);

  const [cards, setCards] = useState<any[]>([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [mindMapTree, setMindMapTree] = useState<any>(null);
  const [videoData, setVideoData] = useState<any>(null);
  const [loadingAction, setLoadingAction] = useState(false);

  // Progress & notes
  const [completedSet, setCompletedSet] = useState<Set<string>>(new Set());
  const [noteDraft, setNoteDraft] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        setError('');
        setLoading(true);
        const res = await apiFetch<{ syllabus: any }>(`/syllabus/${syllabusId}`);
        const syl = res.syllabus;
        setSyllabus(syl);

        const done = new Set<string>(
          (syl.learningProgress || []).filter((p: any) => p.completed).map((p: any) => p.subtopicId)
        );
        setCompletedSet(done);
      } catch (err: any) {
        setError(err.message || 'Failed to load learning workspace');
      } finally {
        setLoading(false);
      }
    }
    if (syllabusId) load();
  }, [syllabusId]);

  const selectedItems: SelectedItem[] = useMemo(() => {
    if (!syllabus) return [];
    const list: SelectedItem[] = [];
    for (const u of syllabus.units || []) {
      for (const t of u.topics || []) {
        if (t.subtopics?.length > 0) {
          for (const s of t.subtopics) {
            if (s.isSelected) {
              list.push({
                unitNumber: u.unitNumber,
                unitTitle: u.unitTitle,
                topicId: t.id,
                topicTitle: t.title,
                subtopicId: s.id,
                subtopicTitle: s.title,
              });
            }
          }
        } else if (t.isSelected) {
          list.push({
            unitNumber: u.unitNumber,
            unitTitle: u.unitTitle,
            topicId: t.id,
            topicTitle: t.title,
            subtopicId: t.id,
            subtopicTitle: t.title,
          });
        }
      }
    }
    return list;
  }, [syllabus]);

  const currentItem = selectedItems[activeIdx];
  const selectedBook =
    syllabus?.selectedTextbookTitle ||
    syllabus?.textbooks?.find((b: any) => b.isRecommended)?.title ||
    'Standard Curriculum / General Syllabus Mode';

  async function fetchExplanationAndNotes(item: SelectedItem, lang: Language = language) {
    try {
      setError('');
      setLoadingContent(true);
      const [expRes, notesRes] = await Promise.all([
        apiFetch<{ explanation: any; groundingMode?: string; textbookCitations?: any[]; retrievalMessage?: string }>(
          `/syllabus/${syllabusId}/explain`,
          {
            method: 'POST',
            body: JSON.stringify({
              topicId: item.topicId,
              subtopicTitle: item.subtopicTitle,
              textbookTitle: selectedBook,
              language: lang,
            }),
          }
        ),
        apiFetch<{ shortNotes: ShortNotesData }>(`/syllabus/${syllabusId}/short-notes`, {
          method: 'POST',
          body: JSON.stringify({
            topicId: item.topicId,
            subtopicTitle: item.subtopicTitle,
            textbookTitle: selectedBook,
            language: lang,
          }),
        }).catch(() => null),
      ]);
      setExplanation(expRes.explanation);
      setGroundingInfo({
        mode: expRes.groundingMode,
        citations: expRes.textbookCitations || [],
        message: expRes.retrievalMessage,
      });
      setShortNotes(notesRes?.shortNotes || null);
    } catch (err: any) {
      setError(err.message || 'Failed to generate learning material');
    } finally {
      setLoadingContent(false);
    }
  }

  useEffect(() => {
    if (!currentItem) return;
    setQuizQuestions([]);
    setCards([]);
    setMindMapTree(null);
    setVideoData(null);
    setQuizFeedback(null);
    const saved = (syllabus?.learningProgress || []).find(
      (p: any) => p.subtopicId === currentItem.subtopicId
    );
    setNoteDraft(saved?.savedNote || '');
    fetchExplanationAndNotes(currentItem, language);
  }, [currentItem?.subtopicId, language]);

  async function handleActionTab(tab: LearnTab) {
    setActiveTab(tab);
    if (!currentItem || tab === 'explanation' || tab === 'notes' || tab === 'pyq') return;
    const actionType = tab === 'quiz' ? 'quiz' : tab === 'flashcards' ? 'flashcards' : tab === 'mindmap' ? 'mindmap' : 'animation';

    if (
      (actionType === 'quiz' && quizQuestions.length > 0) ||
      (actionType === 'flashcards' && cards.length > 0) ||
      (actionType === 'mindmap' && mindMapTree) ||
      (actionType === 'animation' && videoData)
    ) {
      return;
    }

    try {
      setError('');
      setLoadingAction(true);
      const res = await apiFetch<{ payload: any }>(`/syllabus/${syllabusId}/topics/${currentItem.topicId}/subtopics/action`, {
        method: 'POST',
        body: JSON.stringify({
          subtopicTitle: currentItem.subtopicTitle,
          actionType,
          textbookTitle: selectedBook,
        }),
      });
      if (actionType === 'quiz') {
        setQuizQuestions(res.payload?.questions || []);
        setQIdx(0);
        setSelectedOpt('');
        setQuizFeedback(null);
      } else if (actionType === 'flashcards') {
        setCards(res.payload?.cards || []);
        setCardIdx(0);
      } else if (actionType === 'mindmap') {
        setMindMapTree(res.payload?.tree || null);
      } else if (actionType === 'animation') {
        setVideoData(res.payload || null);
      }
    } catch (err: any) {
      setError(err.message || `Failed to load ${tab}`);
    } finally {
      setLoadingAction(false);
    }
  }

  async function handleToggleComplete() {
    if (!currentItem) return;
    const nextDone = !completedSet.has(currentItem.subtopicId);
    try {
      setSavingProgress(true);
      await apiFetch(`/syllabus/${syllabusId}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          subtopicId: currentItem.subtopicId,
          completed: nextDone,
          savedNote: noteDraft,
        }),
      });
      setCompletedSet((prev) => {
        const next = new Set(prev);
        if (nextDone) next.add(currentItem.subtopicId);
        else next.delete(currentItem.subtopicId);
        return next;
      });
    } finally {
      setSavingProgress(false);
    }
  }

  async function handleSavePersonalNote() {
    if (!currentItem) return;
    try {
      setSavingProgress(true);
      await apiFetch(`/syllabus/${syllabusId}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          subtopicId: currentItem.subtopicId,
          completed: completedSet.has(currentItem.subtopicId),
          savedNote: noteDraft,
        }),
      });
    } finally {
      setSavingProgress(false);
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/syllabus/${syllabusId}`}
            className="text-xs text-orange-400 hover:underline flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Edit Selected Topics &amp; Textbook
          </Link>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Export / Print PDF
          </button>
        </div>

        {error && <ErrorBanner message={error} />}

        {loading ? (
          <LoadingCard message="Preparing your textbook-grounded learning workspace..." />
        ) : selectedItems.length === 0 ? (
          <EmptyState
            title="No subtopics selected"
            description="Go back to the syllabus topic tree and check at least one subtopic."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT SIDEBAR */}
            <aside className="lg:col-span-4 glass-card p-4 space-y-4 lg:sticky lg:top-4">
              <div>
                {syllabus?.metadata?.subjectCode && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-500/20 text-orange-300">
                    {syllabus.metadata.subjectCode}
                  </span>
                )}
                <h2 className="text-base font-extrabold text-slate-100 mt-1">{syllabus?.subjectName}</h2>
                <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                  <BookMarked className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{selectedBook}</span>
                </p>
              </div>

              <div className="text-xs font-semibold text-slate-400">
                Progress: {completedSet.size} / {selectedItems.length} completed
              </div>

              <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
                {selectedItems.map((item, idx) => {
                  const isActive = idx === activeIdx;
                  const isDone = completedSet.has(item.subtopicId);
                  return (
                    <button
                      key={`${item.topicId}-${item.subtopicId}-${idx}`}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={`w-full text-left p-2.5 rounded-xl border text-xs transition flex items-start justify-between gap-2 ${
                        isActive
                          ? 'bg-orange-500/15 border-orange-500/60 text-slate-100'
                          : 'bg-slate-900/50 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="text-[10px] text-orange-400 font-semibold">
                          {item.unitNumber} • {item.topicTitle}
                        </div>
                        <div className="font-semibold mt-0.5">{item.subtopicTitle}</div>
                      </div>
                      {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* MAIN CONTENT */}
            <main className="lg:col-span-8 space-y-5">
              {currentItem && (
                <>
                  <div className="glass-card p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wide text-orange-400">
                          {currentItem.unitNumber} — {currentItem.topicTitle}
                        </div>
                        <h1 className="text-xl font-extrabold text-slate-100 mt-1">
                          {currentItem.subtopicTitle}
                        </h1>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={savingProgress}
                          onClick={handleToggleComplete}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 ${
                            completedSet.has(currentItem.subtopicId)
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'border-slate-700 text-slate-300 hover:border-emerald-500/50'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {completedSet.has(currentItem.subtopicId) ? 'Completed' : 'Mark Completed'}
                        </button>
                        <button
                          type="button"
                          onClick={() => fetchExplanationAndNotes(currentItem, language)}
                          className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:border-orange-500/50 flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Regenerate
                        </button>
                      </div>
                    </div>

                    {groundingInfo.message && (
                      <div
                        className={`p-3 rounded-xl border text-xs ${
                          groundingInfo.citations && groundingInfo.citations.length > 0
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                            : 'bg-slate-900/70 border-slate-800 text-slate-300'
                        }`}
                      >
                        <strong>Source Grounding:</strong> {groundingInfo.message}
                      </div>
                    )}

                    {/* Language + Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'explanation', label: 'Textbook & Diagrams', icon: BookOpen },
                            { id: 'notes', label: 'Handwritten Notes', icon: PenTool },
                            { id: 'pyq', label: 'Previous Questions', icon: FileText },
                            { id: 'quiz', label: 'AI Quiz', icon: HelpCircle },
                            { id: 'flashcards', label: 'Flashcards', icon: Layers },
                            { id: 'mindmap', label: 'Mind Map', icon: Network },
                            { id: 'animation', label: 'Animation', icon: Clapperboard },
                          ] as { id: LearnTab; label: string; icon: any }[]
                        ).map((t) => {
                          const Icon = t.icon;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleActionTab(t.id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 ${
                                activeTab === t.id
                                  ? 'bg-orange-500 text-white border-orange-500'
                                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              {t.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex gap-1 text-xs">
                        {(['English', 'Telugu', 'Hindi'] as Language[]).map((lang) => (
                          <button
                            key={lang}
                            type="button"
                            onClick={() => setLanguage(lang)}
                            className={`px-2.5 py-1 rounded-lg border font-semibold ${
                              language === lang
                                ? 'bg-purple-500/20 border-purple-500 text-purple-200'
                                : 'border-slate-800 text-slate-400'
                            }`}
                          >
                            {lang}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* TAB: EXPLANATION */}
                  {activeTab === 'explanation' && (
                    loadingContent ? (
                      <LoadingCard message="Generating textbook-grounded explanation & diagrams..." />
                    ) : explanation ? (
                      <div className="glass-card p-6 space-y-5">
                        <div className="space-y-2">
                          <div className="text-xs font-bold text-sky-300 uppercase tracking-wide">
                            Textbook-Grounded Explanation
                          </div>
                          <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                            {explanation.textbookExplanation || explanation.coreExplanation}
                          </p>
                        </div>

                        {explanation.diagram?.hasDiagram && (
                          <TextbookDiagram diagram={explanation.diagram} mode="textbook" />
                        )}

                        {explanation.intuition && (
                          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                              <Lightbulb className="w-4 h-4" />
                              Student-Friendly Intuition
                            </div>
                            <p className="text-sm text-slate-200">{explanation.intuition}</p>
                          </div>
                        )}

                        {explanation.formulaOrExample && (
                          <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1">
                            <div className="text-xs font-bold text-sky-300">Worked Example / Formula</div>
                            <p className="text-sm text-slate-200 whitespace-pre-line">
                              {explanation.formulaOrExample}
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {explanation.commonMistake && (
                            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1">
                              <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-4 h-4" />
                                Common Mistake
                              </div>
                              <p className="text-xs text-slate-200">{explanation.commonMistake}</p>
                            </div>
                          )}
                          {explanation.examTip && (
                            <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/30 space-y-1">
                              <div className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                                <GraduationCap className="w-4 h-4" />
                                Exam Tip
                              </div>
                              <p className="text-xs text-slate-200">{explanation.examTip}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : null
                  )}

                  {/* TAB: HANDWRITTEN NOTES */}
                  {activeTab === 'notes' && (
                    loadingContent ? (
                      <LoadingCard message="Generating handwritten short notes & Mermaid flowcharts..." />
                    ) : shortNotes ? (
                      <HandwrittenShortNotesCard notes={shortNotes} />
                    ) : null
                  )}

                  {/* TAB: PREVIOUS PAPER QUESTIONS (SCOPED TO TOPIC & SUBTOPIC) */}
                  {activeTab === 'pyq' && (
                    <SyllabusPreviousPapersPanel
                      syllabusId={syllabusId}
                      subjectName={syllabus?.subjectName || ''}
                      textbookTitle={selectedBook}
                      unitNumber={currentItem.unitNumber}
                      topicTitle={currentItem.topicTitle}
                      subtopicTitle={currentItem.subtopicTitle}
                    />
                  )}

                  {/* TAB: QUIZ */}
                  {activeTab === 'quiz' && (
                    <div className="glass-card p-6 space-y-4">
                      {loadingAction ? (
                        <LoadingCard message="Generating subtopic quiz..." />
                      ) : quizQuestions[qIdx] ? (
                        <>
                          <div className="text-xs text-slate-400">
                            Question {qIdx + 1} of {quizQuestions.length}
                          </div>
                          <h3 className="text-base font-bold text-slate-100">
                            {quizQuestions[qIdx].questionText}
                          </h3>
                          <div className="space-y-2">
                            {(quizQuestions[qIdx].options || []).map((o: any) => (
                              <button
                                key={o.key}
                                type="button"
                                disabled={Boolean(quizFeedback)}
                                onClick={() => setSelectedOpt(o.key)}
                                className={`w-full text-left p-3 rounded-xl border text-sm ${
                                  selectedOpt === o.key
                                    ? 'bg-orange-500/15 border-orange-500 text-slate-100'
                                    : 'bg-slate-900/60 border-slate-800 text-slate-300'
                                }`}
                              >
                                <strong className="mr-2">{o.key}.</strong>
                                {o.text}
                              </button>
                            ))}
                          </div>
                          {!quizFeedback ? (
                            <button
                              type="button"
                              disabled={!selectedOpt}
                              onClick={() => {
                                const q = quizQuestions[qIdx];
                                setQuizFeedback({
                                  isCorrect: selectedOpt === q.correctAnswer,
                                  correctAnswer: q.correctAnswer,
                                  explanation: q.explanation,
                                });
                              }}
                              className="btn-primary px-4 py-2 rounded-xl text-xs"
                            >
                              Check Answer
                            </button>
                          ) : (
                            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-700 text-xs space-y-2">
                              <div className={quizFeedback.isCorrect ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                                {quizFeedback.isCorrect
                                  ? 'Correct!'
                                  : `Incorrect — Correct Answer: ${quizFeedback.correctAnswer}`}
                              </div>
                              <p className="text-slate-200">{quizFeedback.explanation}</p>
                              {qIdx < quizQuestions.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQIdx((i) => i + 1);
                                    setSelectedOpt('');
                                    setQuizFeedback(null);
                                  }}
                                  className="btn-primary px-3 py-1.5 rounded-lg text-xs"
                                >
                                  Next Question
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      ) : null}
                    </div>
                  )}

                  {/* TAB: FLASHCARDS */}
                  {activeTab === 'flashcards' && (
                    <div className="glass-card p-6 space-y-4">
                      {loadingAction ? (
                        <LoadingCard message="Generating flashcards..." />
                      ) : cards[cardIdx] ? (
                        <>
                          <FlipFlashcard
                            cardKey={cards[cardIdx].id || cardIdx}
                            topicLabel={currentItem.subtopicTitle}
                            front={cards[cardIdx].front}
                            back={cards[cardIdx].back}
                            flipped={cardFlipped}
                            onToggle={() => setCardFlipped((f) => !f)}
                          />
                          <div className="flex justify-between pt-2">
                            <button
                              type="button"
                              disabled={cardIdx <= 0}
                              onClick={() => {
                                setCardIdx((i) => i - 1);
                                setCardFlipped(false);
                              }}
                              className="px-3 py-1.5 rounded-xl border border-slate-800 text-xs text-slate-300 disabled:opacity-40"
                            >
                              Previous Card
                            </button>
                            <button
                              type="button"
                              disabled={cardIdx >= cards.length - 1}
                              onClick={() => {
                                setCardIdx((i) => i + 1);
                                setCardFlipped(false);
                              }}
                              className="px-3 py-1.5 rounded-xl border border-slate-800 text-xs text-slate-300 disabled:opacity-40"
                            >
                              Next Card
                            </button>
                          </div>
                        </>
                      ) : null}
                    </div>
                  )}

                  {/* TAB: MIND MAP */}
                  {activeTab === 'mindmap' && (
                    loadingAction ? (
                      <LoadingCard message="Building Mind Map..." />
                    ) : mindMapTree ? (
                      <MindMapCanvas tree={mindMapTree} />
                    ) : null
                  )}

                  {/* TAB: ANIMATION */}
                  {activeTab === 'animation' && (
                    loadingAction ? (
                      <LoadingCard message="Rendering Animation Explainer..." />
                    ) : videoData ? (
                      <VideoOverviewPlayer video={videoData} stylePreset="chalkboard" />
                    ) : null
                  )}

                  {/* Personal Saved Notes + Prev/Next Subtopic */}
                  <div className="glass-card p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-300 uppercase">
                        Your Personal Study Notes
                      </label>
                      <button
                        type="button"
                        disabled={savingProgress}
                        onClick={handleSavePersonalNote}
                        className="px-3 py-1 rounded-lg border border-slate-700 text-xs text-orange-300 hover:border-orange-500/50 flex items-center gap-1"
                      >
                        <Save className="w-3 h-3" />
                        Save Note
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Write your own exam reminders or doubts for this subtopic..."
                      className="w-full rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-xs text-slate-100"
                    />
                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        disabled={activeIdx <= 0}
                        onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                        className="px-4 py-2 rounded-xl border border-slate-800 text-xs text-slate-300 disabled:opacity-40 flex items-center gap-1"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Previous Subtopic
                      </button>
                      <button
                        type="button"
                        disabled={activeIdx >= selectedItems.length - 1}
                        onClick={() => setActiveIdx((i) => Math.min(selectedItems.length - 1, i + 1))}
                        className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1"
                      >
                        Next Subtopic
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </main>
          </div>
        )}
      </div>
    </AppShell>
  );
}
