'use client';

import React from 'react';
import { PenTool, Sparkles, BookMarked } from 'lucide-react';
import { MermaidDiagram } from '@/components/MermaidDiagram';

export interface ShortNotesData {
  title: string;
  sourceBook?: string;
  language?: string;
  summaryLine: string;
  bulletNotes: { tag: string; text: string }[];
  formulas?: { label: string; expression: string; meaning: string }[];
  diagrams?: { title: string; type: string; mermaidCode: string }[];
  quickMemoryTrick?: string;
  pageStyleHint?: 'ruled-paper' | 'dot-grid';
}

const TAG_COLORS: Record<string, string> = {
  DEF: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  KEY: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  RULE: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  EX: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  IMP: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export function HandwrittenShortNotesCard({ notes }: { notes: ShortNotesData }) {
  const isDotGrid = notes.pageStyleHint === 'dot-grid';

  return (
    <div className="rounded-2xl border border-amber-500/30 overflow-hidden shadow-sm">
      <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
          <PenTool className="w-4 h-4" />
          Handwritten Short Notes
        </span>
        {notes.sourceBook && (
          <span className="text-[11px] text-slate-300 flex items-center gap-1">
            <BookMarked className="w-3.5 h-3.5 text-orange-400" />
            {notes.sourceBook}
          </span>
        )}
      </div>

      <div
        className={`${
          isDotGrid ? 'dot-grid-paper px-6' : 'notebook-paper pl-14 pr-6'
        } py-5 space-y-5`}
      >
        <div className="space-y-1">
          <h3 className="font-handwriting text-2xl font-bold text-orange-300 underline decoration-amber-400/60">
            {notes.title}
          </h3>
          {notes.summaryLine && (
            <p className="font-handwriting text-lg text-amber-200">{notes.summaryLine}</p>
          )}
        </div>

        {notes.bulletNotes?.length > 0 && (
          <ul className="space-y-2.5">
            {notes.bulletNotes.map((item, idx) => {
              const tag = (item.tag || 'KEY').toUpperCase();
              const badgeCls = TAG_COLORS[tag] || TAG_COLORS.KEY;
              return (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 mt-1 ${badgeCls}`}
                  >
                    {tag}
                  </span>
                  <span className="font-handwriting text-xl text-slate-100 leading-snug">
                    {item.text}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {notes.formulas && notes.formulas.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-sky-300">
              Boxed Formulas
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {notes.formulas.map((f, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl border-2 border-dashed border-sky-400/50 bg-slate-950/60 space-y-1"
                >
                  <div className="text-xs font-bold text-sky-300">{f.label}</div>
                  <div className="font-mono text-sm text-white font-semibold">{f.expression}</div>
                  {f.meaning && <div className="text-xs text-slate-300">{f.meaning}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {notes.diagrams && notes.diagrams.length > 0 && (
          <div className="space-y-3">
            {notes.diagrams.map((d, idx) => (
              <MermaidDiagram key={idx} title={d.title} mermaidCode={d.mermaidCode} />
            ))}
          </div>
        )}

        {notes.quickMemoryTrick && (
          <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-1" />
            <div className="font-handwriting text-lg text-amber-200">
              <strong>Memory Hook:</strong> {notes.quickMemoryTrick}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
