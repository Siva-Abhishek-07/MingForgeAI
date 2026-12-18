'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  FileUp,
  Sparkles,
  Star,
  BookMarked,
  Layers,
  Network,
  Clapperboard,
  HelpCircle,
  Trash2,
  CheckCircle2,
  Lightbulb,
  AlertTriangle,
  GraduationCap,
  ChevronRight,
  Globe,
  PenTool,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { TextbookDiagram } from '@/components/TextbookDiagram';
import { TextbookPreviewModal } from '@/components/TextbookPreviewModal';
import { apiFetch } from '@/lib/api';

type Language = 'English' | 'Telugu' | 'Hindi';

export default function SyllabusExplorerPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [syllabi, setSyllabi] = useState<any[]>([]);
  const [activeSyllabus, setActiveSyllabus] = useState<any>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [subjectName, setSubjectName] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Explorer selection state
  const [selectedTextbook, setSelectedTextbook] = useState<string>('Standard Curriculum / General Syllabus Mode');
  const [customTextbook, setCustomTextbook] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<any>(null);

  const [subtopics, setSubtopics] = useState<any[]>([]);
  const [loadingSubtopics, setLoadingSubtopics] = useState(false);
  const [selectedSubtopic, setSelectedSubtopic] = useState<string>('');

  const [language, setLanguage] = useState<Language>('English');
  const [explanation, setExplanation] = useState<any>(null);
  const [explanationCached, setExplanationCached] = useState(false);
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [showCheckAnswer, setShowCheckAnswer] = useState(false);

  const [previewBook, setPreviewBook] = useState<any>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  async function handleOpenBookPreview(book: any) {
    if (!activeSyllabus) return;
    setSelectedTextbook(book.title);
    setPreviewBook(book);
    setPreviewData(null);
    try {
      setLoadingPreview(true);
      const res = await apiFetch<{ preview: any }>(`/syllabus/${activeSyllabus._id}/textbook-preview`, {
        method: 'POST',
        body: JSON.stringify({ textbookTitle: book.title }),
      });
      setPreviewData(res.preview);
    } catch (err: any) {
      setError(err.message || 'Failed to load textbook preview');
    } finally {
      setLoadingPreview(false);
    }
  }

  function selectSyllabus(syl: any) {
    setActiveSyllabus(syl);
    setSelectedTopic(null);
    setSubtopics([]);
    setSelectedSubtopic('');
    setExplanation(null);
    setShowCheckAnswer(false);

    const rec = syl?.textbooks?.find((b: any) => b.isRecommended) || syl?.textbooks?.[0];
    setSelectedTextbook(rec?.title || 'Standard Curriculum / General Syllabus Mode');
  }

  async function loadSyllabi() {
    try {
      setError('');
      setLoadingList(true);
      const res = await apiFetch<{ syllabi: any[] }>('/syllabus');
      const list = res.syllabi || [];
      setSyllabi(list);
      if (list.length > 0 && !activeSyllabus) {
        selectSyllabus(list[0]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load syllabi');
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    loadSyllabi();
  }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Please choose or drop a Syllabus PDF file.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('Syllabus PDF size exceeds the 50 MB limit.');
      return;
    }
    try {
      setError('');
      setStatusMsg('');
      setUploading(true);

      const formData = new FormData();
      formData.append('file', file);
      if (subjectName.trim()) formData.append('subjectName', subjectName.trim());
      if (title.trim()) formData.append('title', title.trim());

      const res = await apiFetch<{ syllabus: any }>('/syllabus/upload', {
        method: 'POST',
        body: formData,
      });

      const created = res.syllabus;
      setSyllabi((prev) => [created, ...prev]);
      selectSyllabus(created);
      setStatusMsg(`Parsed "${created.subjectName}" — ${created.topics?.length || 0} syllabus topics and ${created.textbooks?.length || 0} book(s) extracted.`);
      setFile(null);
      setSubjectName('');
      setTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      router.push(`/syllabus/${created._id}/select-topics`);
    } catch (err: any) {
      setError(err.message || 'Failed to upload syllabus PDF');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteSyllabus(id: string) {
    try {
      setError('');
      await apiFetch(`/syllabus/${id}`, { method: 'DELETE' });
      const remaining = syllabi.filter((s) => s._id !== id);
      setSyllabi(remaining);
      if (activeSyllabus?._id === id) {
        if (remaining.length > 0) selectSyllabus(remaining[0]);
        else setActiveSyllabus(null);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to delete syllabus');
    }
  }

  const effectiveBookTitle =
    selectedTextbook === '__custom__'
      ? customTextbook.trim() || 'Standard Curriculum / General Syllabus Mode'
      : selectedTextbook;

  async function handleSelectTopic(topic: any) {
    if (!activeSyllabus) return;
    setSelectedTopic(topic);
    setSubtopics([]);
    setSelectedSubtopic('');
    setExplanation(null);
    setShowCheckAnswer(false);

    try {
      setError('');
      setLoadingSubtopics(true);
      const res = await apiFetch<{ subtopics: any[] }>(`/syllabus/${activeSyllabus._id}/subtopics`, {
        method: 'POST',
        body: JSON.stringify({
          topicId: topic.id,
          textbookTitle: effectiveBookTitle,
        }),
      });
      setSubtopics(res.subtopics || []);
    } catch (err: any) {
      setError(err.message || 'Failed to infer sub-topics');
    } finally {
      setLoadingSubtopics(false);
    }
  }

  async function handleExplainSubtopic(subTitle: string, langOverride?: Language) {
    if (!activeSyllabus || !selectedTopic) return;
    const chosenLang = langOverride || language;
    setSelectedSubtopic(subTitle);
    setShowCheckAnswer(false);

    try {
      setError('');
      setLoadingExplanation(true);
      const res = await apiFetch<{ explanation: any; cached: boolean }>(
        `/syllabus/${activeSyllabus._id}/explain`,
        {
          method: 'POST',
          body: JSON.stringify({
            topicId: selectedTopic.id,
            subtopicTitle: subTitle,
            textbookTitle: effectiveBookTitle,
            language: chosenLang,
          }),
        }
      );
      setExplanation(res.explanation);
      setExplanationCached(Boolean(res.cached));
    } catch (err: any) {
      setError(err.message || 'Failed to generate explanation');
    } finally {
      setLoadingExplanation(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && (dropped.type === 'application/pdf' || dropped.name.toLowerCase().endsWith('.pdf'))) {
      setFile(dropped);
      setError('');
    } else if (dropped) {
      setError('Only PDF files (.pdf) are allowed.');
    }
  }

  const launchSubject = encodeURIComponent(activeSyllabus?.subjectName || '');
  const launchTopic = encodeURIComponent(selectedSubtopic || selectedTopic?.title || '');

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-orange-400" />
              Syllabus Explorer &amp; Concept Tutor
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Upload a course Syllabus PDF to extract units &amp; textbooks, get the best textbook pick, expand hidden sub-topics, and learn with student-friendly explanations.
            </p>
          </div>
        </div>

        {error && <ErrorBanner message={error} />}
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </div>
        )}

        {/* Upload Syllabus PDF Card */}
        <form onSubmit={handleUpload} className="glass-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <FileUp className="w-4 h-4 text-orange-400" />
              Upload Syllabus PDF (Max 50 MB)
            </div>
            <span className="text-[11px] text-slate-400">Extracts units, textbooks &amp; references</span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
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
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <p className="text-xs font-semibold text-slate-200">
              {file ? `Selected: ${file.name}` : 'Drag & drop your Syllabus PDF here, or click to browse'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Supports multi-column university syllabus PDFs with Units/Modules and Textbooks/References sections.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Subject Name (optional)</label>
              <input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Auto-detected if blank"
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Syllabus Title (optional)</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., CS301 Sem 4 Syllabus"
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-orange-500"
              />
            </div>
            <button
              type="submit"
              disabled={uploading || !file}
              className="btn-primary px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
            >
              <Sparkles className={`w-4 h-4 ${uploading ? 'animate-spin' : ''}`} />
              {uploading ? 'Analyzing Syllabus...' : 'Parse & Explore Syllabus'}
            </button>
          </div>
        </form>

        {loadingList && <LoadingCard message="Loading your saved syllabuses..." />}

        {!loadingList && syllabi.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-400 mr-1">Your Syllabuses:</span>
            {syllabi.map((s) => (
              <div
                key={s._id}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
                  activeSyllabus?._id === s._id
                    ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <button type="button" onClick={() => selectSyllabus(s)} className="text-left">
                  {s.title || s.subjectName}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSyllabus(s._id)}
                  title="Delete syllabus"
                  className="text-slate-500 hover:text-rose-400 ml-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeSyllabus && (
          <div className="space-y-6">
            <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                Guided Multi-Page Workflow for <strong className="text-slate-100">{activeSyllabus.subjectName}</strong>:
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/syllabus/${activeSyllabus._id}/select-topics`}
                  className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
                >
                  Select Units &amp; Topics
                  <ChevronRight className="w-4 h-4" />
                </Link>
                <Link
                  href={`/syllabus/${activeSyllabus._id}/selected`}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50"
                >
                  Open Selected Topics
                </Link>
              </div>
            </div>
            {/* Textbooks & References Section */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                  <BookMarked className="w-4 h-4 text-orange-400" />
                  Textbooks &amp; References for {activeSyllabus.subjectName}
                </div>
                <span className="text-[11px] text-slate-400">
                  Selected book guides sub-topic expansion &amp; explanation style
                </span>
              </div>

              {activeSyllabus.textbooks?.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeSyllabus.textbooks.map((book: any, idx: number) => {
                    const isSelected = selectedTextbook === book.title;
                    return (
                      <button
                        key={`${book.title}-${idx}`}
                        type="button"
                        onClick={() => handleOpenBookPreview(book)}
                        className={`text-left p-4 rounded-xl border transition space-y-1.5 ${
                          isSelected
                            ? 'bg-orange-500/10 border-orange-500/60'
                            : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-bold text-slate-100">{book.title}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {book.isRecommended && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1">
                                <Star className="w-3 h-3 fill-amber-300" />
                                Best Pick
                              </span>
                            )}
                            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 capitalize">
                              {book.category}
                            </span>
                          </div>
                        </div>
                        {(book.author || book.edition || book.publisher) && (
                          <p className="text-xs text-slate-400">
                            {[book.author, book.edition, book.publisher].filter(Boolean).join(' • ')}
                          </p>
                        )}
                        {book.isRecommended && book.recommendationReason && (
                          <p className="text-xs text-amber-200/90 pt-1">{book.recommendationReason}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  No explicit textbooks or references were listed in this PDF. You can continue using Standard Curriculum Mode or enter a textbook below.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/70 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedTextbook('Standard Curriculum / General Syllabus Mode')}
                  className={`px-3 py-1.5 rounded-lg border ${
                    selectedTextbook === 'Standard Curriculum / General Syllabus Mode'
                      ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                      : 'border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Standard Curriculum / General Syllabus Mode
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTextbook('__custom__')}
                  className={`px-3 py-1.5 rounded-lg border ${
                    selectedTextbook === '__custom__'
                      ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                      : 'border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Type Custom Textbook
                </button>
                {selectedTextbook === '__custom__' && (
                  <input
                    value={customTextbook}
                    onChange={(e) => setCustomTextbook(e.target.value)}
                    placeholder="e.g., Silberschatz Operating System Concepts"
                    className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-700 text-xs text-slate-100"
                  />
                )}
              </div>
            </div>

            {/* Topic -> Subtopic -> Tutor Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Column 1: Syllabus Topics (PDF) */}
              <div className="lg:col-span-4 glass-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-100">1. Syllabus Topics</h2>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                    From PDF
                  </span>
                </div>
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {(activeSyllabus.topics || []).map((topic: any) => (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => handleSelectTopic(topic)}
                      className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between gap-2 ${
                        selectedTopic?.id === topic.id
                          ? 'bg-orange-500/15 border-orange-500/50 text-slate-100'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>
                        {topic.unitLabel && (
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-orange-400">
                            {topic.unitLabel}
                          </div>
                        )}
                        <div className="text-xs font-semibold">{topic.title}</div>
                      </div>
                      <ChevronRight className="w-4 h-4 shrink-0 text-slate-500" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Column 2: Inferred Sub-topics */}
              <div className="lg:col-span-4 glass-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-100">2. Sub-topics</h2>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-semibold">
                    AI-Inferred from Book
                  </span>
                </div>
                {!selectedTopic ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    Select a syllabus topic on the left to expand its logical, exam-oriented sub-topics.
                  </p>
                ) : loadingSubtopics ? (
                  <LoadingCard message={`Expanding "${selectedTopic.title}" using ${effectiveBookTitle}...`} />
                ) : (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {subtopics.map((sub: any, idx: number) => (
                      <button
                        key={sub.id || idx}
                        type="button"
                        onClick={() => handleExplainSubtopic(sub.title)}
                        className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between gap-2 ${
                          selectedSubtopic === sub.title
                            ? 'bg-purple-500/15 border-purple-500/50 text-slate-100'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span className="text-xs font-medium">
                          {idx + 1}. {sub.title}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
                          {sub.source || 'inferred'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Column 3: Quick Actions & Language */}
              <div className="lg:col-span-4 glass-card p-4 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-100 mb-2 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-orange-400" />
                    3. Tutor Language
                  </h2>
                  <div className="flex gap-2">
                    {(['English', 'Telugu', 'Hindi'] as Language[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => {
                          setLanguage(lang);
                          if (selectedSubtopic) {
                            handleExplainSubtopic(selectedSubtopic, lang);
                          }
                        }}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition ${
                          language === lang
                            ? 'bg-orange-500 text-white border-orange-500'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/70 space-y-2">
                  <div className="text-xs font-bold text-slate-200">Launch Study Tools</div>
                  <p className="text-[11px] text-slate-400">
                    Jump directly into MindForge tools for {selectedSubtopic || selectedTopic?.title || activeSyllabus.subjectName}:
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href={`/mind-maps?subject=${launchSubject}&topic=${launchTopic}`}
                      className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-orange-500/40 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                    >
                      <Network className="w-3.5 h-3.5 text-orange-400" />
                      Mind Map
                    </Link>
                    <Link
                      href={`/flashcards?subject=${launchSubject}&topic=${launchTopic}`}
                      className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-orange-500/40 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5 text-purple-400" />
                      Flashcards
                    </Link>
                    <Link
                      href={`/quiz?subject=${launchSubject}&topic=${launchTopic}`}
                      className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-orange-500/40 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
                      AI Quiz
                    </Link>
                    <Link
                      href={`/video-overviews?subject=${launchSubject}&topic=${launchTopic}`}
                      className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-orange-500/40 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                    >
                      <Clapperboard className="w-3.5 h-3.5 text-sky-400" />
                      Animation
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Student-Friendly Concept Tutor Output */}
            {loadingExplanation && <LoadingCard message={`Preparing student-friendly ${language} explanation...`} />}

            {!loadingExplanation && explanation && (
              <div className="glass-card p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
                  <div>
                    <div className="text-[11px] font-semibold text-orange-400 uppercase tracking-wide">
                      {activeSyllabus.subjectName} • {selectedTopic?.title} • {language}
                    </div>
                    <h2 className="text-xl font-extrabold text-slate-100 mt-1">{selectedSubtopic}</h2>
                    <p className="text-sm text-slate-300 mt-1 font-medium">{explanation.headline}</p>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300">
                    {explanationCached ? 'Loaded from Cache' : 'Freshly Generated'}
                  </span>
                </div>

                {explanation.textbookExplanation && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-sky-300 uppercase tracking-wide flex items-center gap-1.5">
                      <BookMarked className="w-4 h-4" />
                      Textbook-Style Explanation ({effectiveBookTitle})
                    </div>
                    <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                      {explanation.textbookExplanation}
                    </p>
                  </div>
                )}

                {explanation.diagram?.nodes?.length > 0 && (
                  <TextbookDiagram diagram={explanation.diagram} mode="textbook" />
                )}

                {explanation.handwrittenNotes && (
                  <div className="rounded-2xl border border-amber-500/30 overflow-hidden">
                    <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <PenTool className="w-3.5 h-3.5" />
                        Handwritten Notes
                      </span>
                      {explanation.handwrittenNotes.marginNote && (
                        <span className="font-handwriting text-sm text-rose-300 font-semibold">
                          ★ {explanation.handwrittenNotes.marginNote}
                        </span>
                      )}
                    </div>
                    <div className="notebook-paper pl-14 pr-5 py-4 space-y-3">
                      <div className="font-handwriting text-xl font-bold text-orange-300">
                        {explanation.handwrittenNotes.title}
                      </div>
                      <ul className="space-y-1 font-handwriting text-lg text-slate-100">
                        {(explanation.handwrittenNotes.bullets || []).map((b: string, i: number) => (
                          <li key={i}>✎ {b}</li>
                        ))}
                      </ul>
                      {explanation.diagram?.nodes?.length > 0 && (
                        <TextbookDiagram diagram={explanation.diagram} mode="handwritten" />
                      )}
                    </div>
                  </div>
                )}

                {explanation.intuition && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Lightbulb className="w-4 h-4" />
                      Real-World Intuition
                    </div>
                    <p className="text-sm text-slate-200">{explanation.intuition}</p>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-300 uppercase tracking-wide">Core Explanation</div>
                  <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                    {explanation.coreExplanation}
                  </p>
                </div>

                {explanation.keyPoints?.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-300 uppercase tracking-wide">Key Takeaways</div>
                    <ul className="space-y-1.5 text-sm text-slate-200 list-disc pl-5">
                      {explanation.keyPoints.map((pt: string, i: number) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {explanation.formulaOrExample && (
                  <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1">
                    <div className="text-xs font-bold text-sky-300">Worked Example / Formula</div>
                    <p className="text-sm text-slate-200 whitespace-pre-line">{explanation.formulaOrExample}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {explanation.commonMistake && (
                    <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1">
                      <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        Common Mistake to Avoid
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{explanation.commonMistake}</p>
                    </div>
                  )}
                  {explanation.examTip && (
                    <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/30 space-y-1">
                      <div className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4" />
                        Exam Tip
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{explanation.examTip}</p>
                    </div>
                  )}
                </div>

                {explanation.quickCheckQuestion?.question && (
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                    <div className="text-xs font-bold text-emerald-300">Quick Self-Check</div>
                    <p className="text-sm text-slate-100 font-medium">{explanation.quickCheckQuestion.question}</p>
                    <button
                      type="button"
                      onClick={() => setShowCheckAnswer((v) => !v)}
                      className="text-xs font-semibold text-emerald-300 underline"
                    >
                      {showCheckAnswer ? 'Hide Answer' : 'Reveal Answer'}
                    </button>
                    {showCheckAnswer && (
                      <div className="pt-2 border-t border-emerald-500/20 text-xs text-slate-200 space-y-1">
                        <div>
                          <span className="font-bold text-emerald-300">Answer:</span>{' '}
                          {explanation.quickCheckQuestion.answer}
                        </div>
                        {explanation.quickCheckQuestion.reason && (
                          <div className="text-slate-300">{explanation.quickCheckQuestion.reason}</div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <TextbookPreviewModal
          book={previewBook}
          preview={previewData}
          loading={loadingPreview}
          isSelected={previewBook?.title === selectedTextbook}
          onSelectBook={(title) => setSelectedTextbook(title)}
          onClose={() => setPreviewBook(null)}
        />
      </div>
    </AppShell>
  );
}
