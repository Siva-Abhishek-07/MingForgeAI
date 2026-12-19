'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Flame,
  Trophy,
  AlertTriangle,
  Calendar,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  BookOpen,
  TrendingUp,
  Plus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import {
  SubjectMasteryChart,
  WeeklyPerformanceChart,
  LearningProgressChart,
  StrongVsWeakChart,
} from '@/components/Charts';
import { apiFetch } from '@/lib/api';

export default function StudentDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showExamForm, setShowExamForm] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examSubject, setExamSubject] = useState('');
  const [examDateInput, setExamDateInput] = useState('');
  const [savingExam, setSavingExam] = useState(false);

  async function loadDashboard() {
    try {
      setError('');
      setLoading(true);
      const res = await apiFetch('/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleSaveExam(e: React.FormEvent) {
    e.preventDefault();
    if (!examSubject.trim() || !examDateInput) return;
    const todayLocal = new Date().toLocaleDateString('en-CA');
    if (examDateInput < todayLocal) {
      setError('Exam date cannot be in the past.');
      return;
    }
    try {
      setSavingExam(true);
      if (editingExamId) {
        await apiFetch(`/auth/exams/${editingExamId}`, {
          method: 'PATCH',
          body: JSON.stringify({ subjectName: examSubject.trim(), examDate: examDateInput }),
        });
      } else {
        await apiFetch('/auth/exams', {
          method: 'POST',
          body: JSON.stringify({ subjectName: examSubject.trim(), examDate: examDateInput }),
        });
      }
      setShowExamForm(false);
      setEditingExamId(null);
      setExamSubject('');
      setExamDateInput('');
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Failed to save exam');
    } finally {
      setSavingExam(false);
    }
  }

  async function handleDeleteExam(examId: string) {
    try {
      await apiFetch(`/auth/exams/${examId}`, { method: 'DELETE' });
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Failed to delete exam');
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        {loading && <LoadingCard message="Loading your adaptive learning telemetry..." />}
        {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

        {!loading && data && (
          <>
            {/* Welcome Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Welcome back, <span className="gradient-text">{data.welcomeName}</span>!
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Ready to make today&apos;s learning count?{' '}
                  {data.overallMastery >= 70
                    ? "You're building strong momentum across your subjects."
                    : "You're making progress! Let's focus on strengthening your core foundations."}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <Link
                  href="/materials"
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 border border-slate-700 hover:border-purple-500/50 text-slate-200 transition"
                >
                  Upload PDF
                </Link>
                <Link
                  href="/quiz"
                  className="btn-primary px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  Take Adaptive Quiz
                </Link>
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="glass-card p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Overall Mastery</span>
                  <TrendingUp className="w-4 h-4 text-orange-500" />
                </div>
                <div className="text-2xl font-extrabold text-[var(--text-primary)] mt-2 tabular-nums">{data.overallMastery}%</div>
                <div className="w-full h-1.5 bg-[var(--bg-secondary)] rounded-full mt-2 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-orange-500 to-purple-500"
                    style={{ width: `${data.overallMastery}%` }}
                  />
                </div>
              </div>

              <div className="glass-card p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Learning Progress</span>
                  <BookOpen className="w-4 h-4 text-purple-500" />
                </div>
                <div className="text-2xl font-extrabold text-[var(--text-primary)] mt-2 tabular-nums">{data.overallProgress}%</div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">Curriculum completion</p>
              </div>

              <div className="glass-card p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Topics Mastered</span>
                  <Trophy className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-extrabold text-emerald-300 mt-2">
                  {data.topicsMasteredCount}
                  <span className="text-sm font-normal text-slate-400"> / {data.totalTrackedTopics}</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">BKT ≥ 75% mastery</p>
              </div>

              <div className="glass-card p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Weak Topics</span>
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                </div>
                <div className="text-2xl font-extrabold text-rose-300 mt-2">{data.weakTopics.length}</div>
                <p className="text-[11px] text-slate-400 mt-1">Needs prerequisite repair</p>
              </div>

              <div className="glass-card p-4 col-span-2 lg:col-span-1">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Study Streak</span>
                  <Flame className="w-4 h-4 text-orange-400" />
                </div>
                <div className="text-2xl font-extrabold text-orange-300 mt-2">{data.studyStreak} Days</div>
                <p className="text-[11px] text-slate-400 mt-1">Keep the momentum</p>
              </div>
            </div>

            {/* Subject Mastery Overview */}
            {data.subjectOverview && data.subjectOverview.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-base text-[var(--text-primary)]">Subject Mastery Overview</h2>
                  <Link href="/knowledge-graph" className="text-xs text-purple-400 hover:underline">
                    View Prerequisite Graph →
                  </Link>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.subjectOverview.map((subj: any) => (
                    <div key={subj.subjectId} className="glass-card p-5 space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-sm text-[var(--text-primary)]">{subj.subjectName}</h3>
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {subj.attemptedTopicsCount} topic(s) practiced
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            subj.status === 'Mastered'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : subj.status === 'Needs Attention'
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-orange-500/15 text-orange-400'
                          }`}
                        >
                          {subj.status}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--text-secondary)]">Overall Mastery</span>
                          <span className="font-bold text-[var(--text-primary)] tabular-nums">
                            {subj.overallMastery !== null ? `${subj.overallMastery}%` : '—'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[var(--bg-secondary)] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-orange-500 to-purple-500"
                            style={{ width: `${subj.overallMastery || 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                        <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Topics to Improve
                        </div>
                        {subj.topicsToImprove.length === 0 ? (
                          <p className="text-[11px] text-[var(--text-muted)]">Not enough learning data yet</p>
                        ) : (
                          <div className="space-y-1.5">
                            {subj.topicsToImprove.map((t: any) => (
                              <div
                                key={t.conceptId}
                                className="flex items-center justify-between text-xs bg-[var(--bg-secondary)] px-2.5 py-1.5 rounded-lg"
                              >
                                <span className="text-[var(--text-primary)] truncate">{t.conceptName}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] font-semibold text-rose-400 tabular-nums">
                                    {t.masteryPercentage}%
                                  </span>
                                  <Link
                                    href="/quiz"
                                    className="text-[11px] font-semibold text-orange-400 hover:underline"
                                  >
                                    Practice
                                  </Link>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AI Recommendations + Upcoming Exams */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="glass-card p-5 lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-orange-400" />
                    AI-Generated Next-Step Recommendations
                  </h2>
                  <Link href="/knowledge-graph" className="text-xs text-purple-300 hover:underline">
                    View Knowledge Graph →
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {data.recommendations.map((rec: any, i: number) => (
                    <div key={i} className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-1">
                      <div className="text-xs font-bold text-orange-500">{rec.title}</div>
                      <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">{rec.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-purple-400" />
                    Upcoming Exams
                  </h2>
                  {!showExamForm && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingExamId(null);
                        setExamSubject('');
                        setExamDateInput('');
                        setShowExamForm(true);
                      }}
                      className="text-xs font-semibold text-orange-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Another Exam
                    </button>
                  )}
                </div>

                {showExamForm && (
                  <form onSubmit={handleSaveExam} className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] space-y-2.5">
                    <input
                      required
                      value={examSubject}
                      onChange={(e) => setExamSubject(e.target.value)}
                      placeholder="Subject name (e.g., Operating Systems)"
                      className="w-full px-3 py-1.5 rounded-lg border text-xs"
                    />
                    <input
                      type="date"
                      required
                      min={new Date().toLocaleDateString('en-CA')}
                      value={examDateInput}
                      onChange={(e) => setExamDateInput(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingExam}
                        className="btn-primary px-3 py-1.5 rounded-lg text-xs"
                      >
                        {savingExam ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExamForm(false);
                          setEditingExamId(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-2.5">
                  {data.upcomingExams.length === 0 && (
                    <p className="text-xs text-[var(--text-muted)] py-2">
                      No exams scheduled yet. Click &ldquo;+ Add Another Exam&rdquo; when you&apos;re ready.
                    </p>
                  )}
                  {data.upcomingExams.map((ex: any, i: number) => (
                    <div
                      key={ex._id || i}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{ex.subject}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {new Date(ex.examDate).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2.5 py-1 rounded-lg bg-orange-500/15 text-orange-400 text-xs font-bold">
                          {ex.daysLeft}d left
                        </span>
                        {ex.isCustom && ex._id && (
                          <>
                            <button
                              type="button"
                              aria-label="Edit exam"
                              onClick={() => {
                                setEditingExamId(ex._id);
                                setExamSubject(ex.subject);
                                setExamDateInput(new Date(ex.examDate).toLocaleDateString('en-CA'));
                                setShowExamForm(true);
                              }}
                              className="p-1 text-[var(--text-muted)] hover:text-orange-400 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete exam"
                              onClick={() => handleDeleteExam(ex._id)}
                              className="p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 4 Recharts Analytics (axes always visible; empty when no activity) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-card p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)]">Subject-Wise Mastery (%)</h3>
                  {!data.charts.subjectMasteryChart?.length && (
                    <span className="text-[11px] text-[var(--text-muted)]">No activity yet</span>
                  )}
                </div>
                <SubjectMasteryChart data={data.charts.subjectMasteryChart || []} />
              </div>
              <div className="glass-card p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)]">Weekly Quiz Performance (%)</h3>
                  {!data.charts.weeklyPerformanceChart?.length && (
                    <span className="text-[11px] text-[var(--text-muted)]">No quizzes yet</span>
                  )}
                </div>
                <WeeklyPerformanceChart data={data.charts.weeklyPerformanceChart || []} />
              </div>
              <div className="glass-card p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)]">Learning Progress Over Time</h3>
                  {!data.charts.learningProgressChart?.length && (
                    <span className="text-[11px] text-[var(--text-muted)]">No activity yet</span>
                  )}
                </div>
                <LearningProgressChart data={data.charts.learningProgressChart || []} />
              </div>
              <div className="glass-card p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)]">Strong vs Weak Topics</h3>
                  {!data.charts.strongVsWeakChart?.length && (
                    <span className="text-[11px] text-[var(--text-muted)]">No activity yet</span>
                  )}
                </div>
                <StrongVsWeakChart data={data.charts.strongVsWeakChart || []} />
              </div>
            </div>

            {/* Today's Study Plan + Active Misconceptions + Recent Quizzes */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Today's Study Plan */}
              <div className="glass-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Today&apos;s Personalized Study Plan</h3>
                  <Link href="/planner" className="text-xs text-orange-400 hover:underline flex items-center gap-1">
                    Full Plan <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {data.todaysStudyPlan.map((task: any) => (
                    <div
                      key={task._id}
                      className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                          {task.completed && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                          {task.topicName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{task.reason}</div>
                      </div>
                      <span className="shrink-0 text-[11px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 font-semibold">
                        {task.durationMinutes}m
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Identified Misconceptions */}
              <div className="glass-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-rose-300">Identified Misconceptions</h3>
                  <Link href="/quiz" className="text-xs text-orange-400 hover:underline">
                    Diagnose →
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {data.activeMisconceptions.length === 0 && (
                    <p className="text-xs text-slate-400">No active misconceptions detected yet.</p>
                  )}
                  {data.activeMisconceptions.map((mc: any) => (
                    <div key={mc._id} className="p-3 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-200">{mc.conceptName}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-semibold">
                          {mc.repeatCount}x repeat • Priority {mc.priorityScore}
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-200">&ldquo;{mc.misconceptionLabel}&rdquo;</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Quiz Performance */}
              <div className="glass-card p-5 space-y-3">
                <h3 className="font-bold text-sm">Recent Quiz Performance</h3>
                <div className="space-y-2.5">
                  {data.recentQuizzes.length === 0 && (
                    <p className="text-xs text-slate-400">No completed quizzes yet.</p>
                  )}
                  {data.recentQuizzes.map((q: any) => (
                    <div
                      key={q._id}
                      className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-200">{q.topicName}</div>
                        <div className="text-[11px] text-slate-400">
                          {q.subjectName} • {q.difficulty}
                        </div>
                      </div>
                      <span
                        className={`text-sm font-extrabold ${
                          q.scorePercentage >= 70
                            ? 'text-emerald-400'
                            : q.scorePercentage >= 50
                            ? 'text-orange-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {q.scorePercentage}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
