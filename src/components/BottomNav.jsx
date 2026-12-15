import React from 'react';
import { LayoutDashboard, Receipt, AlertCircle, PieChart, Target, Settings } from 'lucide-react';

export function BottomNav({ activeTab, onSelectTab, reviewCount = 0 }) {
  const tabs = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'transactions', label: 'Activity', icon: Receipt },
    { id: 'review', label: 'Review', icon: AlertCircle, badge: reviewCount },
    { id: 'reports', label: 'Reports', icon: PieChart },
    { id: 'goals', label: 'Goals', icon: Target },
    { id: 'settings', label: 'Settings', icon: Settings }
  ];

  return (
    <nav
      aria-label="Main"
      className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur border-t border-slate-800 safe-bottom sm:hidden"
    >
      <div className="grid grid-cols-6 px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={tab.badge > 0 ? `${tab.label}, ${tab.badge} to review` : tab.label}
              className={`relative h-16 flex flex-col items-center justify-center gap-1 touch-press focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 rounded-lg ${
                isActive ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              <span className={`relative w-12 h-7 grid place-items-center rounded-full transition-colors ${isActive ? 'bg-emerald-500/15' : ''}`}>
                <Icon className="w-5 h-5" aria-hidden="true" />
                {tab.badge > 0 && (
                  <span className="absolute -top-1 right-0.5 min-w-[18px] h-[18px] px-1 grid place-items-center text-xs font-bold rounded-full bg-amber-400 text-slate-950">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span className={`text-xs leading-none ${isActive ? 'font-semibold' : 'font-medium'}`}>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
