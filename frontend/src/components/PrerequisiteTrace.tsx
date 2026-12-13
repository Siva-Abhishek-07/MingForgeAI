'use client';

import React, { useState } from 'react';
import { ArrowRight, GitBranch, AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';

export interface PrerequisiteTraceData {
  targetConcept: { conceptId: string; name: string };
  chain: {
    conceptId: string;
    name: string;
    level: number;
    masteryPercentage: number;
    attempts: number;
    isWeak: boolean;
    isTarget: boolean;
  }[];
  rootGap: { conceptId: string; name: string; masteryPercentage: number };
  hasUpstreamGap: boolean;
  rootCauseExplanation: string;
  recommendation: string;
  diagnosticQuestions: {
    _id: string;
    conceptName: string;
    questionText: string;
    options: { key: string; text: string; isCorrect: boolean; misconceptionLabel: string }[];
    correctAnswer: string;
    explanation: string;
  }[];
}

export function PrerequisiteTrace({ trace }: { trace: PrerequisiteTraceData }) {
  const [diagAnswers, setDiagAnswers] = useState<Record<string, string>>({});

  return (
    <div className="glass-card p-5 border-purple-500/30 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
            <GitBranch className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-slate-100 text-sm">Prerequisite Knowledge Gap Trace</h4>
            <p className="text-xs text-slate-400">Tracing root cause behind {trace.targetConcept.name}</p>
          </div>
        </div>
        {trace.hasUpstreamGap && (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            Root Gap: {trace.rootGap.name}
          </span>
        )}
      </div>

      {/* Visual Chain */}
      <div className="flex flex-wrap items-center gap-2 py-2">
        {trace.chain.map((node, idx) => {
          const isRoot = node.conceptId === trace.rootGap.conceptId && trace.hasUpstreamGap;
          return (
            <React.Fragment key={node.conceptId}>
              <div
                className={`px-3 py-2 rounded-xl border text-xs ${
                  isRoot
                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-200'
                    : node.isTarget
                    ? 'bg-orange-500/15 border-orange-500/40 text-orange-200'
                    : node.masteryPercentage >= 60
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  {isRoot && <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />}
                  {node.name}
                </div>
                <div className="text-[10px] opacity-80 mt-0.5">
                  Mastery: {node.masteryPercentage}% {isRoot ? '• Missing Root' : node.isTarget ? '• Target' : ''}
                </div>
              </div>
              {idx < trace.chain.length - 1 && <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />}
            </React.Fragment>
          );
        })}
      </div>

      <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs space-y-1">
        <p className="text-slate-200 font-medium">{trace.rootCauseExplanation}</p>
        <p className="text-orange-300 font-semibold">Next Step: {trace.recommendation}</p>
      </div>

      {/* Diagnostic Questions on Prerequisites */}
      {trace.diagnosticQuestions && trace.diagnosticQuestions.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-800/80">
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-300">
            <HelpCircle className="w-4 h-4" />
            Quick Prerequisite Diagnostic Check
          </div>
          {trace.diagnosticQuestions.map((dq) => {
            const chosen = diagAnswers[dq._id];
            return (
              <div key={dq._id} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
                <div className="text-xs font-medium text-slate-200">
                  <span className="text-purple-400 mr-1.5">[{dq.conceptName}]</span>
                  {dq.questionText}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {dq.options.map((opt) => {
                    const selected = chosen === opt.key;
                    const showResult = Boolean(chosen);
                    return (
                      <button
                        key={opt.key}
                        onClick={() => setDiagAnswers((prev) => ({ ...prev, [dq._id]: opt.key }))}
                        className={`text-left px-3 py-2 rounded-lg border text-xs transition ${
                          showResult && opt.key === dq.correctAnswer
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                            : showResult && selected && opt.key !== dq.correctAnswer
                            ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                            : 'bg-slate-800/50 border-slate-700/70 hover:border-purple-500/40 text-slate-300'
                        }`}
                      >
                        <span className="font-bold mr-1.5">{opt.key}.</span>
                        {opt.text}
                      </button>
                    );
                  })}
                </div>
                {chosen && (
                  <div className="text-[11px] text-slate-300 flex items-start gap-1.5 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{dq.explanation}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
