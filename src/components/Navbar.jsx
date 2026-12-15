import React from 'react';
import { useAuth } from '../context/AuthContext';
import { LogOut, MessageSquare } from 'lucide-react';

const CURRENCIES = ['NPR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD'];

export function Navbar({ onOpenSmsModal }) {
  const { user, logout, activeCurrency, setActiveCurrency } = useAuth();

  return (
    <header className="sticky top-0 z-30 glass-panel border-b border-slate-800/80 px-4 safe-top">
      <div className="max-w-5xl mx-auto h-14 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg bg-gradient-to-tr from-emerald-600 to-teal-400 grid place-items-center font-black text-slate-950 text-base shrink-0"
            aria-hidden="true"
          >
            P
          </div>
          <span className="font-extrabold text-lg tracking-tight text-white">Penny</span>
          <span className="text-xs text-slate-400 hidden md:inline">Expenses from your bank &amp; wallet SMS</span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="currency-switcher">Currency</label>
          <select
            id="currency-switcher"
            value={activeCurrency}
            onChange={(e) => setActiveCurrency(e.target.value)}
            className="h-10 bg-slate-900 border border-slate-700 rounded-lg pl-3 pr-7 text-sm font-semibold text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            title="Currency shown in lists and reports"
          >
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          <button
            onClick={onOpenSmsModal}
            className="h-10 flex items-center gap-1.5 px-3 rounded-lg text-sm font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            Import SMS
          </button>

          {/* Sign-out also lives in Settings; keep the header uncluttered on phones */}
          <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-800">
            <span className="text-xs text-slate-400 hidden md:inline truncate max-w-[120px]">
              {user?.name || user?.email}
            </span>
            <button
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="w-10 h-10 grid place-items-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
