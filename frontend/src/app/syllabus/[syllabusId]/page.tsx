'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  CheckSquare,
  Square,
  Star,
  FileUp,
  Edit3,
  Save,
  ExternalLink,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner } from '@/components/StatusStates';
import { TextbookPreviewModal } from '@/components/TextbookPreviewModal';
import { SyllabusPreviousPapersPanel } from '@/components/SyllabusPreviousPapersPanel';
import { apiFetch } from '@/lib/api';

export default function SyllabusWorkspacePage() {
  const params = useParams<{ syllabusId: string }>();
  const router = useRouter();
  const syllabusId = params.syllabusId;
  const textbookFileRef = useRef<HTMLInputElement>(null);

  const [syllabus, setSyllabus] = useState<any>(null);
  const [units, setUnits] = useState<any[]>([]);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(new Set());
  const [selectedTextbook, setSelectedTextbook] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingBook, setUploadingBook] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  // Review/Edit metadata mode
  const [editingReview, setEditingReview] = useState(false);
  const [editSubjectName, setEditSubjectName] = useState('');
  const [editSubjectCode, setEditSubjectCode] = useState('');
  const [editRegulation, setEditRegulation] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editCredits, setEditCredits] = useState('');

  // Textbook preview modal
  const [previewBook, setPreviewBook] = useState<any>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  async function loadSyllabus() {
    try {
      setError('');
      setLoading(true);
      const res = await apiFetch<{ syllabus: any }>(`/syllabus/${syllabusId}`);
      const syl = res.syllabus;
      setSyllabus(syl);

      const loadedUnits =
        Array.isArray(syl.units) && syl.units.length > 0
          ? syl.units
          : [
              {
                id: 'unit-default',
                unitNumber: 'UNIT-I',
                unitTitle: syl.subjectName || 'Course Topics',
                topics: (syl.topics || []).map((t: any) => ({
                  id: t.id,
                  title: t.title,
                  isSelected: Boolean(t.isSelected),
                  subtopics: [],
                })),
              },
            ];

      setUnits(loadedUnits);
      setExpandedUnits(new Set(loadedUnits.map((u: any) => u.id)));

      const rec =
        syl.selectedTextbookTitle ||
        syl.textbooks?.find((b: any) => b.isRecommended)?.title ||
        syl.textbooks?.[0]?.title ||
        'Standard Curriculum / General Syllabus Mode';
      setSelectedTextbook(rec);

      setEditSubjectName(syl.metadata?.subjectName || syl.subjectName || '');
      setEditSubjectCode(syl.metadata?.subjectCode || '');
      setEditRegulation(syl.metadata?.regulation || '');
      setEditBranch(syl.metadata?.branch || '');
      setEditCredits(syl.metadata?.credits || '');
    } catch (err: any) {
      setError(err.message || 'Failed to load syllabus');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (syllabusId) loadSyllabus();
  }, [syllabusId]);

  const totalSelectedSubtopics = useMemo(() => {
    let count = 0;
    for (const u of units) {
      for (const t of u.topics || []) {
        if (t.subtopics?.length > 0) {
          count += t.subtopics.filter((s: any) => s.isSelected).length;
        } else if (t.isSelected) {
          count += 1;
        }
      }
    }
    return count;
  }, [units]);

  function toggleUnitExpand(unitId: string) {
    setExpandedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  }

  function toggleUnitCheckbox(unitId: string) {
    setUnits((prev) =>
      prev.map((u) => {
        if (u.id !== unitId) return u;
        const allChecked = (u.topics || []).every((t: any) =>
          t.subtopics?.length > 0 ? t.subtopics.every((s: any) => s.isSelected) : t.isSelected
        );
        const nextVal = !allChecked;
        return {
          ...u,
          topics: (u.topics || []).map((t: any) => ({
            ...t,
            isSelected: nextVal,
            subtopics: (t.subtopics || []).map((s: any) => ({ ...s, isSelected: nextVal })),
          })),
        };
      })
    );
  }

  function toggleTopicCheckbox(unitId: string, topicId: string) {
    setUnits((prev) =>
      prev.map((u) => {
        if (u.id !== unitId) return u;
        return {
          ...u,
          topics: (u.topics || []).map((t: any) => {
            if (t.id !== topicId) return t;
            const nextVal =
              t.subtopics?.length > 0
                ? !t.subtopics.every((s: any) => s.isSelected)
                : !t.isSelected;
            return {
              ...t,
              isSelected: nextVal,
              subtopics: (t.subtopics || []).map((s: any) => ({ ...s, isSelected: nextVal })),
            };
          }),
        };
      })
    );
  }

  function toggleSubtopicCheckbox(unitId: string, topicId: string, subId: string) {
    setUnits((prev) =>
      prev.map((u) => {
        if (u.id !== unitId) return u;
        return {
          ...u,
          topics: (u.topics || []).map((t: any) => {
            if (t.id !== topicId) return t;
            const nextSubs = (t.subtopics || []).map((s: any) =>
              s.id === subId ? { ...s, isSelected: !s.isSelected } : s
            );
            return {
              ...t,
              isSelected: nextSubs.some((s: any) => s.isSelected),
              subtopics: nextSubs,
            };
          }),
        };
      })
    );
  }

  function setAllSelections(val: boolean) {
    setUnits((prev) =>
      prev.map((u) => ({
        ...u,
        topics: (u.topics || []).map((t: any) => ({
          ...t,
          isSelected: val,
          subtopics: (t.subtopics || []).map((s: any) => ({ ...s, isSelected: val })),
        })),
      }))
    );
  }

  async function handleSaveReview() {
    try {
      setError('');
      setSaving(true);
      const res = await apiFetch<{ syllabus: any }>(`/syllabus/${syllabusId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          metadata: {
            subjectName: editSubjectName,
            subjectCode: editSubjectCode,
            regulation: editRegulation,
            branch: editBranch,
            credits: editCredits,
          },
        }),
      });
      setSyllabus(res.syllabus);
      setEditingReview(false);
      setStatusMsg('Extracted syllabus details updated and saved.');
    } catch (err: any) {
      setError(err.message || 'Failed to save review');
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadTextbookPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024 * 1024) {
      setError('Textbook PDF exceeds 200 MB limit.');
      return;
    }
    try {
      setError('');
      setStatusMsg('');
      setUploadingBook(true);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('bookTitle', selectedTextbook);
      const res = await apiFetch<{ indexedTextbook: any }>(`/syllabus/${syllabusId}/textbooks/upload`, {
        method: 'POST',
        body: formData,
      });
      setStatusMsg(
        `Indexed "${res.indexedTextbook.bookTitle}" (${res.indexedTextbook.totalPages} pages, ${res.indexedTextbook.chaptersCount} chapters, ${res.indexedTextbook.mappedSubtopicsCount} subtopic mappings).`
      );
      await loadSyllabus();
    } catch (err: any) {
      setError(err.message || 'Failed to index textbook PDF');
    } finally {
      setUploadingBook(false);
      if (textbookFileRef.current) textbookFileRef.current.value = '';
    }
  }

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
    } catch {
      // non-fatal
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleGenerateLearningMaterial() {
    if (totalSelectedSubtopics === 0) return;
    try {
      setError('');
      setSaving(true);
      await apiFetch(`/syllabus/${syllabusId}/selections`, {
        method: 'PATCH',
        body: JSON.stringify({
          units,
          selectedTextbookTitle: selectedTextbook,
        }),
      });
      router.push(`/syllabus/${syllabusId}/learn`);
    } catch (err: any) {
      setError(err.message || 'Failed to save selections');
    } finally {
      setSaving(false);
    }
  }

  const uploadedBookTitles = new Set(
    (syllabus?.uploadedTextbooks || []).map((b: any) => String(b.bookTitle).toLowerCase())
  );
  const prescribedBooks = (syllabus?.textbooks || []).filter((b: any) => b.category !== 'reference');
  const referenceBooks = (syllabus?.textbooks || []).filter((b: any) => b.category === 'reference');

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/syllabus" className="text-xs text-slate-400 hover:text-orange-400 flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Syllabus Explorer
          </Link>
          <span className="text-xs font-semibold text-orange-300">
            {totalSelectedSubtopics} subtopic(s) selected
          </span>
        </div>

        {error && <ErrorBanner message={error} />}
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </div>
        )}

        {loading ? (
          <LoadingCard message="Loading extracted syllabus hierarchy, textbooks, and metadata..." />
        ) : syllabus ? (
          <>
            {/* Extracted Course Metadata & Review */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {syllabus.metadata?.subjectCode && (
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-orange-500/20 text-orange-300">
                        {syllabus.metadata.subjectCode}
                      </span>
                    )}
                    {syllabus.metadata?.regulation && (
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {syllabus.metadata.regulation}
                      </span>
                    )}
                    {syllabus.metadata?.branch && (
                      <span className="text-xs px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                        {syllabus.metadata.branch}
                      </span>
                    )}
                    {syllabus.metadata?.credits && (
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {syllabus.metadata.credits} Credits
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight mt-2">{syllabus.subjectName}</h1>
                </div>

                <button
                  type="button"
                  onClick={() => setEditingReview((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:border-orange-500/50 flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {editingReview ? 'Cancel Edit' : 'Review / Edit Info'}
                </button>
              </div>

              {editingReview && (
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-800/80">
                  <input
                    value={editSubjectName}
                    onChange={(e) => setEditSubjectName(e.target.value)}
                    placeholder="Subject Name"
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
                  />
                  <input
                    value={editSubjectCode}
                    onChange={(e) => setEditSubjectCode(e.target.value)}
                    placeholder="Subject Code"
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
                  />
                  <input
                    value={editRegulation}
                    onChange={(e) => setEditRegulation(e.target.value)}
                    placeholder="Regulation (e.g. R23)"
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveReview}
                    className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>
              )}

              {syllabus.eResources?.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/70 text-xs">
                  <span className="font-semibold text-slate-400">E-Resources:</span>
                  {syllabus.eResources.map((er: any, idx: number) => (
                    <a
                      key={idx}
                      href={er.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 hover:underline inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {er.title || `Resource ${idx + 1}`}
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Step 4: Choose Textbook + Upload Textbook PDF */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                  <BookMarked className="w-4 h-4 text-orange-400" />
                  Choose Your Learning Textbook
                </div>
                <div>
                  <input
                    ref={textbookFileRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={handleUploadTextbookPdf}
                  />
                  <button
                    type="button"
                    disabled={uploadingBook}
                    onClick={() => textbookFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl border border-orange-500/40 bg-orange-500/10 text-xs font-semibold text-orange-300 hover:bg-orange-500/20 flex items-center gap-1.5"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    {uploadingBook ? 'Indexing Textbook PDF...' : 'Upload Textbook PDF (Optional)'}
                  </button>
                </div>
              </div>

              {prescribedBooks.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Prescribed Textbooks
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {prescribedBooks.map((book: any, idx: number) => {
                      const isSel = selectedTextbook === book.title;
                      const isIndexed = uploadedBookTitles.has(book.title.toLowerCase());
                      return (
                        <button
                          key={`${book.title}-${idx}`}
                          type="button"
                          onClick={() => handleOpenBookPreview(book)}
                          className={`text-left p-3.5 rounded-xl border transition space-y-1 ${
                            isSel
                              ? 'bg-orange-500/10 border-orange-500/60'
                              : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-slate-100">{book.title}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {book.isRecommended && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold flex items-center gap-1">
                                  <Star className="w-3 h-3 fill-amber-300" />
                                  Best
                                </span>
                              )}
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                                  isIndexed
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {isIndexed ? 'PDF Indexed' : 'Metadata Only'}
                              </span>
                            </div>
                          </div>
                          {(book.author || book.edition || book.publisher) && (
                            <p className="text-[11px] text-slate-400">
                              {[book.author, book.edition, book.publisher].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {referenceBooks.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Reference Books
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {referenceBooks.map((book: any, idx: number) => (
                      <button
                        key={`${book.title}-${idx}`}
                        type="button"
                        onClick={() => handleOpenBookPreview(book)}
                        className={`text-left p-3 rounded-xl border transition space-y-1 ${
                          selectedTextbook === book.title
                            ? 'bg-purple-500/10 border-purple-500/60'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-100">{book.title}</div>
                        {(book.author || book.edition) && (
                          <div className="text-[11px] text-slate-400">
                            {[book.author, book.edition].filter(Boolean).join(' • ')}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Step 3: Hierarchical Unit -> Topic -> Subtopic Selection */}
            <div className="glass-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-100">
                    Select Units, Topics &amp; Subtopics
                  </h2>
                  <p className="text-xs text-slate-400">
                    Check individual subtopics or select an entire topic/unit.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setAllSelections(true)}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-200 hover:border-orange-500/50"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllSelections(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-rose-300"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    disabled={totalSelectedSubtopics === 0 || saving}
                    onClick={handleGenerateLearningMaterial}
                    className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {saving
                      ? 'Saving...'
                      : `Generate Learning Material (${totalSelectedSubtopics})`}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {units.map((unit: any) => {
                  const isOpen = expandedUnits.has(unit.id);
                  const unitAllChecked =
                    (unit.topics || []).length > 0 &&
                    (unit.topics || []).every((t: any) =>
                      t.subtopics?.length > 0
                        ? t.subtopics.every((s: any) => s.isSelected)
                        : t.isSelected
                    );

                  return (
                    <div key={unit.id} className="rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
                      <div className="p-3.5 bg-slate-900/80 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleUnitCheckbox(unit.id)}
                            aria-label={`Select ${unit.unitNumber}`}
                            className="text-orange-400"
                          >
                            {unitAllChecked ? (
                              <CheckSquare className="w-5 h-5" />
                            ) : (
                              <Square className="w-5 h-5 text-slate-500" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleUnitExpand(unit.id)}
                            className="text-left flex items-center gap-2"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-400" />
                            )}
                            <span className="text-xs font-extrabold uppercase tracking-wide text-orange-400">
                              {unit.unitNumber}
                            </span>
                            <span className="text-sm font-bold text-slate-100">{unit.unitTitle}</span>
                            {unit.teachingHours && (
                              <span className="text-[11px] text-slate-400">({unit.teachingHours})</span>
                            )}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="p-4 space-y-4">
                          {(unit.topics || []).map((topic: any) => {
                            const topicChecked =
                              topic.subtopics?.length > 0
                                ? topic.subtopics.every((s: any) => s.isSelected)
                                : topic.isSelected;
                            return (
                              <div key={topic.id} className="space-y-2 pl-2 border-l-2 border-slate-800">
                                <button
                                  type="button"
                                  onClick={() => toggleTopicCheckbox(unit.id, topic.id)}
                                  className="flex items-center gap-2.5 text-left"
                                >
                                  {topicChecked ? (
                                    <CheckSquare className="w-4 h-4 text-orange-400 shrink-0" />
                                  ) : (
                                    <Square className="w-4 h-4 text-slate-500 shrink-0" />
                                  )}
                                  <span className="text-sm font-bold text-slate-100">{topic.title}</span>
                                </button>

                                {topic.subtopics?.length > 0 && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pl-6 pt-1">
                                    {topic.subtopics.map((sub: any) => (
                                      <button
                                        key={sub.id}
                                        type="button"
                                        onClick={() => toggleSubtopicCheckbox(unit.id, topic.id, sub.id)}
                                        className={`text-left px-3 py-2 rounded-lg border text-xs flex items-center gap-2 transition ${
                                          sub.isSelected
                                            ? 'bg-orange-500/10 border-orange-500/50 text-slate-100'
                                            : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700'
                                        }`}
                                      >
                                        {sub.isSelected ? (
                                          <CheckSquare className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                        ) : (
                                          <Square className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                        )}
                                        <span>{sub.title}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <SyllabusPreviousPapersPanel
              syllabusId={syllabusId}
              subjectName={syllabus.subjectName}
              textbookTitle={selectedTextbook}
            />
          </>
        ) : null}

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
