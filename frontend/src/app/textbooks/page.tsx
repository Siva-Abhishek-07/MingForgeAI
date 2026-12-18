'use client';

import React, { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  FileUp,
  Globe,
  Library,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ErrorBanner, LoadingCard, EmptyState } from '@/components/StatusStates';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, getToken } from '@/lib/api';

const PROD_API_URL = 'https://mingforgeai.onrender.com/api';

function resolveTextbookApiUrl(path: string) {
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const isLocalOrLan =
    host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.');
  const envUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  const fallback = isLocalOrLan ? `http://${host}:5000/api` : PROD_API_URL;
  const base = (envUrl && !/localhost|127\.0\.0\.1/i.test(envUrl) ? envUrl : isLocalOrLan ? envUrl || fallback : PROD_API_URL).replace(
    /\/+$/,
    ''
  );
  const apiBase = base.endsWith('/api') ? base : `${base}/api`;
  return `${apiBase}${path.startsWith('/') ? path : `/${path}`}`;
}

type TabMode = 'library' | 'contribute' | 'admin';

export default function TextbooksKnowledgePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState<TabMode>('library');
  const [library, setLibrary] = useState<any[]>([]);
  const [mySubmissions, setMySubmissions] = useState<any[]>([]);
  const [adminBooks, setAdminBooks] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [searchQ, setSearchQ] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // In-app Textbook Reader modal state
  const [readerBook, setReaderBook] = useState<any>(null);
  const [readerChapters, setReaderChapters] = useState<any[]>([]);
  const [readerPassages, setReaderPassages] = useState<any[]>([]);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerChapterFilter, setReaderChapterFilter] = useState('');
  const [readerSearch, setReaderSearch] = useState('');
  const [readerTab, setReaderTab] = useState<'passages' | 'pdf'>('passages');
  const [readerMeta, setReaderMeta] = useState<{ canViewPdf?: boolean; hasLocalPdf?: boolean; sourceUrl?: string }>({});
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string>('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');

  // Submission form
  const [submitMode, setSubmitMode] = useState<'upload' | 'url'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [title, setTitle] = useState('');
  const [authors, setAuthors] = useState('');
  const [edition, setEdition] = useState('1st Edition');
  const [isbn, setIsbn] = useState('');
  const [publisher, setPublisher] = useState('');
  const [publicationYear, setPublicationYear] = useState('');
  const [subject, setSubject] = useState('');
  const [branch, setBranch] = useState('Computer Science');
  const [licenseType, setLicenseType] = useState('open_access');
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    try {
      setError('');
      setLoading(true);
      const [libRes, myRes] = await Promise.all([
        apiFetch<{ textbooks: any[] }>(`/textbook-library/library${searchQ ? `?q=${encodeURIComponent(searchQ)}` : ''}`),
        apiFetch<{ submissions: any[] }>('/textbook-library/my-submissions'),
      ]);
      setLibrary(libRes.textbooks || []);
      setMySubmissions(myRes.submissions || []);

      if (isAdmin) {
        const admRes = await apiFetch<{ textbooks: any[]; jobs: any[]; logs: any[] }>('/textbook-library/admin/all');
        setAdminBooks(admRes.textbooks || []);
        setJobs(admRes.jobs || []);
        setLogs(admRes.logs || []);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load Textbook Knowledge Engine');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [isAdmin]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !subject.trim()) {
      setError('Book title and subject are required.');
      return;
    }
    try {
      setError('');
      setSuccessMsg('');
      setSubmitting(true);

      const form = new FormData();
      form.append('title', title.trim());
      form.append('authors', authors.trim());
      form.append('edition', edition.trim());
      form.append('isbn', isbn.trim());
      form.append('publisher', publisher.trim());
      if (publicationYear.trim()) form.append('publicationYear', publicationYear.trim());
      form.append('subject', subject.trim());
      form.append('branch', branch.trim());
      form.append('licenseType', licenseType);

      if (submitMode === 'upload') {
        if (!file) {
          setError('Please select a PDF file.');
          setSubmitting(false);
          return;
        }
        form.append('file', file);
      } else {
        if (!sourceUrl.trim()) {
          setError('Please enter a valid PDF URL.');
          setSubmitting(false);
          return;
        }
        form.append('sourceUrl', sourceUrl.trim());
      }

      const data = await apiFetch<{ message?: string }>('/textbook-library/submit', {
        method: 'POST',
        body: form,
      });

      setSuccessMsg(data.message || 'Textbook submitted!');
      setTitle('');
      setAuthors('');
      setIsbn('');
      setPublisher('');
      setSourceUrl('');
      setFile(null);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to submit textbook');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminAction(id: string, action: 'approve' | 'reject' | 'retry' | 'archive' | 'delete') {
    try {
      setError('');
      setSuccessMsg('');
      if (action === 'approve') {
        const res = await apiFetch<{ message: string }>(`/textbook-library/${id}/approve`, { method: 'POST' });
        setSuccessMsg(res.message);
      } else if (action === 'reject') {
        const reason = window.prompt('Reason for rejection:', 'Unverified source or copyright restriction');
        if (!reason) return;
        await apiFetch(`/textbook-library/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
        setSuccessMsg('Submission rejected.');
      } else if (action === 'retry') {
        const res = await apiFetch<{ message: string }>(`/textbook-library/${id}/retry`, { method: 'POST' });
        setSuccessMsg(res.message);
      } else if (action === 'archive') {
        await apiFetch(`/textbook-library/${id}?mode=archive`, { method: 'DELETE' });
        setSuccessMsg('Textbook archived.');
      } else if (action === 'delete') {
        await apiFetch(`/textbook-library/${id}?mode=delete`, { method: 'DELETE' });
        setSuccessMsg('Textbook deleted.');
      }
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Action failed');
    }
  }

  async function openTextbookReader(book: any, opts?: { chapterTitle?: string; q?: string }) {
    setReaderBook(book);
    setReaderLoading(true);
    setPdfError('');
    if (!opts) {
      setReaderTab('passages');
      setReaderChapterFilter('');
      setReaderSearch('');
      if (pdfBlobUrl) {
        URL.revokeObjectURL(pdfBlobUrl);
        setPdfBlobUrl('');
      }
    }
    try {
      const qs = new URLSearchParams();
      if (opts?.chapterTitle) qs.set('chapterTitle', opts.chapterTitle);
      if (opts?.q) qs.set('q', opts.q);
      const data = await apiFetch<any>(`/textbook-library/${book._id}/reader${qs.toString() ? `?${qs.toString()}` : ''}`);
      setReaderBook(data.textbook || book);
      setReaderChapters(data.chapters || []);
      setReaderPassages(data.passages || []);
      setReaderMeta({
        canViewPdf: data.canViewPdf,
        hasLocalPdf: data.hasLocalPdf,
        sourceUrl: data.sourceUrl,
      });
    } catch (err: any) {
      setError(err.message || 'Failed to open textbook reader');
    } finally {
      setReaderLoading(false);
    }
  }

  async function loadTextbookPdfBlob(bookId: string, openInNewTab = false) {
    try {
      setPdfLoading(true);
      setPdfError('');
      if (pdfBlobUrl) {
        if (openInNewTab) window.open(pdfBlobUrl, '_blank', 'noopener,noreferrer');
        else setReaderTab('pdf');
        return;
      }
      const token = getToken();
      const res = await fetch(resolveTextbookApiUrl(`/textbook-library/${bookId}/pdf`), {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'PDF binary not available on server.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
      if (openInNewTab) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        setReaderTab('pdf');
      }
    } catch (err: any) {
      setPdfError(err.message || 'Unable to load PDF.');
    } finally {
      setPdfLoading(false);
    }
  }

  function closeTextbookReader() {
    if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    setPdfBlobUrl('');
    setReaderBook(null);
    setPdfError('');
  }

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-100 flex items-center gap-2">
              <Library className="w-6 h-6 text-orange-400" />
              Textbook Knowledge Engine
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Centralized, approved &amp; indexed textbooks powering verified explanations, diagrams, quizzes, and exam answers.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                tab === 'library' ? 'bg-orange-500 text-white border-orange-500' : 'border-slate-700 text-slate-300'
              }`}
            >
              Approved Library ({library.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('contribute')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                tab === 'contribute' ? 'bg-orange-500 text-white border-orange-500' : 'border-slate-700 text-slate-300'
              }`}
            >
              Contribute Textbook ({mySubmissions.length})
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setTab('admin')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                  tab === 'admin' ? 'bg-purple-600 text-white border-purple-500' : 'border-slate-700 text-purple-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin Management ({adminBooks.length})
              </button>
            )}
          </div>
        </div>

        {error && <ErrorBanner message={error} />}
        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 font-semibold">
            {successMsg}
          </div>
        )}

        {loading ? (
          <LoadingCard message="Loading Textbook Knowledge Engine..." />
        ) : (
          <>
            {/* TAB 1: APPROVED LIBRARY */}
            {tab === 'library' && (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      placeholder="Search approved textbooks by title, author, or subject..."
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-700 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={loadAll}
                    className="btn-primary px-4 py-2 rounded-xl text-xs"
                  >
                    Search
                  </button>
                </div>

                {library.length === 0 ? (
                  <EmptyState
                    title="No Approved Textbooks Indexed Yet"
                    description="Submit an open-access textbook PDF or URL in the Contribute tab, or approve submissions in Admin Management."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {library.map((book) => (
                      <div
                        key={book._id}
                        onClick={() => openTextbookReader(book)}
                        className="glass-card p-5 space-y-2.5 cursor-pointer hover:border-orange-500/60 transition group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold uppercase text-orange-400">
                              {book.subject} • {book.branch}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openTextbookReader(book);
                              }}
                              className="text-left text-base font-bold text-slate-100 group-hover:text-orange-300 transition mt-0.5 cursor-pointer hover:underline"
                            >
                              {book.title}
                            </button>
                            <p className="text-xs text-slate-400">
                              {book.authors?.join(', ') || 'Unknown Author'} • {book.edition}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                            Indexed
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap gap-3 text-xs text-slate-300">
                            <span>{book.pageCount || 0} pages</span>
                            <span>•</span>
                            <span>{book.chapterCount || 0} chapters</span>
                            <span>•</span>
                            <span>{book.chunkCount || 0} searchable chunks</span>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-400 group-hover:text-orange-300">
                            <BookOpen className="w-3.5 h-3.5" />
                            Open Textbook
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: STUDENT / CONTRIBUTOR SUBMISSIONS */}
            {tab === 'contribute' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form onSubmit={handleSubmit} className="lg:col-span-7 glass-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                      <Upload className="w-4 h-4 text-orange-400" />
                      Submit Textbook PDF or URL
                    </h2>
                    <div className="flex gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setSubmitMode('upload')}
                        className={`px-3 py-1 rounded-lg border font-semibold cursor-pointer ${
                          submitMode === 'upload' ? 'bg-orange-500 text-white border-orange-500' : 'border-slate-700 text-slate-300'
                        }`}
                      >
                        <FileUp className="w-3.5 h-3.5 inline mr-1" /> PDF Upload
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubmitMode('url')}
                        className={`px-3 py-1 rounded-lg border font-semibold cursor-pointer ${
                          submitMode === 'url' ? 'bg-orange-500 text-white border-orange-500' : 'border-slate-700 text-slate-300'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5 inline mr-1" /> PDF URL
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Book Title *</label>
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g., Database System Concepts"
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Subject *</label>
                      <input
                        type="text"
                        required
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="e.g., Database Management Systems"
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Authors (comma-separated)</label>
                      <input
                        type="text"
                        value={authors}
                        onChange={(e) => setAuthors(e.target.value)}
                        placeholder="Silberschatz, Korth, Sudarshan"
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Edition</label>
                      <input
                        type="text"
                        value={edition}
                        onChange={(e) => setEdition(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Branch</label>
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">ISBN / Publisher</label>
                      <input
                        type="text"
                        value={isbn}
                        onChange={(e) => setIsbn(e.target.value)}
                        placeholder="ISBN-13"
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Publication Year</label>
                      <input
                        type="number"
                        value={publicationYear}
                        onChange={(e) => setPublicationYear(e.target.value)}
                        placeholder="2020"
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">License / Permission</label>
                      <select
                        value={licenseType}
                        onChange={(e) => setLicenseType(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-700"
                      >
                        <option value="open_access">Open Access / OER</option>
                        <option value="institutional">Institutional License</option>
                        <option value="publisher_permitted">Publisher Permitted</option>
                        <option value="student_personal">Personal Study Copy</option>
                      </select>
                    </div>
                  </div>

                  {submitMode === 'upload' ? (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        PDF File (Max 200 MB) *
                      </label>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={(e) => setFile(e.target.files?.[0] || null)}
                        className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-orange-500/20 file:text-orange-300"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Public HTTPS PDF URL (SSRF-verified) *
                      </label>
                      <input
                        type="url"
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="https://example.edu/open-textbook.pdf"
                        className="w-full px-3 py-2 rounded-xl border border-slate-700 text-xs"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary w-full py-2.5 rounded-xl text-sm"
                  >
                    {submitting
                      ? 'Validating & Submitting...'
                      : isAdmin
                      ? 'Submit, Approve & Index Textbook'
                      : 'Submit for Admin Approval'}
                  </button>
                </form>

                <div className="lg:col-span-5 glass-card p-6 space-y-3">
                  <h3 className="text-base font-bold text-slate-100">Your Contribution History</h3>
                  {mySubmissions.length === 0 ? (
                    <p className="text-xs text-slate-400">You have not submitted any textbooks yet.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
                      {mySubmissions.map((s) => (
                        <div key={s._id} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-100">{s.title}</span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-800 text-orange-300">
                              {s.approvalStatus}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {s.subject} • {s.edition} • {s.sourceType.toUpperCase()}
                          </div>
                          {s.rejectionReason && (
                            <div className="text-[11px] text-rose-300">Reason: {s.rejectionReason}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: ADMIN MANAGEMENT */}
            {tab === 'admin' && isAdmin && (
              <div className="space-y-6">
                <div className="glass-card p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-100">All Textbook Submissions &amp; Status</h2>
                    <button
                      type="button"
                      onClick={loadAll}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {adminBooks.map((b) => (
                      <div
                        key={b._id}
                        className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="text-sm font-bold text-slate-100">
                            {b.title} <span className="text-xs text-slate-400">({b.edition})</span>
                          </div>
                          <div className="text-xs text-slate-400">
                            {b.subject} • {b.branch} • Status:{' '}
                            <strong className="text-orange-300 uppercase">{b.approvalStatus}</strong>
                            {b.chunkCount > 0 && ` • ${b.chunkCount} chunks (${b.pageCount} pages)`}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {(b.approvalStatus === 'pending_approval' || b.approvalStatus === 'submitted') && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleAdminAction(b._id, 'approve')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Index
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdminAction(b._id, 'reject')}
                                className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                            </>
                          )}
                          {b.approvalStatus === 'failed' && (
                            <button
                              type="button"
                              onClick={() => handleAdminAction(b._id, 'retry')}
                              className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Retry Job
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAdminAction(b._id, 'archive')}
                            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                            title="Archive"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminAction(b._id, 'delete')}
                            className="p-1.5 rounded-lg border border-rose-500/40 text-rose-300 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {jobs.length > 0 && (
                  <div className="glass-card p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-100">Recent Processing Jobs</h3>
                    <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                      {jobs.map((j) => (
                        <div key={j._id} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span className="text-slate-200">Job {j._id.slice(-6)} • {j.status.toUpperCase()}</span>
                            <span className="text-orange-300">{j.progress}%</span>
                          </div>
                          {j.errorMessage && <div className="text-rose-300">{j.errorMessage}</div>}
                          {j.logs?.slice(-2).map((l: any, i: number) => (
                            <div key={i} className="text-slate-400">• {l.message}</div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {readerBook && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="glass-card w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-700">
              {/* Reader Header */}
              <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase text-orange-400">
                    {readerBook.subject} • {readerBook.edition}
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-100">{readerBook.title}</h2>
                  <p className="text-xs text-slate-400">
                    {readerBook.authors?.join(', ') || 'Unknown Author'} • {readerBook.pageCount || 0} pages •{' '}
                    {readerBook.chapterCount || 0} chapters
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReaderTab('passages')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      readerTab === 'passages'
                        ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                        : 'border-slate-700 text-slate-300'
                    }`}
                  >
                    Chapters & Passages
                  </button>
                  {readerMeta.canViewPdf && (
                    <>
                      <button
                        type="button"
                        disabled={pdfLoading}
                        onClick={() => loadTextbookPdfBlob(readerBook._id, false)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                          readerTab === 'pdf'
                            ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                            : 'border-slate-700 text-slate-300 hover:border-purple-400'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {pdfLoading ? 'Loading PDF...' : 'View PDF'}
                      </button>
                      <button
                        type="button"
                        disabled={pdfLoading}
                        onClick={() => loadTextbookPdfBlob(readerBook._id, true)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 hover:border-orange-400 text-slate-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-orange-400" />
                        Open in New Tab
                      </button>
                    </>
                  )}
                  {readerMeta.sourceUrl && (
                    <a
                      href={readerMeta.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 hover:border-emerald-400 text-emerald-300 flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      Source Link
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={closeTextbookReader}
                    className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                    aria-label="Close reader"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {pdfError && (
                <div className="mx-4 mt-3 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-300 flex flex-wrap items-center justify-between gap-2">
                  <span>{pdfError}</span>
                  {readerMeta.sourceUrl && (
                    <a
                      href={readerMeta.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-bold text-amber-200"
                    >
                      Open original PDF URL →
                    </a>
                  )}
                </div>
              )}

              {/* Reader Body */}
              {readerTab === 'pdf' && pdfBlobUrl ? (
                <div className="flex-1 min-h-[65vh] bg-slate-950">
                  <iframe src={pdfBlobUrl} title={readerBook.title} className="w-full h-[70vh] border-0" />
                </div>
              ) : (
                <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                  {/* Left: Chapters TOC */}
                  <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-800 p-4 overflow-y-auto max-h-[65vh] space-y-2">
                    <div className="text-xs font-bold uppercase text-slate-400 mb-2">
                      Chapters ({readerChapters.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReaderChapterFilter('');
                        openTextbookReader(readerBook, { q: readerSearch });
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        !readerChapterFilter
                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                          : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      All Indexed Passages
                    </button>
                    {readerChapters.map((ch, idx) => (
                      <button
                        key={ch._id || idx}
                        type="button"
                        onClick={() => {
                          setReaderChapterFilter(ch.title);
                          openTextbookReader(readerBook, { chapterTitle: ch.title });
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs cursor-pointer ${
                          readerChapterFilter === ch.title
                            ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                            : 'text-slate-300 hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="font-semibold line-clamp-2">{ch.title}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Pages {ch.startPage || '?'}–{ch.endPage || '?'}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Right: Search + Indexed Passages */}
                  <div className="lg:col-span-8 p-4 overflow-y-auto max-h-[65vh] space-y-3">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          value={readerSearch}
                          onChange={(e) => setReaderSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') openTextbookReader(readerBook, { q: readerSearch });
                          }}
                          placeholder="Search inside this textbook..."
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-700 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => openTextbookReader(readerBook, { q: readerSearch })}
                        className="btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Find
                      </button>
                    </div>

                    {readerLoading ? (
                      <LoadingCard message="Loading textbook passages..." />
                    ) : readerPassages.length === 0 ? (
                      <EmptyState
                        title="No matching passages"
                        description="Try another search keyword or select a different chapter."
                      />
                    ) : (
                      <div className="space-y-3">
                        {readerPassages.map((p, idx) => (
                          <div key={p._id || idx} className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                              <span className="text-orange-300">{p.chapterTitle || 'Textbook Section'}</span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                                Page {p.pageNumber || '?'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">{p.text}</p>
                            {Array.isArray(p.formulas) && p.formulas.length > 0 && (
                              <div className="text-[11px] text-purple-300 font-mono bg-purple-500/10 border border-purple-500/30 rounded-lg p-2">
                                Formulas: {p.formulas.slice(0, 3).join('  |  ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
