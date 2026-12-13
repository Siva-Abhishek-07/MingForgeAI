'use client';

import React, { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Coffee, Timer, CheckCircle2, Flame } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

export default function FocusModePage() {
  const [studyMinutes, setStudyMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [mode, setMode] = useState<'study' | 'break'>('study');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  const [sessionsToday, setSessionsToday] = useState(0);
  const [focusMinutesToday, setFocusMinutesToday] = useState(0);
  const [tasks, setTasks] = useState<any[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');

  useEffect(() => {
    const todayKey = new Date().toISOString().split('T')[0];
    const saved = localStorage.getItem(`mindforge_focus_${todayKey}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      setSessionsToday(parsed.sessions || 0);
      setFocusMinutesToday(parsed.minutes || 0);
    }

    apiFetch<{ plan: any }>('/planner')
      .then((res) => {
        const uncompleted = (res.plan?.tasks || []).filter((t: any) => !t.completed);
        setTasks(uncompleted);
        if (uncompleted.length > 0) setSelectedTaskId(uncompleted[0]._id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (mode === 'study') {
            const nextSessions = sessionsToday + 1;
            const nextMinutes = focusMinutesToday + studyMinutes;
            setSessionsToday(nextSessions);
            setFocusMinutesToday(nextMinutes);
            const todayKey = new Date().toISOString().split('T')[0];
            localStorage.setItem(
              `mindforge_focus_${todayKey}`,
              JSON.stringify({ sessions: nextSessions, minutes: nextMinutes })
            );
            setMode('break');
            return breakMinutes * 60;
          } else {
            setMode('study');
            return studyMinutes * 60;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [running, mode, studyMinutes, breakMinutes, sessionsToday, focusMinutesToday]);

  function handleReset(targetMode: 'study' | 'break' = mode) {
    setRunning(false);
    setMode(targetMode);
    setSecondsLeft((targetMode === 'study' ? studyMinutes : breakMinutes) * 60);
  }

  async function handleCompleteTask() {
    if (!selectedTaskId) return;
    try {
      await apiFetch(`/planner/tasks/${selectedTaskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: true }),
      });
      setTasks((prev) => prev.filter((t) => t._id !== selectedTaskId));
    } catch {}
  }

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const activeTask = tasks.find((t) => t._id === selectedTaskId);

  return (
    <AppShell requiredRole="student">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Focus Mode</h1>
          <p className="text-sm text-slate-400 mt-1">
            A calm, distraction-free Pomodoro timer connected to your daily study plan.
          </p>
        </div>

        {/* Daily Stats */}
        <div className="grid grid-cols-2 gap-4">
          <div className="glass-card p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Sessions Completed Today</div>
              <div className="text-2xl font-extrabold mt-1">{sessionsToday}</div>
            </div>
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
          </div>
          <div className="glass-card p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Daily Focus Time</div>
              <div className="text-2xl font-extrabold mt-1">{focusMinutesToday} min</div>
            </div>
            <Flame className="w-6 h-6 text-orange-400" />
          </div>
        </div>

        {/* Timer Card */}
        <div className="glass-card p-8 text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800/70 text-xs font-semibold">
            {mode === 'study' ? (
              <>
                <Timer className="w-3.5 h-3.5 text-orange-400" />
                Study Session
              </>
            ) : (
              <>
                <Coffee className="w-3.5 h-3.5 text-emerald-400" />
                Break Time
              </>
            )}
          </div>

          <div className="text-6xl sm:text-7xl font-extrabold tracking-tight tabular-nums">
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </div>

          {activeTask && (
            <div className="text-xs text-slate-400">
              Focusing on: <span className="font-semibold text-orange-400">{activeTask.topicName}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => setRunning(!running)}
              className="btn-primary px-6 py-2.5 rounded-xl text-sm flex items-center gap-2"
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {running ? 'Pause' : 'Start Focus'}
            </button>
            <button
              onClick={() => handleReset(mode)}
              className="px-4 py-2.5 rounded-xl text-sm font-medium bg-slate-800/70 hover:bg-slate-700/70 text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>

          {/* Custom Durations */}
          <div className="pt-5 border-t border-slate-800/60 grid grid-cols-2 gap-4 max-w-sm mx-auto text-left">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Study (min)</label>
              <input
                type="number"
                min={5}
                max={90}
                value={studyMinutes}
                onChange={(e) => {
                  const v = Number(e.target.value) || 25;
                  setStudyMinutes(v);
                  if (!running && mode === 'study') setSecondsLeft(v * 60);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Break (min)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={breakMinutes}
                onChange={(e) => {
                  const v = Number(e.target.value) || 5;
                  setBreakMinutes(v);
                  if (!running && mode === 'break') setSecondsLeft(v * 60);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-sm"
              />
            </div>
          </div>
        </div>

        {/* Linked Planner Task */}
        {tasks.length > 0 && (
          <div className="glass-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Linked Study Plan Task
              </label>
              <select
                value={selectedTaskId}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-sm"
              >
                {tasks.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.topicName} ({t.durationMinutes}m)
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={handleCompleteTask}
              className="px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-end"
            >
              <CheckCircle2 className="w-4 h-4" />
              Mark Task Complete
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
