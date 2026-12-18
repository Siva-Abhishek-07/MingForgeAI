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
  const [subject, setSubject] = useState('Database Management Systems');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [durationMinutes, setDurationMinutes] = useState<number>(2);
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');
  const [stylePreset, setStylePreset] = useState<VideoStylePreset>('tech-grid');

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
    }
  }, [user?.role]);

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
              <input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., DBMS"
                className="w-full px-3 py-2 rounded-xl border text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Topic / Chapter</label>
              <input
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Two Phase Locking"
                className="w-full px-3 py-2 rounded-xl border text-sm"
              />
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
                <option value="tech-grid">Tech Grid</option>
                <option value="chalkboard">Chalkboard Lesson</option>
                <option value="editorial">Clean Editorial</option>
                <option value="vibrant">Vibrant Motion</option>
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
