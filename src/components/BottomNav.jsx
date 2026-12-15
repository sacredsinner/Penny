import React from 'react';
import { Home, ListFilter, PieChart, LayoutGrid, Plus } from 'lucide-react';

const MORE_TABS = ['more', 'review', 'goals', 'settings'];

/**
 * Floating glass dock with a central quick-add button (Aurea style).
 * Review, Budget & goals and Settings live under More.
 */
export function BottomNav({ activeTab, onSelectTab, onAdd, reviewCount = 0 }) {
  const item = (id, label, Icon, { badge = 0, active } = {}) => {
    const isActive = active ?? activeTab === id;
    return (
      <button
        key={id}
        onClick={() => onSelectTab(id)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative h-12 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors touch-press focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
          isActive ? 'text-indigo-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <span className="relative">
          <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
          {badge > 0 && (
            <span aria-hidden="true" className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 grid place-items-center text-[11px] font-bold rounded-full bg-amber-400 text-slate-950 ring-2 ring-white dark:ring-[#131824]">
              {badge}
            </span>
          )}
        </span>
        <span className={`text-[11px] leading-none ${isActive ? 'font-bold' : 'font-semibold'}`}>{label}</span>
        {badge > 0 && <span className="sr-only">, {badge} to review</span>}
      </button>
    );
  };

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-2 safe-bottom sm:hidden pointer-events-none">
      <div className="pointer-events-auto glass-dock rounded-3xl px-2 py-1.5 grid grid-cols-5 items-center max-w-md mx-auto">
        {item('dashboard', 'Home', Home)}
        {item('transactions', 'Activity', ListFilter)}
        <div className="flex justify-center">
          <button
            onClick={onAdd}
            aria-label="Add transaction"
            className="-mt-7 w-14 h-14 rounded-full bg-gradient-to-tr from-indigo-600 via-sky-500 to-emerald-400 text-white grid place-items-center shadow-xl shadow-indigo-600/30 ring-4 ring-[#F6F7F9] dark:ring-[#0B0E14] active:scale-95 transition-transform focus:outline-none focus-visible:ring-indigo-300"
          >
            <Plus className="w-6 h-6" strokeWidth={2.6} aria-hidden="true" />
          </button>
        </div>
        {item('reports', 'Reports', PieChart)}
        {item('more', 'More', LayoutGrid, { badge: reviewCount, active: MORE_TABS.includes(activeTab) })}
      </div>
    </nav>
  );
}
