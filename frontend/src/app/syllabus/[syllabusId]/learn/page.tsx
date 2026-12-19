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
import { ExamLabelledDiagram } from '@/components/ExamLabelledDiagram';
import { TechnicalDiagramViewer } from '@/components/TechnicalDiagramViewer';
import { OriginalTextbookDiagramCard } from '@/components/OriginalTextbookDiagramCard';
import { DiagramLabelDrill } from '@/components/DiagramLabelDrill';
import { HandwrittenShortNotesCard, ShortNotesData } from '@/components/HandwrittenShortNotesCard';
import { MindMapCanvas } from '@/components/MindMapCanvas';
import { VideoOverviewPlayer } from '@/components/VideoOverviewPlayer';
import { FlipFlashcard } from '@/components/FlipFlashcard';
import { SyllabusPreviousPapersPanel } from '@/components/SyllabusPreviousPapersPanel';
import { apiFetch } from '@/lib/api';

type LearnTab = 'explanation' | 'diagrams' | 'animation' | 'notes' | 'pyq' | 'quiz' | 'flashcards' | 'mindmap';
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
  const [revealedChecks, setRevealedChecks] = useState<Record<number, boolean>>({});
  const [revealedSolutions, setRevealedSolutions] = useState<Record<number, boolean>>({});
  const [checkCount, setCheckCount] = useState<number>(5);
  const [checkQuestions, setCheckQuestions] = useState<any[]>([]);
  const [checkIdx, setCheckIdx] = useState<number>(0);
  const [checkLoading, setCheckLoading] = useState<boolean>(false);
  const [checkStoppedStrong, setCheckStoppedStrong] = useState<boolean>(false);
  const [bookmarkedSet, setBookmarkedSet] = useState<Set<string>>(new Set());
  const [lastSceneMap, setLastSceneMap] = useState<Record<string, number>>({});
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);

  // Content states
  const [explanation, setExplanation] = useState<any>(null);
  const [groundingInfo, setGroundingInfo] = useState<{ mode?: string; citations?: any[]; message?: string }>({});
  const [verificationBadge, setVerificationBadge] = useState<any>(null);
  const [showPassagesModal, setShowPassagesModal] = useState(false);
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
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoUseDefaultDuration, setVideoUseDefaultDuration] = useState(true);
  const [videoDurationMin, setVideoDurationMin] = useState(2);
  const [videoJobStatus, setVideoJobStatus] = useState<{ status: string; progressPct: number } | null>(null);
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
        const bookmarked = new Set<string>(
          (syl.learningProgress || []).filter((p: any) => p.bookmarked).map((p: any) => p.subtopicId)
        );
        const sceneMap: Record<string, number> = {};
        (syl.learningProgress || []).forEach((p: any) => {
          if (typeof p.lastAnimationScene === 'number') sceneMap[p.subtopicId] = p.lastAnimationScene;
        });
        setCompletedSet(done);
        setBookmarkedSet(bookmarked);
        setLastSceneMap(sceneMap);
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

  const highlightKeywords = useMemo(() => {
    const raw: string[] = [];
    if (currentItem?.subtopicTitle) raw.push(currentItem.subtopicTitle);
    const terms = explanation?.terminology || explanation?.importantTerminology || [];
    if (Array.isArray(terms)) {
      terms.forEach((t: any) => {
        if (t?.term && String(t.term).trim().length >= 3) raw.push(String(t.term).trim());
      });
    }
    const prereqs = explanation?.prerequisites || [];
    if (Array.isArray(prereqs)) {
      prereqs.forEach((p: any) => {
        const kw = p?.term || p?.concept;
        if (kw && String(kw).trim().length >= 3) raw.push(String(kw).trim());
      });
    }
    return Array.from(new Set(raw)).sort((a, b) => b.length - a.length).slice(0, 16);
  }, [currentItem?.subtopicTitle, explanation]);

  function formatReadableMath(text?: string | null) {
    if (!text) return '';
    return String(text)
      .replace(/\\text\{([^}]*)\}/g, '$1')
      .replace(/\\mathrm\{([^}]*)\}/g, '$1')
      .replace(/\\Omega/g, 'Ω')
      .replace(/\\mu/g, 'μ')
      .replace(/\\times/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/\\pm/g, '±')
      .replace(/\\approx/g, '≈')
      .replace(/\\leq?/g, '≤')
      .replace(/\\geq?/g, '≥')
      .replace(/\\cdot/g, '·')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1 / $2)')
      .replace(/\$([^$]+)\$/g, '$1')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function renderHighlightedText(text?: string | null) {
    if (!text) return null;
    const str = formatReadableMath(text);
    const escaped = highlightKeywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const patternParts = ['\\*\\*[^*]+\\*\\*'];
    if (escaped.length > 0) {
      patternParts.push(`\\b(?:${escaped.join('|')})\\b`);
    }
    const regex = new RegExp(`(${patternParts.join('|')})`, 'gi');
    const parts = str.split(regex);
    return parts.map((part, idx) => {
      if (!part) return null;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={idx} className="font-bold text-[var(--text-primary)]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (highlightKeywords.some((kw) => kw.toLowerCase() === part.toLowerCase())) {
        return (
          <strong key={idx} className="font-bold text-[var(--text-primary)]">
            {part}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  }
  const selectedBook =
    syllabus?.selectedTextbookTitle ||
    syllabus?.textbooks?.find((b: any) => b.isRecommended)?.title ||
    'Standard Curriculum / General Syllabus Mode';

  async function fetchExplanationAndNotes(item: SelectedItem, lang: Language = language) {
    try {
      setError('');
      setLoadingContent(true);
      setRevealedChecks({});
      setRevealedSolutions({});
      setCheckQuestions([]);
      setCheckIdx(0);
      setCheckStoppedStrong(false);
      const [expRes, notesRes] = await Promise.all([
        apiFetch<{
          explanation: any;
          groundingMode?: string;
          textbookCitations?: any[];
          retrievalMessage?: string;
          verificationBadge?: any;
        }>(
          `/syllabus/${syllabusId}/explain`,
          {
            method: 'POST',
            body: JSON.stringify({
              topicId: item.topicId,
              subtopicTitle: item.subtopicTitle,
              textbookTitle: selectedBook,
              language: lang,
              level: 'Comprehensive',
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
      setVerificationBadge(expRes.verificationBadge || expRes.explanation?.verificationBadge || null);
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
    if (!currentItem || tab === 'explanation' || tab === 'diagrams' || tab === 'notes' || tab === 'pyq' || tab === 'animation') return;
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

  async function handleStartCheckUnderstanding(targetCount: number = checkCount) {
    if (!currentItem) return;
    try {
      setCheckLoading(true);
      setCheckStoppedStrong(false);
      setRevealedChecks({});
      setRevealedSolutions({});
      setCheckIdx(0);
      const res = await apiFetch<{ questions: any[] }>(`/syllabus/${syllabusId}/check-understanding`, {
        method: 'POST',
        body: JSON.stringify({
          topicId: currentItem.topicId,
          subtopicTitle: currentItem.subtopicTitle,
          textbookTitle: selectedBook,
          language,
          level: 'Comprehensive',
          count: targetCount,
        }),
      });
      setCheckQuestions(res.questions || []);
    } catch (err: any) {
      setError(err.message || 'Failed to generate check questions');
    } finally {
      setCheckLoading(false);
    }
  }

  async function handleGenerateSubtopicHdVideo(e: React.FormEvent) {
    e.preventDefault();
    if (!currentItem) return;
    try {
      setError('');
      setLoadingAction(true);
      setVideoJobStatus({ status: 'queued', stageLabel: 'Queued', progressPct: 5 } as any);

      const form = new FormData();
      form.append('syllabusId', syllabusId);
      form.append('subject', syllabus?.subjectName || 'Course');
      form.append('topic', currentItem.subtopicTitle);
      form.append('chapter', currentItem.topicTitle);
      const prefBooks: string[] = [];
      if (syllabus?.selectedTextbook?.title) prefBooks.push(syllabus.selectedTextbook.title);
      if (Array.isArray(syllabus?.textbooks)) {
        syllabus.textbooks.forEach((b: any) => {
          if (b?.title && !prefBooks.includes(b.title)) prefBooks.push(b.title);
        });
      }
      if (prefBooks.length > 0) {
        form.append('preferredBooks', JSON.stringify(prefBooks));
      }
      form.append(
        'userPrompt',
        videoPrompt.trim() ||
          `Explain ${currentItem.subtopicTitle} (${currentItem.topicTitle}) using the approved textbook diagrams, step-by-step flowcharts, and board notes.`
      );
      form.append('useDefaultDuration', String(videoUseDefaultDuration));
      form.append('durationMinutes', String(videoDurationMin));
      form.append('language', language);

      const { job } = await apiFetch<{ job: any }>('/videos/jobs', {
        method: 'POST',
        body: form,
      });

      let activeJob = job;
      for (let i = 0; i < 45; i++) {
        setVideoJobStatus({
          status: activeJob.status,
          stageLabel: activeJob.stageLabel || activeJob.status.replace(/_/g, ' '),
          progressPct: activeJob.progressPct || 10,
        } as any);
        if (activeJob.status === 'completed' && activeJob.timeline) {
          setVideoData(activeJob.timeline);
          break;
        }
        if (activeJob.status === 'failed') {
          throw new Error(activeJob.errorMessage || 'Video generation failed.');
        }
        await new Promise((r) => setTimeout(r, 1200));
        const polled = await apiFetch<{ job: any }>(`/videos/jobs/${activeJob._id}`);
        activeJob = polled.job;
      }
    } catch (err: any) {
      setError(err.message || 'Failed to generate HD video');
    } finally {
      setLoadingAction(false);
    }
  }

  async function handleToggleBookmark() {
    if (!currentItem) return;
    const nextBookmarked = !bookmarkedSet.has(currentItem.subtopicId);
    setBookmarkedSet((prev) => {
      const next = new Set(prev);
      if (nextBookmarked) next.add(currentItem.subtopicId);
      else next.delete(currentItem.subtopicId);
      return next;
    });
    await apiFetch(`/syllabus/${syllabusId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({
        subtopicId: currentItem.subtopicId,
        bookmarked: nextBookmarked,
      }),
    }).catch(() => {});
  }

  function handleAnimationSceneChange(sceneIdx: number) {
    if (!currentItem) return;
    setLastSceneMap((prev) => ({ ...prev, [currentItem.subtopicId]: sceneIdx }));
    apiFetch(`/syllabus/${syllabusId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({
        subtopicId: currentItem.subtopicId,
        lastAnimationScene: sceneIdx,
      }),
    }).catch(() => {});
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
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50 flex items-center gap-1.5 cursor-pointer"
            >
              {sidebarOpen ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              {sidebarOpen ? 'Collapse Topics Sidebar' : 'Open Topics Sidebar'}
            </button>
            <Link
              href={`/syllabus/${syllabusId}`}
              className="text-xs text-orange-400 hover:underline flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Edit Selected Topics &amp; Textbook
            </Link>
          </div>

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
            {sidebarOpen && (
            <aside className="lg:col-span-4 glass-card p-4 space-y-4 lg:sticky lg:top-4">
              <div className="flex items-start justify-between gap-2">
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
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="Collapse sidebar"
                aria-label="Collapse topics sidebar"
                className="p-1.5 rounded-lg border border-slate-700/80 text-slate-400 hover:text-orange-300 hover:border-orange-500/50 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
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
            )}

            {/* MAIN CONTENT */}
            <main className={`${sidebarOpen ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-5`}>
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
                          onClick={handleToggleBookmark}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                            bookmarkedSet.has(currentItem.subtopicId)
                              ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                              : 'border-slate-700 text-slate-300 hover:border-amber-500/50'
                          }`}
                        >
                          <BookMarked className="w-3.5 h-3.5" />
                          {bookmarkedSet.has(currentItem.subtopicId) ? 'Bookmarked' : 'Bookmark'}
                        </button>
                        <button
                          type="button"
                          disabled={savingProgress}
                          onClick={handleToggleComplete}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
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
                          className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:border-orange-500/50 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Regenerate
                        </button>
                      </div>
                    </div>

                    {verificationBadge && (
                      <div
                        className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                          verificationBadge.status === 'textbook_verified'
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                            : verificationBadge.status === 'partially_verified'
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                            : 'bg-slate-900/70 border-slate-700 text-slate-300'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold">
                            [{verificationBadge.label}]
                          </div>
                          {verificationBadge.status !== 'not_verified' ? (
                            <div className="text-[11px] opacity-90">
                              {verificationBadge.chapterTitle && `Chapter: ${verificationBadge.chapterTitle} • `}
                              {verificationBadge.edition && `Edition: ${verificationBadge.edition} • `}
                              {verificationBadge.pageNumbers?.length > 0 &&
                                `Page(s): ${verificationBadge.pageNumbers.join(', ')}`}
                            </div>
                          ) : (
                            <div className="text-[11px] text-amber-300">
                              {verificationBadge.missingSupportNote ||
                                'This topic is not sufficiently covered in the currently available approved textbooks.'}
                            </div>
                          )}
                        </div>
                        {verificationBadge.supportingPassages?.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowPassagesModal(true)}
                            className="px-3 py-1.5 rounded-lg bg-black/30 border border-current text-[11px] font-bold cursor-pointer"
                          >
                            Inspect Supporting Passages ({verificationBadge.supportingPassages.length})
                          </button>
                        )}
                      </div>
                    )}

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

                    {/* Level + Language + Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'explanation', label: 'Textbook Learning', icon: BookOpen },
                            { id: 'diagrams', label: 'Interactive Diagrams', icon: Network },
                            { id: 'animation', label: 'Animated Learning', icon: Clapperboard },
                            { id: 'notes', label: 'Handwritten Notes', icon: PenTool },
                            { id: 'pyq', label: 'Previous Questions', icon: FileText },
                            { id: 'quiz', label: 'AI Quiz', icon: HelpCircle },
                            { id: 'flashcards', label: 'Flashcards', icon: Layers },
                            { id: 'mindmap', label: 'Mind Map', icon: Network },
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

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <div className="flex gap-1">
                          {(['English', 'Telugu', 'Hindi'] as Language[]).map((lang) => (
                            <button
                              key={lang}
                              type="button"
                              onClick={() => setLanguage(lang)}
                              className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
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
                  </div>

                  {/* TAB: EXPLANATION (14-Section Deep Textbook Learning) */}
                  {activeTab === 'explanation' && (
                    loadingContent ? (
                      <LoadingCard message="Generating comprehensive textbook-grounded explanation & diagrams..." />
                    ) : explanation ? (
                      <div className="glass-card p-6 space-y-5">
                        {explanation.sourceAttribution && (
                          <div className="text-[11px] px-3 py-2 rounded-xl bg-slate-900/60 border border-slate-800 text-slate-300 space-y-0.5">
                            {typeof explanation.sourceAttribution === 'string' ? (
                              <div><strong>Source Attribution:</strong> {explanation.sourceAttribution}</div>
                            ) : (
                              <>
                                {explanation.sourceAttribution.syllabusDerived && (
                                  <div><strong>Syllabus:</strong> {explanation.sourceAttribution.syllabusDerived}</div>
                                )}
                                {explanation.sourceAttribution.textbookDerived && (
                                  <div><strong>Textbook:</strong> {explanation.sourceAttribution.textbookDerived}</div>
                                )}
                                {explanation.sourceAttribution.aiSupplementary && (
                                  <div><strong>AI Guide:</strong> {explanation.sourceAttribution.aiSupplementary}</div>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        {/* Table of Contents */}
                        <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-slate-400 mr-1">Jump to:</span>
                          {[
                            { id: 'sec-intro', label: 'Introduction' },
                            { id: 'sec-concepts', label: 'Basic Concepts' },
                            { id: 'sec-explain', label: 'Detailed Explanation' },
                            { id: 'sec-diagrams', label: 'Original Diagrams' },
                            { id: 'sec-formulas', label: 'Formulas & Examples' },
                            { id: 'sec-exam', label: 'Exam & Revision' },
                            { id: 'sec-check', label: 'Check Understanding' },
                          ].map((toc) => (
                            <a
                              key={toc.id}
                              href={`#${toc.id}`}
                              className="px-2 py-0.5 rounded-md bg-slate-800/70 text-slate-300 hover:text-orange-300"
                            >
                              {toc.label}
                            </a>
                          ))}
                        </div>

                        {/* Multiple Textbook Sources */}
                        {Array.isArray(explanation.multipleTextbookSources) && explanation.multipleTextbookSources.length > 0 && (
                          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-1">
                            <div className="font-bold text-emerald-300">Approved Textbook Sources Used</div>
                            <div className="flex flex-wrap gap-2">
                              {explanation.multipleTextbookSources.map((src: any, idx: number) => (
                                <span key={idx} className="px-2.5 py-1 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px] text-slate-200">
                                  <strong>{src.bookTitle}</strong> {src.edition ? `(${src.edition})` : ''}
                                  {src.chapterTitle ? ` • ${src.chapterTitle}` : ''}
                                  {src.pageNumbers?.length > 0 ? ` • p. ${src.pageNumbers.join(', ')}` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Learning Objectives */}
                        {Array.isArray(explanation.learningObjectives) && explanation.learningObjectives.length > 0 && (
                          <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1.5">
                            <div className="text-xs font-bold text-sky-300 uppercase tracking-wide">
                              Learning Objectives
                            </div>
                            <ul className="list-disc list-inside text-xs text-slate-200 space-y-0.5">
                              {explanation.learningObjectives.map((obj: string, i: number) => (
                                <li key={i}>{renderHighlightedText(obj)}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div id="sec-intro" />

                        {/* 1. Topic Introduction */}
                        {(explanation.topicIntroduction?.whatIsIt || explanation.textbookExplanation || explanation.coreExplanation) && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-sky-300 uppercase tracking-wide">
                              1. Topic Introduction
                            </div>
                            {explanation.topicIntroduction?.whatIsIt ? (
                              <div className="space-y-1.5 text-sm text-slate-200 leading-relaxed">
                                <p><strong>What is it:</strong> {renderHighlightedText(explanation.topicIntroduction.whatIsIt)}</p>
                                {explanation.topicIntroduction.whyLearnIt && (
                                  <p><strong>Why learn it:</strong> {renderHighlightedText(explanation.topicIntroduction.whyLearnIt)}</p>
                                )}
                                {explanation.topicIntroduction.problemSolved && (
                                  <p><strong>Problem it solves:</strong> {renderHighlightedText(explanation.topicIntroduction.problemSolved)}</p>
                                )}
                              </div>
                            ) : (
                              <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                                {renderHighlightedText(explanation.textbookExplanation || explanation.coreExplanation)}
                              </p>
                            )}
                          </div>
                        )}

                        {/* 2. Prerequisites */}
                        {Array.isArray(explanation.prerequisites) && explanation.prerequisites.length > 0 && (
                          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                            <div className="text-xs font-bold text-indigo-300 uppercase tracking-wide">
                              2. Prerequisites (What You Need to Know First)
                            </div>
                            <ul className="space-y-1.5 text-xs text-slate-200">
                              {explanation.prerequisites.map((p: any, idx: number) => (
                                <li key={idx}>
                                  <strong className="text-indigo-200">{p.term || p.concept}:</strong> {p.explanation}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Basic Concepts */}
                        <div id="sec-concepts" />
                        {Array.isArray(explanation.basicConcepts) && explanation.basicConcepts.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-cyan-300 uppercase tracking-wide">
                              Basic Concepts
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {explanation.basicConcepts.map((bc: any, idx: number) => (
                                <div key={idx} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs space-y-1">
                                  <div className="font-bold text-cyan-200">{bc.name}</div>
                                  <p className="text-slate-300 leading-relaxed">{renderHighlightedText(bc.explanation)}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 3. Simple Step-by-Step Explanation */}
                        <div id="sec-explain" />
                        {explanation.simpleExplanation && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-emerald-300 uppercase tracking-wide">
                              3. Simple Step-by-Step Explanation
                            </div>
                            <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                              {renderHighlightedText(explanation.simpleExplanation)}
                            </p>
                          </div>
                        )}

                        {/* 4. Real-Life Analogy */}
                        {(explanation.realLifeAnalogy || explanation.intuition) && (
                          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                              <Lightbulb className="w-4 h-4" />
                              4. Real-Life Analogy
                            </div>
                            <p className="text-sm text-slate-200 leading-relaxed">
                              {renderHighlightedText(explanation.realLifeAnalogy || explanation.intuition)}
                            </p>
                          </div>
                        )}

                        {/* 5. Detailed Working */}
                        {((Array.isArray(explanation.detailedWorking) && explanation.detailedWorking.length > 0) ||
                          (typeof explanation.detailedWorking === 'string' && explanation.detailedWorking)) && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-orange-300 uppercase tracking-wide">
                              5. How It Works (Detailed Mechanism)
                            </div>
                            {Array.isArray(explanation.detailedWorking) ? (
                              <ol className="list-decimal list-inside text-sm text-slate-200 space-y-1.5 leading-relaxed">
                                {explanation.detailedWorking.map((step: string, idx: number) => (
                                  <li key={idx}>{renderHighlightedText(step)}</li>
                                ))}
                              </ol>
                            ) : (
                              <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                                {renderHighlightedText(explanation.detailedWorking)}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Subtopics Covered */}
                        {Array.isArray(explanation.subtopicsCovered) && explanation.subtopicsCovered.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-indigo-300 uppercase tracking-wide">
                              Subtopics &amp; Detailed Explanations
                            </div>
                            <div className="space-y-2">
                              {explanation.subtopicsCovered.map((sub: any, idx: number) => (
                                <details key={idx} open={idx < 2} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                                  <summary className="font-bold text-indigo-200 cursor-pointer">{sub.title}</summary>
                                  <p className="text-slate-200 mt-2 leading-relaxed">{renderHighlightedText(sub.explanation)}</p>
                                </details>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Formulas & Derivations */}
                        <div id="sec-formulas" />
                        {Array.isArray(explanation.formulasAndDerivations) && explanation.formulasAndDerivations.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-amber-300 uppercase tracking-wide">
                              Important Formulas &amp; Derivations
                            </div>
                            <div className="space-y-2">
                              {explanation.formulasAndDerivations.map((f: any, idx: number) => (
                                <div key={idx} className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
                                  <div className="font-bold text-amber-200">{f.name}</div>
                                  <div className="font-mono text-sm text-slate-100">{formatReadableMath(f.formula)}</div>
                                  <p className="text-slate-300">{renderHighlightedText(f.explanation)}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 6. Practical Examples */}
                        {Array.isArray(explanation.practicalExamples) && explanation.practicalExamples.length > 0 ? (
                          <div className="space-y-3">
                            <div className="text-xs font-bold text-sky-300 uppercase tracking-wide">
                              6. Practical Worked Examples
                            </div>
                            {explanation.practicalExamples.map((ex: any, idx: number) => (
                              <div key={idx} className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-2">
                                <div className="text-xs font-bold text-sky-200">{ex.title || `Example ${idx + 1}`}</div>
                                {ex.problem && <p className="text-xs text-slate-300">{ex.problem}</p>}
                                {Array.isArray(ex.steps) && (
                                  <ol className="list-decimal list-inside text-xs text-slate-200 space-y-1">
                                    {ex.steps.map((st: string, sIdx: number) => (
                                      <li key={sIdx}>{st}</li>
                                    ))}
                                  </ol>
                                )}
                                {(ex.finalResult || ex.result) && (
                                  <div className="text-xs font-semibold text-emerald-300">
                                    Result: {ex.finalResult || ex.result}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : explanation.formulaOrExample ? (
                          <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1">
                            <div className="text-xs font-bold text-sky-300">6. Worked Example / Formula</div>
                            <p className="text-sm text-slate-200 whitespace-pre-line">
                              {explanation.formulaOrExample}
                            </p>
                          </div>
                        ) : null}

                        {/* 7. Original Textbook Diagrams & Visual Schematics */}
                        <div id="sec-diagrams" />
                        {(explanation.originalDiagrams?.length > 0 ||
                          explanation.diagram?.hasDiagram ||
                          explanation.examDiagram?.hasExamDiagram ||
                          explanation.technicalDiagram?.requiresDiagram) && (
                          <div className="space-y-4">
                            <div className="text-xs font-bold text-purple-300 uppercase tracking-wide">
                              7. Original Textbook Diagrams &amp; Engineering Schematics
                            </div>
                            {Array.isArray(explanation.originalDiagrams) &&
                              explanation.originalDiagrams.map((orig: any) => (
                                <OriginalTextbookDiagramCard key={orig.diagramId} item={orig} />
                              ))}
                            {explanation.diagram?.hasDiagram && (
                              <TextbookDiagram
                                diagram={explanation.diagram}
                                explanation={explanation.diagramExplanation}
                                mode="textbook"
                              />
                            )}
                            {explanation.examDiagram?.hasExamDiagram && (
                              <ExamLabelledDiagram examDiagram={explanation.examDiagram} />
                            )}
                            {explanation.technicalDiagram?.requiresDiagram && (
                              <TechnicalDiagramViewer diagram={explanation.technicalDiagram} />
                            )}
                          </div>
                        )}

                        {/* Comparison Tables */}
                        {Array.isArray(explanation.comparisonTables) && explanation.comparisonTables.length > 0 && (
                          <div className="space-y-3">
                            <div className="text-xs font-bold text-sky-300 uppercase tracking-wide">
                              Comparison Tables
                            </div>
                            {explanation.comparisonTables.map((tbl: any, tIdx: number) => (
                              <div key={tIdx} className="overflow-x-auto rounded-xl border border-slate-800">
                                <div className="px-3 py-2 bg-slate-900/70 text-xs font-bold text-sky-200">{tbl.title}</div>
                                <table className="w-full text-xs text-left">
                                  <thead className="bg-slate-900/90 text-slate-300">
                                    <tr>
                                      {(tbl.headers || []).map((h: string, hi: number) => (
                                        <th key={hi} className="px-3 py-2 border-b border-slate-800">{h}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(tbl.rows || []).map((row: string[], ri: number) => (
                                      <tr key={ri} className="border-b border-slate-800/70">
                                        {row.map((cell: string, ci: number) => (
                                          <td key={ci} className="px-3 py-2 text-slate-200">{cell}</td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* 8. Important Terminology */}
                        {Array.isArray(explanation.terminology || explanation.importantTerminology) &&
                          (explanation.terminology || explanation.importantTerminology).length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-bold text-teal-300 uppercase tracking-wide">
                              8. Important Terminology
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {(explanation.terminology || explanation.importantTerminology).map((t: any, idx: number) => (
                                <div key={idx} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                                  <div className="font-bold text-teal-300">{t.term}</div>
                                  <div className="text-slate-300 mt-0.5">{t.simpleDefinition || t.definition}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 9. Advantages & Disadvantages */}
                        {(explanation.advantages?.length > 0 || explanation.disadvantages?.length > 0) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {explanation.advantages?.length > 0 && (
                              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                                <div className="text-xs font-bold text-emerald-300">9a. Advantages</div>
                                <ul className="list-disc list-inside text-xs text-slate-200 space-y-1">
                                  {explanation.advantages.map((a: string, i: number) => (
                                    <li key={i}>{a}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {explanation.disadvantages?.length > 0 && (
                              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                                <div className="text-xs font-bold text-amber-300">9b. Disadvantages & Trade-offs</div>
                                <ul className="list-disc list-inside text-xs text-slate-200 space-y-1">
                                  {explanation.disadvantages.map((d: string, i: number) => (
                                    <li key={i}>{d}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* 10. Real-World Applications */}
                        {Array.isArray(explanation.applications) && explanation.applications.length > 0 && (
                          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                            <div className="text-xs font-bold text-cyan-300 uppercase tracking-wide">
                              10. Real-World Applications
                            </div>
                            <ul className="list-disc list-inside text-xs text-slate-200 space-y-1">
                              {explanation.applications.map((app: string, idx: number) => (
                                <li key={idx}>{app}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* 11. Common Beginner Mistakes & 12. Exam Preparation */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {(explanation.commonMistake || explanation.commonMistakes?.length > 0) && (
                            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                              <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-4 h-4" />
                                11. Common Beginner Mistakes
                              </div>
                              {Array.isArray(explanation.commonMistakes) && explanation.commonMistakes.length > 0 ? (
                                <ul className="space-y-1 text-xs text-slate-200">
                                  {explanation.commonMistakes.map((m: any, i: number) => (
                                    <li key={i}>
                                      <strong className="text-rose-200">Mistake:</strong> {m.mistake}{' '}
                                      {m.correction && <span className="text-emerald-300">→ Fix: {m.correction}</span>}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="text-xs text-slate-200">{explanation.commonMistake}</p>
                              )}
                            </div>
                          )}
                          {(explanation.examTip || explanation.examPreparation) && (
                            <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/30 space-y-1.5">
                              <div className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                                <GraduationCap className="w-4 h-4" />
                                12. Exam Preparation
                              </div>
                              {explanation.examTip && <p className="text-xs text-slate-200">{explanation.examTip}</p>}
                              {(explanation.examPreparation?.shortQuestions?.length > 0 ||
                                explanation.examPreparation?.shortAnswerQuestions?.length > 0) && (
                                <div className="text-[11px] text-purple-200 pt-1">
                                  <strong>Short Questions:</strong>{' '}
                                  {(explanation.examPreparation.shortQuestions || explanation.examPreparation.shortAnswerQuestions).join(' • ')}
                                </div>
                              )}
                              {(explanation.examPreparation?.longQuestions?.length > 0 ||
                                explanation.examPreparation?.longAnswerQuestions?.length > 0) && (
                                <div className="text-[11px] text-purple-200">
                                  <strong>Essay Questions:</strong>{' '}
                                  {(explanation.examPreparation.longQuestions || explanation.examPreparation.longAnswerQuestions).join(' • ')}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* 13. Quick Revision */}
                        {Array.isArray(explanation.quickRevision) && explanation.quickRevision.length > 0 && (
                          <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/30 space-y-1.5">
                            <div className="text-xs font-bold text-orange-300 uppercase tracking-wide">
                              13. Quick Revision Summary
                            </div>
                            <ul className="list-disc list-inside text-xs text-slate-200 space-y-1">
                              {explanation.quickRevision.map((r: string, idx: number) => (
                                <li key={idx}>{renderHighlightedText(r)}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* 14. Check Your Understanding (Configurable Count + Stop When Strong) */}
                        <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="text-xs font-bold text-emerald-300 uppercase tracking-wide">
                                14. Check Your Understanding
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5">
                                Choose how many practice questions you want, or stop anytime once you feel confident.
                              </p>
                            </div>
                          </div>

                          {checkStoppedStrong ? (
                            <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-3">
                              <div className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4" />
                                Great Confidence! You stopped after {Math.min(checkIdx + 1, checkQuestions.length)} of {checkQuestions.length} questions.
                              </div>
                              <p className="text-xs text-slate-200">
                                You marked yourself strong in <strong>{currentItem.subtopicTitle}</strong>. You can move to the next subtopic or practice again anytime.
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {!completedSet.has(currentItem.subtopicId) && (
                                  <button
                                    type="button"
                                    onClick={handleToggleComplete}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Mark Subtopic Completed
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCheckStoppedStrong(false);
                                    setCheckQuestions([]);
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                                >
                                  Choose New Question Set
                                </button>
                              </div>
                            </div>
                          ) : checkQuestions.length === 0 ? (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-slate-300">Number of questions:</span>
                                {[3, 5, 8, 10].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => setCheckCount(n)}
                                    className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                                      checkCount === n
                                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                        : 'border-slate-700 text-slate-300'
                                    }`}
                                  >
                                    {n} Questions
                                  </button>
                                ))}
                                <input
                                  type="number"
                                  min={1}
                                  max={15}
                                  value={checkCount}
                                  onChange={(e) => setCheckCount(Math.min(15, Math.max(1, Number(e.target.value) || 1)))}
                                  className="w-16 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100"
                                  aria-label="Custom question count"
                                />
                              </div>

                              <button
                                type="button"
                                disabled={checkLoading}
                                onClick={() => handleStartCheckUnderstanding(checkCount)}
                                className="btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                {checkLoading ? `Generating ${checkCount} Questions...` : `Start Practice (${checkCount} Questions)`}
                              </button>

                              {Array.isArray(explanation.checkYourUnderstanding || explanation.checkUnderstanding) &&
                                (explanation.checkYourUnderstanding || explanation.checkUnderstanding).length > 0 && (
                                  <div className="pt-2 border-t border-slate-800 space-y-2">
                                    <div className="text-[11px] font-semibold text-slate-400">
                                      Quick Preview Questions (or click Start Practice above for {checkCount} questions):
                                    </div>
                                    {(explanation.checkYourUnderstanding || explanation.checkUnderstanding).map((chk: any, idx: number) => {
                                      const isProblem =
                                        chk.type === 'problem' ||
                                        (Array.isArray(chk.solutionSteps) && chk.solutionSteps.length > 0) ||
                                        /\b(calculate|find|compute|determine|equivalent|voltage|current|power|solve)\b/i.test(chk.question || '');
                                      return (
                                        <div key={idx} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                                          <p className="text-xs font-semibold text-slate-100">
                                            Q{idx + 1}. {formatReadableMath(chk.question)}
                                          </p>
                                          <div className="flex flex-wrap items-center gap-3">
                                            <button
                                              type="button"
                                              onClick={() => setRevealedChecks((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                                              className="text-[11px] font-bold text-orange-400 hover:underline cursor-pointer"
                                            >
                                              {revealedChecks[idx] ? 'Hide Answer' : 'Show Answer'}
                                            </button>
                                            {(chk.explanation || (Array.isArray(chk.solutionSteps) && chk.solutionSteps.length > 0)) && (
                                              <button
                                                type="button"
                                                onClick={() => setRevealedSolutions((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                                                className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
                                              >
                                                {revealedSolutions[idx]
                                                  ? isProblem
                                                    ? 'Hide Solution'
                                                    : 'Hide Concept Info'
                                                  : isProblem
                                                  ? 'View Solution'
                                                  : 'View 3-Line Concept Info'}
                                              </button>
                                            )}
                                          </div>
                                          {revealedChecks[idx] && (
                                            <p className="text-xs text-emerald-300 bg-emerald-500/10 p-2 rounded-lg">
                                              {formatReadableMath(chk.answer)}
                                            </p>
                                          )}
                                          {revealedSolutions[idx] && (
                                            <div className="text-xs text-slate-200 bg-sky-500/10 border border-sky-500/25 p-2.5 rounded-lg space-y-1">
                                              {isProblem && Array.isArray(chk.solutionSteps) && chk.solutionSteps.length > 0 ? (
                                                <>
                                                  <div className="font-bold text-sky-300">Step-by-Step Solution:</div>
                                                  <ol className="list-decimal list-inside space-y-0.5">
                                                    {chk.solutionSteps.map((st: string, sIdx: number) => (
                                                      <li key={sIdx}>{formatReadableMath(st)}</li>
                                                    ))}
                                                  </ol>
                                                </>
                                              ) : (
                                                <>
                                                  <div className="font-bold text-sky-300">Gun-Shot 3-Line Concept Info:</div>
                                                  <p className="leading-relaxed whitespace-pre-line">{formatReadableMath(chk.explanation || chk.answer)}</p>
                                                </>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-orange-400">
                                  Question {checkIdx + 1} of {checkQuestions.length}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setCheckStoppedStrong(true)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-semibold hover:bg-emerald-500/30 cursor-pointer"
                                >
                                  I&apos;m Strong in This Topic — Stop &amp; Finish
                                </button>
                              </div>

                              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                                <p className="text-sm font-semibold text-slate-100">
                                  {formatReadableMath(checkQuestions[checkIdx]?.question)}
                                </p>
                                <div className="flex flex-wrap items-center gap-4">
                                  <button
                                    type="button"
                                    onClick={() => setRevealedChecks((prev) => ({ ...prev, [checkIdx]: !prev[checkIdx] }))}
                                    className="text-xs font-bold text-orange-400 hover:underline cursor-pointer"
                                  >
                                    {revealedChecks[checkIdx] ? 'Hide Answer' : 'Show Answer'}
                                  </button>
                                  {(checkQuestions[checkIdx]?.explanation ||
                                    (Array.isArray(checkQuestions[checkIdx]?.solutionSteps) &&
                                      checkQuestions[checkIdx]?.solutionSteps.length > 0)) && (
                                    <button
                                      type="button"
                                      onClick={() => setRevealedSolutions((prev) => ({ ...prev, [checkIdx]: !prev[checkIdx] }))}
                                      className="text-xs font-bold text-sky-400 hover:underline cursor-pointer"
                                    >
                                      {revealedSolutions[checkIdx]
                                        ? checkQuestions[checkIdx]?.type === 'problem'
                                          ? 'Hide Solution'
                                          : 'Hide Concept Info'
                                        : checkQuestions[checkIdx]?.type === 'problem'
                                        ? 'View Solution'
                                        : 'View 3-Line Concept Info'}
                                    </button>
                                  )}
                                </div>
                                {revealedChecks[checkIdx] && (
                                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                                    <strong>Answer:</strong> {formatReadableMath(checkQuestions[checkIdx]?.answer)}
                                  </div>
                                )}
                                {revealedSolutions[checkIdx] && (
                                  <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-500/30 space-y-1 text-xs text-slate-200">
                                    {checkQuestions[checkIdx]?.type === 'problem' &&
                                    Array.isArray(checkQuestions[checkIdx]?.solutionSteps) &&
                                    checkQuestions[checkIdx].solutionSteps.length > 0 ? (
                                      <>
                                        <div className="font-bold text-sky-300">Step-by-Step Solution:</div>
                                        <ol className="list-decimal list-inside space-y-0.5">
                                          {checkQuestions[checkIdx].solutionSteps.map((st: string, sIdx: number) => (
                                            <li key={sIdx}>{formatReadableMath(st)}</li>
                                          ))}
                                        </ol>
                                      </>
                                    ) : (
                                      <>
                                        <div className="font-bold text-sky-300">Gun-Shot 3-Line Concept Info:</div>
                                        <p className="leading-relaxed whitespace-pre-line">
                                          {formatReadableMath(checkQuestions[checkIdx]?.explanation || checkQuestions[checkIdx]?.answer)}
                                        </p>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={checkIdx === 0}
                                    onClick={() => setCheckIdx((i) => Math.max(0, i - 1))}
                                    className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 disabled:opacity-40 cursor-pointer"
                                  >
                                    Previous
                                  </button>
                                  <button
                                    type="button"
                                    disabled={checkIdx >= checkQuestions.length - 1}
                                    onClick={() => setCheckIdx((i) => Math.min(checkQuestions.length - 1, i + 1))}
                                    className="px-3 py-1.5 rounded-lg bg-orange-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                                  >
                                    Next Question
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCheckQuestions([]);
                                    setCheckIdx(0);
                                  }}
                                  className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                                >
                                  Change Question Count
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : null
                  )}

                  {/* TAB: INTERACTIVE DIAGRAMS */}
                  {activeTab === 'diagrams' && (
                    loadingContent ? (
                      <LoadingCard message="Preparing interactive diagrams..." />
                    ) : explanation?.originalDiagrams?.length > 0 ||
                      explanation?.diagram?.hasDiagram ||
                      explanation?.examDiagram?.hasExamDiagram ||
                      explanation?.technicalDiagram?.requiresDiagram ? (
                      <div className="glass-card p-6 space-y-5">
                        <div className="text-xs font-bold text-purple-300 uppercase tracking-wide">
                          Original Textbook Diagrams, Technical Schematics &amp; Exam-Ready Drawings
                        </div>
                        {Array.isArray(explanation?.originalDiagrams) &&
                          explanation.originalDiagrams.map((orig: any) => (
                            <div key={orig.diagramId} className="space-y-3">
                              <OriginalTextbookDiagramCard item={orig} />
                              <DiagramLabelDrill
                                subject={syllabus?.subjectName || ''}
                                topic={currentItem.subtopicTitle}
                                diagramId={orig.diagramId}
                                diagramTitle={orig.caption || currentItem.subtopicTitle}
                                caption={orig.caption}
                              />
                            </div>
                          ))}
                        {(!explanation?.originalDiagrams || explanation.originalDiagrams.length === 0) && (
                          <DiagramLabelDrill
                            subject={syllabus?.subjectName || ''}
                            topic={currentItem.subtopicTitle}
                            diagramTitle={explanation?.examDiagram?.title || explanation?.diagram?.title || currentItem.subtopicTitle}
                            componentsToLabel={
                              explanation?.technicalDiagram?.components?.map((c: any) => c.name).filter(Boolean) ||
                              explanation?.examDiagram?.labels
                            }
                          />
                        )}
                        {explanation?.diagram?.hasDiagram && (
                          <TextbookDiagram
                            diagram={explanation.diagram}
                            explanation={explanation.diagramExplanation}
                            mode="textbook"
                          />
                        )}
                        {explanation?.examDiagram?.hasExamDiagram && (
                          <ExamLabelledDiagram examDiagram={explanation.examDiagram} />
                        )}
                        {explanation?.technicalDiagram?.requiresDiagram && (
                          <TechnicalDiagramViewer diagram={explanation.technicalDiagram} />
                        )}
                      </div>
                    ) : (
                      <EmptyState
                        title="No Diagram Required for This Subtopic"
                        description="Switch to Textbook Learning or Animated Learning for visual explanations."
                      />
                    )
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

                  {/* TAB: ANIMATION (1080p HD Video Generator) */}
                  {activeTab === 'animation' && (
                    <div className="space-y-4">
                      <form onSubmit={handleGenerateSubtopicHdVideo} className="glass-card p-5 space-y-3">
                        <div className="text-xs font-bold text-orange-300 uppercase tracking-wide">
                          Generate 1080p HD Educational Video — {currentItem.subtopicTitle}
                        </div>
                        <textarea
                          rows={2}
                          value={videoPrompt}
                          onChange={(e) => setVideoPrompt(e.target.value)}
                          placeholder={`Describe how you want ${currentItem.subtopicTitle} explained (e.g., use textbook diagram + draw flowchart block by block)...`}
                          className="w-full px-3 py-2 rounded-xl border border-slate-700 text-xs"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-2 font-semibold text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={videoUseDefaultDuration}
                                onChange={(e) => setVideoUseDefaultDuration(e.target.checked)}
                                className="accent-orange-500 w-4 h-4"
                              />
                              Use default duration
                            </label>
                            {!videoUseDefaultDuration && (
                              <div className="flex items-center gap-1">
                                {[2, 5, 10].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setVideoDurationMin(m)}
                                    className={`px-2 py-0.5 rounded-md border font-bold cursor-pointer ${
                                      videoDurationMin === m
                                        ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                                        : 'border-slate-700 text-slate-300'
                                    }`}
                                  >
                                    {m}m
                                  </button>
                                ))}
                                <input
                                  type="number"
                                  min={1}
                                  max={30}
                                  value={videoDurationMin}
                                  onChange={(e) => setVideoDurationMin(Math.max(1, Math.min(30, Number(e.target.value) || 2)))}
                                  className="w-14 px-2 py-0.5 rounded-md border border-slate-700 text-xs"
                                />
                              </div>
                            )}
                          </div>
                          <button
                            type="submit"
                            disabled={loadingAction}
                            className="btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            {loadingAction
                              ? `${(videoJobStatus as any)?.stageLabel || videoJobStatus?.status || 'Queued'} (${videoJobStatus?.progressPct || 0}%)...`
                              : 'Generate Animated Video'}
                          </button>
                        </div>
                      </form>

                      {loadingAction ? (
                        <LoadingCard message={`${(videoJobStatus as any)?.stageLabel || 'Planning scenes & resolving textbook diagrams'} (${videoJobStatus?.progressPct || 0}%)...`} />
                      ) : videoData ? (
                        <VideoOverviewPlayer
                          video={videoData}
                          initialSceneIdx={lastSceneMap[currentItem.subtopicId] || 0}
                          onSceneChange={handleAnimationSceneChange}
                        />
                      ) : null}
                    </div>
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

      {showPassagesModal && verificationBadge?.supportingPassages?.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowPassagesModal(false)}
        >
          <div
            className="glass-card max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <div className="text-xs font-bold uppercase text-emerald-300">
                  {verificationBadge.label}
                </div>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">
                  Supporting Textbook Passages
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPassagesModal(false)}
                className="px-3 py-1 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              {verificationBadge.supportingPassages.map((p: any, idx: number) => (
                <div key={idx} className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5 text-xs">
                  <div className="flex flex-wrap justify-between gap-2 font-bold text-orange-300">
                    <span>{p.bookTitle} {p.edition ? `(${p.edition})` : ''}</span>
                    <span>{p.chapterTitle ? `${p.chapterTitle} • ` : ''}Page {p.pageNumber}</span>
                  </div>
                  <p className="text-slate-200 leading-relaxed whitespace-pre-line">{p.excerpt}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
