'use client';

import React, { useEffect, useState } from 'react';
import {
  Users,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Edit3,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';

export default function TeacherDashboardPage() {
  const { user } = useAuth();
  const [students, setStudents] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [correctionMap, setCorrectionMap] = useState<Record<string, string>>({});

  async function loadTeacherData() {
    try {
      setError('');
      setLoading(true);
      const [sRes, aRes] = await Promise.all([
        apiFetch<{ students: any[] }>('/teacher/students'),
        apiFetch('/teacher/analytics'),
      ]);
      setStudents(sRes.students || []);
      setAnalytics(aRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load teacher console');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.role === 'teacher') {
      loadTeacherData();
    }
  }, [user?.role]);

  async function handleReview(id: string, status: 'approved' | 'corrected' | 'rejected') {
    try {
      const correctedMisconception = correctionMap[id];
      await apiFetch(`/teacher/approvals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          correctedMisconception: status === 'corrected' ? correctedMisconception : undefined,
        }),
      });
      await loadTeacherData();
    } catch (err: any) {
      setError(err.message || 'Failed to update approval');
    }
  }

  return (
    <AppShell requiredRole="teacher">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Teacher Console &amp; Misconception Governance</h1>
          <p className="text-sm text-slate-400 mt-1">
            Monitor student mastery, inspect class-wide weak concepts, and approve or refine AI misconception mappings.
          </p>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadTeacherData} />}
        {loading && <LoadingCard message="Loading student telemetry and approval queue..." />}

        {!loading && analytics && (
          <>
            {/* Registered Students */}
            <div className="glass-card p-5 space-y-4">
              <h2 className="font-bold text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-orange-400" />
                Registered Students ({students.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="pb-2.5 font-semibold">Student</th>
                      <th className="pb-2.5 font-semibold">Avg Mastery</th>
                      <th className="pb-2.5 font-semibold">Quizzes</th>
                      <th className="pb-2.5 font-semibold">Active Misconceptions</th>
                      <th className="pb-2.5 font-semibold">Weak Topics</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {students.map((st) => (
                      <tr key={st._id} className="hover:bg-slate-900/40">
                        <td className="py-3">
                          <div className="font-semibold text-slate-100">{st.name}</div>
                          <div className="text-[11px] text-slate-400">{st.email}</div>
                        </td>
                        <td className="py-3 font-bold text-orange-300">{st.avgMastery}%</td>
                        <td className="py-3 text-slate-300">{st.quizzesCompleted}</td>
                        <td className="py-3 text-rose-300 font-semibold">{st.activeMisconceptions}</td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-1">
                            {(st.weakTopics || []).slice(0, 3).map((wt: string, i: number) => (
                              <span key={i} className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px]">
                                {wt}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Weak Concepts + Common Misconceptions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-card p-5 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                  Weakest Concepts Across Class
                </h3>
                <div className="space-y-2.5">
                  {analytics.weakConceptsSummary.slice(0, 6).map((c: any, idx: number) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-200">{c.conceptName}</span>
                      <span className="text-xs font-extrabold text-orange-300">{c.avgMastery}% avg</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass-card p-5 space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-400" />
                  Top Recurring Misconceptions
                </h3>
                <div className="space-y-2.5">
                  {analytics.commonMisconceptions.slice(0, 5).map((mc: any) => (
                    <div key={mc._id} className="p-3 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-200">{mc.conceptName}</span>
                        <span className="text-rose-300 font-semibold">{mc.repeatCount}x repeat</span>
                      </div>
                      <p className="text-[11px] text-rose-200">&ldquo;{mc.misconceptionLabel}&rdquo;</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Teacher Approval Queue */}
            <div className="glass-card p-5 space-y-4">
              <h3 className="font-bold text-sm">Misconception Mappings &amp; AI Explanation Approval Queue</h3>
              <div className="space-y-3">
                {analytics.approvals.map((item: any) => (
                  <div key={item._id} className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-semibold uppercase text-[10px]">
                          {item.itemType.replace('_', ' ')}
                        </span>
                        <span className="font-bold text-slate-100">{item.conceptName}</span>
                        <span className="text-slate-400">• {item.subjectName}</span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                          item.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : item.status === 'corrected'
                            ? 'bg-sky-500/20 text-sky-300'
                            : item.status === 'rejected'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>

                    {item.questionText && (
                      <p className="text-xs text-slate-300">
                        <span className="text-slate-400">Question: </span>
                        {item.questionText} ({item.incorrectOption})
                      </p>
                    )}

                    <p className="text-xs text-orange-200">
                      <span className="text-slate-400">Proposed Misconception / Snippet: </span>
                      {item.correctedMisconception || item.proposedMisconception || item.explanationSnippet}
                    </p>

                    {item.status === 'pending' && (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                        <input
                          placeholder="Optional: type corrected misconception label..."
                          value={correctionMap[item._id] || ''}
                          onChange={(e) =>
                            setCorrectionMap((prev) => ({ ...prev, [item._id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleReview(item._id, 'approved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            onClick={() => handleReview(item._id, 'corrected')}
                            className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs font-semibold flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Save Correction
                          </button>
                          <button
                            onClick={() => handleReview(item._id, 'rejected')}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
