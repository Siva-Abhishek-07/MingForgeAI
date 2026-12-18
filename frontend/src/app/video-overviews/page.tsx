'use client';

import React, { useEffect, useState } from 'react';
import { Clapperboard, Sparkles, Save, Trash2, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { VideoOverviewPlayer, VideoOverviewData, VideoStylePreset } from '@/components/VideoOverviewPlayer';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';

export default function VideoOverviewsPage() {
  const { user } = useAuth();
  const [subjectsList, setSubjectsList] = useState<any[]>([]);
  const [conceptsList, setConceptsList] = useState<any[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [durationMinutes, setDurationMinutes] = useState<number>(2);
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');
  const [stylePreset, setStylePreset] = useState<VideoStylePreset>('chalkboard');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [currentVideo, setCurrentVideo] = useState<VideoOverviewData | null>(null);
  const [savedVideos, setSavedVideos] = useState<any[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);

  async function loadSavedVideos() {
    try {
      setLoadingSaved(true);
      const res = await apiFetch<{ videos: any[] }>('/videos');
      setSavedVideos(res.videos || []);
    } catch {
    } finally {
      setLoadingSaved(false);
    }
  }

  useEffect(() => {
    if (user?.role === 'student') {
      loadSavedVideos();
      apiFetch<{ subjects: any[]; concepts: any[] }>('/materials/meta/subjects')
        .then((res) => {
          const subs = res.subjects || [];
          const cons = res.concepts || [];
          setSubjectsList(subs);
          setConceptsList(cons);

          const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
          const qSubject = params?.get('subject')?.trim() || '';
          const qTopic = params?.get('topic')?.trim() || '';

          if (qSubject) {
            const matchedSub = subs.find((s) => s.name.toLowerCase() === qSubject.toLowerCase());
            if (matchedSub) {
              setSelectedSubjectId(matchedSub._id);
              setSubject(matchedSub.name);
            } else {
              setSelectedSubjectId('__custom__');
              setSubject(qSubject);
            }
          } else if (subs.length > 0) {
            setSelectedSubjectId(subs[0]._id);
            setSubject(subs[0].name);
            const firstTopic = cons.find((c) => c.subjectId === subs[0]._id);
            if (firstTopic) setTopic(firstTopic.name);
          }
          if (qTopic) {
            setTopic(qTopic);
          }
        })
        .catch(() => {});
    }
  }, [user?.role]);

  const filteredTopics = conceptsList.filter((c) => c.subjectId === selectedSubjectId);

  async function handleGenerate(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!subject.trim() || !topic.trim()) {
      setError('Please enter both a subject and a topic.');
      return;
    }
    try {
      setError('');
      setInfo('');
      setGenerating(true);
      const res = await apiFetch<VideoOverviewData>('/videos/generate', {
        method: 'POST',
        body: JSON.stringify({
          subject: subject.trim(),
          topic: topic.trim(),
          level,
          durationMinutes,
          language,
        }),
      });
      setCurrentVideo(res);
    } catch (err: any) {
      setError(err.message || 'Failed to generate video overview');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSave() {
    if (!currentVideo) return;
    try {
      setSaving(true);
      await apiFetch('/videos', {
        method: 'POST',
        body: JSON.stringify(currentVideo),
      });
      setInfo('Video overview saved to My Videos.');
      await loadSavedVideos();
    } catch (err: any) {
      setError(err.message || 'Failed to save video overview');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/videos/${id}`, { method: 'DELETE' });
      setSavedVideos((prev) => prev.filter((v) => v._id !== id));
    } catch (err: any) {
      setError(err.message || 'Failed to delete video overview');
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <Clapperboard className="w-6 h-6 text-purple-400" />
            AI Video Overviews
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Generate interactive animated HTML learning overviews with synchronized captions and browser speech narration.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}
        {info && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium">
            {info}
          </div>
        )}

        <form onSubmit={handleGenerate} className="glass-card p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Subject</label>
              {subjectsList.length > 0 ? (
                <select
                  value={selectedSubjectId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedSubjectId(id);
                    if (id === '__custom__') {
                      setSubject('');
                      setTopic('');
                    } else {
                      const found = subjectsList.find((s) => s._id === id);
                      setSubject(found?.name || '');
                      const firstTopic = conceptsList.find((c) => c.subjectId === id);
                      setTopic(firstTopic?.name || '');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                >
                  {subjectsList.map((s) => (
                    <option key={s._id} value={s._id}>{s.name}</option>
                  ))}
                  <option value="__custom__">Custom Subject...</option>
                </select>
              ) : (
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., DBMS"
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                />
              )}
              {selectedSubjectId === '__custom__' && (
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter custom subject"
                  className="mt-1.5 w-full px-3 py-1.5 rounded-xl border text-xs"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Topic / Chapter</label>
              {filteredTopics.length > 0 && selectedSubjectId !== '__custom__' ? (
                <select
                  value={filteredTopics.some((t) => t.name === topic) ? topic : '__custom__'}
                  onChange={(e) => setTopic(e.target.value === '__custom__' ? '' : e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                >
                  {filteredTopics.map((t) => (
                    <option key={t._id} value={t.name}>{t.name}</option>
                  ))}
                  <option value="__custom__">Custom Topic...</option>
                </select>
              ) : (
                <input
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g., Two Phase Locking"
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                />
              )}
              {filteredTopics.length > 0 && !filteredTopics.some((t) => t.name === topic) && (
                <input
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Enter custom topic"
                  className="mt-1.5 w-full px-3 py-1.5 rounded-xl border text-xs"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Level</label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Duration</label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                <option value={1}>1 minute</option>
                <option value={2}>2 minutes</option>
                <option value={3}>3 minutes</option>
                <option value={5}>5 minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                <option value="English">English</option>
                <option value="Telugu">Telugu</option>
                <option value="Hindi">Hindi</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Visual Style</label>
              <select
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value as VideoStylePreset)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                <option value="chalkboard">Teacher at Blackboard</option>
                <option value="editorial">Mentor &amp; Student</option>
                <option value="tech-grid">Tech Grid Tutor</option>
                <option value="vibrant">Vibrant Motion Tutor</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={generating} className="btn-primary px-5 py-2.5 rounded-xl text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating Animated Overview...' : 'Generate Video'}
            </button>
            {currentVideo && (
              <>
                <button
                  type="button"
                  onClick={() => handleGenerate()}
                  disabled={generating}
                  className="px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save to My Videos'}
                </button>
              </>
            )}
          </div>
        </form>

        {generating && <LoadingCard message="Generating scene-by-scene script and visual animations..." />}

        {!generating && currentVideo && (
          <div className="space-y-4">
            <VideoOverviewPlayer video={currentVideo} stylePreset={stylePreset} />

            {currentVideo.keyTakeaways && currentVideo.keyTakeaways.length > 0 && (
              <div className="glass-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Key Revision Takeaways</h3>
                <ul className="list-disc list-inside text-xs text-[var(--text-secondary)] space-y-1">
                  {currentVideo.keyTakeaways.map((kt, i) => (
                    <li key={i}>{kt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Saved Videos */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-[var(--text-primary)]">My Saved Video Overviews</h2>
          {loadingSaved ? (
            <LoadingCard message="Loading saved video overviews..." />
          ) : savedVideos.length === 0 ? (
            <EmptyState
              title="No saved videos yet"
              description="Generate an animated overview above and click Save to My Videos."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedVideos.map((v) => (
                <div key={v._id} className="glass-card p-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setCurrentVideo(v)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-sm font-bold text-[var(--text-primary)] truncate">{v.title}</div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      {v.subject} • {v.level} • {v.durationMinutes}m
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(v._id)}
                    aria-label="Delete video"
                    className="p-2 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
