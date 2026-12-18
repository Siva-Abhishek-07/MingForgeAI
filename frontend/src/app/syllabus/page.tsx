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
      router.push(`/syllabus/${created._id}`);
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
            className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition ${dragActive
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
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${activeSyllabus?._id === s._id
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
                  href={`/syllabus/${activeSyllabus._id}`}
                  className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
                >
                  Open Interactive Tree &amp; Textbooks
                  <ChevronRight className="w-4 h-4" />
                </Link>
                <Link
                  href={`/syllabus/${activeSyllabus._id}/learn`}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50"
                >
                  Open Learning Workspace
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
