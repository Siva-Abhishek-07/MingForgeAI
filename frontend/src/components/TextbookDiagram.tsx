'use client';

import React, { useRef, useState } from 'react';
import { Download, ZoomIn, ZoomOut, RotateCcw, Maximize2, Image as ImageIcon } from 'lucide-react';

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
  explanation,
  mode = 'textbook',
}: {
  diagram: TextbookDiagramData;
  explanation?: string;
  mode?: 'textbook' | 'handwritten';
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0 });

  const hasSvg = Boolean(diagram?.svgMarkup && diagram.svgMarkup.includes('<svg'));
  const nodes = (diagram?.nodes || []).slice(0, 6);
  const edges = diagram?.edges || [];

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

  function handleDownloadPng() {
    const raw = hasSvg
      ? diagram.svgMarkup!
      : svgRef.current
      ? new XMLSerializer().serializeToString(svgRef.current)
      : '';
    if (!raw) return;
    const svgBlob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = (img.width || 800) * 4;
      canvas.height = (img.height || 360) * 4;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png', 1.0);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${(diagram.title || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function handleFullscreen() {
    if (!containerRef.current) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current.requestFullscreen().catch(() => {});
  }

  const isHand = mode === 'handwritten';
  const cols = nodes.length <= 3 ? nodes.length : 3;
  const rows = Math.ceil(Math.max(1, nodes.length) / Math.max(1, cols));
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
      ref={containerRef}
      className={`rounded-xl border p-4 space-y-3 ${
        isHand
          ? 'border-amber-500/30 bg-amber-500/5'
          : 'border-slate-700/80 bg-slate-950/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              isHand
                ? 'font-handwriting text-lg font-bold text-amber-300'
                : 'text-xs font-bold text-sky-300 uppercase tracking-wide'
            }
          >
            {diagram.title || 'Educational Diagram'}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
            AI-Generated Educational Diagram
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
            title="Zoom in"
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))))}
            title="Zoom out"
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset zoom & pan"
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            title="Fullscreen"
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50 flex items-center gap-1"
          >
            <ImageIcon className="w-3 h-3" />
            PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:border-orange-500/50 flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            SVG
          </button>
        </div>
      </div>

      <div
        className="overflow-hidden rounded-lg bg-slate-950/80 border border-slate-800/70 p-2 cursor-grab active:cursor-grabbing select-none"
        onMouseDown={(e) => {
          setDragging(true);
          dragOrigin.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
        }}
        onMouseMove={(e) => {
          if (!dragging) return;
          setPan({ x: e.clientX - dragOrigin.current.x, y: e.clientY - dragOrigin.current.y });
        }}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: dragging ? 'none' : 'transform 0.15s ease',
          }}
        >
          {hasSvg ? (
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(diagram.svgMarkup!)}`}
              alt={diagram.title || 'Textbook diagram'}
              className="w-full max-w-[680px] h-auto mx-auto rounded pointer-events-none"
            />
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto min-w-[440px]"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <marker id={`arrow-${mode}`} markerWidth="10" markerHeight="8" refX="8" refY="4" orient="auto">
                  <polygon points="0 0, 10 4, 0 8" fill={isHand ? '#fbbf24' : '#38bdf8'} />
                </marker>
              </defs>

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
                        x={(sx + ex) / 2}
                        y={(sy + ey) / 2 - 6}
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
          )}
        </div>
      </div>

      {diagram.caption && (
        <p className={isHand ? 'font-handwriting text-base text-amber-200/90' : 'text-xs text-slate-400 italic'}>
          {diagram.caption}
        </p>
      )}
      {explanation && (
        <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 text-xs text-slate-200 leading-relaxed">
          <strong className="text-sky-300">Diagram Breakdown:</strong> {explanation}
        </div>
      )}
    </div>
  );
}
