'use client';

import React, { useState } from 'react';
import {
  cacheAllPapers,
  type CacheableDocument,
  type CacheAllProgress,
} from '@/lib/offlineCache';

interface CacheAllPapersButtonProps {
  documents: CacheableDocument[];
  isOnline: boolean;
  onComplete?: (summary: CacheAllProgress) => void;
}

export function CacheAllPapersButton({
  documents,
  isOnline,
  onComplete,
}: CacheAllPapersButtonProps) {
  const [caching, setCaching] = useState(false);
  const [progress, setProgress] = useState<CacheAllProgress | null>(null);

  const handleClick = async () => {
    if (caching || !isOnline || documents.length === 0) return;
    setCaching(true);
    setProgress({
      completed: 0,
      total: documents.length,
      cached: 0,
      skipped: 0,
      failed: 0,
    });

    try {
      const summary = await cacheAllPapers(documents, (next) => {
        setProgress(next);
      });
      setProgress(summary);
      onComplete?.(summary);
    } finally {
      setCaching(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={handleClick}
        disabled={caching || !isOnline || documents.length === 0}
        className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-emerald-400 border border-slate-700 text-xs font-semibold transition"
      >
        {caching
          ? `Caching papers (${progress?.completed ?? 0}/${progress?.total ?? documents.length})...`
          : isOnline
          ? 'Cache All Papers'
          : 'Offline — Cache Disabled'}
      </button>

      {progress && progress.total > 0 && (
        <p className="text-[11px] text-slate-500">
          {progress.currentTitle ? `Fetching: ${progress.currentTitle} • ` : ''}
          Cached: {progress.cached} • Skipped: {progress.skipped} • Failed: {progress.failed}
        </p>
      )}
    </div>
  );
}
