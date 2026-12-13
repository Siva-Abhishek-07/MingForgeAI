'use client';

import React from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function LoadingCard({ message = 'Loading data...' }: { message?: string }) {
  return (
    <div className="glass-card p-8 flex flex-col items-center justify-center gap-3 text-slate-400">
      <Loader2 className="w-6 h-6 animate-spin text-orange-400" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-center justify-between gap-4 text-rose-200 text-sm">
      <div className="flex items-center gap-2.5">
        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold transition"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass-card p-8 text-center flex flex-col items-center gap-2">
      <div className="w-11 h-11 rounded-full bg-slate-800/80 flex items-center justify-center text-slate-400 mb-1">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-slate-200">{title}</h3>
      <p className="text-sm text-slate-400 max-w-md">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
