'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  HelpCircle,
  Layers,
  Network,
  Clapperboard,
  CalendarClock,
  Lightbulb,
  AlertTriangle,
  GraduationCap,
  CheckCircle2,
  XCircle,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Globe,
  PenTool,
  BookMarked,
  Lock,
  Image as ImageIcon,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { MindMapCanvas } from '@/components/MindMapCanvas';
import { VideoOverviewPlayer } from '@/components/VideoOverviewPlayer';
import { TextbookDiagram } from '@/components/TextbookDiagram';
import { apiFetch, getAssetUrl } from '@/lib/api';

type HubTab = 'explanation' | 'quiz' | 'flashcards' | 'mindmap' | 'animation' | 'planner';
type Language = 'English' | 'Telugu' | 'Hindi';
type ExplainView = 'all' | 'textbook' | 'handwritten' | 'student';

const CONFIDENCE_OPTIONS = ['Very Confident', 'Somewhat Confident', 'Not Sure', 'Guessing'];

export default function SubtopicActionHubPage() {
  const params = useParams<{ syllabusId: string; topicId: string; subtopicId: string }>();
  const { syllabusId, topicId, subtopicId } = params;

  const [subtopicTitle, setSubtopicTitle] = useState('');
  const [syllabusMeta, setSyllabusMeta] = useState<any>(null);
  const [topic, setTopic] = useState<any>(null);
  const [textbookTitle, setTextbookTitle] = useState('');
  const [activeTab, setActiveTab] = useState<HubTab>('explanation');
  const [error, setError] = useState('');

  // Explanation state
  const [language, setLanguage] = useState<Language>('English');
  const [explainView, setExplainView] = useState<ExplainView>('all');
  const [explanation, setExplanation] = useState<any>(null);
  const [explanationFigures, setExplanationFigures] = useState<any[]>([]);
  const [explanationCitations, setExplanationCitations] = useState<any[]>([]);
  const [lockedTextbooks, setLockedTextbooks] = useState<any[]>([]);
  const [loadingExp, setLoadingExp] = useState(false);
  const [showCheckAnswer, setShowCheckAnswer] = useState(false);

  // Quiz state
  const [quizQuestions, setQuizQuestions] = useState<any[]>([]);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [qIdx, setQIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState('');
  const [confidence, setConfidence] = useState('');
  const [quizFeedback, setQuizFeedback] = useState<any>(null);
  const [masteryUpdateMsg, setMasteryUpdateMsg] = useState('');

  // Flashcards state
  const [cards, setCards] = useState<any[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Mind Map & Animation state
  const [mindMapTree, setMindMapTree] = useState<any>(null);
  const [loadingMap, setLoadingMap] = useState(false);
  const [videoData, setVideoData] = useState<any>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);

  // Planner state
  const [plannerMsg, setPlannerMsg] = useState('');
  const [adaptingPlan, setAdaptingPlan] = useState(false);

  useEffect(() => {
    const search = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const titleParam = search?.get('title') || decodeURIComponent(subtopicId || '').replace(/-\d+$/, '').replace(/-/g, ' ');
    setSubtopicTitle(titleParam);

    async function loadMeta() {
      try {
        const res = await apiFetch<{ syllabusMeta: any; topic: any; textbookTitle: string; allSubtopics: any[] }>(
          `/syllabus/${syllabusId}/topics/${topicId}/subtopics?page=1&limit=50`
        );
        setSyllabusMeta(res.syllabusMeta);
        setTopic(res.topic);
        setTextbookTitle(res.textbookTitle);
        const match = (res.allSubtopics || []).find((s: any) => s.id === decodeURIComponent(subtopicId));
        if (match?.title) setSubtopicTitle(match.title);
      } catch (err: any) {
        setError(err.message || 'Failed to load sub-topic context');
      }
    }
    if (syllabusId && topicId) loadMeta();
  }, [syllabusId, topicId, subtopicId]);

  async function loadExplanation(lang: Language = language) {
    if (!subtopicTitle) return;
    try {
      setError('');
      setLoadingExp(true);
      setShowCheckAnswer(false);
      const res = await apiFetch<{
        explanation: any;
        figures?: any[];
        citations?: any[];
        lockedTextbooks?: any[];
      }>(`/syllabus/${syllabusId}/explain`, {
        method: 'POST',
        body: JSON.stringify({
          topicId,
          subtopicTitle,
          textbookTitle,
          language: lang,
        }),
      });
      setExplanation(res.explanation);
      setExplanationFigures(res.figures || []);
      setExplanationCitations(res.citations || []);
      setLockedTextbooks(res.lockedTextbooks || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load explanation');
    } finally {
      setLoadingExp(false);
    }
  }

  useEffect(() => {
    if (subtopicTitle && activeTab === 'explanation' && !explanation) {
      loadExplanation(language);
    }
  }, [subtopicTitle, activeTab]);

  async function loadAction(actionType: 'quiz' | 'flashcards' | 'mindmap' | 'animation') {
    if (!subtopicTitle) return;
    try {
      setError('');
      if (actionType === 'quiz') setLoadingQuiz(true);
      if (actionType === 'flashcards') setLoadingCards(true);
      if (actionType === 'mindmap') setLoadingMap(true);
      if (actionType === 'animation') setLoadingVideo(true);

      const res = await apiFetch<{ payload: any }>(`/syllabus/${syllabusId}/topics/${topicId}/subtopics/action`, {
        method: 'POST',
        body: JSON.stringify({ subtopicTitle, actionType, textbookTitle }),
      });

      if (actionType === 'quiz') {
        setQuizQuestions(res.payload?.questions || []);
        setQIdx(0);
        setSelectedOpt('');
        setConfidence('');
        setQuizFeedback(null);
      } else if (actionType === 'flashcards') {
        setCards(res.payload?.cards || []);
        setCardIdx(0);
        setFlipped(false);
      } else if (actionType === 'mindmap') {
        setMindMapTree(res.payload?.tree || null);
      } else if (actionType === 'animation') {
        setVideoData(res.payload || null);
      }
    } catch (err: any) {
      setError(err.message || `Failed to load ${actionType}`);
    } finally {
      setLoadingQuiz(false);
      setLoadingCards(false);
      setLoadingMap(false);
      setLoadingVideo(false);
    }
  }

  function handleTabSwitch(tab: HubTab) {
    setActiveTab(tab);
    if (tab === 'quiz' && quizQuestions.length === 0) loadAction('quiz');
    if (tab === 'flashcards' && cards.length === 0) loadAction('flashcards');
    if (tab === 'mindmap' && !mindMapTree) loadAction('mindmap');
    if (tab === 'animation' && !videoData) loadAction('animation');
  }

  async function handleSubmitQuizAnswer() {
    const q = quizQuestions[qIdx];
    if (!q || !selectedOpt || !confidence) return;
    const chosen = (q.options || []).find((o: any) => o.key === selectedOpt);
    const isCorrect = selectedOpt === q.correctAnswer;

    setQuizFeedback({
      isCorrect,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      misconceptionLabel: !isCorrect ? chosen?.misconceptionLabel || 'Concept Gap' : null,
    });

    try {
      const res = await apiFetch<{ mastery: any; streak: any }>(
        `/syllabus/${syllabusId}/topics/${topicId}/subtopics/quiz-answer`,
        {
          method: 'POST',
          body: JSON.stringify({ isCorrect }),
        }
      );
      if (res.mastery) {
        setMasteryUpdateMsg(
          `BKT Mastery updated to ${res.mastery.masteryPercentage}%${
            res.streak?.studyStreak ? ` • Study Streak: ${res.streak.studyStreak}d` : ''
          }`
        );
      }
    } catch {
      // Non-fatal
    }
  }

  async function handleAddToPlanner() {
    try {
      setError('');
      setAdaptingPlan(true);
      await apiFetch('/planner/generate', {
        method: 'POST',
        body: JSON.stringify({
          reason: `Prioritized "${subtopicTitle}" under ${topic?.title || syllabusMeta?.subjectName}`,
          focusSubjectName: syllabusMeta?.subjectName,
        }),
      });
      setPlannerMsg(`Study Planner updated! "${syllabusMeta?.subjectName}" is now prioritized.`);
    } catch (err: any) {
      setError(err.message || 'Failed to update study planner');
    } finally {
      setAdaptingPlan(false);
    }
  }

  const tabs: { id: HubTab; label: string; icon: any }[] = [
    { id: 'explanation', label: 'Explanation', icon: BookOpen },
    { id: 'quiz', label: 'Quizzes', icon: HelpCircle },
    { id: 'flashcards', label: 'Flashcards', icon: Layers },
    { id: 'mindmap', label: 'Mind Map', icon: Network },
    { id: 'animation', label: 'Animation', icon: Clapperboard },
    { id: 'planner', label: 'Planner & Mastery', icon: CalendarClock },
  ];

  const currentQuestion = quizQuestions[qIdx];
  const currentCard = cards[cardIdx];

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        {/* Breadcrumbs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
            <Link href="/syllabus" className="hover:text-orange-400">
              Syllabus
            </Link>
            <span>/</span>
            <Link href={`/syllabus/${syllabusId}/select-topics`} className="hover:text-orange-400">
              Select Topics
            </Link>
            <span>/</span>
            <Link href={`/syllabus/${syllabusId}/selected`} className="hover:text-orange-400">
              Selected
            </Link>
            <span>/</span>
            <Link href={`/syllabus/${syllabusId}/topics/${topicId}`} className="hover:text-orange-400">
              {topic?.title || 'Topic'}
            </Link>
            <span>/</span>
            <span className="text-slate-100 font-semibold">{subtopicTitle}</span>
          </div>

          <Link
            href={`/syllabus/${syllabusId}/topics/${topicId}`}
            className="text-xs text-orange-400 hover:underline flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sub-topics
          </Link>
        </div>

        <div>
          <div className="text-xs font-bold uppercase tracking-wide text-orange-400">
            {syllabusMeta?.subjectName} • {topic?.title}
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">{subtopicTitle}</h1>
        </div>

        {error && <ErrorBanner message={error} />}

        {/* Hub Tabs */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTabSwitch(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition ${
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

        {/* TAB 1: EXPLANATION */}
        {activeTab === 'explanation' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-orange-400" />
                <span className="text-xs font-semibold text-slate-300">Language:</span>
                {(['English', 'Telugu', 'Hindi'] as Language[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setLanguage(lang);
                      loadExplanation(lang);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                      language === lang
                        ? 'bg-purple-500/20 border-purple-500/60 text-purple-200'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: 'All Views' },
                    { id: 'textbook', label: 'Textbook + Diagram' },
                    { id: 'handwritten', label: 'Handwritten Notes' },
                    { id: 'student', label: 'Student-Friendly' },
                  ] as { id: ExplainView; label: string }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setExplainView(v.id)}
                    className={`px-2.5 py-1 rounded-lg border font-semibold ${
                      explainView === v.id
                        ? 'bg-orange-500/20 border-orange-500/60 text-orange-200'
                        : 'border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingExp ? (
              <LoadingCard message={`Generating textbook, diagram & handwritten ${language} explanation...`} />
            ) : explanation ? (
              <div className="space-y-5">
                {/* 1. TEXTBOOK + DIAGRAM VIEW */}
                {(explainView === 'all' || explainView === 'textbook') && (
                  <div className="glass-card p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                      <div className="text-xs font-bold text-sky-300 uppercase tracking-wide flex items-center gap-1.5">
                        <BookMarked className="w-4 h-4" />
                        Textbook-Style Explanation ({textbookTitle || 'Selected Textbook'})
                      </div>
                    </div>
                    <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                      {explanation.textbookExplanation || explanation.coreExplanation}
                    </p>
                    {explanation.diagram?.nodes?.length > 0 && (
                      <TextbookDiagram diagram={explanation.diagram} mode="textbook" />
                    )}
                    {explanationFigures.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <div className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4" /> Locked Textbook Figures
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {explanationFigures.map((fig: any, fi: number) => (
                            <div key={fi} className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-3 space-y-1.5">
                              {fig.imageUrl && (
                                <img
                                  src={getAssetUrl(fig.imageUrl)}
                                  alt={fig.caption || fig.title}
                                  className="w-full max-h-44 object-contain rounded-lg bg-slate-900"
                                />
                              )}
                              <div className="text-[11px] text-slate-400">
                                {fig.caption} {fig.textbookTitle ? `(${fig.textbookTitle}, p.${fig.pageNumber || 1})` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {explanationCitations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                        <Lock className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-[11px] text-slate-400">
                          Grounded in {lockedTextbooks.length || 1} locked textbook(s):
                        </span>
                        {explanationCitations.slice(0, 3).map((c: any, ci: number) => (
                          <span
                            key={ci}
                            className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300"
                          >
                            {c.textbookTitle} • p.{c.pageNumber}
                          </span>
                        ))}
                      </div>
                    )}
                    {explanation.formulaOrExample && (
                      <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1">
                        <div className="text-xs font-bold text-sky-300">Worked Textbook Example / Formula</div>
                        <p className="text-sm text-slate-200 whitespace-pre-line">{explanation.formulaOrExample}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. HANDWRITTEN NOTEBOOK VIEW */}
                {(explainView === 'all' || explainView === 'handwritten') && (
                  <div className="rounded-2xl border border-amber-500/30 overflow-hidden shadow-sm">
                    <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <PenTool className="w-4 h-4" />
                        Handwritten Notebook Explanation
                      </span>
                      {explanation.handwrittenNotes?.marginNote && (
                        <span className="font-handwriting text-sm text-rose-300 font-semibold">
                          ★ {explanation.handwrittenNotes.marginNote}
                        </span>
                      )}
                    </div>
                    <div className="notebook-paper pl-14 pr-6 py-5 space-y-4">
                      <h3 className="font-handwriting text-2xl font-bold text-orange-300 underline decoration-amber-400/60">
                        {explanation.handwrittenNotes?.title || `${subtopicTitle} — Quick Notes`}
                      </h3>
                      <ul className="space-y-1 font-handwriting text-xl text-slate-100">
                        {(explanation.handwrittenNotes?.bullets || explanation.keyPoints || []).map(
                          (line: string, i: number) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="text-amber-400">✎</span>
                              <span>{line}</span>
                            </li>
                          )
                        )}
                      </ul>
                      {explanation.diagram?.nodes?.length > 0 && (
                        <div className="pt-2 space-y-2">
                          <TextbookDiagram diagram={explanation.diagram} mode="handwritten" />
                          {explanation.handwrittenNotes?.diagramSketchNote && (
                            <p className="font-handwriting text-lg text-amber-300">
                              ↳ Note: {explanation.handwrittenNotes.diagramSketchNote}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. STUDENT-FRIENDLY VIEW */}
                {(explainView === 'all' || explainView === 'student') && (
                  <div className="glass-card p-6 space-y-5">
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-100">{explanation.headline}</h2>
                    </div>
                    {explanation.intuition && (
                      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                        <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                          <Lightbulb className="w-4 h-4" />
                          Real-World Intuition
                        </div>
                        <p className="text-sm text-slate-200">{explanation.intuition}</p>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-300 uppercase">Step-by-Step Breakdown</div>
                      <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                        {explanation.coreExplanation}
                      </p>
                    </div>
                    {explanation.keyPoints?.length > 0 && (
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-200">
                        {explanation.keyPoints.map((pt: string, i: number) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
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
                    {explanation.quickCheckQuestion?.question && (
                      <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                        <div className="text-xs font-bold text-emerald-300">Quick Self-Check</div>
                        <p className="text-sm text-slate-100">{explanation.quickCheckQuestion.question}</p>
                        <button
                          type="button"
                          onClick={() => setShowCheckAnswer((v) => !v)}
                          className="text-xs font-semibold text-emerald-300 underline"
                        >
                          {showCheckAnswer ? 'Hide Answer' : 'Reveal Answer'}
                        </button>
                        {showCheckAnswer && (
                          <div className="text-xs text-slate-200 pt-1">
                            <strong>Answer:</strong> {explanation.quickCheckQuestion.answer} —{' '}
                            {explanation.quickCheckQuestion.reason}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 2: QUIZZES */}
        {activeTab === 'quiz' && (
          <div className="glass-card p-6 space-y-5">
            {loadingQuiz ? (
              <LoadingCard message={`Generating diagnostic quiz for "${subtopicTitle}"...`} />
            ) : currentQuestion ? (
              <>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Question {qIdx + 1} of {quizQuestions.length}
                  </span>
                  {masteryUpdateMsg && <span className="text-emerald-300 font-semibold">{masteryUpdateMsg}</span>}
                </div>

                <h3 className="text-base font-bold text-slate-100">{currentQuestion.questionText}</h3>

                <div className="space-y-2">
                  {(currentQuestion.options || []).map((opt: any) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={Boolean(quizFeedback)}
                      onClick={() => setSelectedOpt(opt.key)}
                      className={`w-full text-left p-3.5 rounded-xl border text-sm transition ${
                        selectedOpt === opt.key
                          ? 'bg-orange-500/15 border-orange-500 text-slate-100'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <strong className="mr-2">{opt.key}.</strong>
                      {opt.text}
                    </button>
                  ))}
                </div>

                {!quizFeedback && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-300">Confidence Level (Required):</div>
                    <div className="flex flex-wrap gap-2">
                      {CONFIDENCE_OPTIONS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setConfidence(c)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                            confidence === c
                              ? 'bg-purple-500/20 border-purple-500 text-purple-200'
                              : 'border-slate-800 text-slate-400'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!quizFeedback ? (
                  <button
                    type="button"
                    disabled={!selectedOpt || !confidence}
                    onClick={handleSubmitQuizAnswer}
                    className="btn-primary px-5 py-2.5 rounded-xl text-xs"
                  >
                    Submit Answer &amp; Update BKT
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div
                      className={`p-4 rounded-xl border text-xs space-y-1 ${
                        quizFeedback.isCorrect
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                          : 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                      }`}
                    >
                      <div className="font-bold flex items-center gap-1.5 text-sm">
                        {quizFeedback.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                        {quizFeedback.isCorrect
                          ? 'Correct!'
                          : `Incorrect — Correct Answer: ${quizFeedback.correctAnswer}`}
                      </div>
                      {quizFeedback.misconceptionLabel && (
                        <div>Possible Misconception: {quizFeedback.misconceptionLabel}</div>
                      )}
                      {quizFeedback.explanation && <p className="text-slate-200 pt-1">{quizFeedback.explanation}</p>}
                    </div>

                    {qIdx < quizQuestions.length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setQIdx((i) => i + 1);
                          setSelectedOpt('');
                          setConfidence('');
                          setQuizFeedback(null);
                        }}
                        className="btn-primary px-4 py-2 rounded-xl text-xs"
                      >
                        Next Question
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-400">No quiz questions available.</p>
            )}
          </div>
        )}

        {/* TAB 3: FLASHCARDS */}
        {activeTab === 'flashcards' && (
          <div className="glass-card p-6 space-y-5">
            {loadingCards ? (
              <LoadingCard message={`Generating flashcards for "${subtopicTitle}"...`} />
            ) : currentCard ? (
              <>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Card {cardIdx + 1} of {cards.length}
                  </span>
                  <span className="text-purple-300">Click card to flip</span>
                </div>

                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="w-full min-h-[180px] p-6 rounded-2xl border border-slate-700/80 bg-slate-900/70 flex flex-col items-center justify-center text-center gap-3 hover:border-orange-500/50 transition"
                >
                  <span className="text-[10px] uppercase tracking-wider font-bold text-orange-400">
                    {flipped ? 'Answer' : 'Prompt'}
                  </span>
                  <p className="text-base font-bold text-slate-100">
                    {flipped ? currentCard.back : currentCard.front}
                  </p>
                  <RotateCw className="w-4 h-4 text-slate-500 mt-2" />
                </button>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    disabled={cardIdx <= 0}
                    onClick={() => {
                      setCardIdx((i) => i - 1);
                      setFlipped(false);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-800 text-xs text-slate-300 disabled:opacity-40 flex items-center gap-1"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={cardIdx >= cards.length - 1}
                    onClick={() => {
                      setCardIdx((i) => i + 1);
                      setFlipped(false);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-800 text-xs text-slate-300 disabled:opacity-40 flex items-center gap-1"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400">No flashcards generated.</p>
            )}
          </div>
        )}

        {/* TAB 4: MIND MAP */}
        {activeTab === 'mindmap' && (
          <div className="space-y-4">
            {loadingMap ? (
              <LoadingCard message={`Building interactive Mind Map for "${subtopicTitle}"...`} />
            ) : mindMapTree ? (
              <MindMapCanvas tree={mindMapTree} />
            ) : null}
          </div>
        )}

        {/* TAB 5: ANIMATION */}
        {activeTab === 'animation' && (
          <div className="space-y-4">
            {loadingVideo ? (
              <LoadingCard message={`Rendering animated explainer for "${subtopicTitle}"...`} />
            ) : videoData ? (
              <VideoOverviewPlayer video={videoData} stylePreset="chalkboard" />
            ) : null}
          </div>
        )}

        {/* TAB 6: PLANNER & MASTERY */}
        {activeTab === 'planner' && (
          <div className="glass-card p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-100">Add to Adaptive Study Planner &amp; Track Mastery</h2>
            <p className="text-xs text-slate-400">
              Prioritize <strong>{syllabusMeta?.subjectName}</strong> in your personalized adaptive schedule and review your BKT mastery and daily streak.
            </p>
            {plannerMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                {plannerMsg}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={adaptingPlan}
                onClick={handleAddToPlanner}
                className="btn-primary px-4 py-2.5 rounded-xl text-xs"
              >
                {adaptingPlan ? 'Updating Schedule...' : 'Prioritize in Study Planner'}
              </button>
              <Link
                href="/planner"
                className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50"
              >
                Open Adaptive Planner
              </Link>
              <Link
                href="/dashboard"
                className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50"
              >
                View Mastery &amp; Streak
              </Link>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
