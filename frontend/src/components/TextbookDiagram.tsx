'use client';

import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Download } from 'lucide-react';

export interface DiagramNode {
  id: string;
  label: string;
  sublabel?: string;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
}

export interface TextbookDiagramData {
  hasDiagram?: boolean;
  title?: string;
  caption?: string;
  type?: string;
  svgMarkup?: string;
  nodes?: DiagramNode[];
  edges?: DiagramEdge[];
}

export function TextbookDiagram({
  diagram,
  mode = 'textbook',
}: {
  diagram: TextbookDiagramData;
  mode?: 'textbook' | 'handwritten';
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const hasSvg = Boolean(diagram?.svgMarkup && diagram.svgMarkup.includes('<svg'));
  const nodes = (diagram?.nodes || []).slice(0, 6);
  const edges = diagram?.edges || [];

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        svg.querySelectorAll('rect, path, text'),
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.4, stagger: 0.025, ease: 'power2.out' }
      );
    }, svgRef);
    return () => ctx.revert();
  }, [diagram?.title, nodes.length]);

  if (diagram?.hasDiagram === false || (!hasSvg && nodes.length === 0)) {
    return null;
  }

  function handleDownloadSvg() {
    const raw = hasSvg
      ? diagram.svgMarkup!
      : svgRef.current
      ? new XMLSerializer().serializeToString(svgRef.current)
      : '';
    if (!raw) return;
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(diagram.title || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const isHand = mode === 'handwritten';

  if (hasSvg) {
    const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(diagram.svgMarkup!)}`;
    return (
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          isHand
            ? 'border-amber-500/30 bg-amber-500/5'
            : 'border-slate-700/80 bg-slate-950/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className={
              isHand
                ? 'font-handwriting text-lg font-bold text-amber-300'
                : 'text-xs font-bold text-sky-300 uppercase tracking-wide'
            }
          >
            {diagram.title || 'Textbook Diagram'}
          </div>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="text-[11px] px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50 flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            Download SVG
          </button>
        </div>

        <div className="overflow-x-auto rounded-lg bg-slate-950/80 p-2">
          <img
            src={dataUri}
            alt={diagram.title || 'Textbook diagram'}
            className="w-full max-w-[660px] h-auto mx-auto rounded"
          />
        </div>

        {diagram.caption && (
          <p className={isHand ? 'font-handwriting text-base text-amber-200/90' : 'text-xs text-slate-400 italic'}>
            {diagram.caption}
          </p>
        )}
      </div>
    );
  }

  const cols = nodes.length <= 3 ? nodes.length : 3;
  const rows = Math.ceil(nodes.length / cols);
  const boxW = 200;
  const boxH = 68;
  const gapX = 56;
  const gapY = 54;
  const padX = 28;
  const padY = 26;

  const svgW = padX * 2 + cols * boxW + (cols - 1) * gapX;
  const svgH = padY * 2 + rows * boxH + (rows - 1) * gapY;

  const posMap = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    posMap.set(n.id, {
      x: padX + c * (boxW + gapX),
      y: padY + r * (boxH + gapY),
    });
  });

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        isHand
          ? 'border-amber-500/30 bg-amber-500/5'
          : 'border-slate-700/80 bg-slate-950/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={isHand ? 'font-handwriting text-lg font-bold text-amber-300' : 'text-xs font-bold text-sky-300 uppercase tracking-wide'}>
          {diagram.title || 'Textbook Diagram'}
        </div>
        <button
          type="button"
          onClick={handleDownloadSvg}
          className="text-[11px] px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50 flex items-center gap-1"
        >
          <Download className="w-3 h-3" />
          Download SVG
        </button>
      </div>

      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto min-w-[440px]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <marker
              id={`arrow-${mode}`}
              markerWidth="10"
              markerHeight="8"
              refX="8"
              refY="4"
              orient="auto"
            >
              <polygon
                points="0 0, 10 4, 0 8"
                fill={isHand ? '#fbbf24' : '#38bdf8'}
              />
            </marker>
          </defs>

          {/* Edges */}
          {edges.map((edge, idx) => {
            const fromPos = posMap.get(edge.from);
            const toPos = posMap.get(edge.to);
            if (!fromPos || !toPos) return null;

            const x1 = fromPos.x + boxW / 2;
            const y1 = fromPos.y + boxH / 2;
            const x2 = toPos.x + boxW / 2;
            const y2 = toPos.y + boxH / 2;

            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;

            const sx = x1 + ux * (Math.abs(ux) > Math.abs(uy) ? boxW / 2 + 2 : boxH / 2 + 2);
            const sy = y1 + uy * (Math.abs(ux) > Math.abs(uy) ? boxW / 2 + 2 : boxH / 2 + 2);
            const ex = x2 - ux * (Math.abs(ux) > Math.abs(uy) ? boxW / 2 + 6 : boxH / 2 + 6);
            const ey = y2 - uy * (Math.abs(ux) > Math.abs(uy) ? boxW / 2 + 6 : boxH / 2 + 6);

            const mx = (sx + ex) / 2;
            const my = (sy + ey) / 2 - 6;

            return (
              <g key={`${edge.from}-${edge.to}-${idx}`}>
                <line
                  x1={sx}
                  y1={sy}
                  x2={ex}
                  y2={ey}
                  stroke={isHand ? '#fbbf24' : '#38bdf8'}
                  strokeWidth={isHand ? 2.2 : 2}
                  strokeDasharray={isHand ? '6 3' : undefined}
                  markerEnd={`url(#arrow-${mode})`}
                />
                {edge.label && (
                  <text
                    x={mx}
                    y={my}
                    textAnchor="middle"
                    fill={isHand ? '#fde68a' : '#bae6fd'}
                    fontSize={isHand ? 13 : 10.5}
                    fontFamily={isHand ? 'var(--font-handwriting), cursive' : 'sans-serif'}
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((node, idx) => {
            const pos = posMap.get(node.id);
            if (!pos) return null;
            return (
              <g key={node.id || idx}>
                <rect
                  x={pos.x}
                  y={pos.y}
                  width={boxW}
                  height={boxH}
                  rx={isHand ? 14 : 8}
                  fill={isHand ? '#1e293b' : '#0f172a'}
                  stroke={isHand ? '#fb923c' : '#38bdf8'}
                  strokeWidth={isHand ? 2.2 : 1.6}
                  strokeDasharray={isHand ? '8 3' : undefined}
                />
                <text
                  x={pos.x + boxW / 2}
                  y={pos.y + (node.sublabel ? 28 : 38)}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize={isHand ? 16 : 12.5}
                  fontWeight="700"
                  fontFamily={isHand ? 'var(--font-handwriting), cursive' : 'sans-serif'}
                >
                  {node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label}
                </text>
                {node.sublabel && (
                  <text
                    x={pos.x + boxW / 2}
                    y={pos.y + 49}
                    textAnchor="middle"
                    fill={isHand ? '#fed7aa' : '#94a3b8'}
                    fontSize={isHand ? 13 : 10.5}
                    fontFamily={isHand ? 'var(--font-handwriting), cursive' : 'sans-serif'}
                  >
                    {node.sublabel.length > 30 ? `${node.sublabel.slice(0, 28)}…` : node.sublabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {diagram.caption && (
        <p className={isHand ? 'font-handwriting text-base text-amber-200/90' : 'text-xs text-slate-400 italic'}>
          {diagram.caption}
        </p>
      )}
    </div>
  );
}
