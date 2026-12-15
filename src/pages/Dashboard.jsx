import React from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney } from '../utils/currency';
import { formatDate } from '../utils/formatters';
import { categoryStyle } from '../utils/categoryStyle';
import { TxRow } from '../components/TxRow';
import {
  AlertCircle,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Target,
  AlertTriangle,
  MessageSquare,
  ChevronRight,
  TrendingUp,
  TrendingDown
} from 'lucide-react';

const card = 'rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/75 dark:border-slate-800/90 shadow-2xs';
const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const isoDay = (d) => `${ym(d)}-${String(d.getDate()).padStart(2, '0')}`;

/** Tiny trend line for the stat tiles. */
function Sparkline({ values, color }) {
  const max = Math.max(1, ...values);
  const w = 64;
  const h = 22;
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Rs 6.5k style amounts for small tiles. */
function compact(amount, currency) {
  const sym = currency === 'NPR' ? 'Rs ' : '';
  const abs = Math.abs(amount);
  const s = abs >= 1e5 ? `${+(abs / 1e5).toFixed(1)}L` : abs >= 1e3 ? `${+(abs / 1e3).toFixed(1)}k` : `${Math.round(abs)}`;
  return `${amount < 0 ? '−' : ''}${sym}${s}`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function Dashboard({
  transactions,
  goal,
  onOpenAddModal,
  onOpenSmsModal,
  onOpenReviewTab,
  onOpenGoalsTab,
  onOpenTransactionsTab,
  onOpenReportsTab,
  onEditTx,
  loading
}) {
  const { activeCurrency } = useAuth();

  const currencyTxs = transactions.filter(t => (t.currency || 'NPR') === activeCurrency);
  const confirmedTxs = currencyTxs.filter(t => t.status === 'confirmed');
  const reviewTxs = currencyTxs.filter(t => t.status === 'needs_review');
  const recentTxs = confirmedTxs.slice(0, 5);

  // First run: nothing imported yet, so lead with the one thing to do
  if (transactions.length === 0 && !loading) {
    return (
      <div className="space-y-4">
        <div>
          <p className="text-sm text-slate-600 dark:text-slate-400">{greeting()}</p>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Welcome to Penny</h1>
        </div>
        <div className="relative rounded-3xl p-6 overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1B2238] to-[#1E1B4B] text-white shadow-xl shadow-slate-900/10">
          <div className="w-12 h-12 rounded-2xl bg-emerald-400/15 text-emerald-300 grid place-items-center mb-4">
            <MessageSquare className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-extrabold">Let's find your spending</h2>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Penny reads your MBL, eSewa and Khalti alerts and turns them into a spending history. It takes a few seconds.
          </p>
          <ol className="mt-4 space-y-2.5 text-sm text-slate-200">
            {['Tap Scan and allow SMS access', 'Check anything Penny flags in Review', 'See where your money goes in Reports'].map((step, i) => (
              <li key={step} className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-white/10 border border-white/10 grid place-items-center text-xs font-bold shrink-0">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <button
            onClick={onOpenSmsModal}
            className="mt-6 w-full h-12 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-base font-bold flex items-center justify-center gap-2 shadow-sm"
          >
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
            Scan my SMS
          </button>
          <button
            onClick={onOpenAddModal}
            className="mt-2 w-full h-11 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-sm font-semibold"
          >
            Add a transaction yourself
          </button>
        </div>
      </div>
    );
  }

  // ---- This month, in the active currency (confirmed entries only) ----
  const now = new Date();
  const thisMonth = ym(now);
  const lastMonth = ym(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthName = now.toLocaleDateString(undefined, { month: 'long' });

  const net = (list) => list.reduce((sum, t) => sum + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0);
  const monthTxs = confirmedTxs.filter(t => (t.date || '').startsWith(thisMonth));
  const spent = Math.max(0, net(monthTxs));
  const income = monthTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  // Same days of last month, so the comparison is fair mid-month
  const lastSoFar = Math.max(0, net(confirmedTxs.filter(t => (t.date || '').startsWith(lastMonth) && Number(t.date.slice(8, 10)) <= dayOfMonth)));
  const change = lastSoFar > 0 ? Math.round(((spent - lastSoFar) / lastSoFar) * 100) : null;
  const dailyAvg = spent / dayOfMonth;
  const saved = income - spent;
  const savingsRate = income > 0 ? Math.round((saved / income) * 100) : null;

  // Budget: income minus what the savings goal needs this month
  const hasBudget = goal?.monthlyIncome > 0;
  const allowance = hasBudget ? Math.max(0, goal.monthlyIncome - (goal.monthlySavingsNeeded || 0)) : 0;
  const left = allowance - spent;
  const usedPct = allowance > 0 ? Math.min(100, Math.round((spent / allowance) * 100)) : 0;
  const expectedPct = Math.round((dayOfMonth / daysInMonth) * 100);
  const onTrack = usedPct <= expectedPct;

  // Categories this month
  const byCat = {};
  monthTxs.filter(t => t.type === 'expense').forEach(t => {
    const c = t.category || 'General';
    byCat[c] = (byCat[c] || 0) + t.amount;
  });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const catTotal = cats.reduce((s, [, v]) => s + v, 0);
  const limits = goal?.savedCategoryLimits && Object.keys(goal.savedCategoryLimits).length ? goal.savedCategoryLimits : (goal?.suggestedLimits || {});

  // Last 14 days of spending and income (for the chart and sparklines)
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i);
    return { iso: isoDay(d), weekday: d.toLocaleDateString(undefined, { weekday: 'narrow' }), spent: 0, income: 0 };
  });
  const dayIndex = new Map(days.map((d, i) => [d.iso, i]));
  confirmedTxs.forEach(t => {
    const i = dayIndex.get(t.date);
    if (i === undefined) return;
    if (t.type === 'expense') days[i].spent += t.amount;
    if (t.type === 'income') days[i].income += t.amount;
  });
  const maxDay = Math.max(1, ...days.map(d => d.spent));
  let running = 0;
  const incomeCurve = days.map(d => (running += d.income));

  return (
    <div className="space-y-4">
      {/* Greeting */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600 dark:text-slate-400">{greeting()}</p>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Your {monthName} so far</h1>
        </div>
        {reviewTxs.length > 0 && (
          <button
            onClick={onOpenReviewTab}
            className="h-8 px-3 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {reviewTxs.length} to check
          </button>
        )}
      </div>

      {/* Hero: spent this month */}
      <section
        aria-labelledby="spent-heading"
        className="relative rounded-3xl p-5 overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1B2238] to-[#1E1B4B] dark:from-[#141A29] dark:via-[#192136] dark:to-[#1E1B4B] text-white shadow-xl shadow-slate-900/10"
      >
        <div className="absolute -top-16 -right-10 w-48 h-48 rounded-full bg-indigo-500/20 blur-3xl" aria-hidden="true" />
        <div className="absolute -bottom-20 -left-10 w-48 h-48 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />
        <div className="relative">
          <div className="flex items-center gap-2">
            <p id="spent-heading" className="text-sm font-medium text-slate-300">Spent in {monthName}</p>
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-400/15 text-emerald-300">From SMS</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <p className="text-3xl font-extrabold tracking-tight tabular-nums">{formatMoney(spent, activeCurrency)}</p>
            {change !== null && (
              <span className={`shrink-0 px-2 py-1 rounded-xl text-xs font-bold flex items-center gap-1 ${change > 0 ? 'bg-rose-400/15 text-rose-300' : 'bg-emerald-400/15 text-emerald-300'}`}>
                {change > 0 ? <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" /> : <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />}
                {change > 0 ? '+' : ''}{change}%
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300 mt-1">
            {formatMoney(Math.round(dailyAvg), activeCurrency)} a day
            {change !== null && <> · {change > 0 ? 'more' : 'less'} than the same days last month</>}
          </p>

          <div className="h-px bg-white/10 my-4" />

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={onOpenSmsModal}
              className="h-12 px-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              Scan
            </button>
            <button
              onClick={onOpenAddModal}
              className="h-12 px-2 rounded-2xl bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/10 text-white font-semibold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add
            </button>
            <button
              onClick={onOpenTransactionsTab}
              className="h-12 px-2 rounded-2xl bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/10 text-white font-semibold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              Activity
            </button>
          </div>
        </div>
      </section>

      {/* Income / saved tiles */}
      <div className="grid grid-cols-2 gap-3">
        <div className={`${card} p-3.5`}>
          <div className="flex items-start justify-between">
            <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 grid place-items-center">
              <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
            </span>
            <Sparkline values={incomeCurve} color="#10B981" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-2.5">Income in {monthName}</p>
          <p className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">{formatMoney(income, activeCurrency)}</p>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
            {monthTxs.filter(t => t.type === 'income').length} deposit{monthTxs.filter(t => t.type === 'income').length === 1 ? '' : 's'}
          </p>
        </div>
        <div className={`${card} p-3.5`}>
          <div className="flex items-start justify-between">
            <span className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300 grid place-items-center">
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </span>
            <Sparkline values={days.map(d => d.spent)} color="#4F46E5" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-2.5">Left after spending</p>
          <p className={`text-base font-extrabold tabular-nums mt-0.5 ${saved >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`}>
            {formatMoney(saved, activeCurrency)}
          </p>
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 mt-0.5">
            {savingsRate !== null ? `${savingsRate}% of income kept` : 'No income yet'}
          </p>
        </div>
      </div>

      {/* Savings goal can't be met */}
      {goal?.isUnaffordable && (
        <button onClick={onOpenGoalsTab} className="w-full p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-left">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="text-xs">
            <span className="block font-extrabold text-slate-900 dark:text-white">Your savings goal doesn't fit your income</span>
            <span className="block text-slate-600 dark:text-slate-300 mt-0.5">
              You'd need {formatMoney(goal.monthlyDeficit, activeCurrency)} more a month. Move the deadline or lower the target.
            </span>
          </span>
        </button>
      )}

      {/* Budget pace */}
      <section aria-labelledby="pace-heading" className={`${card} p-4 space-y-3`}>
        <div className="flex items-center justify-between">
          <div>
            <h2 id="pace-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">{monthName} budget</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasBudget ? `${formatMoney(Math.round(spent), activeCurrency)} of ${formatMoney(Math.round(allowance), activeCurrency)} used` : 'No monthly budget yet'}
            </p>
          </div>
          <button onClick={onOpenGoalsTab} className="h-9 px-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5">
            {hasBudget ? 'Details' : 'Set up'} <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {hasBudget ? (
          <>
            <div
              className="relative h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
              role="img"
              aria-label={`${usedPct}% of this month's budget used, ${expectedPct}% of the month gone`}
            >
              <div
                className={`h-full rounded-full ${usedPct > expectedPct + 10 ? 'bg-gradient-to-r from-amber-400 to-rose-500' : 'bg-gradient-to-r from-emerald-500 to-indigo-600'}`}
                style={{ width: `${Math.max(2, usedPct)}%` }}
              />
              <div className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50 dark:bg-white/60" style={{ left: `${expectedPct}%` }} />
            </div>
            <p className="text-xs font-semibold">
              <span className={left >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                {left >= 0 ? `${formatMoney(Math.round(left), activeCurrency)} left` : `${formatMoney(Math.round(-left), activeCurrency)} over`}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {' '}· {onTrack ? 'on track' : 'spending faster than the month'} ({expectedPct}% of {monthName} gone)
              </span>
            </p>
            {cats.length > 0 && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {cats.slice(0, 3).map(([cat, amount]) => {
                  const limit = Number(limits[cat]) || 0;
                  const pct = limit > 0 ? Math.round((amount / limit) * 100) : null;
                  return (
                    <button
                      key={cat}
                      onClick={onOpenGoalsTab}
                      className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-w-0"
                    >
                      <span className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <span className="truncate">{cat.split(' ')[0]}</span>
                        {pct !== null && <span className={pct > 90 ? 'text-amber-700 dark:text-amber-400' : ''}>{pct}%</span>}
                      </span>
                      <span className="block text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
                        {limit > 0 ? `${compact(Math.max(0, limit - amount), activeCurrency)} left` : compact(amount, activeCurrency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <button
            onClick={onOpenGoalsTab}
            className="w-full h-11 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
          >
            <Target className="w-4 h-4" aria-hidden="true" />
            Set a monthly budget
          </button>
        )}
      </section>

      {/* Where it went */}
      <section aria-labelledby="cats-heading" className={`${card} p-4`}>
        <div className="flex items-center justify-between">
          <h2 id="cats-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Where it went</h2>
          <button onClick={onOpenReportsTab} className="h-9 px-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5">
            Reports <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        {cats.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">No spending recorded in {monthName} yet.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {cats.slice(0, 5).map(([cat, amount]) => {
              const pct = Math.round((amount / catTotal) * 100);
              const { icon: Icon, tone, color } = categoryStyle(cat);
              return (
                <li key={cat} className="flex items-center gap-3">
                  <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${tone}`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-bold text-slate-900 dark:text-white truncate">{cat}</span>
                      <span className="font-extrabold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">{formatMoney(amount, activeCurrency)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, backgroundColor: color }} />
                      </div>
                      <span className="w-9 text-right text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">{pct}%</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Last 14 days */}
      <section aria-labelledby="days-heading" className={`${card} p-4`}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="days-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Last 14 days</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Biggest day {formatMoney(Math.max(...days.map(d => d.spent)), activeCurrency)}</span>
        </div>
        <div className="mt-4 flex items-end gap-1 h-28" role="img" aria-label="Daily spending for the last 14 days">
          {days.map((d, i) => (
            <div key={d.iso} className="flex-1 h-full flex flex-col justify-end">
              <div
                className={`w-full rounded-t-lg ${
                  i === days.length - 1
                    ? 'bg-gradient-to-t from-indigo-600 to-sky-400'
                    : d.spent > 0 ? 'bg-indigo-500/35 dark:bg-indigo-400/40' : 'bg-slate-100 dark:bg-slate-800'
                }`}
                style={{ height: d.spent > 0 ? `${Math.max(6, (d.spent / maxDay) * 100)}%` : '4px' }}
                title={`${formatDate(d.iso)}: ${formatMoney(d.spent, activeCurrency)}`}
              />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-1 text-xs text-slate-500 dark:text-slate-400">
          {days.map((d, i) => (
            <span key={d.iso} className={`flex-1 text-center ${i === days.length - 1 ? 'text-indigo-600 dark:text-indigo-400 font-bold' : ''}`}>{d.weekday}</span>
          ))}
        </div>
      </section>

      {/* Recent */}
      <section aria-labelledby="recent-heading" className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 id="recent-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Recent</h2>
          <button onClick={onOpenTransactionsTab} className="h-9 px-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5">
            See all <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        {recentTxs.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-slate-500 dark:text-slate-400">Nothing confirmed in {activeCurrency} yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recentTxs.map((tx) => (
              <TxRow key={tx.id} tx={tx} onEdit={onEditTx} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
