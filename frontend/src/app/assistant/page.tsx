'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileText,
  Globe,
  PenTool,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ErrorBanner, LoadingCard } from '@/components/StatusStates';
import { DiagramLabelDrill } from '@/components/DiagramLabelDrill';
import { apiFetch } from '@/lib/api';

function renderBoldKeywords(text: string) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-extrabold text-orange-400 dark:text-orange-300">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export default function SubjectiveExamPrepPage() {
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');

  const [packLoading, setPackLoading] = useState(false);
  const [packError, setPackError] = useState('');
  const [prepData, setPrepData] = useState<any>(null);

  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<{ role: 'user' | 'ai'; text: string; example?: string }[]>([]);

  async function generatePrepPack(targetSubject: string, targetTopic: string, targetLang = language) {
    if (!targetTopic.trim()) return;
    try {
      setPackError('');
      setPackLoading(true);
      const res = await apiFetch<any>('/ai/exam-prep', {
        method: 'POST',
        body: JSON.stringify({
          subject: targetSubject.trim(),
          topic: targetTopic.trim(),
          language: targetLang,
        }),
      });
      setPrepData(res);
    } catch (err: any) {
      setPackError(err.message || 'Failed to generate subjective exam prep pack.');
    } finally {
      setPackLoading(false);
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qTopic = params.get('topic') || '';
    const qSub = params.get('subject') || '';
    if (qSub) setSubject(qSub);
    if (qTopic) {
      setTopic(qTopic);
      generatePrepPack(qSub, qTopic, language);
    }
  }, []);

  async function handleAskDoubt(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    const qText = question.trim();
    setMessages((prev) => [...prev, { role: 'user', text: qText }]);
    setQuestion('');
    setChatLoading(true);

    try {
      const res = await apiFetch<{ answer: string; example?: string }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          question: qText,
          topic: topic.trim(),
          language,
        }),
      });
      setMessages((prev) => [...prev, { role: 'ai', text: res.answer, example: res.example }]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: err.message || 'Could not reach AI assistant.' },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  const pack = prepData?.pack;
  const vStatus = prepData?.verificationStatus || 'Not Verified';
  const isVerified = vStatus === 'Textbook Verified';

  return (
    <AppShell requiredRole="student">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-orange-400" />
              Subjective Exam Prep Studio
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Structured 2-mark definitions, step-by-step explanations, labelled exam diagrams, and 10-mark essay outlines—not a generic chat.
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
            <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
            {(['English', 'Telugu', 'Hindi'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => {
                  setLanguage(lang);
                  if (topic.trim()) generatePrepPack(subject, topic, lang);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  language === lang ? 'bg-orange-500 text-white' : 'text-slate-400'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        {/* Topic Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generatePrepPack(subject, topic, language);
          }}
          className="glass-card p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Subject</label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., DBMS, Computer Networks"
              className="w-full px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Topic to Prepare *</label>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Normalization, B+ Trees, TCP Congestion"
              className="w-full px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={packLoading || !topic.trim()}
              className="w-full btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {packLoading ? 'Preparing...' : 'Prepare Exam Pack'}
            </button>
          </div>
        </form>

        {packError && <ErrorBanner message={packError} />}
        {packLoading && <LoadingCard message={`Building subjective exam pack for "${topic}"...`} />}

        {/* Structured Subjective Exam Prep Pack */}
        {!packLoading && pack && (
          <div className="space-y-4">
            {/* Verification + Textbook Source Banner */}
            <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold border ${
                    isVerified
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : vStatus === 'Partially Verified'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  {isVerified ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                  {vStatus}
                </span>
                {prepData.matchedBook?.bookTitle && (
                  <span className="text-slate-300 font-medium">
                    Source: {prepData.matchedBook.bookTitle}
                    {prepData.matchedBook.edition ? ` (${prepData.matchedBook.edition})` : ''}
                    {prepData.pages?.length ? ` • Pages ${prepData.pages.join(', ')}` : ''}
                  </span>
                )}
              </div>
              <span className="text-slate-400 font-semibold">{prepData.topic}</span>
            </div>

            {/* 1. 2-Mark Gun-Shot Answer */}
            <div className="glass-card p-5 space-y-2 border-l-4 border-l-emerald-500">
              <div className="text-xs font-extrabold uppercase tracking-wide text-emerald-400">
                2-Mark Gun-Shot Answer
              </div>
              <p className="text-sm text-slate-100 leading-relaxed">{pack.twoMarkAnswer}</p>
            </div>

            {/* 2. Step-by-Step Explanation + Exam Keywords */}
            <div className="glass-card p-5 space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wide text-orange-400">
                Step-by-Step Conceptual Explanation
              </div>
              <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                {renderBoldKeywords(pack.stepByStepExplanation)}
              </p>
              {Array.isArray(pack.examKeywords) && pack.examKeywords.length > 0 && (
                <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Exam Keywords:</span>
                  {pack.examKeywords.map((kw: string, i: number) => (
                    <span
                      key={i}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-500/15 border border-orange-500/30 text-orange-300"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Diagram to Draw in Exam + Common Mistakes */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pack.diagramToDraw && (
                <div className="glass-card p-5 space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-purple-400 flex items-center gap-1.5">
                    <PenTool className="w-3.5 h-3.5" />
                    Neat Diagram to Draw in Exam
                  </div>
                  <div className="text-sm font-bold text-slate-100">{pack.diagramToDraw.title}</div>
                  {Array.isArray(pack.diagramToDraw.componentsToLabel) && (
                    <div className="text-xs text-slate-300">
                      <span className="font-semibold text-slate-400">Must-Label Parts: </span>
                      {pack.diagramToDraw.componentsToLabel.join(' • ')}
                    </div>
                  )}
                  {Array.isArray(pack.diagramToDraw.drawingSteps) && (
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300">
                      {pack.diagramToDraw.drawingSteps.map((st: string, i: number) => (
                        <li key={i}>{st}</li>
                      ))}
                    </ul>
                  )}
                  <div className="pt-2">
                    <DiagramLabelDrill
                      subject={prepData.subject || subject}
                      topic={prepData.topic || topic}
                      diagramTitle={pack.diagramToDraw.title}
                      componentsToLabel={pack.diagramToDraw.componentsToLabel}
                    />
                  </div>
                </div>
              )}

              {Array.isArray(pack.commonMistakes) && pack.commonMistakes.length > 0 && (
                <div className="glass-card p-5 space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Common Exam Mistakes to Avoid
                  </div>
                  <ul className="list-disc pl-4 space-y-1.5 text-xs text-slate-300">
                    {pack.commonMistakes.map((m: string, i: number) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* 4. 10-Mark Essay Answer Structure */}
            {pack.tenMarkAnswerOutline && (
              <div className="glass-card p-5 space-y-3 border-l-4 border-l-purple-500">
                <div className="text-xs font-extrabold uppercase tracking-wide text-purple-400 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  10-Mark Long-Answer Writing Structure
                </div>
                <p className="text-xs text-slate-300">
                  <strong className="text-slate-100">Introduction: </strong>
                  {pack.tenMarkAnswerOutline.introduction}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(pack.tenMarkAnswerOutline.headings || []).map((h: any, idx: number) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                      <div className="text-xs font-bold text-orange-300">{h.heading}</div>
                      <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
                        {(h.points || []).map((pt: string, pi: number) => (
                          <li key={pi}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                {pack.tenMarkAnswerOutline.workedExample && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                    <strong>Worked Exam Example: </strong>
                    {pack.tenMarkAnswerOutline.workedExample}
                  </div>
                )}
                {pack.tenMarkAnswerOutline.conclusion && (
                  <p className="text-xs text-slate-300">
                    <strong className="text-slate-100">Conclusion: </strong>
                    {pack.tenMarkAnswerOutline.conclusion}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Follow-up Doubt Clarification */}
        <div className="glass-card p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">
            Ask a Follow-Up Doubt {topic ? `on "${topic}"` : ''}
          </div>
          {messages.length > 0 && (
            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-xl text-xs ${
                    m.role === 'user'
                      ? 'bg-orange-500/15 border border-orange-500/30 ml-8'
                      : 'bg-slate-900/70 border border-slate-800 mr-8 space-y-1'
                  }`}
                >
                  <p>{m.text}</p>
                  {m.example && (
                    <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/70">
                      Example: {m.example}
                    </p>
                  )}
                </div>
              ))}
              {chatLoading && <div className="text-xs text-slate-400 animate-pulse">Thinking...</div>}
            </div>
          )}
          <form onSubmit={handleAskDoubt} className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a specific doubt (e.g., why do we split into 2NF?)..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
            />
            <button
              type="submit"
              disabled={chatLoading || !question.trim()}
              className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
