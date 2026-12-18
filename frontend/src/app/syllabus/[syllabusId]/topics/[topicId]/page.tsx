'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  BookMarked,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { apiFetch } from '@/lib/api';

export default function TopicSubtopicsPage() {
  const params = useParams<{ syllabusId: string; topicId: string }>();
  const { syllabusId, topicId } = params;

  const [syllabusMeta, setSyllabusMeta] = useState<any>(null);
  const [topic, setTopic] = useState<any>(null);
  const [textbookTitle, setTextbookTitle] = useState('');
  const [subtopics, setSubtopics] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, totalItems: 0, totalPages: 1 });
  const [perPage, setPerPage] = useState(15);
  const [customPerPage, setCustomPerPage] = useState('15');
  const [isCustomLimit, setIsCustomLimit] = useState(false);

  const [customTitle, setCustomTitle] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadSubtopics(targetPage = 1, targetLimit = perPage) {
    try {
      setError('');
      setLoading(true);
      const res = await apiFetch<{
        syllabusMeta: any;
        topic: any;
        textbookTitle: string;
        subtopics: any[];
        pagination: any;
      }>(`/syllabus/${syllabusId}/topics/${topicId}/subtopics?page=${targetPage}&limit=${targetLimit}`);

      setSyllabusMeta(res.syllabusMeta);
      setTopic(res.topic);
      setTextbookTitle(res.textbookTitle);
      setSubtopics(res.subtopics || []);
      setPagination(res.pagination || { page: 1, limit: targetLimit, totalItems: 0, totalPages: 1 });
    } catch (err: any) {
      setError(err.message || 'Failed to load sub-topics');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (syllabusId && topicId) {
      loadSubtopics(1, perPage);
    }
  }, [syllabusId, topicId]);

  function handlePresetLimit(n: number) {
    setIsCustomLimit(false);
    setPerPage(n);
    loadSubtopics(1, n);
  }

  function handleCustomLimitChange(raw: string) {
    setCustomPerPage(raw);
    const n = Number.parseInt(raw, 10);
    if (Number.isInteger(n) && n >= 1 && n <= 50) {
      setPerPage(n);
      loadSubtopics(1, n);
    }
  }

  async function handleAddCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim()) return;
    try {
      setError('');
      setAddingCustom(true);
      await apiFetch(`/syllabus/${syllabusId}/topics/${topicId}/subtopics/custom`, {
        method: 'POST',
        body: JSON.stringify({ title: customTitle.trim(), textbookTitle }),
      });
      setCustomTitle('');
      await loadSubtopics(pagination.page, perPage);
    } catch (err: any) {
      setError(err.message || 'Failed to add custom sub-topic');
    } finally {
      setAddingCustom(false);
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Link href="/syllabus" className="hover:text-orange-400">
              Syllabus
            </Link>
            <span>/</span>
            <Link href={`/syllabus/${syllabusId}/select-topics`} className="hover:text-orange-400">
              Select Topics
            </Link>
            <span>/</span>
            <Link href={`/syllabus/${syllabusId}/selected`} className="hover:text-orange-400">
              Selected Topics
            </Link>
            <span>/</span>
            <span className="text-slate-100 font-semibold">{topic?.title || 'Topic'}</span>
          </div>

          <Link
            href={`/syllabus/${syllabusId}/selected`}
            className="text-xs text-orange-400 hover:underline flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Selected Topics
          </Link>
        </div>

        <div>
          <div className="text-xs font-bold uppercase tracking-wide text-orange-400">
            {syllabusMeta?.subjectName} {topic?.unitLabel ? `• ${topic.unitLabel}` : ''}
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">{topic?.title || 'Sub-Topics'}</h1>
          {textbookTitle && (
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <BookMarked className="w-3.5 h-3.5 text-amber-400" />
              Curriculum aligned with <span className="text-slate-200 font-medium">{textbookTitle}</span>
            </p>
          )}
        </div>

        {error && <ErrorBanner message={error} />}

        {/* Sub-topics per page control */}
        <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-200">
              Sub-topics per page: ({pagination.limit})
            </span>
            {[5, 10].map((n) => (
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

          <span className="text-xs text-slate-400">
            Total sub-topics: <strong className="text-slate-100">{pagination.totalItems}</strong>
          </span>
        </div>

        {loading ? (
          <LoadingCard message="Loading / auto-expanding syllabus-aligned sub-topics..." />
        ) : (
          <div className="space-y-3">
            {subtopics.map((sub: any) => (
              <Link
                key={sub.id}
                href={`/syllabus/${syllabusId}/topics/${topicId}/subtopics/${encodeURIComponent(
                  sub.id
                )}?title=${encodeURIComponent(sub.title)}`}
                className="glass-card glass-card-hover p-4 flex items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-3">
                  <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-slate-100 group-hover:text-orange-300 transition">
                      {sub.title}
                    </div>
                    <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 font-semibold">
                      {sub.source === 'custom' ? 'Custom' : 'Auto-expanded'}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-orange-400 shrink-0" />
              </Link>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && pagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 text-xs">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => loadSubtopics(pagination.page - 1, perPage)}
              className="px-3 py-2 rounded-xl border border-slate-800 text-slate-300 disabled:opacity-40 flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            <span className="px-3 text-slate-400">
              Page <strong className="text-slate-100">{pagination.page}</strong> of{' '}
              <strong className="text-slate-100">{pagination.totalPages}</strong>
            </span>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => loadSubtopics(pagination.page + 1, perPage)}
              className="px-3 py-2 rounded-xl border border-slate-800 text-slate-300 disabled:opacity-40 flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Add Custom Sub-topic */}
        <form onSubmit={handleAddCustom} className="glass-card p-4 flex flex-col sm:flex-row gap-3">
          <input
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Add a custom sub-topic under this topic..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-orange-500"
          />
          <button
            type="submit"
            disabled={addingCustom || !customTitle.trim()}
            className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {addingCustom ? 'Adding...' : 'Add Custom Sub-topic'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
