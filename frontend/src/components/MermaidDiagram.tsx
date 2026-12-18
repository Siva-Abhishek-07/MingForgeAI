'use client';

import React, { useEffect, useId, useState } from 'react';

export function MermaidDiagram({ code, caption }: { code: string; caption?: string }) {
  const id = useId().replace(/:/g, '_');
  const [svg, setSvg] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function renderChart() {
      if (!code) return;
      try {
        setFailed(false);
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          securityLevel: 'loose',
        });
        const { svg: rendered } = await mermaid.render(`mmd_${id}_${Date.now()}`, code);
        if (active) setSvg(rendered);
      } catch {
        if (active) setFailed(true);
      }
    }
    renderChart();
    return () => {
      active = false;
    };
  }, [code, id]);

  if (!code) return null;

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-3 space-y-2">
      {caption && <div className="text-[11px] font-semibold text-orange-300">{caption}</div>}
      {svg && !failed ? (
        <div
          className="overflow-x-auto flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <pre className="text-[11px] text-slate-300 overflow-x-auto whitespace-pre-wrap">{code}</pre>
      )}
    </div>
  );
}
