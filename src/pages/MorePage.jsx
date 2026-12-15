import React from 'react';
import { AlertCircle, Target, Settings, MessageSquare, ChevronRight, PieChart } from 'lucide-react';

/** "More" hub: everything that doesn't fit in the dock. */
export function MorePage({ reviewCount = 0, onOpen, onOpenSmsModal }) {
  const items = [
    {
      id: 'review',
      title: 'Review',
      text: reviewCount > 0 ? `${reviewCount} alert${reviewCount === 1 ? '' : 's'} to check` : 'Nothing to check',
      icon: AlertCircle,
      tone: 'bg-amber-500/10 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
      badge: reviewCount
    },
    {
      id: 'goals',
      title: 'Budget & goals',
      text: 'Monthly budget, savings target, category limits',
      icon: Target,
      tone: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
    },
    {
      id: 'reports',
      title: 'Reports',
      text: 'Spending by category and month',
      icon: PieChart,
      tone: 'bg-sky-500/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
    },
    {
      id: 'settings',
      title: 'Settings',
      text: 'SMS sources, theme, backup, privacy',
      icon: Settings,
      tone: 'bg-slate-500/10 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300'
    }
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">More</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">Everything else in Penny</p>
      </div>

      <button
        onClick={onOpenSmsModal}
        className="w-full p-4 rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1B2238] to-[#1E1B4B] text-white text-left flex items-center gap-3 shadow-xl shadow-slate-900/10 touch-press"
      >
        <span className="w-11 h-11 rounded-2xl bg-emerald-400/15 text-emerald-300 grid place-items-center shrink-0">
          <MessageSquare className="w-5 h-5" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-extrabold">Import SMS</span>
          <span className="block text-xs text-slate-300">Scan your inbox for MBL, eSewa and Khalti alerts</span>
        </span>
        <ChevronRight className="w-5 h-5 text-slate-400" aria-hidden="true" />
      </button>

      <div className="rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/75 dark:border-slate-800/90 shadow-2xs divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
        {items.map(({ id, title, text, icon: Icon, tone, badge }) => (
          <button
            key={id}
            onClick={() => onOpen(id)}
            className="w-full p-4 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <span className={`w-10 h-10 rounded-2xl grid place-items-center shrink-0 ${tone}`}>
              <Icon className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold text-slate-900 dark:text-white">{title}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">{text}</span>
            </span>
            {badge > 0 && (
              <span className="min-w-[22px] h-[22px] px-1.5 grid place-items-center text-xs font-bold rounded-full bg-amber-400 text-slate-950">
                {badge}
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
