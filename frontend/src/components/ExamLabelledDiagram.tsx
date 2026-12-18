'use client';

import React, { useRef, useState } from 'react';
import {
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  PenTool,
  CheckSquare,
  Image as ImageIcon,
} from 'lucide-react';

export interface ExamDiagramElement {
  id: string;
  shape?: 'rect' | 'oval' | 'diamond' | 'cylinder' | 'layer' | 'circle' | string;
  label: string;
  sublabel?: string;
  callout?: string;
}

export interface ExamDiagramConnection {
  from: string;
  to: string;
  label?: string;
  style?: 'arrow' | 'solid' | 'dashed' | string;
}

export interface ExamDiagramData {
  hasExamDiagram?: boolean;
  title?: string;
  diagramKind?: string;
  elements?: ExamDiagramElement[];
  connections?: ExamDiagramConnection[];
  labelingChecklist?: string[];
  drawingSteps?: string[];
}

export function ExamLabelledDiagram({ examDiagram }: { examDiagram?: ExamDiagramData | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [paperMode, setPaperMode] = useState<'paper' | 'blueprint'>('paper');
  const dragOrigin = useRef({ x: 0, y: 0 });

  const elements = (examDiagram?.elements || []).slice(0, 10);
  const connections = examDiagram?.connections || [];

  if (!examDiagram?.hasExamDiagram || elements.length < 2) {
    return null;
  }

  const isLayered =
    examDiagram.diagramKind === 'layered_architecture' ||
    elements.every((e) => e.shape === 'layer');

  const cols = isLayered ? 1 : elements.length <= 3 ? elements.length : Math.min(3, Math.ceil(elements.length / 2));
  const cellW = isLayered ? 520 : 250;
  const cellH = isLayered ? 95 : 138;
  const rows = Math.ceil(elements.length / cols);
  const svgWidth = Math.max(760, cols * cellW + 100);
  const svgHeight = Math.max(300, rows * cellH + 100);

  const positions: Record<string, { x: number; y: number }> = {};
  elements.forEach((el, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = isLayered ? svgWidth / 2 : 90 + c * cellW + cellW / 2;
    const y = 70 + r * cellH + cellH / 2;
    positions[el.id] = { x, y };
  });

  const bg = paperMode === 'paper' ? '#fffdf7' : '#0b1224';
  const stroke = paperMode === 'paper' ? '#1e293b' : '#38bdf8';
  const fill = paperMode === 'paper' ? '#ffffff' : '#131d36';
  const textCol = paperMode === 'paper' ? '#0f172a' : '#f8fafc';
  const subCol = paperMode === 'paper' ? '#475569' : '#94a3b8';
  const accentCol = paperMode === 'paper' ? '#ea580c' : '#fb923c';

  function handleDownloadSvg() {
    if (!svgRef.current) return;
    const raw = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(examDiagram?.title || 'exam-diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadPng() {
    if (!svgRef.current) return;
    const raw = new XMLSerializer().serializeToString(svgRef.current);
    const svgBlob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = svgWidth * 4;
      canvas.height = svgHeight * 4;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png', 1.0);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${(examDiagram?.title || 'exam-diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  return (
    <div
      ref={containerRef}
      className="my-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <PenTool className="w-3 h-3" /> Exam-Ready Labelled Diagram
          </span>
          <span className="text-xs font-bold text-amber-200">
            {examDiagram.title || 'Neat Labelled Diagram for Exam'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaperMode((m) => (m === 'paper' ? 'blueprint' : 'paper'))}
            className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-semibold text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            {paperMode === 'paper' ? 'Blueprint View' : 'Exam Sheet View'}
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
            title="Reset view"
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
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            <ImageIcon className="w-3 h-3" /> PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            <Download className="w-3 h-3" /> SVG
          </button>
        </div>
      </div>

      <div
        className="w-full overflow-hidden rounded-xl border border-slate-700/70 select-none cursor-grab active:cursor-grabbing"
        style={{ background: bg }}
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
            transition: dragging ? 'none' : 'transform 0.15s ease-out',
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto block"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <marker id="exam-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                <path d="M0,0 L8,3 L0,6 Z" fill={accentCol} />
              </marker>
            </defs>

            <rect x="0" y="0" width={svgWidth} height={svgHeight} fill={bg} />

            {/* Connections */}
            {connections.map((conn, idx) => {
              const p1 = positions[conn.from];
              const p2 = positions[conn.to];
              if (!p1 || !p2) return null;
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              return (
                <g key={idx}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={accentCol}
                    strokeWidth="2"
                    strokeDasharray={conn.style === 'dashed' ? '6 4' : undefined}
                    markerEnd={conn.style === 'solid' ? undefined : 'url(#exam-arrow)'}
                  />
                  {conn.label && (
                    <g>
                      <rect x={mx - 44} y={my - 11} width="88" height="20" rx="5" fill={bg} stroke={accentCol} strokeWidth="1" />
                      <text x={mx} y={my + 3} textAnchor="middle" fill={accentCol} fontSize="10.5" fontWeight="700">
                        {conn.label.slice(0, 18)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Elements */}
            {elements.map((el, idx) => {
              const pos = positions[el.id];
              if (!pos) return null;
              const shape = el.shape || 'rect';
              const callout = el.callout || String(idx + 1);
              const w = isLayered ? 430 : 184;
              const h = isLayered ? 56 : 68;

              return (
                <g key={el.id} transform={`translate(${pos.x}, ${pos.y})`}>
                  {shape === 'oval' ? (
                    <ellipse cx="0" cy="0" rx="88" ry="34" fill={fill} stroke={stroke} strokeWidth="2.2" />
                  ) : shape === 'diamond' ? (
                    <polygon points="0,-40 94,0 0,40 -94,0" fill={fill} stroke={stroke} strokeWidth="2.2" />
                  ) : shape === 'circle' ? (
                    <circle cx="0" cy="0" r="40" fill={fill} stroke={stroke} strokeWidth="2.2" />
                  ) : shape === 'cylinder' ? (
                    <g>
                      <path
                        d={`M -75,-22 L -75,22 A 75,14 0 0,0 75,22 L 75,-22 Z`}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth="2.2"
                      />
                      <ellipse cx="0" cy="-22" rx="75" ry="14" fill={fill} stroke={stroke} strokeWidth="2.2" />
                    </g>
                  ) : (
                    <rect
                      x={-w / 2}
                      y={-h / 2}
                      width={w}
                      height={h}
                      rx={shape === 'layer' ? 8 : 4}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth="2.2"
                    />
                  )}

                  {/* Callout number badge */}
                  <circle cx={-w / 2 + 10} cy={-h / 2 + 4} r="11" fill={accentCol} />
                  <text x={-w / 2 + 10} y={-h / 2 + 8} textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
                    {callout}
                  </text>

                  <text x="0" y={el.sublabel ? -3 : 4} textAnchor="middle" fill={textCol} fontSize="12.5" fontWeight="700">
                    {el.label.slice(0, 32)}
                  </text>
                  {el.sublabel && (
                    <text x="0" y="15" textAnchor="middle" fill={subCol} fontSize="10.5">
                      {el.sublabel.slice(0, 36)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Mandatory Exam Labels & Drawing Steps */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {Array.isArray(examDiagram.labelingChecklist) && examDiagram.labelingChecklist.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
            <div className="font-bold text-amber-300 flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5" /> Must-Include Exam Labels
            </div>
            <ul className="list-disc list-inside text-slate-200 space-y-0.5">
              {examDiagram.labelingChecklist.map((lbl, i) => (
                <li key={i}>{lbl}</li>
              ))}
            </ul>
          </div>
        )}

        {Array.isArray(examDiagram.drawingSteps) && examDiagram.drawingSteps.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5" /> How to Draw Neatly in Exam
            </div>
            <ol className="list-decimal list-inside text-slate-200 space-y-0.5">
              {examDiagram.drawingSteps.map((st, i) => (
                <li key={i}>{st}</li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
