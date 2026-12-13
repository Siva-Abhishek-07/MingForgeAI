'use client';

import React from 'react';
import { Sparkles, Globe, BookOpen, Lightbulb, Dumbbell, HelpCircle, Database } from 'lucide-react';

export interface ExplanationData {
  studentAnswered: string;
  correctAnswer: string;
  whySelectedIsIncorrect: string;
  misconceptionBehindMistake: string;
  missingPrerequisiteConcept: string;
  simpleExplanation: string;
  realWorldExample: string;
  correctiveExercise: string;
  followUpQuestion: string;
  groundedInMaterial: boolean;
  materialLimitationNote: string;
  source: string;
  language: string;
}

export function ExplanationCard({
  explanation,
  cached,
  language,
  loading,
  onChangeLanguage,
}: {
  explanation: ExplanationData | null;
  cached?: boolean;
  language: 'English' | 'Telugu' | 'Hindi';
  loading?: boolean;
  onChangeLanguage: (lang: 'English' | 'Telugu' | 'Hindi') => void;
}) {
  return (
    <div className="glass-card p-5 border-orange-500/30 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-500/20 border border-orange-500/30 flex items-center justify-center text-orange-300">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-slate-100 text-sm">Personalized AI Tutor Explanation</h4>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>Source: {explanation?.source || 'Gemini'}</span>
              {cached && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  <Database className="w-3 h-3" /> Cached
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Language Switcher */}
        <div className="flex items-center gap-1.5 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
          <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
          {(['English', 'Telugu', 'Hindi'] as const).map((lang) => (
            <button
              key={lang}
              disabled={loading}
              onClick={() => onChangeLanguage(lang)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                language === lang
                  ? 'bg-orange-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="py-8 text-center text-sm text-slate-400 animate-pulse">
          Generating personalized {language} explanation...
        </div>
      )}

      {!loading && explanation && (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <div className="text-[10px] uppercase tracking-wider text-rose-300 font-semibold">1. You Answered</div>
              <div className="text-sm font-bold text-rose-200 mt-0.5">{explanation.studentAnswered}</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">2. Correct Answer</div>
              <div className="text-sm font-bold text-emerald-200 mt-0.5">{explanation.correctAnswer}</div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
            <div>
              <span className="font-semibold text-orange-300">3. Why your answer is incorrect: </span>
              <span className="text-slate-200">{explanation.whySelectedIsIncorrect}</span>
            </div>
            <div>
              <span className="font-semibold text-rose-300">4. Misconception behind mistake: </span>
              <span className="text-slate-200">{explanation.misconceptionBehindMistake}</span>
            </div>
            <div>
              <span className="font-semibold text-purple-300">5. Missing prerequisite concept: </span>
              <span className="text-slate-200">{explanation.missingPrerequisiteConcept}</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
            <div className="flex items-start gap-2">
              <BookOpen className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-sky-300">6. Simple Explanation</div>
                <p className="text-slate-200 mt-0.5 leading-relaxed">{explanation.simpleExplanation}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Lightbulb className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-amber-300">7. Real-World Example</div>
                <p className="text-slate-200 mt-0.5 leading-relaxed">{explanation.realWorldExample}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Dumbbell className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-emerald-300">8. Corrective Learning Exercise</div>
                <p className="text-slate-200 mt-0.5 leading-relaxed">{explanation.correctiveExercise}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <HelpCircle className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-purple-300">9. Follow-Up Check</div>
                <p className="text-slate-200 mt-0.5 leading-relaxed">{explanation.followUpQuestion}</p>
              </div>
            </div>
          </div>

          {explanation.materialLimitationNote && (
            <div className="px-3 py-2 rounded-lg bg-slate-800/60 border border-slate-700/60 text-[11px] text-slate-400">
              {explanation.groundedInMaterial ? 'Grounded in Study Material: ' : 'Source Note: '}
              {explanation.materialLimitationNote}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
