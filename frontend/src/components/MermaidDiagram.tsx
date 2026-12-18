'use client';

import React, { useEffect, useId, useState } from 'react';

export function MermaidDiagram({
  title,
  mermaidCode,
}: {
  title?: string;
  mermaidCode: string;
}) {
  const uid = useId().replace(/:/g, '');
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function renderDiagram() {
      if (!mermaidCode?.trim()) return;
      try {
        setFailed(false);
        const mermaid = (await import('mermaid')).default;
        const isDark =
          typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'default',
          securityLevel: 'strict',
        });
        const { svg: rendered } = await mermaid.render(`mmd-${uid}`, mermaidCode.trim());
        if (active) setSvg(rendered);
      } catch {
        if (active) setFailed(true);
      }
    }
    renderDiagram();
    return () => {
      active = false;
    };
  }, [mermaidCode, uid]);

  return (
    <div className="rounded-xl border border-amber-500/30 bg-slate-950/60 p-4 space-y-2 overflow-x-auto">
      {title && <div className="font-handwriting text-lg font-bold text-amber-300">{title}</div>}
      {failed ? (
        <pre className="text-xs text-slate-300 whitespace-pre-wrap font-mono">{mermaidCode}</pre>
      ) : svg ? (
        <div
          className="flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="text-xs text-slate-400">Rendering diagram...</div>
      )}
    </div>
  );
}
