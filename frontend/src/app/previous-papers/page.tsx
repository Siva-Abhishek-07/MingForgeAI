'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  Sparkles,
  Bookmark,
  CheckCircle2,
  Trash2,
  Printer,
  BarChart3,
  Repeat,
  AlertCircle,
  X,
  BookMarked,
  Play,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { MermaidDiagram } from '@/components/MermaidDiagram';
import { apiFetch } from '@/lib/api';

type BankTab =
  | 'all'
  | '2_mark'
  | 'essay'
  | 'repeated'
  | 'unit_wise'
  | 'important'
  | 'practice'
  | 'analytics';

export default function PreviousPapersPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [papers, setPapers] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [repeatedGroups, setRepeatedGroups] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [syllabi, setSyllabi] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Upload form state
  const [files, setFiles] = useState<File[]>([]);
  const [selectedSyllabusId, setSelectedSyllabusId] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [examYear, setExamYear] = useState('2024');
  const [semester, setSemester] = useState('III');
  const [examType, setExamType] = useState('Semester-End Examination');

  // Filter & Tab state
  const [activeTab, setActiveTab] = useState<BankTab>('all');
  const [filterSubject, setFilterSubject] = useState('all');
  const [filterUnit, setFilterUnit] = useState('all');
  const [filterYear, setFilterYear] = useState('all');
  const [filterExamType, setFilterExamType] = useState('all');
  const [filterMarks, setFilterMarks] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Answer modal state
  const [answerModalQ, setAnswerModalQ] = useState<any>(null);
  const [answerData, setAnswerData] = useState<any>(null);
  const [loadingAnswer, setLoadingAnswer] = useState(false);
  const [answerTextbook, setAnswerTextbook] = useState('');

  // Practice mode state
  const [practiceMode, setPracticeMode] = useState<'previous_papers' | 'ai_practice'>('previous_papers');
  const [practiceCategory, setPracticeCategory] = useState<'all' | '2_mark' | 'essay'>('all');
  const [practiceCount, setPracticeCount] = useState(5);
  const [practiceUnit, setPracticeUnit] = useState('');
  const [practiceQuestions, setPracticeQuestions] = useState<any[]>([]);
  const [loadingPractice, setLoadingPractice] = useState(false);

  async function loadDashboard() {
    try {
      setError('');
      setLoading(true);
      const res = await apiFetch<{
        papers: any[];
        questions: any[];
        repeatedGroups: any[];
        analytics: any;
        syllabi: any[];
      }>('/previous-papers');

      setPapers(res.papers || []);
      setQuestions(res.questions || []);
      setRepeatedGroups(res.repeatedGroups || []);
      setAnalytics(res.analytics || null);
      setSyllabi(res.syllabi || []);

      if ((res.syllabi || []).length > 0 && !selectedSyllabusId) {
        setSelectedSyllabusId(res.syllabi[0]._id);
        setSubjectName(res.syllabi[0].subjectName);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load previous papers');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0) {
      setError('Please select one or more question paper PDFs.');
      return;
    }
    try {
      setError('');
      setStatusMsg('');
      setUploading(true);
      const formData = new FormData();
      files.forEach((f) => formData.append('files', f));
      if (selectedSyllabusId) formData.append('syllabusId', selectedSyllabusId);
      if (subjectName.trim()) formData.append('subjectName', subjectName.trim());
      if (examYear.trim()) formData.append('examYear', examYear.trim());
      if (semester.trim()) formData.append('semester', semester.trim());
      if (examType.trim()) formData.append('examType', examType.trim());

      const res = await apiFetch<{ papers: any[] }>('/previous-papers/upload', {
        method: 'POST',
        body: formData,
      });

      const totalExtracted = (res.papers || []).reduce((acc, p) => acc + (p.questions?.length || 0), 0);
      setStatusMsg(`Uploaded ${res.papers?.length || 0} paper(s) and extracted ${totalExtracted} questions.`);
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Failed to upload question papers');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeletePaper(paperId: string) {
    try {
      setError('');
      await apiFetch(`/previous-papers/${paperId}`, { method: 'DELETE' });
      await loadDashboard();
    } catch (err: any) {
      setError(err.message || 'Failed to delete paper');
    }
  }

  async function handlePatchQuestion(paperId: string, questionId: string, patch: Record<string, any>) {
    try {
      setError('');
      const res = await apiFetch<{ question: any }>(
        `/previous-papers/${paperId}/questions/${questionId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      setQuestions((prev) =>
        prev.map((q) =>
          q.paperId === paperId && q.id === questionId ? { ...q, ...res.question } : q
        )
      );
    } catch (err: any) {
      setError(err.message || 'Failed to update question');
    }
  }

  async function handleGenerateAnswer(q: any, forceRegenerate = false, bookOverride?: string) {
    setAnswerModalQ(q);
    const matchingSyl = syllabi.find((s) => s._id === q.syllabusId || s.subjectName === q.subjectName);
    const defaultBook =
      bookOverride ||
      answerTextbook ||
      matchingSyl?.selectedTextbookTitle ||
      matchingSyl?.textbooks?.[0]?.title ||
      '';
    if (!bookOverride) setAnswerTextbook(defaultBook);

    try {
      setLoadingAnswer(true);
      if (forceRegenerate) setAnswerData(null);
      const res = await apiFetch<{ answer: any }>(
        `/previous-papers/${q.paperId}/questions/${q.id}/answer`,
        {
          method: 'POST',
          body: JSON.stringify({ textbookTitle: defaultBook, forceRegenerate }),
        }
      );
      setAnswerData(res.answer);
    } catch (err: any) {
      setError(err.message || 'Failed to generate answer');
    } finally {
      setLoadingAnswer(false);
    }
  }

  async function handleStartPractice() {
    try {
      setError('');
      setLoadingPractice(true);
      const res = await apiFetch<{ questions: any[] }>('/previous-papers/practice', {
        method: 'POST',
        body: JSON.stringify({
          subjectName: filterSubject !== 'all' ? filterSubject : subjectName,
          unitFilter: practiceUnit,
          category: practiceCategory,
          count: practiceCount,
          mode: practiceMode,
        }),
      });
      setPracticeQuestions(res.questions || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load practice session');
    } finally {
      setLoadingPractice(false);
    }
  }

  const subjectOptions = useMemo(
    () => Array.from(new Set(questions.map((q) => q.subjectName).filter(Boolean))),
    [questions]
  );
  const unitOptions = useMemo(
    () => Array.from(new Set(questions.map((q) => q.mappedUnit).filter(Boolean))),
    [questions]
  );
  const yearOptions = useMemo(
    () => Array.from(new Set(questions.map((q) => q.examYear).filter(Boolean))),
    [questions]
  );
  const marksOptions = useMemo(
    () => Array.from(new Set(questions.map((q) => q.marks).filter((m) => m !== null && m !== undefined))).sort((a, b) => a - b),
    [questions]
  );

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (activeTab === '2_mark' && q.category !== '2_mark') return false;
      if (activeTab === 'essay' && q.category !== 'essay') return false;
      if (activeTab === 'repeated' && (q.occurrences || 1) < 2) return false;
      if (
        activeTab === 'important' &&
        !['Frequently Asked', 'Repeated Questions', 'Important Essay Questions', 'Important 2-Mark Questions'].includes(
          q.importanceCategory
        )
      ) {
        return false;
      }

      if (filterSubject !== 'all' && q.subjectName !== filterSubject) return false;
      if (filterUnit !== 'all' && q.mappedUnit !== filterUnit) return false;
      if (filterYear !== 'all' && q.examYear !== filterYear) return false;
      if (filterExamType !== 'all' && q.examType !== filterExamType) return false;
      if (filterMarks !== 'all' && String(q.marks) !== filterMarks) return false;
      if (
        searchQuery.trim() &&
        !q.mainQuestion.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [questions, activeTab, filterSubject, filterUnit, filterYear, filterExamType, filterMarks, searchQuery]);

  // Unit-wise grouping for Unit-wise tab
  const unitGrouped = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const q of filteredQuestions) {
      const u = q.mappedUnit || 'Unmatched / Needs Review';
      if (!map.has(u)) map.set(u, []);
      map.get(u)!.push(q);
    }
    return Array.from(map.entries());
  }, [filteredQuestions]);

  const tabs: { id: BankTab; label: string }[] = [
    { id: 'all', label: `All (${questions.length})` },
    { id: '2_mark', label: `2-Mark (${analytics?.twoMarkCount || 0})` },
    { id: 'essay', label: `Essay (${analytics?.essayCount || 0})` },
    { id: 'repeated', label: `Repeated (${repeatedGroups.length})` },
    { id: 'unit_wise', label: 'Unit-wise' },
    { id: 'important', label: 'Important' },
    { id: 'practice', label: 'Exam Practice' },
    { id: 'analytics', label: 'Analytics' },
  ];

  const modalSyllabus = answerModalQ
    ? syllabi.find((s) => s._id === answerModalQ.syllabusId || s.subjectName === answerModalQ.subjectName)
    : null;

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <FileText className="w-6 h-6 text-orange-400" />
              Previous Question Papers Analyzer
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Upload university question paper PDFs to extract 2-mark &amp; essay questions, detect repeats across years, map to syllabus units, and generate textbook-grounded answers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50 flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            Export Question Bank (PDF)
          </button>
        </div>

        {error && <ErrorBanner message={error} />}
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </div>
        )}

        {/* Upload Question Papers Panel */}
        <form onSubmit={handleUpload} className="glass-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <FileUp className="w-4 h-4 text-orange-400" />
              Upload Previous Question Paper PDF(s) (Supports Text &amp; Scanned OCR)
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const dropped = Array.from(e.dataTransfer.files || []).filter(
                (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
              );
              if (dropped.length > 0) setFiles(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition ${
              dragActive
                ? 'border-orange-400 bg-orange-500/10'
                : 'border-slate-700/80 hover:border-orange-500/50 bg-slate-900/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
            />
            <p className="text-xs font-semibold text-slate-200">
              {files.length > 0
                ? `${files.length} file(s) selected: ${files.map((f) => f.name).join(', ')}`
                : 'Drag & drop one or more Question Paper PDFs here, or click to browse'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Link Syllabus (optional)
              </label>
              <select
                value={selectedSyllabusId}
                onChange={(e) => {
                  setSelectedSyllabusId(e.target.value);
                  const found = syllabi.find((s) => s._id === e.target.value);
                  if (found) setSubjectName(found.subjectName);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
              >
                <option value="">Auto / Custom Subject</option>
                {syllabi.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.subjectName} {s.subjectCode ? `(${s.subjectCode})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Subject Name</label>
              <input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="e.g., Database Management Systems"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Exam Year</label>
              <input
                value={examYear}
                onChange={(e) => setExamYear(e.target.value)}
                placeholder="e.g., 2024"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Exam Type &amp; Sem</label>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
              >
                <option value="Semester-End Examination">Semester-End Exam</option>
                <option value="Mid Examination">Mid Examination</option>
                <option value="Supplementary Examination">Supplementary Exam</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={uploading || files.length === 0}
              className="btn-primary px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
            >
              <Sparkles className={`w-4 h-4 ${uploading ? 'animate-spin' : ''}`} />
              {uploading ? 'Extracting Questions...' : 'Upload & Analyze'}
            </button>
          </div>

          {papers.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/70">
              {papers.map((p) => (
                <div
                  key={p._id}
                  className="px-3 py-1.5 rounded-xl border border-slate-800 bg-slate-900/60 text-xs flex items-center gap-2"
                >
                  <span className="font-semibold text-slate-200">{p.title}</span>
                  {p.examYear && <span className="text-orange-300">({p.examYear})</span>}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                    {p.questions?.length || 0} Qs
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeletePaper(p._id)}
                    title="Delete paper"
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                activeTab === t.id
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Filters (for Question Bank tabs) */}
        {!['practice', 'analytics'].includes(activeTab) && (
          <div className="glass-card p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search question..."
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
            />
            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
            >
              <option value="all">All Subjects</option>
              {subjectOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={filterUnit}
              onChange={(e) => setFilterUnit(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
            >
              <option value="all">All Units</option>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <select
              value={filterMarks}
              onChange={(e) => setFilterMarks(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
            >
              <option value="all">All Marks</option>
              {marksOptions.map((m) => (
                <option key={m} value={String(m)}>
                  {m} Marks
                </option>
              ))}
            </select>
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
            >
              <option value="all">All Years</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              value={filterExamType}
              onChange={(e) => setFilterExamType(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
            >
              <option value="all">All Exam Types</option>
              <option value="Semester-End Examination">Semester-End</option>
              <option value="Mid Examination">Mid Exam</option>
              <option value="Supplementary Examination">Supplementary</option>
            </select>
          </div>
        )}

        {loading && <LoadingCard message="Loading extracted question bank and analytics..." />}

        {/* REPEATED QUESTIONS GROUP VIEW */}
        {!loading && activeTab === 'repeated' && (
          <div className="space-y-4">
            {repeatedGroups.length === 0 ? (
              <EmptyState
                title="No repeated questions detected yet"
                description="Upload 2 or more question papers from different years/exams to detect repeated & conceptually similar questions."
              />
            ) : (
              repeatedGroups.map((g) => (
                <div key={g.groupId} className="glass-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-300 font-bold flex items-center gap-1">
                        <Repeat className="w-3 h-3" />
                        Repeated {g.occurrences}x
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        Years: {g.years.join(', ')}
                      </span>
                      {g.marksList?.length > 0 && (
                        <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                          {g.marksList.join(' / ')} Marks
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">{g.reasoning}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-100">{g.normalizedConcept}</h3>
                  <div className="space-y-1.5 pl-3 border-l-2 border-slate-800">
                    {g.variations.map((v: any, idx: number) => (
                      <div key={idx} className="text-xs text-slate-300">
                        <span className="text-orange-400 font-semibold">[{v.examYear || 'Paper'}]</span> {v.text}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* UNIT-WISE VIEW */}
        {!loading && activeTab === 'unit_wise' && (
          <div className="space-y-5">
            {unitGrouped.map(([unitLabel, qs]) => (
              <div key={unitLabel} className="glass-card p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <h2 className="text-sm font-extrabold text-orange-400">{unitLabel}</h2>
                  <span className="text-xs text-slate-400">{qs.length} question(s)</span>
                </div>
                <div className="space-y-2.5">
                  {qs.map((q) => (
                    <div key={`${q.paperId}-${q.id}`} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-slate-100">{q.mainQuestion}</div>
                        <div className="text-[11px] text-slate-400">
                          {q.marks ? `${q.marks} Marks` : 'Marks Uncertain'} • {q.examYear} • Repeated {q.occurrences}x
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleGenerateAnswer(q)}
                        className="btn-primary px-3 py-1.5 rounded-lg text-xs shrink-0"
                      >
                        Generate Answer
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* QUESTION BANK CARDS (All / 2-Mark / Essay / Important) */}
        {!loading && ['all', '2_mark', 'essay', 'important'].includes(activeTab) && (
          filteredQuestions.length === 0 ? (
            <EmptyState
              title="No questions match your filters"
              description="Upload a question paper PDF above or adjust your filters."
            />
          ) : (
            <div className="space-y-3">
              {filteredQuestions.map((q) => (
                <div key={`${q.paperId}-${q.id}`} className="glass-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 font-bold">
                        {q.marks ? `${q.marks} Marks` : 'Marks Uncertain'}
                      </span>
                      {q.isOrChoice && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                          OR Choice
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {q.mappedUnit || 'Unmatched / Needs Review'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                        {q.importanceCategory} ({q.occurrences}x)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePatchQuestion(q.paperId, q.id, { bookmarked: !q.bookmarked })}
                        aria-label="Bookmark question"
                        className={`p-1.5 rounded-lg border ${
                          q.bookmarked
                            ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                            : 'border-slate-800 text-slate-400'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePatchQuestion(q.paperId, q.id, { prepared: !q.prepared })}
                        aria-label="Mark prepared"
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                          q.prepared
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-800 text-slate-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {q.prepared ? 'Prepared' : 'Mark Prepared'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-100">
                      {q.questionNumber ? `Q${q.questionNumber}. ` : ''}
                      {q.mainQuestion}
                    </h3>
                    {q.subquestions?.length > 0 && (
                      <ul className="list-disc pl-5 mt-1.5 space-y-0.5 text-xs text-slate-300">
                        {q.subquestions.map((sub: string, i: number) => (
                          <li key={i}>{sub}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70 text-[11px] text-slate-400">
                    <div>
                      Source: <span className="text-slate-300">{q.paperTitle}</span> ({q.examYear}, p.{q.pageNumber})
                      {q.mappedTopics?.length > 0 && ` • Topic: ${q.mappedTopics.join(', ')}`}
                      <span className="ml-2 text-slate-500">({q.importanceReason})</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {q.marksUncertain && (
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handlePatchQuestion(q.paperId, q.id, { marks: Number(e.target.value) });
                            }
                          }}
                          className="px-2 py-1 rounded bg-slate-900 border border-amber-500/40 text-amber-300 text-[11px]"
                        >
                          <option value="">Fix Marks...</option>
                          {[2, 5, 8, 10, 12].map((m) => (
                            <option key={m} value={m}>
                              Set {m} Marks
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => handleGenerateAnswer(q)}
                        className="btn-primary px-3.5 py-1.5 rounded-xl text-xs"
                      >
                        Generate Answer
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* EXAM PRACTICE TAB */}
        {!loading && activeTab === 'practice' && (
          <div className="space-y-4">
            <div className="glass-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end text-xs">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Question Source</label>
                <select
                  value={practiceMode}
                  onChange={(e) => setPracticeMode(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
                >
                  <option value="previous_papers">Actual Previous Papers</option>
                  <option value="ai_practice">AI-Generated Practice</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Category</label>
                <select
                  value={practiceCategory}
                  onChange={(e) => setPracticeCategory(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
                >
                  <option value="all">Mixed (2-Mark &amp; Essay)</option>
                  <option value="2_mark">2-Mark Questions</option>
                  <option value="essay">Essay Questions</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Unit Filter</label>
                <select
                  value={practiceUnit}
                  onChange={(e) => setPracticeUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
                >
                  <option value="">All Units</option>
                  {unitOptions.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Count</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={practiceCount}
                  onChange={(e) => setPracticeCount(Number(e.target.value) || 5)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
                />
              </div>
              <button
                type="button"
                disabled={loadingPractice}
                onClick={handleStartPractice}
                className="btn-primary px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                {loadingPractice ? 'Loading...' : 'Start Practice'}
              </button>
            </div>

            {practiceQuestions.map((pq, idx) => (
              <div key={pq.id} className="glass-card p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      pq.sourceType === 'previous_paper'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-purple-500/15 text-purple-300'
                    }`}
                  >
                    {pq.sourceType === 'previous_paper'
                      ? `Actual Previous Paper (${pq.examYear || 'PYQ'})`
                      : 'AI-Generated Practice Question'}
                  </span>
                  <span className="text-slate-400">{pq.marks ? `${pq.marks} Marks` : ''}</span>
                </div>
                <div className="text-sm font-bold text-slate-100">
                  {idx + 1}. {pq.mainQuestion}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ANALYTICS TAB */}
        {!loading && activeTab === 'analytics' && analytics && (
          <div className="space-y-5">
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {analytics.disclaimer}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="glass-card p-4">
                <div className="text-xs text-slate-400">Uploaded Papers</div>
                <div className="text-2xl font-extrabold text-slate-100 mt-1">{analytics.totalPapers}</div>
              </div>
              <div className="glass-card p-4">
                <div className="text-xs text-slate-400">Extracted Questions</div>
                <div className="text-2xl font-extrabold text-orange-400 mt-1">{analytics.totalQuestions}</div>
              </div>
              <div className="glass-card p-4">
                <div className="text-xs text-slate-400">2-Mark Questions</div>
                <div className="text-2xl font-extrabold text-sky-400 mt-1">{analytics.twoMarkCount}</div>
              </div>
              <div className="glass-card p-4">
                <div className="text-xs text-slate-400">Essay Questions</div>
                <div className="text-2xl font-extrabold text-purple-400 mt-1">{analytics.essayCount}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-orange-400" />
                  Unit-wise Question Distribution
                </h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.unitDistribution || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                      <XAxis dataKey="unit" stroke="#94a3b8" fontSize={10} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#f97316" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="glass-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-100">Year-wise Question Trends</h3>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.yearTrends || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                      <XAxis dataKey="year" stroke="#94a3b8" fontSize={11} />
                      <YAxis stroke="#94a3b8" fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#a855f7" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {analytics.uncoveredTopics?.length > 0 && (
              <div className="glass-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-slate-100">
                  Syllabus Topics with Insufficient Previous-Paper Coverage
                </h3>
                <p className="text-xs text-slate-400">
                  Missing historical questions do not mean these topics are unimportant—review them in Syllabus Explorer as well.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {analytics.uncoveredTopics.map((u: any, i: number) => (
                    <span
                      key={i}
                      className="text-xs px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300"
                    >
                      {u.topic}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ANSWER GENERATION MODAL */}
        {answerModalQ && (
          <div
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => setAnswerModalQ(null)}
          >
            <div
              className="glass-card w-full max-w-3xl max-h-[88vh] overflow-y-auto p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
                <div>
                  <span className="text-[11px] font-bold text-orange-400">
                    {answerModalQ.marks ? `${answerModalQ.marks}-Mark Exam Answer` : 'Exam Answer'}
                  </span>
                  <h2 className="text-base font-extrabold text-slate-100 mt-0.5">
                    {answerModalQ.mainQuestion}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAnswerModalQ(null)}
                  className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {modalSyllabus?.textbooks?.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <BookMarked className="w-4 h-4 text-orange-400" />
                  <select
                    value={answerTextbook}
                    onChange={(e) => {
                      setAnswerTextbook(e.target.value);
                      handleGenerateAnswer(answerModalQ, true, e.target.value);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-100"
                  >
                    {modalSyllabus.textbooks.map((b: any, i: number) => (
                      <option key={i} value={b.title}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {loadingAnswer ? (
                <LoadingCard message="Generating textbook-grounded exam answer..." />
              ) : answerData ? (
                <div className="space-y-4 text-sm text-slate-200">
                  {answerData.sourceNote && (
                    <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-300">
                      {answerData.sourceNote}
                    </div>
                  )}
                  {answerData.introduction && (
                    <div>
                      <div className="text-xs font-bold text-orange-300 uppercase">Introduction</div>
                      <p className="mt-1">{answerData.introduction}</p>
                    </div>
                  )}
                  {answerData.definition && (
                    <div>
                      <div className="text-xs font-bold text-sky-300 uppercase">Definition</div>
                      <p className="mt-1">{answerData.definition}</p>
                    </div>
                  )}
                  {answerData.detailedExplanation && (
                    <div>
                      <div className="text-xs font-bold text-slate-300 uppercase">Detailed Explanation</div>
                      <p className="mt-1 whitespace-pre-line leading-relaxed">{answerData.detailedExplanation}</p>
                    </div>
                  )}
                  {answerData.keyPoints?.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-sm">
                      {answerData.keyPoints.map((kp: string, i: number) => (
                        <li key={i}>{kp}</li>
                      ))}
                    </ul>
                  )}
                  {answerData.mermaidCode && (
                    <MermaidDiagram title="Process / Architecture Flowchart" mermaidCode={answerData.mermaidCode} />
                  )}
                  {answerData.example && (
                    <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs">
                      <strong className="text-sky-300">Example:</strong> {answerData.example}
                    </div>
                  )}
                  {answerData.conclusion && (
                    <div className="text-xs text-slate-300">
                      <strong>Conclusion:</strong> {answerData.conclusion}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
