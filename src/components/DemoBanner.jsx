import React from 'react';
import { FlaskConical, X } from 'lucide-react';

export function DemoBanner({ onClearDemo, onDismiss }) {
  return (
    <div className="bg-amber-500/10 border-b border-amber-500/25 px-4 text-amber-200" role="status">
      <div className="max-w-5xl mx-auto h-11 flex items-center gap-2">
        <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-sm truncate">
          <span className="font-semibold">Showing sample data</span>
          <span className="text-amber-200/80 hidden sm:inline"> — example MBL, eSewa and Khalti alerts, not yours</span>
        </p>
        {onClearDemo && (
          <button
            onClick={onClearDemo}
            className="h-8 px-3 rounded-md text-sm font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 shrink-0"
          >
            Clear
          </button>
        )}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="w-8 h-8 grid place-items-center rounded-md hover:bg-amber-500/20 text-amber-300 shrink-0"
            aria-label="Hide sample data notice"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
