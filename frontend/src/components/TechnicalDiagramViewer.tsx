'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Download,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Tag,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface TechComponent {
  id: string;
  name: string;
  symbolType: string;
  function: string;
  position: string;
  interaction: string;
  callout?: string;
}

export interface TechConnection {
  from: string;
  to: string;
  label?: string;
  flowDirection?: 'forward' | 'bidirectional' | 'none';
  signalType?: 'current' | 'magnetic_flux' | 'mechanical_force' | 'data' | 'fluid';
}

export interface WorkingStep {
  stepNumber: number;
  title: string;
  description: string;
  activeComponentIds: string[];
}

export interface TechnicalDiagramData {
  requiresDiagram?: boolean;
  diagramCategory?: string;
  title?: string;
  availableViews?: string[];
  components?: TechComponent[];
  connections?: TechConnection[];
  workingPrincipleSteps?: WorkingStep[];
  importantObservations?: string[];
  validationStatus?: string;
  validationNotes?: string[];
  sourceAttribution?: {
    isAiGenerated?: boolean;
    textbookVerified?: boolean;
    bookTitle?: string;
    chapterTitle?: string;
    pageNumber?: number | null;
    note?: string;
  };
}

function renderSymbolSvg(
  symbolType: string,
  stroke: string,
  fill: string,
  accent: string
) {
  switch (symbolType) {
    case 'resistor':
      return (
        <g>
          <rect x="-46" y="-22" width="92" height="44" rx="6" fill={fill} stroke="none" />
          <polyline
            points="-42,0 -30,0 -24,-12 -14,12 -4,-12 6,12 16,-12 24,12 30,0 42,0"
            fill="none"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </g>
      );
    case 'capacitor':
      return (
        <g>
          <line x1="-38" y1="0" x2="-6" y2="0" stroke={stroke} strokeWidth="2.5" />
          <line x1="-6" y1="-20" x2="-6" y2="20" stroke={stroke} strokeWidth="3" />
          <line x1="6" y1="-20" x2="6" y2="20" stroke={stroke} strokeWidth="3" />
          <line x1="6" y1="0" x2="38" y2="0" stroke={stroke} strokeWidth="2.5" />
        </g>
      );
    case 'inductor':
      return (
        <path
          d="M -40,0 L -28,0 A 7,9 0 0,1 -14,0 A 7,9 0 0,1 0,0 A 7,9 0 0,1 14,0 A 7,9 0 0,1 28,0 L 40,0"
          fill="none"
          stroke={stroke}
          strokeWidth="2.5"
        />
      );
    case 'voltage_source':
      return (
        <g>
          <circle cx="0" cy="0" r="26" fill={fill} stroke={stroke} strokeWidth="2.5" />
          <text x="0" y="-6" textAnchor="middle" fill={accent} fontSize="14" fontWeight="800">+</text>
          <text x="0" y="14" textAnchor="middle" fill={stroke} fontSize="14" fontWeight="800">−</text>
        </g>
      );
    case 'ground':
      return (
        <g>
          <line x1="0" y1="-20" x2="0" y2="0" stroke={stroke} strokeWidth="2.5" />
          <line x1="-20" y1="0" x2="20" y2="0" stroke={stroke} strokeWidth="2.5" />
          <line x1="-13" y1="7" x2="13" y2="7" stroke={stroke} strokeWidth="2.5" />
          <line x1="-6" y1="14" x2="6" y2="14" stroke={stroke} strokeWidth="2.5" />
        </g>
      );
    case 'diode':
      return (
        <g>
          <line x1="-36" y1="0" x2="-12" y2="0" stroke={stroke} strokeWidth="2.5" />
          <polygon points="-12,-16 -12,16 14,0" fill={fill} stroke={stroke} strokeWidth="2.5" />
          <line x1="14" y1="-16" x2="14" y2="16" stroke={stroke} strokeWidth="3" />
          <line x1="14" y1="0" x2="36" y2="0" stroke={stroke} strokeWidth="2.5" />
        </g>
      );
    case 'switch':
      return (
        <g>
          <line x1="-36" y1="0" x2="-14" y2="0" stroke={stroke} strokeWidth="2.5" />
          <circle cx="-14" cy="0" r="4" fill={accent} />
          <line x1="-12" y1="-2" x2="14" y2="-16" stroke={accent} strokeWidth="2.5" />
          <circle cx="14" cy="0" r="4" fill={stroke} />
          <line x1="14" y1="0" x2="36" y2="0" stroke={stroke} strokeWidth="2.5" />
        </g>
      );
    case 'motor_armature':
      return (
        <g>
          <circle cx="0" cy="0" r="28" fill={fill} stroke={stroke} strokeWidth="2.5" />
          <rect x="-34" y="-7" width="8" height="14" fill={accent} />
          <rect x="26" y="-7" width="8" height="14" fill={accent} />
          <text x="0" y="5" textAnchor="middle" fill={stroke} fontSize="14" fontWeight="800">M</text>
        </g>
      );
    case 'field_winding':
      return (
        <g>
          <rect x="-54" y="-22" width="108" height="44" rx="8" fill={fill} stroke={stroke} strokeWidth="2" />
          <path d="M -36,0 A 6,8 0 0,1 -24,0 A 6,8 0 0,1 -12,0 A 6,8 0 0,1 0,0 A 6,8 0 0,1 12,0 A 6,8 0 0,1 24,0" fill="none" stroke={accent} strokeWidth="2.5" />
        </g>
      );
    case 'commutator':
      return (
        <g>
          <path d="M -20,-16 A 20,20 0 0,0 -20,16" fill="none" stroke={accent} strokeWidth="4" />
          <path d="M 20,-16 A 20,20 0 0,1 20,16" fill="none" stroke={stroke} strokeWidth="4" />
        </g>
      );
    case 'transformer_core':
      return (
        <g>
          <path d="M -36,-14 A 6,6 0 0,1 -24,-14 A 6,6 0 0,1 -12,-14" fill="none" stroke={stroke} strokeWidth="2.5" />
          <line x1="-4" y1="-22" x2="-4" y2="22" stroke={accent} strokeWidth="2.5" />
          <line x1="4" y1="-22" x2="4" y2="22" stroke={accent} strokeWidth="2.5" />
          <path d="M 12,-14 A 6,6 0 0,1 24,-14 A 6,6 0 0,1 36,-14" fill="none" stroke={stroke} strokeWidth="2.5" />
        </g>
      );
    case 'gear':
      return (
        <g>
          <circle cx="0" cy="0" r="24" fill={fill} stroke={stroke} strokeWidth="3" strokeDasharray="6 4" />
          <circle cx="0" cy="0" r="10" fill={fill} stroke={accent} strokeWidth="2" />
        </g>
      );
    case 'piston':
    case 'cylinder':
    case 'database':
      return (
        <g>
          <path d="M -52,-16 L -52,16 A 52,10 0 0,0 52,16 L 52,-16 Z" fill={fill} stroke={stroke} strokeWidth="2.2" />
          <ellipse cx="0" cy="-16" rx="52" ry="10" fill={fill} stroke={stroke} strokeWidth="2.2" />
        </g>
      );
    case 'beam':
      return (
        <g>
          <rect x="-72" y="-12" width="144" height="24" rx="2" fill={fill} stroke={stroke} strokeWidth="2.5" />
          <line x1="-72" y1="0" x2="72" y2="0" stroke={accent} strokeWidth="1" strokeDasharray="4 4" />
        </g>
      );
    case 'support_pin':
    case 'support_roller':
      return <polygon points="0,-18 -20,16 20,16" fill={fill} stroke={stroke} strokeWidth="2.2" />;
    case 'diamond':
      return <polygon points="0,-28 66,0 0,28 -66,0" fill={fill} stroke={stroke} strokeWidth="2.2" />;
    case 'oval':
      return <ellipse cx="0" cy="0" rx="66" ry="26" fill={fill} stroke={stroke} strokeWidth="2.2" />;
    default:
      return <rect x="-72" y="-26" width="144" height="52" rx="8" fill={fill} stroke={stroke} strokeWidth="2.2" />;
  }
}

export function TechnicalDiagramViewer({ diagram }: { diagram?: TechnicalDiagramData | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0 });

  const [showLabels, setShowLabels] = useState(true);
  const [showFlow, setShowFlow] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<string>(diagram?.availableViews?.[0] || 'Detailed Labeled');

  // Working principle step animation
  const steps = diagram?.workingPrincipleSteps || [];
  const [animPlaying, setAnimPlaying] = useState(false);
  const [stepIdx, setStepIdx] = useState<number>(-1);

  useEffect(() => {
    if (!animPlaying || steps.length === 0) return;
    const timer = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % steps.length);
    }, 2600);
    return () => clearInterval(timer);
  }, [animPlaying, steps.length]);

  const components = (diagram?.components || []).slice(0, 10);
  const connections = diagram?.connections || [];

  if (!diagram?.requiresDiagram || components.length < 2) {
    return null;
  }

  const cols = components.length <= 3 ? components.length : Math.min(4, Math.ceil(components.length / 2));
  const cellW = 220;
  const cellH = 148;
  const rows = Math.ceil(components.length / cols);
  const svgWidth = Math.max(820, cols * cellW + 90);
  const svgHeight = Math.max(320, rows * cellH + 90);

  const positions: Record<string, { x: number; y: number }> = {};
  components.forEach((comp, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    positions[comp.id] = {
      x: 70 + c * cellW + cellW / 2,
      y: 60 + r * cellH + cellH / 2,
    };
  });

  const activeStep = stepIdx >= 0 && steps[stepIdx] ? steps[stepIdx] : null;
  const highlightedIds = new Set<string>(activeStep?.activeComponentIds || []);
  if (selectedId) highlightedIds.add(selectedId);

  const selectedComp = components.find((c) => c.id === selectedId) || components[0];

  function handleDownloadSvg() {
    if (!svgRef.current) return;
    const raw = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(diagram?.title || 'technical-diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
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
        ctx.fillStyle = '#090f1e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png', 1.0);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${(diagram?.title || 'technical-diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  return (
    <div ref={containerRef} className="my-4 rounded-2xl border border-sky-500/30 bg-slate-950/75 p-4 space-y-4">
      {/* Header + Traceability */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/30">
              <Cpu className="w-3 h-3" /> {diagram.diagramCategory?.replace(/_/g, ' ') || 'Technical Diagram'}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="w-3 h-3" />
              {diagram.validationStatus === 'verified_structure' ? 'Validated Structure' : 'AI-Generated (Verify)'}
            </span>
          </div>
          <h4 className="text-sm font-bold text-slate-100">{diagram.title}</h4>
          {diagram.sourceAttribution?.note && (
            <p className="text-[11px] text-slate-400">{diagram.sourceAttribution.note}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLabels((s) => !s)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              showLabels ? 'bg-sky-500/20 border-sky-500 text-sky-300' : 'border-slate-700 text-slate-400'
            }`}
          >
            <Tag className="w-3 h-3" /> Labels
          </button>
          <button
            type="button"
            onClick={() => setShowFlow((s) => !s)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              showFlow ? 'bg-orange-500/20 border-orange-500 text-orange-300' : 'border-slate-700 text-slate-400'
            }`}
          >
            <Zap className="w-3 h-3" /> Signal Flow
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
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
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-200 hover:border-sky-400 cursor-pointer"
          >
            <ImageIcon className="w-3 h-3" /> PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-200 hover:border-sky-400 cursor-pointer"
          >
            <Download className="w-3 h-3" /> SVG
          </button>
        </div>
      </div>

      {/* Multi-view Switcher */}
      {Array.isArray(diagram.availableViews) && diagram.availableViews.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1 mr-1">
            <Layers className="w-3.5 h-3.5" /> View:
          </span>
          {diagram.availableViews.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setActiveView(v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                activeView === v
                  ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                  : 'border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      )}

      {/* Interactive SVG Canvas */}
      <div
        className="w-full overflow-hidden rounded-xl border border-slate-800 bg-[#090f1e] select-none cursor-grab active:cursor-grabbing"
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
              <pattern id="tech-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(56,189,248,0.07)" strokeWidth="1" />
              </pattern>
              <marker id="tech-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                <path d="M0,0 L8,3 L0,6 Z" fill="#38bdf8" />
              </marker>
              <marker id="tech-arrow-flow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                <path d="M0,0 L8,3 L0,6 Z" fill="#fb923c" />
              </marker>
            </defs>

            <rect x="0" y="0" width={svgWidth} height={svgHeight} fill="#090f1e" />
            <rect x="0" y="0" width={svgWidth} height={svgHeight} fill="url(#tech-grid)" />

            <text x="18" y="24" fill="#94a3b8" fontSize="11" fontWeight="700">
              {activeView.toUpperCase()} — Click any component to inspect
            </text>

            {/* Connections */}
            {connections.map((conn, idx) => {
              const p1 = positions[conn.from];
              const p2 = positions[conn.to];
              if (!p1 || !p2) return null;
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              const isCurrent = conn.signalType === 'current' || showFlow;
              return (
                <g key={idx}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={showFlow ? '#fb923c' : '#38bdf8'}
                    strokeWidth="2.2"
                    strokeDasharray={showFlow ? '7 5' : undefined}
                    markerEnd={
                      conn.flowDirection === 'none'
                        ? undefined
                        : showFlow
                        ? 'url(#tech-arrow-flow)'
                        : 'url(#tech-arrow)'
                    }
                  >
                    {showFlow && isCurrent && (
                      <animate attributeName="stroke-dashoffset" from="24" to="0" dur="1.1s" repeatCount="indefinite" />
                    )}
                  </line>
                  {showLabels && conn.label && (
                    <g>
                      <rect x={mx - 46} y={my - 10} width="92" height="18" rx="4" fill="#0f172a" stroke="#334155" />
                      <text x={mx} y={my + 3} textAnchor="middle" fill="#cbd5e1" fontSize="10" fontWeight="600">
                        {conn.label.slice(0, 18)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Components */}
            {components.map((comp, idx) => {
              const pos = positions[comp.id];
              if (!pos) return null;
              const isHighlighted = highlightedIds.has(comp.id);
              const stroke = isHighlighted ? '#fb923c' : '#38bdf8';
              const fill = isHighlighted ? '#1e293b' : '#0f172a';
              const accent = '#fb923c';

              return (
                <g
                  key={comp.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(comp.id);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {isHighlighted && (
                    <circle cx="0" cy="0" r="46" fill="rgba(251,146,60,0.12)" stroke="#fb923c" strokeWidth="1.5" strokeDasharray="4 3" />
                  )}
                  {renderSymbolSvg(comp.symbolType, stroke, fill, accent)}

                  {/* Callout number */}
                  <circle cx="-68" cy="-26" r="10" fill={isHighlighted ? '#fb923c' : '#0284c7'} />
                  <text x="-68" y="-22" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="800">
                    {comp.callout || idx + 1}
                  </text>

                  {showLabels && (
                    <text x="0" y="44" textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="700">
                      {comp.name.slice(0, 26)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Selected Component Inspector + Working Principle Stepper */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        {selectedComp && (
          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
            <div className="font-bold text-sky-300 uppercase tracking-wider text-[11px]">
              Selected Component ({selectedComp.callout || '#'}) — {selectedComp.name}
            </div>
            <p className="text-slate-200"><strong>Function:</strong> {selectedComp.function}</p>
            <p className="text-slate-300"><strong>Position:</strong> {selectedComp.position}</p>
            <p className="text-slate-300"><strong>Interaction:</strong> {selectedComp.interaction}</p>
          </div>
        )}

        {steps.length > 0 && (
          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-orange-300 uppercase tracking-wider text-[11px]">
                Working Principle Animation ({stepIdx >= 0 ? `Step ${stepIdx + 1}/${steps.length}` : `${steps.length} Steps`})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!animPlaying && stepIdx < 0) setStepIdx(0);
                    setAnimPlaying((p) => !p);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-orange-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {animPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {animPlaying ? 'Pause' : 'Animate'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnimPlaying(false);
                    setStepIdx((prev) => (prev + 1) % steps.length);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
                >
                  Next Step
                </button>
              </div>
            </div>
            {activeStep ? (
              <div className="p-2.5 rounded-lg bg-orange-500/10 border border-orange-500/30">
                <div className="font-bold text-orange-200">{activeStep.title}</div>
                <p className="text-slate-200 mt-0.5">{activeStep.description}</p>
              </div>
            ) : (
              <p className="text-slate-400">Click Animate or Next Step to highlight active components step by step.</p>
            )}
          </div>
        )}
      </div>

      {/* Important Observations */}
      {Array.isArray(diagram.importantObservations) && diagram.importantObservations.length > 0 && (
        <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs space-y-1">
          <div className="font-bold text-emerald-300">Key Engineering &amp; Exam Observations</div>
          <ul className="list-disc list-inside text-slate-200 space-y-0.5">
            {diagram.importantObservations.map((obs, i) => (
              <li key={i}>{obs}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
