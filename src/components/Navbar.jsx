import React from 'react';
import { useAuth } from '../context/AuthContext';
import { LogOut, MessageSquare } from 'lucide-react';

const CURRENCIES = ['NPR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD'];

export function Navbar({ onOpenSmsModal }) {
  const { user, logout, activeCurrency, setActiveCurrency } = useAuth();

  return (
    <header className="sticky top-0 z-30 glass-panel border-b px-4 safe-top">
      <div className="max-w-5xl mx-auto h-14 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-sky-500 to-emerald-400 grid place-items-center font-extrabold text-white text-base shadow-sm shrink-0"
            aria-hidden="true"
          >
            P
          </div>
          <span className="font-extrabold text-lg tracking-tight text-slate-900 dark:text-white">Penny</span>
          <span className="text-xs text-slate-600 dark:text-slate-400 hidden md:inline">Expenses from your bank &amp; wallet SMS</span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="currency-switcher">Currency</label>
          <select
            id="currency-switcher"
            value={activeCurrency}
            onChange={(e) => setActiveCurrency(e.target.value)}
            className="h-9 bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 rounded-xl pl-3 pr-7 text-sm font-semibold text-slate-700 dark:text-slate-200 shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            title="Currency shown in lists and reports"
          >
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          <button
            onClick={onOpenSmsModal}
            className="h-9 flex items-center gap-1.5 px-3.5 rounded-full text-sm font-bold whitespace-nowrap bg-indigo-500/10 dark:bg-indigo-500/20 hover:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Import SMS</span>
            <span className="min-[380px]:hidden">Import</span>
          </button>

          {/* Sign-out also lives in Settings; keep the header uncluttered on phones */}
          <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200/80 dark:border-slate-800">
            <span className="text-xs text-slate-600 dark:text-slate-400 hidden md:inline truncate max-w-[120px]">
              {user?.name || user?.email}
            </span>
            <button
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="w-10 h-10 grid place-items-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
