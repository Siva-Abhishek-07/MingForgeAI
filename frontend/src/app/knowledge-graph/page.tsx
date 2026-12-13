'use client';

import React, { useEffect, useState } from 'react';
import { GitBranch, ArrowRight, AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { PrerequisiteTrace, PrerequisiteTraceData } from '@/components/PrerequisiteTrace';
import { apiFetch } from '@/lib/api';

export default function KnowledgeGraphPage() {
  const [subjects, setSubjects] = useState<any[]>([]);
  const [nodes, setNodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedTrace, setSelectedTrace] = useState<PrerequisiteTraceData | null>(null);
  const [tracingId, setTracingId] = useState<string | null>(null);

  useEffect(() => {
    async function loadGraph() {
      try {
        setLoading(true);
        const res = await apiFetch<{ subjects: any[]; nodes: any[] }>('/mastery/graph');
        setSubjects(res.subjects || []);
        setNodes(res.nodes || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load concept graph');
      } finally {
        setLoading(false);
      }
    }
    loadGraph();
  }, []);

  async function handleDiagnose(conceptId: string) {
    try {
      setTracingId(conceptId);
      const res = await apiFetch<{ trace: PrerequisiteTraceData }>('/ai/diagnose', {
        method: 'POST',
        body: JSON.stringify({ conceptId }),
      });
      setSelectedTrace(res.trace);
    } catch (err: any) {
      setError(err.message || 'Failed to trace prerequisite gap');
    } finally {
      setTracingId(null);
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Prerequisite Concept Graph &amp; BKT Mastery</h1>
          <p className="text-sm text-slate-400 mt-1">
            Click any concept node to trace upstream dependencies and locate the earliest missing foundation.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}
        {loading && <LoadingCard message="Loading prerequisite concept dependency graph..." />}

        {!loading &&
          subjects.map((subj) => {
            const subjNodes = nodes.filter((n) => n.subjectId === subj._id);
            if (subjNodes.length === 0) return null;

            return (
              <div key={subj._id} className="glass-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-base text-slate-100 flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-orange-400" />
                    {subj.name}
                  </h2>
                  <span className="text-xs text-slate-400">{subjNodes.length} concepts</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {subjNodes.map((node) => {
                    const isWeak = node.masteryPercentage < 60;
                    const isMastered = node.masteryPercentage >= 75;
                    const prereqNames = (node.prerequisites || [])
                      .map((pid: string) => nodes.find((x) => x._id === pid)?.name)
                      .filter(Boolean);

                    return (
                      <div
                        key={node._id}
                        className={`p-4 rounded-xl border space-y-2.5 transition ${
                          isWeak
                            ? 'bg-rose-500/5 border-rose-500/30'
                            : isMastered
                            ? 'bg-emerald-500/5 border-emerald-500/30'
                            : 'bg-slate-900/70 border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                              {isWeak ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                              ) : isMastered ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              ) : null}
                              {node.name}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Level {node.level} • Exam Weight {Math.round((node.examWeight || 0.7) * 100)}%
                            </div>
                          </div>
                          <span
                            className={`text-sm font-extrabold ${
                              isMastered ? 'text-emerald-400' : isWeak ? 'text-rose-400' : 'text-orange-400'
                            }`}
                          >
                            {node.masteryPercentage}%
                          </span>
                        </div>

                        {prereqNames.length > 0 && (
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 flex-wrap">
                            <span>Requires:</span>
                            {prereqNames.map((pn: string, i: number) => (
                              <span key={i} className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                {pn}
                              </span>
                            ))}
                          </div>
                        )}

                        <button
                          onClick={() => handleDiagnose(node._id)}
                          disabled={tracingId === node._id}
                          className="w-full py-1.5 px-3 rounded-lg bg-slate-800/80 hover:bg-purple-500/20 border border-slate-700 hover:border-purple-500/40 text-xs font-semibold text-purple-200 flex items-center justify-center gap-1.5 transition"
                        >
                          <Search className="w-3.5 h-3.5" />
                          {tracingId === node._id ? 'Tracing...' : 'Trace Prerequisites'}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

        {selectedTrace && <PrerequisiteTrace trace={selectedTrace} />}
      </div>
    </AppShell>
  );
}
