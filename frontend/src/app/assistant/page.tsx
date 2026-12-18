'use client';

import React, { useState } from 'react';
import { Send, Sparkles, Globe } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { MermaidDiagram } from '@/components/MermaidDiagram';
import { apiFetch } from '@/lib/api';

interface ChatMessage {
  role: 'user' | 'ai';
  text: string;
  example?: string;
  diagram?: { type: string; code: string; caption?: string };
}

export default function AssistantPage() {
  const [question, setQuestion] = useState('');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    const qText = question.trim();
    setMessages((prev) => [...prev, { role: 'user', text: qText }]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        answer: string;
        example?: string;
        diagram?: { type: string; code: string; caption?: string };
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          question: qText,
          topic,
          language,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: res.answer,
          example: res.example,
          diagram: res.diagram,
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
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">AI Study Assistant</h1>
            <p className="text-sm text-slate-400 mt-1">
              Ask questions about your study materials and get instant explanations with flowcharts in English, Telugu, or Hindi.
            </p>
          </div>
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

        <div className="glass-card p-5 min-h-[380px] flex flex-col justify-between space-y-4">
          <div className="space-y-3 overflow-y-auto max-h-[520px] pr-1">
            {messages.length === 0 && (
              <div className="text-center py-12 text-sm text-slate-400">
                <Sparkles className="w-6 h-6 text-orange-400 mx-auto mb-2" />
                Ask anything about your syllabus or a tricky concept — I&apos;ll generate a visual flowchart alongside the answer!
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`p-3.5 rounded-xl text-sm ${
                  m.role === 'user'
                    ? 'bg-orange-500/15 border border-orange-500/30 ml-8'
                    : 'bg-slate-900/70 border border-slate-800 mr-4 space-y-2.5'
                }`}
              >
                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                {m.example && (
                  <p className="text-xs text-slate-400 pt-1.5 border-t border-slate-800/70">
                    Example: {m.example}
                  </p>
                )}
                {m.diagram?.code && (
                  <MermaidDiagram code={m.diagram.code} caption={m.diagram.caption} />
                )}
              </div>
            ))}
            {loading && <div className="text-xs text-slate-400 animate-pulse">Generating answer &amp; flowchart...</div>}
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
              placeholder="Ask a question about your study material..."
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
