'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clapperboard,
  Clock,
  HelpCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { apiFetch } from '@/lib/api';

export default function PlannerPage() {
  const [plan, setPlan] = useState<any>(null);
  const [syllabi, setSyllabi] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [reschedulingTaskId, setReschedulingTaskId] = useState<string | null>(null);
  const [availableHours, setAvailableHours] = useState<number>(3);
  const [focusSubject, setFocusSubject] = useState<string>('all');
  const [startFromTomorrow, setStartFromTomorrow] = useState<boolean>(false);
  const [error, setError] = useState('');

  async function loadPlan() {
    try {
      setError('');
      setLoading(true);
      const [res, sylRes] = await Promise.all([
        apiFetch<{ plan: any }>('/planner'),
        apiFetch<{ syllabi: any[] }>('/syllabus').catch(() => ({ syllabi: [] })),
      ]);
      setPlan(res.plan);
      setSyllabi(sylRes.syllabi || []);
      if (res.plan?.availableHoursPerDay) {
        setAvailableHours(res.plan.availableHoursPerDay);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load study plan');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlan();
  }, []);

  async function handleRegenerate() {
    try {
      setError('');
      setRegenerating(true);
      const focusLabel = focusSubject === 'all' ? 'all subjects' : focusSubject;
      const reason = `Adapted (${availableHours}h/day, focus: ${focusLabel}${startFromTomorrow ? ', starting tomorrow' : ''})`;
      const res = await apiFetch<{ plan: any }>('/planner/generate', {
        method: 'POST',
        body: JSON.stringify({
          reason,
          availableHoursPerDay: availableHours,
          focusSubjectName: focusSubject,
          startFromTomorrow,
        }),
      });
      setPlan(res.plan);
    } catch (err: any) {
      setError(err.message || 'Failed to regenerate plan');
    } finally {
      setRegenerating(false);
    }
  }

  async function handleToggleTask(taskId: string, current: boolean) {
    try {
      setError('');
      const res = await apiFetch<{ plan: any }>(`/planner/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !current }),
      });
      setPlan(res.plan);
    } catch (err: any) {
      setError(err.message || 'Failed to update task');
    }
  }

  async function handleRescheduleTask(e: React.MouseEvent, taskId: string, shiftDays: number) {
    e.stopPropagation();
    try {
      setError('');
      setReschedulingTaskId(taskId);
      const res = await apiFetch<{ plan: any }>(`/planner/tasks/${taskId}/reschedule`, {
        method: 'PATCH',
        body: JSON.stringify({ shiftDays }),
      });
      setPlan(res.plan);
    } catch (err: any) {
      setError(err.message || 'Failed to reschedule task');
    } finally {
      setReschedulingTaskId(null);
    }
  }

  const subjectOptions = Array.from(
    new Set((plan?.tasks || []).map((t: any) => t.subjectName).filter(Boolean))
  ) as string[];

  // Group tasks by dayNumber
  const groupedDays = new Map<number, any[]>();
  for (const t of plan?.tasks || []) {
    if (!groupedDays.has(t.dayNumber)) groupedDays.set(t.dayNumber, []);
    groupedDays.get(t.dayNumber)!.push(t);
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Personalized Adaptive Study Planner</h1>
            <p className="text-sm text-slate-400 mt-1">
              Built for subjective university exams: master textbook concepts &amp; written answers first, watch visual lessons, then use quizzes for quick revision.
            </p>
          </div>
          <button
            onClick={handleRegenerate}
            disabled={regenerating}
            className="btn-primary px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 self-start"
          >
            <RefreshCw className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'Adapting Schedule...' : 'Adapt & Reschedule Plan'}
          </button>
        </div>

        {error && <ErrorBanner message={error} />}
        {loading && <LoadingCard message="Building your priority-ranked study schedule..." />}

        {!loading && plan && (
          <>
            <div className="glass-card p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2 text-purple-300">
                  <Sparkles className="w-4 h-4 text-orange-400" />
                  <span className="font-semibold">Adaptation #{plan.adaptationCount}:</span>
                  <span className="text-slate-300">{plan.lastAdaptedReason}</span>
                </div>
                <div className="text-slate-400">
                  Current Budget: <span className="text-slate-200 font-semibold">{plan.availableHoursPerDay} hrs/day</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800/70">
                <div>
                  <label htmlFor="planner-hours" className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Daily Study Budget
                  </label>
                  <select
                    id="planner-hours"
                    value={availableHours}
                    onChange={(e) => setAvailableHours(Number(e.target.value))}
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-800 px-3 py-2 text-xs text-slate-100"
                  >
                    {[1, 2, 3, 4, 5, 6].map((h) => (
                      <option key={h} value={h}>
                        {h} {h === 1 ? 'hour' : 'hours'} / day
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="planner-focus" className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Priority Subject
                  </label>
                  <select
                    id="planner-focus"
                    value={focusSubject}
                    onChange={(e) => setFocusSubject(e.target.value)}
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-800 px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="all">Balanced (All Subjects)</option>
                    {subjectOptions.map((sub) => (
                      <option key={sub} value={sub}>
                        Prioritize: {sub}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="planner-start" className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Reschedule Starting
                  </label>
                  <select
                    id="planner-start"
                    value={startFromTomorrow ? 'tomorrow' : 'today'}
                    onChange={(e) => setStartFromTomorrow(e.target.value === 'tomorrow')}
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-800 px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="today">Today (Day 1)</option>
                    <option value="tomorrow">Tomorrow (Shift Forward)</option>
                  </select>
                </div>
              </div>
            </div>

            {groupedDays.size === 0 ? (
              <div className="glass-card p-8 text-center space-y-4">
                <p className="text-sm text-slate-300">
                  No study topics scheduled yet. Upload a Study Material PDF or Syllabus PDF to generate your personalized study plan.
                </p>
                <div className="flex flex-wrap justify-center gap-3 text-xs font-semibold">
                  <Link href="/materials" className="btn-primary px-4 py-2 rounded-xl">
                    Upload Study Material
                  </Link>
                  <Link href="/syllabus" className="px-4 py-2 rounded-xl border border-slate-700 hover:border-orange-400 text-slate-200">
                    Upload Syllabus PDF
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {Array.from(groupedDays.entries())
                  .sort((a, b) => a[0] - b[0])
                  .map(([day, tasks]) => (
                    <div key={day} className="glass-card p-5 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                        <div className="flex items-center gap-2 font-bold text-sm text-slate-100">
                          <CalendarClock className="w-4 h-4 text-orange-400" />
                          Day {day}
                          <span className="text-xs font-normal text-slate-400">
                            ({new Date(tasks[0].scheduledDate).toLocaleDateString()})
                          </span>
                        </div>
                        <span className="text-xs text-slate-400">
                          {tasks.reduce((a, t) => a + t.durationMinutes, 0)} min total
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {tasks.map((task: any) => {
                          const matchedSyllabus = syllabi.find(
                            (s) =>
                              (task.subjectId && String(s.subjectId) === String(task.subjectId)) ||
                              String(s.subjectName || '').trim().toLowerCase() ===
                                String(task.subjectName || '').trim().toLowerCase()
                          );
                          const learnHref = matchedSyllabus
                            ? `/syllabus/${matchedSyllabus._id}/learn`
                            : `/assistant?subject=${encodeURIComponent(task.subjectName || '')}&topic=${encodeURIComponent(
                                task.topicName || ''
                              )}`;
                          const videoHref = `/video-overviews?subject=${encodeURIComponent(
                            task.subjectName || ''
                          )}&topic=${encodeURIComponent(task.topicName || '')}`;
                          const quizHref = `/quiz?subjectId=${encodeURIComponent(
                            String(task.subjectId || '')
                          )}&conceptId=${encodeURIComponent(String(task.conceptId || ''))}`;

                          return (
                          <div
                            key={task._id}
                            onClick={() => handleToggleTask(task._id, task.completed)}
                            className={`p-3.5 rounded-xl border cursor-pointer transition flex flex-col gap-3 ${
                              task.completed
                                ? 'bg-emerald-500/5 border-emerald-500/30 opacity-75'
                                : 'bg-slate-900/70 border-slate-800 hover:border-orange-500/40'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-3">
                              {task.completed ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                              ) : (
                                <Circle className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
                              )}
                              <div>
                                <div className="text-sm font-bold text-slate-100 flex items-center gap-2 flex-wrap">
                                  <span className={task.completed ? 'line-through text-slate-400' : ''}>
                                    {task.topicName}
                                  </span>
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                    {task.subjectName}
                                  </span>
                                  <span
                                    className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                                      task.priorityLevel === 'Critical'
                                        ? 'bg-rose-500/20 text-rose-300'
                                        : task.priorityLevel === 'High'
                                        ? 'bg-orange-500/20 text-orange-300'
                                        : 'bg-purple-500/20 text-purple-300'
                                    }`}
                                  >
                                    {task.priorityLevel} ({task.priorityScore})
                                  </span>
                                </div>
                                <p className="text-xs text-slate-400 mt-1">{task.reason}</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 text-xs shrink-0 pl-8 sm:pl-0">
                              <span className="flex items-center gap-1 text-slate-300 font-semibold">
                                <Clock className="w-3.5 h-3.5 text-orange-400" />
                                {task.durationMinutes}m
                              </span>
                              <span className="text-[11px] text-purple-300 bg-purple-500/10 px-2.5 py-1 rounded-lg">
                                Revise: {new Date(task.revisionDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                              </span>
                              {!task.completed && (
                                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    title="Move to previous day"
                                    aria-label="Move task to previous day"
                                    disabled={task.dayNumber <= 1 || reschedulingTaskId === task._id}
                                    onClick={(e) => handleRescheduleTask(e, task._id, -1)}
                                    className="p-1.5 rounded-lg border border-slate-700/80 text-slate-300 hover:border-orange-500/50 hover:text-orange-300 disabled:opacity-35 disabled:cursor-not-allowed"
                                  >
                                    <ChevronLeft className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Move to next day"
                                    aria-label="Move task to next day"
                                    disabled={reschedulingTaskId === task._id}
                                    onClick={(e) => handleRescheduleTask(e, task._id, 1)}
                                    className="p-1.5 rounded-lg border border-slate-700/80 text-slate-300 hover:border-orange-500/50 hover:text-orange-300 disabled:opacity-35 disabled:cursor-not-allowed"
                                  >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                            </div>

                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex flex-wrap items-center gap-2 pl-8 pt-2 border-t border-slate-800/60 text-[11px] font-semibold"
                            >
                              <Link
                                href={learnHref}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500/15 border border-orange-500/40 text-orange-300 hover:bg-orange-500/25"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                1. Study &amp; Exam Prep
                              </Link>
                              <Link
                                href={videoHref}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/15 border border-purple-500/40 text-purple-300 hover:bg-purple-500/25"
                              >
                                <Clapperboard className="w-3.5 h-3.5" />
                                2. Video Lesson
                              </Link>
                              <Link
                                href={quizHref}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25"
                              >
                                <HelpCircle className="w-3.5 h-3.5" />
                                3. Quick Revision Quiz
                              </Link>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
