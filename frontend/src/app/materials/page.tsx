'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FileUp, FileText, Trash2, Sparkles, Tag, AlertCircle, BookOpen, Search, Lock, Image as ImageIcon } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, getAssetUrl } from '@/lib/api';

export default function MaterialsPage() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [materials, setMaterials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [uploadMsg, setUploadMsg] = useState('');

  const [title, setTitle] = useState('');
  const [subjectName, setSubjectName] = useState('Data Structures & Algorithms');
  const [materialType, setMaterialType] = useState<'syllabus' | 'notes' | 'previous_paper' | 'textbook'>('notes');
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [bookQuery, setBookQuery] = useState('');
  const [searchingBooks, setSearchingBooks] = useState(false);
  const [linkingBook, setLinkingBook] = useState(false);
  const [bookResults, setBookResults] = useState<any[]>([]);

  async function loadMaterials() {
    try {
      setError('');
      setLoading(true);
      const res = await apiFetch<{ materials: any[] }>('/materials');
      setMaterials(res.materials || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load study materials');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.role === 'student') {
      loadMaterials();
    }
  }, [user?.role]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Please select a PDF file to upload.');
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      setError('Study material PDF size exceeds the 200 MB limit.');
      return;
    }
    try {
      setError('');
      setUploadMsg('');
      setUploading(true);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title || file.name.replace(/\.pdf$/i, ''));
      formData.append('subjectName', subjectName);
      formData.append('materialType', materialType);

      await apiFetch('/materials/upload', {
        method: 'POST',
        body: formData,
      });

      if (materialType === 'syllabus' && file.size <= 50 * 1024 * 1024) {
        const syllabusForm = new FormData();
        syllabusForm.append('file', file);
        if (subjectName.trim()) syllabusForm.append('subjectName', subjectName.trim());
        if (title.trim()) syllabusForm.append('title', title.trim());
        await apiFetch('/syllabus/upload', { method: 'POST', body: syllabusForm }).catch(() => null);
        setUploadMsg('Syllabus PDF uploaded and indexed! Open Syllabus Explorer to browse textbooks & sub-topics.');
      } else {
        setUploadMsg('PDF uploaded, text extracted, and topics indexed successfully!');
      }
      setTitle('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadMaterials();
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/materials/${id}`, { method: 'DELETE' });
      setMaterials((prev) => prev.filter((m) => m._id !== id));
    } catch (err: any) {
      setError(err.message || 'Delete failed');
    }
  }

  async function handleBookSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!bookQuery.trim()) return;
    try {
      setError('');
      setSearchingBooks(true);
      const res = await apiFetch<{ results: any[] }>('/materials/search-textbook', {
        method: 'POST',
        body: JSON.stringify({ query: bookQuery.trim() }),
      });
      setBookResults(res.results || []);
    } catch (err: any) {
      setError(err.message || 'Textbook search failed');
    } finally {
      setSearchingBooks(false);
    }
  }

  async function handleLinkTextbook(book: any) {
    try {
      setError('');
      setUploadMsg('');
      setLinkingBook(true);
      await apiFetch('/materials/link-textbook', {
        method: 'POST',
        body: JSON.stringify({
          subjectName,
          title: book.title,
          authors: book.authors || [],
          isbn: book.isbn || '',
          sourceUrl: book.previewUrl || '',
          coverUrl: book.coverUrl || '',
          description: book.description || '',
          subjects: book.subjects || [],
          openAccessPdfUrl: book.openAccessPdfUrl || '',
        }),
      });
      setUploadMsg(`Locked textbook "${book.title}" for ${subjectName} with figures & syllabus alignment.`);
      setBookResults([]);
      setBookQuery('');
      await loadMaterials();
    } catch (err: any) {
      setError(err.message || 'Could not lock textbook');
    } finally {
      setLinkingBook(false);
    }
  }

  const lockedBooksForSubject = materials.filter(
    (m) => m.materialType === 'textbook' && m.subjectName?.toLowerCase() === subjectName.trim().toLowerCase()
  );

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Study Material Upload &amp; AI Indexing</h1>
          <p className="text-sm text-slate-400 mt-1">
            Upload your PDF syllabus, lecture notes, or previous exam papers. Gemini extracts topics and
            high-yield exam patterns to ground your quizzes and explanations.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}
        {uploadMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
            <span>{uploadMsg}</span>
            <Link href="/syllabus" className="inline-flex items-center gap-1 underline font-semibold text-orange-300">
              <BookOpen className="w-3.5 h-3.5" />
              Open Syllabus Explorer
            </Link>
          </div>
        )}

        {/* Upload Form */}
        <form onSubmit={handleUpload} className="glass-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <FileUp className="w-4 h-4 text-orange-400" />
            Upload New PDF Study Material (Max 200 MB)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Material Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Unit 3 Trees & BST Notes"
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Subject</label>
              <input
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Document Type</label>
              <select
                value={materialType}
                onChange={(e) => setMaterialType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-orange-500"
              >
                <option value="syllabus">PDF Syllabus</option>
                <option value="textbook">Locked Textbook PDF (Max 2/subject)</option>
                <option value="notes">PDF Notes</option>
                <option value="previous_paper">Previous Exam Question Paper</option>
              </select>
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
              const dropped = e.dataTransfer.files?.[0];
              if (dropped && (dropped.type === 'application/pdf' || dropped.name.toLowerCase().endsWith('.pdf'))) {
                setFile(dropped);
                setError('');
              } else if (dropped) {
                setError('Only PDF files (.pdf) are allowed.');
              }
            }}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-xl border border-dashed transition ${
              dragActive ? 'border-orange-400 bg-orange-500/10' : 'border-slate-700/80'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Upload PDF study material"
              accept=".pdf,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-orange-300 hover:file:bg-slate-700"
            />
            <button
              type="submit"
              disabled={uploading}
              className="btn-primary px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {uploading ? 'Extracting & Analyzing...' : 'Upload & Extract Concepts'}
            </button>
          </div>
        </form>

        {/* Online Textbook Search & 2-Book Lock */}
        <div className="glass-card p-6 space-y-4 border-emerald-500/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <BookOpen className="w-4 h-4 text-emerald-400" />
              Search &amp; Lock Prescribed Textbooks Online (Max 2 per Subject)
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
              <Lock className="w-3 h-3" /> {lockedBooksForSubject.length} / 2 Locked for {subjectName}
            </span>
          </div>

          <form onSubmit={handleBookSearch} className="flex flex-col sm:flex-row gap-2">
            <input
              value={bookQuery}
              onChange={(e) => setBookQuery(e.target.value)}
              placeholder="Enter textbook name & author (e.g., Introduction to Algorithms Cormen)"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={searchingBooks || !bookQuery.trim()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              {searchingBooks ? 'Searching...' : 'Search Textbook'}
            </button>
          </form>

          {bookResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {bookResults.map((b, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex gap-3 justify-between">
                  <div className="flex gap-3 min-w-0">
                    {b.coverUrl ? (
                      <img src={b.coverUrl} alt={b.title} className="w-11 h-16 object-cover rounded border border-slate-700 shrink-0" />
                    ) : (
                      <div className="w-11 h-16 rounded bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                        <BookOpen className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100 truncate">{b.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {(b.authors || []).join(', ') || 'Unknown Author'} {b.publishYear ? `• ${b.publishYear}` : ''}
                      </div>
                      {b.openAccessPdfUrl && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">
                          Open-Access PDF Found
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={linkingBook || lockedBooksForSubject.length >= 2}
                    onClick={() => handleLinkTextbook(b)}
                    className="self-center px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    {lockedBooksForSubject.length >= 2 ? 'Max 2' : 'Lock Book'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Material List */}
        {loading && <LoadingCard message="Loading study materials..." />}
        {!loading && materials.length === 0 && (
          <EmptyState
            title="No study materials yet"
            description="Upload a PDF syllabus, lecture notes, or previous question paper to start."
          />
        )}

        {!loading && materials.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {materials.map((mat) => (
              <div key={mat._id} className="glass-card p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-slate-100">{mat.title}</h3>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {mat.subjectName} • <span className="capitalize">{mat.materialType.replace('_', ' ')}</span>
                        {mat.isLockedTextbook && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">
                            Locked Textbook
                          </span>
                        )}
                        {mat.isDemo && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300 text-[10px]">
                            Sample Data
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(mat._id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                    title="Delete material"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Extracted Topics */}
                <div>
                  <div className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
                    <Tag className="w-3 h-3 text-orange-400" /> Extracted Concepts
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(mat.extractedTopics || []).map((t: string, i: number) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Extracted / Linked Textbook Figures */}
                {mat.figures && mat.figures.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-sky-300 flex items-center gap-1">
                      <ImageIcon className="w-3 h-3" /> Textbook Figures ({mat.figures.length})
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {mat.figures.slice(0, 4).map((fig: any, fi: number) => (
                        <img
                          key={fi}
                          src={getAssetUrl(fig.imageUrl)}
                          alt={fig.caption || fig.title}
                          title={fig.caption || fig.title}
                          className="h-16 w-24 object-cover rounded-lg border border-slate-700 shrink-0 bg-slate-900"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Important / Recurring Topics */}
                {mat.importantTopics && mat.importantTopics.length > 0 && (
                  <div className="p-3 rounded-xl bg-orange-500/5 border border-orange-500/20 space-y-1.5">
                    <div className="text-[11px] font-semibold text-orange-300 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" /> High-Yield / Recurring Exam Topics
                    </div>
                    {mat.importantTopics.map((imp: any, idx: number) => (
                      <div key={idx} className="text-[11px] text-slate-300 flex items-center justify-between">
                        <span>{imp.topic}</span>
                        <span className="text-orange-300 font-semibold">
                          Weight {Math.round((imp.examWeight || 0.8) * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
