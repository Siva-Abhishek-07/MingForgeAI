'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { getToken } from '@/lib/api';

const PROD_API_URL = 'https://mingforgeai.onrender.com/api';

function resolveApiUrl(path: string) {
  const envUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const isLocalOrLan =
    host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.');
  const fallback = isLocalOrLan ? `http://${host}:5000/api` : PROD_API_URL;
  const base = (envUrl && !/localhost|127\.0\.0\.1/i.test(envUrl) ? envUrl : isLocalOrLan ? envUrl || fallback : PROD_API_URL).replace(
    /\/+$/,
    ''
  );
  const apiBase = base.endsWith('/api') ? base : `${base}/api`;
  return `${apiBase}${path.startsWith('/') ? path : `/${path}`}`;
}

export interface OriginalDiagramItem {
  diagramId: string;
  imagePath: string;
  bookTitle: string;
  edition?: string;
  chapterTitle?: string;
  pageNumber: number;
  figureLabel?: string;
  caption?: string;
  componentExplanation?: {
    summary?: string;
    importance?: string;
    components?: { name: string; meaning?: string; function?: string; interaction?: string }[];
    processExplanation?: string;
    studentTakeaway?: string;
  } | null;
}

export function OriginalTextbookDiagramCard({ item }: { item: OriginalDiagramItem }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    async function loadProtectedImage() {
      try {
        setLoading(true);
        const token = getToken();
        const res = await fetch(resolveApiUrl(item.imagePath), {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) throw new Error('Image unavailable');
        const blob = await res.blob();
        createdUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(createdUrl);
      } catch {
        if (active) setBlobUrl('');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProtectedImage();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [item.imagePath]);

  const exp = item.componentExplanation;

  return (
    <div ref={containerRef} className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <BookOpen className="w-3 h-3" /> Original Textbook Page / Diagram
            </span>
            {item.figureLabel && (
              <span className="text-xs font-bold text-emerald-200">{item.figureLabel}</span>
            )}
          </div>
          <div className="text-xs text-slate-300">
            <strong>{item.bookTitle}</strong>
            {item.edition ? ` (${item.edition})` : ''}
            {item.chapterTitle ? ` • ${item.chapterTitle}` : ''} • <strong>Page {item.pageNumber}</strong>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Reset zoom"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!containerRef.current) return;
              if (document.fullscreenElement) document.exitFullscreen();
              else containerRef.current.requestFullscreen().catch(() => {});
            }}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="overflow-auto max-h-[540px] rounded-xl border border-slate-700 bg-white p-2">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-600">Rendering original textbook page {item.pageNumber}...</div>
        ) : blobUrl ? (
          <img
            src={blobUrl}
            alt={item.caption || `Original textbook diagram page ${item.pageNumber}`}
            style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
            className="mx-auto rounded block"
          />
        ) : (
          <div className="py-8 text-center text-xs text-rose-600">
            Unable to load protected textbook image (Page {item.pageNumber}).
          </div>
        )}
      </div>

      {item.caption && (
        <p className="text-xs italic text-slate-300 text-center">{item.caption}</p>
      )}

      {exp && (
        <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5 text-xs">
          <div className="font-bold text-emerald-300 uppercase tracking-wide">
            Diagram Explanation (Page {item.pageNumber})
          </div>
          {exp.summary && <p className="text-slate-200 leading-relaxed">{exp.summary}</p>}
          {exp.importance && (
            <p className="text-slate-300"><strong>Why it matters:</strong> {exp.importance}</p>
          )}
          {Array.isArray(exp.components) && exp.components.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="font-semibold text-sky-300">Components Shown in Diagram:</div>
              <ul className="space-y-1 text-slate-200">
                {exp.components.map((c, idx) => (
                  <li key={idx} className="p-2 rounded-lg bg-slate-950/50 border border-slate-800">
                    <strong className="text-orange-300">{c.name}:</strong> {c.function || c.meaning}
                    {c.interaction && <span className="text-slate-400"> — {c.interaction}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {exp.processExplanation && (
            <p className="text-slate-200"><strong>How it works:</strong> {exp.processExplanation}</p>
          )}
          {exp.studentTakeaway && (
            <p className="text-emerald-300 font-medium"><strong>Exam Takeaway:</strong> {exp.studentTakeaway}</p>
          )}
        </div>
      )}
    </div>
  );
}
