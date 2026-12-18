'use client';

import React from 'react';
import { X, BookOpen, Star, CheckCircle2, ExternalLink, Sparkles } from 'lucide-react';
import { LoadingCard } from '@/components/StatusStates';

export function TextbookPreviewModal({
  book,
  preview,
  loading,
  isSelected,
  onSelectBook,
  onClose,
}: {
  book: any;
  preview: any;
  loading: boolean;
  isSelected?: boolean;
  onSelectBook?: (title: string) => void;
  onClose: () => void;
}) {
  if (!book) return null;

  const googleBooksUrl = `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(
    `${book.title} ${book.author || ''}`.trim()
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${book.title}`}
    >
      <div
        className="glass-card w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase font-semibold">
                {book.category || 'textbook'}
              </span>
              {book.isRecommended && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1">
                  <Star className="w-3 h-3 fill-amber-300" />
                  Best Pick
                </span>
              )}
            </div>
            <h2 className="text-lg font-extrabold text-slate-100">{book.title}</h2>
            {(book.author || book.edition || book.publisher) && (
              <p className="text-xs text-slate-400">
                {[book.author, book.edition, book.publisher].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close textbook preview"
            className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {book.isRecommended && book.recommendationReason && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <strong>Why MindForge recommends this book:</strong> {book.recommendationReason}
          </div>
        )}

        {loading ? (
          <LoadingCard message={`Loading textbook preview for "${book.title}"...`} />
        ) : preview ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wide flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-orange-400" />
                Book Overview
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">{preview.summary}</p>
            </div>

            {preview.bestFor && (
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs text-purple-200">
                <strong>Best For:</strong> {preview.bestFor}
              </div>
            )}

            {preview.strengths?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-300 uppercase tracking-wide">Key Strengths</div>
                <ul className="space-y-1 text-xs text-slate-200">
                  {preview.strengths.map((s: string, i: number) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.chaptersCovered?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                  Syllabus Chapters &amp; Coverage Preview
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {preview.chaptersCovered.map((ch: string, i: number) => (
                    <span
                      key={i}
                      className="text-xs px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-200"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {preview.sampleStudyTip && (
              <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Study Tip:</strong> {preview.sampleStudyTip}
                </span>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
          <a
            href={googleBooksUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50 inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5 text-orange-400" />
            Search / Preview on Google Books
          </a>

          <div className="flex items-center gap-2">
            {onSelectBook && (
              <button
                type="button"
                onClick={() => {
                  onSelectBook(book.title);
                  onClose();
                }}
                className="btn-primary px-4 py-2 rounded-xl text-xs"
              >
                {isSelected ? 'Selected Textbook ✓' : 'Use This Textbook'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-800 text-xs text-slate-300 hover:text-slate-100"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
