'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  CalendarClock,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { PrerequisiteTrace, PrerequisiteTraceData } from '@/components/PrerequisiteTrace';
import { ExplanationCard, ExplanationData } from '@/components/ExplanationModal';
import { apiFetch } from '@/lib/api';

export default function QuizPage() {
  const [subjects, setSubjects] = useState<any[]>([]);
  const [concepts, setConcepts] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);

  const [subjectId, setSubjectId] = useState('');
  const [conceptId, setConceptId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [mode, setMode] = useState<'topic' | 'subject' | 'timed'>('topic');
  const [countPreset, setCountPreset] = useState<'5' | '10' | '15' | '20' | 'custom'>('10');
  const [customCount, setCustomCount] = useState<string>('10');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Active Quiz state
  const [quiz, setQuiz] = useState<any>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [confidence, setConfidence] = useState<number>(3);
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Diagnostic Feedback state
  const [feedback, setFeedback] = useState<any>(null);
  const [explanation, setExplanation] = useState<ExplanationData | null>(null);
  const [explanationCached, setExplanationCached] = useState(false);
  const [explanationLoading, setExplanationLoading] = useState(false);
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');

  useEffect(() => {
    async function loadMeta() {
      try {
        const [meta, mats] = await Promise.all([
          apiFetch<{ subjects: any[]; concepts: any[] }>('/materials/meta/subjects'),
          apiFetch<{ materials: any[] }>('/materials'),
        ]);
        setSubjects(meta.subjects || []);
        setConcepts(meta.concepts || []);
        setMaterials(mats.materials || []);
        if (meta.subjects?.length) {
          setSubjectId(meta.subjects[0]._id);
          const firstConcept = meta.concepts.find((c) => c.subjectId === meta.subjects[0]._id);
          if (firstConcept) setConceptId(firstConcept._id);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load subjects');
      }
    }
    loadMeta();
  }, []);

  // Countdown for Timed Mode
  useEffect(() => {
    if (!quiz || quiz.mode !== 'timed' || quiz.status === 'completed' || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [quiz, secondsLeft]);

  const filteredConcepts = concepts.filter((c) => !subjectId || c.subjectId === subjectId);

  async function handleGenerateQuiz() {
    const finalCount = countPreset === 'custom' ? Number(customCount) : Number(countPreset);
    if (!Number.isInteger(finalCount) || finalCount < 1 || finalCount > 50) {
      setError('Number of questions must be a whole number between 1 and 50.');
      return;
    }
    try {
      setError('');
      setGenerating(true);
      setFeedback(null);
      setExplanation(null);
      setSelectedOption('');
      setCurrentIdx(0);

      const res = await apiFetch<{ quiz: any; questions: any[] }>('/quizzes/generate', {
        method: 'POST',
        body: JSON.stringify({
          subjectId,
          conceptId: mode === 'subject' ? undefined : conceptId,
          materialId: materialId || undefined,
          difficulty,
          mode,
          count: finalCount,
        }),
      });

      setQuiz(res.quiz);
      setQuestions(res.questions || []);
      if (res.quiz.timeLimitSeconds > 0) {
        setSecondsLeft(res.quiz.timeLimitSeconds);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to generate quiz');
    } finally {
      setGenerating(false);
    }
  }

  async function fetchExplanation(
    q: any,
    fb: any,
    targetLang: 'English' | 'Telugu' | 'Hindi'
  ) {
    try {
      setExplanationLoading(true);
      const chosenObj = q.options.find((o: any) => o.key === selectedOption);
      const correctObj = q.options.find((o: any) => o.key === q.correctAnswer);
      const res = await apiFetch<{ explanation: ExplanationData; cached: boolean }>('/ai/explain', {
        method: 'POST',
        body: JSON.stringify({
          conceptId: q.conceptId,
          conceptName: q.conceptName,
          questionText: q.questionText,
          studentAnswered: `${selectedOption}. ${chosenObj?.text || ''}`,
          correctAnswer: `${q.correctAnswer}. ${correctObj?.text || ''}`,
          misconceptionLabel: fb.misconceptionDetected?.misconceptionLabel || 'Conceptual confusion',
          missingPrerequisiteConcept:
            fb.prerequisiteTrace?.rootGap?.name || q.conceptName,
          language: targetLang,
        }),
      });
      setExplanation(res.explanation);
      setExplanationCached(res.cached);
    } catch (err: any) {
      setError(err.message || 'Failed to generate explanation');
    } finally {
      setExplanationLoading(false);
    }
  }

  async function handleSubmitAnswer() {
    if (!selectedOption) {
      setError('Please select an answer option first.');
      return;
    }
    const q = questions[currentIdx];
    try {
      setError('');
      setSubmitting(true);
      const res = await apiFetch(`/quizzes/${quiz._id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: q._id,
          selectedAnswer: selectedOption,
          confidenceLevel: confidence,
        }),
      });
      setFeedback(res);
      setQuiz((prev: any) => ({ ...prev, ...res.quizProgress }));

      if (!res.isCorrect) {
        await fetchExplanation(q, res, language);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit answer');
    } finally {
      setSubmitting(false);
    }
  }

  function handleNextQuestion() {
    setFeedback(null);
    setExplanation(null);
    setSelectedOption('');
    setConfidence(3);
    setCurrentIdx((prev) => prev + 1);
  }

  const currentQuestion = questions[currentIdx];
  const isQuizFinished = quiz && quiz.status === 'completed' && feedback;

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">AI Quiz &amp; Misconception Diagnosis</h1>
          <p className="text-sm text-slate-400 mt-1">
            Generate quizzes from your study materials, rate your confidence, and let MindForge AI
            detect misconceptions, trace prerequisite gaps, and update your BKT mastery.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        {/* Quiz Generator Configuration */}
        {!quiz && (
          <div className="glass-card p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
                <select
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    const first = concepts.find((c) => c.subjectId === e.target.value);
                    setConceptId(first ? first._id : '');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                >
                  {subjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Topic / Concept</label>
                <select
                  value={conceptId}
                  disabled={mode === 'subject'}
                  onChange={(e) => setConceptId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 disabled:opacity-50"
                >
                  {filteredConcepts.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Study Material Source</label>
                <select
                  value={materialId}
                  onChange={(e) => setMaterialId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                >
                  <option value="">All Subject Materials</option>
                  {materials.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.title}
                    </option>
                  ))}
                </select>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Difficulty Level</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition ${
                        difficulty === lvl
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                  <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Quiz Mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'topic', label: 'Topic-Wise' },
                    { id: 'subject', label: 'Full Subject' },
                    { id: 'timed', label: 'Timed' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id as any)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition ${
                        mode === m.id
                          ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                  <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

            <button
              onClick={handleGenerateQuiz}
              disabled={generating}
              className="btn-primary px-6 py-3 rounded-xl text-sm flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating Personalized Quiz...' : 'Generate AI Quiz'}
            </button>
          </div>
        )}

        {generating && <LoadingCard message="Generating misconception-mapped questions from your materials..." />}

        {/* Active Quiz Question */}
        {quiz && currentQuestion && (
          <div className="space-y-5">
            {/* Progress Header */}
            <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-lg bg-orange-500/15 text-orange-300 text-xs font-bold">
                  Question {currentIdx + 1} / {questions.length}
                </span>
                <span className="text-xs text-slate-300 font-medium">
                  {currentQuestion.conceptName} • {currentQuestion.difficulty}
                </span>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
              <div className="flex items-center gap-4 text-xs">
                {quiz.mode === 'timed' && (
                  <span className="flex items-center gap-1 text-amber-300 font-semibold">
                    <Clock className="w-4 h-4" />
                    {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                  </span>
                )}
                <button
                  onClick={() => {
                    setQuiz(null);
                    setQuestions([]);
                    setFeedback(null);
                    setExplanation(null);
                  }}
                  className="text-slate-400 hover:text-slate-200 underline"
                >
                  New Quiz
                </button>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

            {/* Question Card */}
            <div className="glass-card p-6 space-y-5">
              <h2 className="text-lg font-bold text-slate-100 leading-snug">
                {currentQuestion.questionText}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {currentQuestion.options.map((opt: any) => {
                  const isSelected = selectedOption === opt.key;
                  const showOutcome = Boolean(feedback);
                  const isRight = opt.key === currentQuestion.correctAnswer;

                  return (
                    <button
                      key={opt.key}
                      disabled={Boolean(feedback)}
                      onClick={() => setSelectedOption(opt.key)}
                      className={`text-left p-4 rounded-xl border transition flex items-start gap-3 ${
                        showOutcome && isRight
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
                          : showOutcome && isSelected && !isRight
                          ? 'bg-rose-500/15 border-rose-500 text-rose-200'
                          : isSelected
                          ? 'bg-orange-500/15 border-orange-500 text-orange-200'
                          : 'bg-slate-900/70 border-slate-800 hover:border-slate-600 text-slate-200'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-lg bg-slate-800 flex items-center justify-center text-xs font-bold shrink-0">
                        {opt.key}
                      </span>
                      <span className="text-sm">{opt.text}</span>
                    </button>
                  );
                })}
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

              {/* Confidence Scale 1-5 */}
              {!feedback && (
                <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      How confident are you about your answer?
                    </span>
                    <span className="text-xs text-purple-300 font-bold">Level {confidence} / 5</span>
                    <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                  <div className="grid grid-cols-5 gap-2">
                    {[
                      { val: 1, label: '1 • Guessing' },
                      { val: 2, label: '2 • Unsure' },
                      { val: 3, label: '3 • Moderate' },
                      { val: 4, label: '4 • Confident' },
                      { val: 5, label: '5 • Certain' },
                    ].map((c) => (
                      <button
                        key={c.val}
                        type="button"
                        onClick={() => setConfidence(c.val)}
                        className={`py-2 px-1 rounded-lg border text-[11px] font-medium transition ${
                          confidence === c.val
                            ? 'bg-purple-500/25 border-purple-500 text-purple-200'
                            : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                    <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

                  <button
                    onClick={handleSubmitAnswer}
                    disabled={submitting || !selectedOption}
                    className="btn-primary w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm mt-2"
                  >
                    {submitting ? 'Diagnosing Answer...' : 'Submit Answer & Confidence'}
                  </button>
                  <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

            {/* Immediate Diagnostic Results */}
            {feedback && (
              <div className="space-y-5">
                {/* BKT Mastery + Correctness Banner */}
                <div
                  className={`glass-card p-5 border ${
                    feedback.isCorrect ? 'border-emerald-500/40' : 'border-rose-500/40'
                  } flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
                >
                  <div className="flex items-start gap-3">
                    {feedback.isCorrect ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <h3 className="font-bold text-base text-slate-100">
                        {feedback.isCorrect
                          ? 'Great job! Correct Answer!'
                          : "That's okay! Let's understand where the confusion started."}
                      </h3>
                      {!feedback.isCorrect && feedback.misconceptionDetected && (
                        <p className="text-sm text-rose-300 font-semibold mt-0.5 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4" />
                          &ldquo;{feedback.misconceptionDetected.misconceptionLabel}&rdquo;
                        </p>
                      )}
                      {feedback.isCorrect && (
                        <p className="text-xs text-slate-300 mt-1">{feedback.explanation}</p>
                      )}
                      <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                    <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

                  <div className="px-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center gap-3 shrink-0">
                    <TrendingUp className="w-5 h-5 text-orange-400" />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        BKT Mastery ({feedback.masteryUpdate.conceptName})
                        <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                      <div className="text-sm font-extrabold text-slate-100">
                        {feedback.masteryUpdate.masteryBefore}% →{' '}
                        <span className="text-orange-400">{feedback.masteryUpdate.masteryAfter}%</span>
                        <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                      <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                    {!feedback.isCorrect && (
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null);
                          setExplanation(null);
                          setSelectedOption('');
                        }}
                        className="ml-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                    <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                  <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>

                {/* Prerequisite Knowledge Gap Trace */}
                {!feedback.isCorrect && feedback.prerequisiteTrace && (
                  <PrerequisiteTrace trace={feedback.prerequisiteTrace as PrerequisiteTraceData} />
                )}

                {/* 9-Part Personalized AI Explanation */}
                {!feedback.isCorrect && (
                  <ExplanationCard
                    explanation={explanation}
                    cached={explanationCached}
                    language={language}
                    loading={explanationLoading}
                    onChangeLanguage={(lang) => {
                      setLanguage(lang);
                      fetchExplanation(currentQuestion, feedback, lang);
                    }}
                  />
                )}

                {/* Next Question or Quiz Complete */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  {currentIdx < questions.length - 1 ? (
                    <button
                      onClick={handleNextQuestion}
                      className="btn-primary px-6 py-3 rounded-xl text-sm flex items-center gap-2"
                    >
                      Next Question
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="glass-card p-5 w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-emerald-500/30">
                      <div>
                        <h4 className="font-bold text-base text-emerald-300">
                          Quiz Complete! Score: {quiz.scorePercentage}%
                        </h4>
                        <p className="text-xs text-slate-300 mt-1">
                          {isQuizFinished && feedback.planAdapted
                            ? 'Your Adaptive Study Planner has automatically updated based on your quiz results.'
                            : 'BKT mastery scores updated in MongoDB.'}
                        </p>
                        <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                      <div className="flex items-center gap-3">
                        <Link
                          href="/planner"
                          className="btn-primary px-5 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
                        >
                          <CalendarClock className="w-4 h-4" />
                          View Adapted Study Plan
                        </Link>
                        <button
                          onClick={() => {
                            setQuiz(null);
                            setQuestions([]);
                            setFeedback(null);
                            setExplanation(null);
                          }}
                          className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                          Take Another Quiz
                        </button>
                        <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                      <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                  )}
                  <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
                <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Number of Questions ({countPreset === 'custom' ? customCount || '—' : countPreset})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['5', '10', '15', '20', 'custom'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setCountPreset(opt)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        countPreset === opt
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100"
                  />
                )}
              </div>
            </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
