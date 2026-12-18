'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  CheckSquare,
  Square,
  Star,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { TextbookPreviewModal } from '@/components/TextbookPreviewModal';
import { apiFetch } from '@/lib/api';

export default function SelectTopicsPage() {
  const params = useParams<{ syllabusId: string }>();
  const router = useRouter();
  const syllabusId = params.syllabusId;

  const [syllabus, setSyllabus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedTextbook, setSelectedTextbook] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(5);
  const [customPerPage, setCustomPerPage] = useState('5');
  const [isCustomLimit, setIsCustomLimit] = useState(false);

  const [previewBook, setPreviewBook] = useState<any>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  async function handleOpenBookPreview(book: any) {
    setSelectedTextbook(book.title);
    setPreviewBook(book);
    setPreviewData(null);
    try {
      setLoadingPreview(true);
      const res = await apiFetch<{ preview: any }>(`/syllabus/${syllabusId}/textbook-preview`, {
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

  useEffect(() => {
    async function load() {
      try {
        setError('');
        setLoading(true);
        const res = await apiFetch<{ syllabus: any }>(`/syllabus/${syllabusId}`);
        const syl = res.syllabus;
        setSyllabus(syl);

        const preselected = new Set<string>(
          (syl.topics || []).filter((t: any) => t.isSelected).map((t: any) => String(t.id))
        );
        setSelectedIds(preselected);

        const rec =
          syl.selectedTextbookTitle ||
          syl.textbooks?.find((b: any) => b.isRecommended)?.title ||
          syl.textbooks?.[0]?.title ||
          'Standard Curriculum / General Syllabus Mode';
        setSelectedTextbook(rec);
      } catch (err: any) {
        setError(err.message || 'Failed to load syllabus topics');
      } finally {
        setLoading(false);
      }
    }
    if (syllabusId) load();
  }, [syllabusId]);

  const allTopics: any[] = syllabus?.topics || [];
  const totalPages = Math.max(1, Math.ceil(allTopics.length / perPage));
  const safePage = Math.min(page, totalPages);

  const pageTopics = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return allTopics.slice(start, start + perPage);
  }, [allTopics, safePage, perPage]);

  // Group current page's topics by unitLabel
  const groupedUnits = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const t of pageTopics) {
      const unit = t.unitLabel || 'General Unit';
      if (!map.has(unit)) map.set(unit, []);
      map.get(unit)!.push(t);
    }
    return Array.from(map.entries());
  }, [pageTopics]);

  function toggleTopic(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllOnPage() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      pageTopics.forEach((t) => next.add(String(t.id)));
      return next;
    });
  }

  function clearAll() {
    setSelectedIds(new Set());
  }

  function handlePresetLimit(val: number) {
    setIsCustomLimit(false);
    setPerPage(val);
    setPage(1);
  }

  function handleCustomLimitChange(raw: string) {
    setCustomPerPage(raw);
    const n = Number.parseInt(raw, 10);
    if (Number.isInteger(n) && n >= 1 && n <= 50) {
      setPerPage(n);
      setPage(1);
    }
  }

  async function handleContinue() {
    if (selectedIds.size === 0) return;
    try {
      setError('');
      setSaving(true);
      await apiFetch(`/syllabus/${syllabusId}/selected-topics`, {
        method: 'PATCH',
        body: JSON.stringify({
          selectedTopicIds: Array.from(selectedIds),
          selectedTextbookTitle: selectedTextbook,
        }),
      });
      router.push(`/syllabus/${syllabusId}/selected`);
    } catch (err: any) {
      setError(err.message || 'Failed to save topic selection');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        {/* Breadcrumbs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Link href="/syllabus" className="hover:text-orange-400 flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              Syllabus Upload
            </Link>
            <span>/</span>
            <span className="text-slate-100 font-semibold">Select Units &amp; Topics</span>
          </div>
          <span className="text-xs font-semibold text-orange-300">
            {selectedIds.size} of {allTopics.length} topics selected
          </span>
        </div>

        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {syllabus?.subjectName || 'Syllabus'} — Unit &amp; Topic Selection
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Check the topics you want to study. Your selections persist as you move between pages.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}
        {loading && <LoadingCard message="Loading extracted units and topics..." />}

        {!loading && syllabus && (
          <>
            {/* Recommended / Selected Textbook Selector */}
            {syllabus.textbooks?.length > 0 && (
              <div className="glass-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <BookMarked className="w-4 h-4 text-orange-400" />
                  Selected Reference Textbook
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {syllabus.textbooks.map((book: any, idx: number) => (
                    <button
                      key={`${book.title}-${idx}`}
                      type="button"
                      onClick={() => handleOpenBookPreview(book)}
                      className={`text-left p-3 rounded-xl border transition space-y-1 ${
                        selectedTextbook === book.title
                          ? 'bg-orange-500/10 border-orange-500/60'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-100">{book.title}</span>
                        {book.isRecommended && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1 shrink-0">
                            <Star className="w-3 h-3 fill-amber-300" />
                            Best Pick
                          </span>
                        )}
                      </div>
                      {book.isRecommended && book.recommendationReason && (
                        <p className="text-[11px] text-amber-200/80">{book.recommendationReason}</p>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Topics per page control */}
            <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-200">Topics per page: ({perPage})</span>
                {[5, 10, 15].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handlePresetLimit(n)}
                    className={`px-2.5 py-1 rounded-lg border font-semibold ${
                      !isCustomLimit && perPage === n
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setIsCustomLimit(true)}
                  className={`px-2.5 py-1 rounded-lg border font-semibold ${
                    isCustomLimit
                      ? 'bg-orange-500 text-white border-orange-500'
                      : 'border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Custom
                </button>
                {isCustomLimit && (
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={customPerPage}
                    onChange={(e) => handleCustomLimitChange(e.target.value)}
                    className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
                  />
                )}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={selectAllOnPage}
                  className="px-3 py-1.5 rounded-lg border border-slate-800 text-slate-300 hover:border-orange-500/40"
                >
                  Select Page
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  className="px-3 py-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-300"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Unit-grouped Checkboxes */}
            <div className="space-y-4">
              {groupedUnits.map(([unitLabel, unitTopics]) => (
                <div key={unitLabel} className="glass-card p-5 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-orange-400 border-b border-slate-800/80 pb-2">
                    {unitLabel}
                  </div>
                  <div className="space-y-2">
                    {unitTopics.map((topic: any) => {
                      const checked = selectedIds.has(String(topic.id));
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => toggleTopic(String(topic.id))}
                          className={`w-full text-left p-3.5 rounded-xl border transition flex items-center gap-3 ${
                            checked
                              ? 'bg-orange-500/10 border-orange-500/50 text-slate-100'
                              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="w-5 h-5 text-orange-400 shrink-0" />
                          ) : (
                            <Square className="w-5 h-5 text-slate-500 shrink-0" />
                          )}
                          <span className="text-sm font-medium">{topic.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination & Continue */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-2 rounded-xl border border-slate-800 text-slate-300 disabled:opacity-40 flex items-center gap-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <span className="px-3 text-slate-400">
                  Page <strong className="text-slate-100">{safePage}</strong> of{' '}
                  <strong className="text-slate-100">{totalPages}</strong>
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-2 rounded-xl border border-slate-800 text-slate-300 disabled:opacity-40 flex items-center gap-1"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={selectedIds.size === 0 || saving}
                onClick={handleContinue}
                className="btn-primary px-6 py-2.5 rounded-xl text-xs flex items-center gap-2"
              >
                {saving ? 'Saving Selection...' : `Continue (${selectedIds.size} Selected)`}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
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
