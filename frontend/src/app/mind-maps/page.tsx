'use client';

import React, { useEffect, useState } from 'react';
import { Network, Sparkles, Save, Trash2, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LoadingCard, ErrorBanner, EmptyState } from '@/components/StatusStates';
import { MindMapCanvas, MindMapNode } from '@/components/MindMapCanvas';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';

function appendChildrenToNode(root: MindMapNode, targetId: string, newChildren: MindMapNode[]): MindMapNode {
  if (root.id === targetId) {
    return { ...root, children: [...(root.children || []), ...newChildren] };
  }
  return {
    ...root,
    children: (root.children || []).map((c) => appendChildrenToNode(c, targetId, newChildren)),
  };
}

export default function MindMapsPage() {
  const { user } = useAuth();
  const [subjectsList, setSubjectsList] = useState<any[]>([]);
  const [conceptsList, setConceptsList] = useState<any[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [instructions, setInstructions] = useState('');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [currentMap, setCurrentMap] = useState<{
    subject: string;
    topic: string;
    instructions: string;
    tree: MindMapNode;
    source: string;
  } | null>(null);

  const [savedMaps, setSavedMaps] = useState<any[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);

  async function loadSavedMaps() {
    try {
      setLoadingSaved(true);
      const res = await apiFetch<{ mindMaps: any[] }>('/mindmaps');
      setSavedMaps(res.mindMaps || []);
    } catch {
    } finally {
      setLoadingSaved(false);
    }
  }

  useEffect(() => {
    if (user?.role === 'student') {
      loadSavedMaps();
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
      const res = await apiFetch<any>('/mindmaps/generate', {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), topic: topic.trim(), instructions: instructions.trim() }),
      });
      setCurrentMap(res);
    } catch (err: any) {
      setError(err.message || 'Failed to generate mind map');
    } finally {
      setGenerating(false);
    }
  }

  async function handleExpandNode(node: MindMapNode) {
    if (!currentMap) return;
    try {
      setExpandingId(node.id);
      const res = await apiFetch<{ children: MindMapNode[] }>('/mindmaps/expand', {
        method: 'POST',
        body: JSON.stringify({
          subject: currentMap.subject,
          topic: currentMap.topic,
          nodeLabel: node.label,
        }),
      });
      setCurrentMap((prev) =>
        prev ? { ...prev, tree: appendChildrenToNode(prev.tree, node.id, res.children || []) } : prev
      );
    } catch (err: any) {
      setError(err.message || 'Failed to expand node');
    } finally {
      setExpandingId(null);
    }
  }

  async function handleSave() {
    if (!currentMap) return;
    try {
      setSaving(true);
      await apiFetch('/mindmaps', {
        method: 'POST',
        body: JSON.stringify(currentMap),
      });
      setInfo('Mind map saved to your library.');
      await loadSavedMaps();
    } catch (err: any) {
      setError(err.message || 'Failed to save mind map');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/mindmaps/${id}`, { method: 'DELETE' });
      setSavedMaps((prev) => prev.filter((m) => m._id !== id));
    } catch (err: any) {
      setError(err.message || 'Failed to delete mind map');
    }
  }

  return (
    <AppShell requiredRole="student">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <Network className="w-6 h-6 text-orange-400" />
            AI Mind Maps
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Generate interactive, expandable concept mind maps for any subject or chapter.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}
        {info && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium">
            {info}
          </div>
        )}

        <form onSubmit={handleGenerate} className="glass-card p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                  placeholder="e.g., Computer Networks"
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
                  placeholder="e.g., TCP/IP Model"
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
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Instructions (optional)
              </label>
              <input
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g., Explain each layer with examples"
                className="w-full px-3 py-2 rounded-xl border text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={generating} className="btn-primary px-5 py-2.5 rounded-xl text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              {generating ? 'Generating Mind Map...' : 'Generate Mind Map'}
            </button>
            {currentMap && (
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
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save to My Mind Maps'}
                </button>
              </>
            )}
          </div>
        </form>

        {generating && <LoadingCard message="Building your interactive concept mind map..." />}

        {!generating && currentMap && (
          <MindMapCanvas
            tree={currentMap.tree}
            onExpandNode={handleExpandNode}
            expandingId={expandingId}
          />
        )}

        {/* Saved Mind Maps */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-[var(--text-primary)]">My Saved Mind Maps</h2>
          {loadingSaved ? (
            <LoadingCard message="Loading saved mind maps..." />
          ) : savedMaps.length === 0 ? (
            <EmptyState
              title="No saved mind maps yet"
              description="Generate a mind map above and click Save to My Mind Maps."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedMaps.map((m) => (
                <div key={m._id} className="glass-card p-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentMap({
                        subject: m.subject,
                        topic: m.topic,
                        instructions: m.instructions || '',
                        tree: m.tree,
                        source: m.source || 'gemini',
                      })
                    }
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-sm font-bold text-[var(--text-primary)] truncate">{m.topic}</div>
                    <div className="text-xs text-[var(--text-muted)] truncate">{m.subject}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m._id)}
                    aria-label="Delete mind map"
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
