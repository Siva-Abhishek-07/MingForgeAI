'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  Sparkles,
  Bookmark,
  CheckCircle2,
  Trash2,
  Repeat,
  X,
} from 'lucide-react';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { MermaidDiagram } from '@/components/MermaidDiagram';
import { TechnicalDiagramViewer } from '@/components/TechnicalDiagramViewer';
import { apiFetch } from '@/lib/api';

export function SyllabusPreviousPapersPanel({
  syllabusId,
  subjectName,
  textbookTitle,
  topicTitle,
  subtopicTitle,
  unitNumber,
}: {
  syllabusId: string;
  subjectName: string;
  textbookTitle?: string;
  topicTitle?: string;
  subtopicTitle?: string;
  unitNumber?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [papers, setPapers] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [files, setFiles] = useState<File[]>([]);
  const [examYear, setExamYear] = useState('2024');
  const [examType, setExamType] = useState('Semester-End Examination');
  const [categoryTab, setCategoryTab] = useState<'all' | '2_mark' | 'essay' | 'repeated'>('all');

  // Answer modal
  const [answerQ, setAnswerQ] = useState<any>(null);
  const [answerData, setAnswerData] = useState<any>(null);
  const [loadingAnswer, setLoadingAnswer] = useState(false);

  async function loadScopedPapers() {
    if (!syllabusId) return;
    try {
      setError('');
      setLoading(true);
      const params = new URLSearchParams({ syllabusId });
      if (topicTitle) params.set('topic', topicTitle);
      if (subtopicTitle) params.set('subtopic', subtopicTitle);
      if (unitNumber) params.set('unit', unitNumber);

      const res = await apiFetch<{ papers: any[]; questions: any[] }>(
        `/previous-papers?${params.toString()}`
      );
      setPapers(res.papers || []);
      setQuestions(res.questions || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load previous paper questions');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadScopedPapers();
  }, [syllabusId, topicTitle, subtopicTitle, unitNumber]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0) return;
    try {
      setError('');
      setStatusMsg('');
      setUploading(true);
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));
      formData.append('syllabusId', syllabusId);
      formData.append('subjectName', subjectName);
      if (examYear.trim()) formData.append('examYear', examYear.trim());
      if (examType.trim()) formData.append('examType', examType.trim());

      const res = await apiFetch<{ papers: any[] }>('/previous-papers/upload', {
        method: 'POST',
        body: formData,
      });
      const count = (res.papers || []).reduce((a, p) => a + (p.questions?.length || 0), 0);
      setStatusMsg(`Uploaded ${res.papers?.length || 0} paper(s) and extracted ${count} questions.`);
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadScopedPapers();
    } catch (err: any) {
      setError(err.message || 'Failed to upload question paper');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeletePaper(paperId: string) {
    try {
      await apiFetch(`/previous-papers/${paperId}`, { method: 'DELETE' });
      await loadScopedPapers();
    } catch (err: any) {
      setError(err.message || 'Failed to delete paper');
    }
  }

  async function handlePatch(paperId: string, questionId: string, patch: Record<string, any>) {
    try {
      const res = await apiFetch<{ question: any }>(
        `/previous-papers/${paperId}/questions/${questionId}`,
        { method: 'PATCH', body: JSON.stringify(patch) }
      );
      setQuestions((prev) =>
        prev.map((q) => (q.paperId === paperId && q.id === questionId ? { ...q, ...res.question } : q))
      );
    } catch (err: any) {
      setError(err.message || 'Failed to update question');
    }
  }

  async function handleGenerateAnswer(q: any) {
    setAnswerQ(q);
    setAnswerData(null);
    try {
      setLoadingAnswer(true);
      const res = await apiFetch<{ answer: any }>(
        `/previous-papers/${q.paperId}/questions/${q.id}/answer`,
        {
          method: 'POST',
          body: JSON.stringify({ textbookTitle }),
        }
      );
      setAnswerData(res.answer);
    } catch (err: any) {
      setError(err.message || 'Failed to generate answer');
    } finally {
      setLoadingAnswer(false);
    }
  }

  const visibleQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (categoryTab === '2_mark') return q.category === '2_mark';
      if (categoryTab === 'essay') return q.category === 'essay';
      if (categoryTab === 'repeated') return (q.occurrences || 1) >= 2;
      return true;
    });
  }, [questions, categoryTab]);

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <FileText className="w-4 h-4 text-orange-400" />
            Previous Question Papers {subtopicTitle ? `for "${subtopicTitle}"` : topicTitle ? `for "${topicTitle}"` : ''}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Upload previous exam PDFs for {subjectName} to see 2-mark, essay, and repeated questions mapped to this topic.
          </p>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}
      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
          {statusMsg}
        </div>
      )}

      {/* Upload Previous Paper PDF inline */}
      <form onSubmit={handleUpload} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center text-xs">
          <div className="sm:col-span-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
              className="w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-orange-300"
            />
          </div>
          <input
            value={examYear}
            onChange={(e) => setExamYear(e.target.value)}
            placeholder="Year (e.g. 2024)"
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100"
          />
          <button
            type="submit"
            disabled={uploading || files.length === 0}
            className="btn-primary px-3 py-1.5 rounded-lg text-xs flex items-center justify-center gap-1.5"
          >
            <FileUp className="w-3.5 h-3.5" />
            {uploading ? 'Extracting...' : 'Upload Paper(s)'}
          </button>
        </div>

        {papers.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {papers.map((p) => (
              <span
                key={p._id}
                className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-300 inline-flex items-center gap-1.5"
              >
                <span>{p.title}</span>
                {p.examYear && <span className="text-orange-400">({p.examYear})</span>}
                <button
                  type="button"
                  onClick={() => handleDeletePaper(p._id)}
                  title="Delete paper"
                  className="text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </form>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        {(
          [
            { id: 'all', label: `All (${questions.length})` },
            { id: '2_mark', label: `2-Mark (${questions.filter((q) => q.category === '2_mark').length})` },
            { id: 'essay', label: `Essay (${questions.filter((q) => q.category === 'essay').length})` },
            { id: 'repeated', label: `Repeated (${questions.filter((q) => (q.occurrences || 1) >= 2).length})` },
          ] as { id: 'all' | '2_mark' | 'essay' | 'repeated'; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setCategoryTab(t.id)}
            className={`px-3 py-1 rounded-lg border font-semibold ${
              categoryTab === t.id
                ? 'bg-orange-500 text-white border-orange-500'
                : 'border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingCard message="Matching previous paper questions to selected topic..." />
      ) : visibleQuestions.length === 0 ? (
        <p className="text-xs text-slate-400 py-3">
          {papers.length === 0
            ? 'No previous question papers uploaded for this subject yet. Upload a PDF above to extract and map questions.'
            : 'No questions from your uploaded papers matched this specific topic yet.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {visibleQuestions.map((q) => (
            <div key={`${q.paperId}-${q.id}`} className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 font-bold">
                    {q.marks ? `${q.marks} Marks` : 'Marks Uncertain'}
                  </span>
                  {(q.occurrences || 1) >= 2 && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold inline-flex items-center gap-1">
                      <Repeat className="w-3 h-3" />
                      Repeated {q.occurrences}x
                    </span>
                  )}
                  <span className="text-slate-400">
                    {q.paperTitle} ({q.examYear || 'Paper'})
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePatch(q.paperId, q.id, { bookmarked: !q.bookmarked })}
                    className={`p-1 rounded border ${
                      q.bookmarked ? 'border-amber-500/50 text-amber-300' : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePatch(q.paperId, q.id, { prepared: !q.prepared })}
                    className={`p-1 rounded border ${
                      q.prepared ? 'border-emerald-500/50 text-emerald-300' : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateAnswer(q)}
                    className="btn-primary px-3 py-1 rounded-lg text-[11px] flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Answer
                  </button>
                </div>
              </div>

              <div className="text-sm font-semibold text-slate-100">{q.mainQuestion}</div>
            </div>
          ))}
        </div>
      )}

      {answerQ && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setAnswerQ(null)}
        >
          <div
            className="glass-card w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="text-[11px] font-bold text-orange-400">
                  {answerQ.marks ? `${answerQ.marks}-Mark Answer` : 'Exam Answer'}
                </div>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">{answerQ.mainQuestion}</h3>
              </div>
              <button
                type="button"
                onClick={() => setAnswerQ(null)}
                className="p-1.5 rounded-lg border border-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingAnswer ? (
              <LoadingCard message="Generating textbook-grounded answer..." />
            ) : answerData ? (
              <div className="space-y-3 text-sm text-slate-200">
                {answerData.verificationBadge && (
                  <div
                    className={`p-2.5 rounded-xl border text-xs ${
                      answerData.verificationBadge.status === 'textbook_verified'
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : answerData.verificationBadge.status === 'partially_verified'
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                        : 'bg-slate-900/70 border-slate-700 text-slate-300'
                    }`}
                  >
                    <strong>[{answerData.verificationBadge.label}]</strong>
                    {answerData.verificationBadge.pageNumbers?.length > 0 &&
                      ` • Page(s): ${answerData.verificationBadge.pageNumbers.join(', ')}`}
                    {answerData.verificationBadge.status === 'not_verified' &&
                      answerData.verificationBadge.missingSupportNote &&
                      ` — ${answerData.verificationBadge.missingSupportNote}`}
                  </div>
                )}
                {answerData.sourceNote && (
                  <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 text-xs text-slate-300">
                    {answerData.sourceNote}
                  </div>
                )}
                {answerData.definition && (
                  <p>
                    <strong className="text-sky-300">Definition:</strong> {answerData.definition}
                  </p>
                )}
                {answerData.detailedExplanation && (
                  <p className="whitespace-pre-line leading-relaxed">{answerData.detailedExplanation}</p>
                )}
                {answerData.keyPoints?.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 text-xs">
                    {answerData.keyPoints.map((kp: string, i: number) => (
                      <li key={i}>{kp}</li>
                    ))}
                  </ul>
                )}
                {answerData.technicalDiagram?.requiresDiagram && (
                  <TechnicalDiagramViewer diagram={answerData.technicalDiagram} />
                )}
                {answerData.mermaidCode && (
                  <MermaidDiagram title="Diagram" mermaidCode={answerData.mermaidCode} />
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
