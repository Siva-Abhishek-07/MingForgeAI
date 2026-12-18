'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ChevronRight, BookOpen, BookMarked } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { apiFetch } from '@/lib/api';

export default function SelectedTopicsPage() {
  const params = useParams<{ syllabusId: string }>();
  const syllabusId = params.syllabusId;

  const [syllabusMeta, setSyllabusMeta] = useState<any>(null);
  const [selectedTopics, setSelectedTopics] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      try {
        setError('');
        setLoading(true);
        const res = await apiFetch<{ syllabus: any; selectedTopics: any[] }>(
          `/syllabus/${syllabusId}/selected`
        );
        setSyllabusMeta(res.syllabus);
        setSelectedTopics(res.selectedTopics || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load selected topics');
      } finally {
        setLoading(false);
      }
    }
    if (syllabusId) load();
  }, [syllabusId]);

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Link href="/syllabus" className="hover:text-orange-400">
              Syllabus Upload
            </Link>
            <span>/</span>
            <Link href={`/syllabus/${syllabusId}/select-topics`} className="hover:text-orange-400">
              Select Topics
            </Link>
            <span>/</span>
            <span className="text-slate-100 font-semibold">Selected Topics</span>
          </div>

          <Link
            href={`/syllabus/${syllabusId}/select-topics`}
            className="text-xs text-orange-400 hover:underline flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Edit Topic Selection
          </Link>
        </div>

        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-orange-400" />
            {syllabusMeta?.subjectName || 'Selected Topics'}
          </h1>
          {syllabusMeta?.selectedTextbookTitle && (
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <BookMarked className="w-3.5 h-3.5 text-amber-400" />
              Textbook: <span className="text-slate-200 font-medium">{syllabusMeta.selectedTextbookTitle}</span>
            </p>
          )}
        </div>

        {error && <ErrorBanner message={error} />}
        {loading && <LoadingCard message="Loading your selected syllabus topics..." />}

        {!loading && selectedTopics.length === 0 && (
          <EmptyState
            title="No topics selected yet"
            description="Go back to Unit & Topic Selection and check at least one topic to study."
          />
        )}

        {!loading && selectedTopics.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selectedTopics.map((topic: any) => (
              <Link
                key={topic.id}
                href={`/syllabus/${syllabusId}/topics/${topic.id}`}
                className="glass-card glass-card-hover p-5 flex items-center justify-between gap-4 group"
              >
                <div className="space-y-1">
                  {topic.unitLabel && (
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-orange-500/15 text-orange-300">
                      {topic.unitLabel}
                    </span>
                  )}
                  <h2 className="text-base font-bold text-slate-100 group-hover:text-orange-300 transition">
                    {topic.title}
                  </h2>
                  <p className="text-xs text-slate-400">Click to open sub-topics &amp; MindForge AI Hub</p>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-orange-400 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
