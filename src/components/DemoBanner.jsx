import React from 'react';
import { FlaskConical, X } from 'lucide-react';

export function DemoBanner({ onClearDemo, onDismiss }) {
  return (
    <div className="px-4 pt-3" role="status">
      <div className="max-w-5xl mx-auto h-11 px-3 flex items-center gap-2 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200">
        <FlaskConical className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-sm truncate">
          <span className="font-semibold">Showing sample data</span>
          <span className="text-amber-800/90 dark:text-amber-200/80 hidden sm:inline"> — example MBL, eSewa and Khalti alerts, not yours</span>
        </p>
        {onClearDemo && (
          <button
            onClick={onClearDemo}
            className="h-8 px-3 rounded-xl text-sm font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 shrink-0"
          >
            Clear
          </button>
        )}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="w-8 h-8 grid place-items-center rounded-xl hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 shrink-0"
            aria-label="Hide sample data notice"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
