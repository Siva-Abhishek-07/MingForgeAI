'use client';

import React, { useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Download, Sparkles, ChevronRight, ChevronDown } from 'lucide-react';

export interface MindMapNode {
  id: string;
  label: string;
  description?: string;
  examples?: string[];
  relationships?: string[];
  examFacts?: string[];
  children?: MindMapNode[];
}

interface PositionedNode {
  node: MindMapNode;
  x: number;
  y: number;
  color: string;
  parentId?: string;
  depth: number;
}

const BRANCH_COLORS = ['#f97316', '#a855f7', '#10b981', '#0ea5e9', '#f59e0b'];

export function MindMapCanvas({
  tree,
  onExpandNode,
  expandingId,
}: {
  tree: MindMapNode;
  onExpandNode?: (node: MindMapNode) => void;
  expandingId?: string | null;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draggingPan, setDraggingPan] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, { dx: number; dy: number }>>({});
  const [draggingNode, setDraggingNode] = useState<{ id: string; startX: number; startY: number; origDx: number; origDy: number } | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [selectedNode, setSelectedNode] = useState<MindMapNode | null>(tree);

  const { positioned, edges } = useMemo(() => {
    const nodes: PositionedNode[] = [];
    const links: { from: PositionedNode; to: PositionedNode; color: string }[] = [];

    const rootPos: PositionedNode = {
      node: tree,
      x: 450 + (nodeOffsets[tree.id]?.dx || 0),
      y: 260 + (nodeOffsets[tree.id]?.dy || 0),
      color: '#f97316',
      depth: 0,
    };
    nodes.push(rootPos);

    const branches = collapsedIds[tree.id] ? [] : tree.children || [];
    const angleStep = (2 * Math.PI) / Math.max(1, branches.length);

    branches.forEach((branch, bIdx) => {
      const color = BRANCH_COLORS[bIdx % BRANCH_COLORS.length];
      const angle = bIdx * angleStep - Math.PI / 2;
      const bx = 450 + Math.cos(angle) * 210 + (nodeOffsets[branch.id]?.dx || 0);
      const by = 260 + Math.sin(angle) * 165 + (nodeOffsets[branch.id]?.dy || 0);

      const branchPos: PositionedNode = { node: branch, x: bx, y: by, color, parentId: tree.id, depth: 1 };
      nodes.push(branchPos);
      links.push({ from: rootPos, to: branchPos, color });

      const subs = collapsedIds[branch.id] ? [] : branch.children || [];
      subs.forEach((sub, sIdx) => {
        const subAngle = angle + (sIdx - (subs.length - 1) / 2) * 0.42;
        const sx = bx + Math.cos(subAngle) * 145 + (nodeOffsets[sub.id]?.dx || 0);
        const sy = by + Math.sin(subAngle) * 115 + (nodeOffsets[sub.id]?.dy || 0);
        const subPos: PositionedNode = { node: sub, x: sx, y: sy, color, parentId: branch.id, depth: 2 };
        nodes.push(subPos);
        links.push({ from: branchPos, to: subPos, color });
      });
    });

    return { positioned: nodes, edges: links };
  }, [tree, collapsedIds, nodeOffsets]);

  function handleDownloadPng() {
    if (!svgRef.current) return;
    const svgData = new XMLSerializer().serializeToString(svgRef.current);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1400;
      canvas.height = 820;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${tree.label.replace(/[^a-z0-9]+/gi, '_')}_mindmap.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Interactive SVG Canvas */}
      <div className="lg:col-span-2 glass-card overflow-hidden flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-[var(--border-subtle)]">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Interactive Mind Map (Drag nodes or canvas • Click a node for details)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setNodeOffsets({});
              }}
              className="p-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] cursor-pointer"
              aria-label="Reset view"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="px-2.5 py-1.5 rounded-lg bg-orange-500/15 text-orange-400 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> PNG
            </button>
          </div>
        </div>

        <div
          className="relative h-[440px] sm:h-[520px] w-full overflow-hidden bg-[#0b1120] select-none cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('[data-node-id]')) return;
            setDraggingPan({ startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
          }}
          onPointerMove={(e) => {
            if (draggingPan) {
              setPan({
                x: draggingPan.origX + (e.clientX - draggingPan.startX),
                y: draggingPan.origY + (e.clientY - draggingPan.startY),
              });
            } else if (draggingNode) {
              setNodeOffsets((prev) => ({
                ...prev,
                [draggingNode.id]: {
                  dx: draggingNode.origDx + (e.clientX - draggingNode.startX) / zoom,
                  dy: draggingNode.origDy + (e.clientY - draggingNode.startY) / zoom,
                },
              }));
            }
          }}
          onPointerUp={() => {
            setDraggingPan(null);
            setDraggingNode(null);
          }}
        >
          <svg ref={svgRef} viewBox="0 0 900 520" className="w-full h-full">
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {edges.map((edge, idx) => (
                <path
                  key={idx}
                  d={`M ${edge.from.x} ${edge.from.y} Q ${(edge.from.x + edge.to.x) / 2} ${edge.from.y}, ${edge.to.x} ${edge.to.y}`}
                  fill="none"
                  stroke={edge.color}
                  strokeOpacity={0.55}
                  strokeWidth={edge.to.depth === 1 ? 2.5 : 1.5}
                />
              ))}

              {positioned.map((p) => {
                const isSelected = selectedNode?.id === p.node.id;
                const hasChildren = (p.node.children || []).length > 0;
                const isCollapsed = Boolean(collapsedIds[p.node.id]);
                const boxW = p.depth === 0 ? 156 : p.depth === 1 ? 138 : 118;
                const boxH = p.depth === 0 ? 44 : 36;

                return (
                  <g
                    key={p.node.id}
                    data-node-id={p.node.id}
                    transform={`translate(${p.x - boxW / 2}, ${p.y - boxH / 2})`}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const orig = nodeOffsets[p.node.id] || { dx: 0, dy: 0 };
                      setDraggingNode({
                        id: p.node.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origDx: orig.dx,
                        origDy: orig.dy,
                      });
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedNode(p.node);
                    }}
                  >
                    <rect
                      width={boxW}
                      height={boxH}
                      rx={10}
                      fill={p.depth === 0 ? '#f97316' : '#1e293b'}
                      stroke={isSelected ? '#ffffff' : p.color}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      x={boxW / 2}
                      y={boxH / 2 + 4}
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize={p.depth === 0 ? 12 : 10.5}
                      fontWeight={p.depth === 0 ? 700 : 600}
                    >
                      {p.node.label.length > 18 ? `${p.node.label.slice(0, 16)}…` : p.node.label}
                    </text>

                    {hasChildren && (
                      <g
                        transform={`translate(${boxW - 10}, ${boxH / 2 - 8})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollapsedIds((prev) => ({ ...prev, [p.node.id]: !prev[p.node.id] }));
                        }}
                      >
                        <circle cx={8} cy={8} r={8} fill={p.color} />
                        <text x={8} y={11.5} textAnchor="middle" fill="#ffffff" fontSize={11} fontWeight={700}>
                          {isCollapsed ? '+' : '−'}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </div>

      {/* Selected Node Inspector */}
      <div className="glass-card p-5 space-y-4">
        {selectedNode ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-orange-400 font-semibold">
                  Selected Concept
                </div>
                <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">{selectedNode.label}</h3>
              </div>
              {onExpandNode && (
                <button
                  type="button"
                  disabled={expandingId === selectedNode.id}
                  onClick={() => onExpandNode(selectedNode)}
                  className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {expandingId === selectedNode.id ? 'Expanding...' : 'Expand AI'}
                </button>
              )}
            </div>

            {selectedNode.description && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{selectedNode.description}</p>
            )}

            {selectedNode.examples && selectedNode.examples.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-emerald-400">Examples</div>
                <ul className="list-disc list-inside text-xs text-[var(--text-secondary)] space-y-0.5">
                  {selectedNode.examples.map((ex, i) => (
                    <li key={i}>{ex}</li>
                  ))}
                </ul>
              </div>
            )}

            {selectedNode.relationships && selectedNode.relationships.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-sky-400">Relationships</div>
                <ul className="list-disc list-inside text-xs text-[var(--text-secondary)] space-y-0.5">
                  {selectedNode.relationships.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {selectedNode.examFacts && selectedNode.examFacts.length > 0 && (
              <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/25 space-y-1">
                <div className="text-[11px] font-semibold text-orange-400">Exam Key Facts</div>
                <ul className="list-disc list-inside text-xs text-[var(--text-primary)] space-y-0.5">
                  {selectedNode.examFacts.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
            )}

            {(selectedNode.children || []).length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setCollapsedIds((prev) => ({ ...prev, [selectedNode.id]: !prev[selectedNode.id] }))
                }
                className="text-xs text-[var(--text-muted)] hover:underline flex items-center gap-1 cursor-pointer"
              >
                {collapsedIds[selectedNode.id] ? (
                  <>
                    <ChevronRight className="w-3.5 h-3.5" /> Expand Branch
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" /> Collapse Branch
                  </>
                )}
              </button>
            )}
          </>
        ) : (
          <p className="text-xs text-[var(--text-muted)]">Click any node in the mind map to inspect details.</p>
        )}
      </div>
    </div>
  );
}
