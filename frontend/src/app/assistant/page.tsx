'use client';

import React, { useEffect, useState } from 'react';
import { Send, Sparkles, Globe, BookOpen, Lock, Image as ImageIcon } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { MermaidDiagram } from '@/components/MermaidDiagram';
import { apiFetch, getAssetUrl } from '@/lib/api';

interface ChatFigure {
  title?: string;
  caption?: string;
  textbookTitle?: string;
  pageNumber?: number;
  imageUrl?: string;
}

interface ChatCitation {
  textbookTitle: string;
  pageNumber: number;
  chapter?: string;
}

interface ChatMessage {
  role: 'user' | 'ai';
  text: string;
  example?: string;
  diagram?: { type: string; code: string; caption?: string };
  figures?: ChatFigure[];
  citations?: ChatCitation[];
  lockedTextbooks?: { _id: string; title: string }[];
}

export default function AssistantPage() {
  const [question, setQuestion] = useState('');
  const [topic, setTopic] = useState('');
  const [subjects, setSubjects] = useState<any[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [strictMode, setStrictMode] = useState(true);
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    apiFetch<{ subjects: any[] }>('/materials/meta/subjects')
      .then((res) => {
        const list = res.subjects || [];
        setSubjects(list);
        if (list.length > 0) setSubjectId(list[0]._id);
      })
      .catch(() => null);
  }, []);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    const qText = question.trim();
    setMessages((prev) => [...prev, { role: 'user', text: qText }]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await apiFetch<any>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          question: qText,
          topic,
          language,
          subjectId: subjectId || undefined,
          strictMode,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: res.answer,
          example: res.example,
          diagram: res.diagram,
          figures: res.figures || [],
          citations: res.citations || [],
          lockedTextbooks: res.lockedTextbooks || [],
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: err.message || 'Could not reach AI assistant.' },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">AI Study Assistant</h1>
            <p className="text-sm text-slate-400 mt-1">
              Answers strictly from your locked textbooks, with inline flowcharts and textbook figures.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-200"
            >
              <option value="">All Subjects</option>
              {subjects.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setStrictMode((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                strictMode
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {strictMode ? 'Strict 2-Book Mode: ON' : 'Strict 2-Book Mode: OFF'}
            </button>
            <div className="flex items-center gap-1.5 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
              <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
              {(['English', 'Telugu', 'Hindi'] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => setLanguage(lang)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    language === lang ? 'bg-orange-500 text-white' : 'text-slate-400'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="glass-card p-5 min-h-[420px] flex flex-col justify-between space-y-4">
          <div className="space-y-4 overflow-y-auto max-h-[540px] pr-1">
            {messages.length === 0 && (
              <div className="text-center py-14 text-sm text-slate-400">
                <Sparkles className="w-6 h-6 text-orange-400 mx-auto mb-2" />
                Ask anything from your syllabus or locked textbooks — get explanations, flowcharts, and textbook figures.
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`p-4 rounded-xl text-sm ${
                  m.role === 'user'
                    ? 'bg-orange-500/15 border border-orange-500/30 ml-8'
                    : 'bg-slate-900/70 border border-slate-800 mr-4 space-y-3'
                }`}
              >
                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>

                {m.example && (
                  <p className="text-xs text-slate-300 pt-2 border-t border-slate-800/70">
                    <span className="font-semibold text-orange-300">Example: </span>
                    {m.example}
                  </p>
                )}

                {m.diagram?.code && (
                  <MermaidDiagram code={m.diagram.code} caption={m.diagram.caption} />
                )}

                {m.figures && m.figures.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {m.figures.map((fig, fi) => (
                      <div
                        key={fi}
                        className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{fig.title || 'Textbook Figure'}</span>
                        </div>
                        {fig.imageUrl && (
                          <img
                            src={getAssetUrl(fig.imageUrl)}
                            alt={fig.caption || fig.title || 'Textbook figure'}
                            className="w-full max-h-48 object-contain rounded-lg bg-slate-900"
                          />
                        )}
                        <div className="text-[11px] text-slate-400">
                          {fig.caption} {fig.textbookTitle ? `(${fig.textbookTitle}, p.${fig.pageNumber || 1})` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {m.citations && m.citations.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/70">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                    {m.citations.slice(0, 3).map((c, ci) => (
                      <span
                        key={ci}
                        className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300"
                      >
                        {c.textbookTitle} • p.{c.pageNumber}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && <div className="text-xs text-slate-400 animate-pulse">Generating answer, flowchart &amp; textbook figures...</div>}
          </div>

          <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-800/70">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Topic (optional)"
              className="sm:w-44 px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
            />
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question about your textbook or syllabus..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-sm"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Ask
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
