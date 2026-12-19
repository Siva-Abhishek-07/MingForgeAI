'use client';

import React, { useEffect, useState } from 'react';
import { Clapperboard, Sparkles, Save, Trash2, Upload, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { VideoOverviewPlayer, VideoOverviewData } from '@/components/VideoOverviewPlayer';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';

export default function VideoOverviewsPage() {
  const { user } = useAuth();
  const [subjectsList, setSubjectsList] = useState<any[]>([]);

  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [chapter, setChapter] = useState('');
  const [userPrompt, setUserPrompt] = useState('');
  const [useDefaultDuration, setUseDefaultDuration] = useState(true);
  const [durationMinutes, setDurationMinutes] = useState<number>(2);
  const [language, setLanguage] = useState<'English' | 'Telugu' | 'Hindi'>('English');
  const [assets, setAssets] = useState<File[]>([]);

  const [generating, setGenerating] = useState(false);
  const [jobStatus, setJobStatus] = useState<{ status: string; stageLabel?: string; progressPct: number } | null>(null);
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
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const qSub = params.get('subject') || '';
      const qTopic = params.get('topic') || '';
      if (qSub) setSubject(qSub);
      if (qTopic) {
        setTopic(qTopic);
        setUserPrompt(`Explain ${qTopic}${qSub ? ` (${qSub})` : ''} clearly with step-by-step visuals and examples.`);
      }
    }
    if (user?.role === 'student') {
      apiFetch<any>('/dashboard/student')
        .then((res) => {
          const subs = res.subjects || [];
          setSubjectsList(subs);
          if (subs[0]?.name && !subject) setSubject(subs[0].name);
        })
        .catch(() => {});
    }
    loadSavedVideos();
  }, [user?.role]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!userPrompt.trim() && !topic.trim()) {
      setError('Please enter a prompt or topic describing the video you want.');
      return;
    }
    try {
      setError('');
      setInfo('');
      setGenerating(true);
      setJobStatus({ status: 'queued', stageLabel: 'Queued', progressPct: 5 });

      const form = new FormData();
      form.append('subject', subject.trim() || 'General');
      form.append('topic', topic.trim() || userPrompt.trim().slice(0, 80));
      form.append('chapter', chapter.trim());
      form.append('userPrompt', userPrompt.trim() || `Explain ${topic.trim()} using the approved textbook`);
      form.append('useDefaultDuration', String(useDefaultDuration));
      form.append('durationMinutes', String(durationMinutes));
      form.append('language', language);
      assets.forEach((f) => form.append('assets', f));

      const { job } = await apiFetch<{ job: any }>('/videos/jobs', {
        method: 'POST',
        body: form,
      });

      // Poll job status until completed or failed
      let activeJob = job;
      for (let attempt = 0; attempt < 45; attempt++) {
        setJobStatus({
          status: activeJob.status,
          stageLabel: activeJob.stageLabel || activeJob.status.replace(/_/g, ' '),
          progressPct: activeJob.progressPct || 10,
        });
        if (activeJob.status === 'completed' && activeJob.timeline) {
          setCurrentVideo(activeJob.timeline);
          setInfo('1080p HD Video lesson planned and ready! Press Play or Download WebM.');
          break;
        }
        if (activeJob.status === 'failed') {
          throw new Error(activeJob.errorMessage || 'Video generation failed.');
        }
        await new Promise((r) => setTimeout(r, 1200));
        const polled = await apiFetch<{ job: any }>(`/videos/jobs/${activeJob._id}`);
        activeJob = polled.job;
      }
    } catch (err: any) {
      setError(err.message || 'Failed to generate HD video');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSave() {
    if (!currentVideo) return;
    try {
      setSaving(true);
      setError('');
      await apiFetch('/videos', {
        method: 'POST',
        body: JSON.stringify({
          ...currentVideo,
          level: 'Comprehensive',
          source: 'gemini',
        }),
      });
      setInfo('Saved to My Videos!');
      await loadSavedVideos();
    } catch (err: any) {
      setError(err.message || 'Failed to save video');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/videos/${id}`, { method: 'DELETE' });
      setSavedVideos((prev) => prev.filter((v) => v._id !== id));
    } catch (err: any) {
      setError(err.message || 'Failed to delete video');
    }
  }

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-100 flex items-center gap-2">
              <Clapperboard className="w-6 h-6 text-orange-400" />
              HD Educational Video Generator (1080p)
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Describe how you want your video taught—MindForge orchestrates textbook diagrams, step-by-step flowcharts, and a classroom teacher at the board.
            </p>
          </div>
          {currentVideo && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save to My Videos'}
            </button>
          )}
        </div>

        <form onSubmit={handleGenerate} className="glass-card p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Video Prompt (Describe how you want the video taught) *
            </label>
            <textarea
              rows={2}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder="e.g., Explain B+ Trees step-by-step with a flowchart drawn block by block and highlight the textbook diagram..."
              className="w-full px-3 py-2 rounded-xl border border-slate-700 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Subject</label>
              <input
                list="video-subjects"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., DBMS"
                className="w-full px-3 py-2 rounded-xl border border-slate-700"
              />
              <datalist id="video-subjects">
                {subjectsList.map((s) => (
                  <option key={s._id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Topic / Chapter Tag</label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., B+ Trees (Chapter 12)"
                className="w-full px-3 py-2 rounded-xl border border-slate-700"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-700"
              >
                <option value="English">English</option>
                <option value="Telugu">Telugu</option>
                <option value="Hindi">Hindi</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Optional Textbook PDF / Diagram Images
              </label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-700 cursor-pointer hover:border-orange-400">
                <Upload className="w-3.5 h-3.5 text-orange-400" />
                <span className="truncate">{assets.length > 0 ? `${assets.length} file(s) attached` : 'Attach PDF / PNG / JPG'}</span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => setAssets(Array.from(e.target.files || []))}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Compact Duration Checkbox + Conditional Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useDefaultDuration}
                  onChange={(e) => setUseDefaultDuration(e.target.checked)}
                  className="accent-orange-500 w-4 h-4"
                />
                Use default duration (auto-paced)
              </label>

              {!useDefaultDuration && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {[2, 5, 10].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDurationMinutes(m)}
                      className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                        durationMinutes === m
                          ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                          : 'border-slate-700 text-slate-300'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Math.max(1, Math.min(30, Number(e.target.value) || 2)))}
                    className="w-16 px-2 py-1 rounded-lg border border-slate-700 text-xs"
                    aria-label="Custom minutes"
                  />
                  <span className="text-slate-400">min</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={generating}
              className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {generating ? `${(jobStatus as any)?.stageLabel || jobStatus?.status || 'Queued'} (${jobStatus?.progressPct || 0}%)...` : 'Generate HD Video'}
            </button>
          </div>
        </form>

        {jobStatus && generating && (
          <div className="glass-card p-4 space-y-2 text-xs">
            <div className="flex justify-between font-bold text-orange-300 uppercase">
              <span>{(jobStatus as any).stageLabel || jobStatus.status.replace(/_/g, ' ')}</span>
              <span>{jobStatus.progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-orange-500 to-purple-500 transition-all"
                style={{ width: `${jobStatus.progressPct}%` }}
              />
            </div>
          </div>
        )}

        {error && <ErrorBanner message={error} />}
        {info && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {info}
          </div>
        )}

        {currentVideo ? (
          <VideoOverviewPlayer video={currentVideo} />
        ) : (
          !generating && (
            <EmptyState
              title="Ready to Generate 1080p HD Video"
              description="Enter a prompt above (optionally attach textbook PDFs/diagrams or uncheck default duration) and click Generate HD Video."
            />
          )
        )}

        {/* Saved Videos */}
        <div className="glass-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-100">Saved Video Lessons ({savedVideos.length})</h2>
          {loadingSaved ? (
            <LoadingCard message="Loading saved videos..." />
          ) : savedVideos.length === 0 ? (
            <p className="text-xs text-slate-400">No saved videos yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {savedVideos.map((v) => (
                <div
                  key={v._id}
                  className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setCurrentVideo(v)}
                    className="text-left flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-bold text-slate-100">{v.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {v.subject} • {v.topic} • {v.durationMinutes} min
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(v._id)}
                    className="p-1.5 rounded-lg text-rose-300 hover:bg-rose-500/10 cursor-pointer"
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
