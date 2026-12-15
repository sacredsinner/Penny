import React from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney } from '../utils/currency';
import { formatDate } from '../utils/formatters';
import { TxRow } from '../components/TxRow';
import { CategoryBadge } from '../components/CategoryBadge';
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  AlertCircle,
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Target,
  AlertTriangle,
  CheckCircle2,
  MessageSquare
} from 'lucide-react';

export function Dashboard({
  transactions,
  reports,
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

  // Find report matching active currency
  const currencyReport = reports?.[activeCurrency] || {
    totalExpenses: 0,
    totalIncome: 0,
    netCashFlow: 0,
    totalRefunds: 0,
    totalTransfers: 0
  };

  // Transactions for active currency
  const currencyTxs = transactions.filter(t => (t.currency || 'NPR') === activeCurrency);
  const confirmedTxs = currencyTxs.filter(t => t.status === 'confirmed');
  const reviewTxs = currencyTxs.filter(t => t.status === 'needs_review');
  const recentTxs = confirmedTxs.slice(0, 7);

  // First run: nothing imported yet, so lead with the one thing to do
  if (transactions.length === 0 && !loading) {
    return (
      <div className="space-y-4 pb-20">
        <div className="glass-card rounded-2xl p-6">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-400 grid place-items-center mb-4">
            <MessageSquare className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-extrabold text-white">Let's find your spending</h1>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">
            Penny reads your MBL, eSewa and Khalti alerts and turns them into a spending history. It takes a few seconds.
          </p>
          <ol className="mt-4 space-y-2 text-sm text-slate-300">
            <li className="flex gap-3"><span className="w-6 h-6 rounded-full bg-slate-800 grid place-items-center text-xs font-bold shrink-0">1</span>Tap Scan and allow SMS access</li>
            <li className="flex gap-3"><span className="w-6 h-6 rounded-full bg-slate-800 grid place-items-center text-xs font-bold shrink-0">2</span>Check anything Penny flags in Review</li>
            <li className="flex gap-3"><span className="w-6 h-6 rounded-full bg-slate-800 grid place-items-center text-xs font-bold shrink-0">3</span>See where your money goes in Reports</li>
          </ol>
          <button
            onClick={onOpenSmsModal}
            className="mt-6 w-full h-12 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-base font-bold flex items-center justify-center gap-2"
          >
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
            Scan my SMS
          </button>
          <button
            onClick={onOpenAddModal}
            className="mt-2 w-full h-11 rounded-xl text-slate-200 hover:bg-slate-800 text-sm font-semibold"
          >
            Add a transaction yourself
          </button>
        </div>
      </div>
    );
  }

  // ---- This month, in the active currency (confirmed entries only) ----
  const now = new Date();
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const thisMonth = ym(now);
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = ym(lastMonthDate);
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  const net = (list) => list.reduce((sum, t) => sum + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0);
  const monthTxs = confirmedTxs.filter(t => (t.date || '').startsWith(thisMonth));
  const spent = Math.max(0, net(monthTxs));
  const income = monthTxs.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  // Same days of last month, so the comparison is fair mid-month
  const lastSoFar = Math.max(0, net(confirmedTxs.filter(t => (t.date || '').startsWith(lastMonth) && Number(t.date.slice(8, 10)) <= dayOfMonth)));
  const change = lastSoFar > 0 ? Math.round(((spent - lastSoFar) / lastSoFar) * 100) : null;
  const dailyAvg = spent / dayOfMonth;

  // Budget: income minus what the savings goal needs this month
  const hasBudget = goal?.monthlyIncome > 0;
  const allowance = hasBudget ? Math.max(0, goal.monthlyIncome - (goal.monthlySavingsNeeded || 0)) : 0;
  const left = allowance - spent;
  const usedPct = allowance > 0 ? Math.min(100, Math.round((spent / allowance) * 100)) : 0;
  const expectedPct = Math.round((dayOfMonth / daysInMonth) * 100);

  // Top categories this month
  const byCat = {};
  monthTxs.filter(t => t.type === 'expense').forEach(t => {
    byCat[t.category || 'General'] = (byCat[t.category || 'General'] || 0) + t.amount;
  });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const catTotal = cats.reduce((s, [, v]) => s + v, 0);
  const topCats = cats.slice(0, 5);

  // Last 14 days of spending
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i);
    const iso = `${ym(d)}-${String(d.getDate()).padStart(2, '0')}`;
    return { iso, label: d.getDate(), weekday: d.toLocaleDateString(undefined, { weekday: 'narrow' }), total: 0 };
  });
  const dayIndex = new Map(days.map((d, i) => [d.iso, i]));
  confirmedTxs.forEach(t => {
    const i = dayIndex.get(t.date);
    if (i !== undefined && t.type === 'expense') days[i].total += t.amount;
  });
  const maxDay = Math.max(1, ...days.map(d => d.total));
  const monthName = now.toLocaleDateString(undefined, { month: 'long' });

  return (
    <div className="space-y-4 pb-20">
      {/* This month */}
      <section className="glass-card rounded-2xl p-5" aria-labelledby="spent-heading">
        <p id="spent-heading" className="text-sm font-semibold text-slate-300">Spent in {monthName}</p>
        <p className="mt-1 text-4xl font-extrabold tracking-tight text-white tabular-nums">
          {formatMoney(spent, activeCurrency)}
        </p>
        <p className="mt-1 text-sm text-slate-400">
          {change === null ? (
            <>Averaging <span className="text-slate-200 font-semibold">{formatMoney(Math.round(dailyAvg), activeCurrency)}</span> a day</>
          ) : (
            <>
              <span className={change > 0 ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                {change > 0 ? '▲' : change < 0 ? '▼' : ''} {Math.abs(change)}%
              </span>{' '}
              vs the same days last month · {formatMoney(Math.round(dailyAvg), activeCurrency)} a day
            </>
          )}
        </p>

        {hasBudget ? (
          <div className="mt-5">
            <div className="flex items-baseline justify-between text-sm">
              <span className={left >= 0 ? 'text-slate-200 font-semibold' : 'text-rose-300 font-semibold'}>
                {left >= 0 ? `${formatMoney(Math.round(left), activeCurrency)} left` : `${formatMoney(Math.round(-left), activeCurrency)} over budget`}
              </span>
              <span className="text-slate-400">of {formatMoney(Math.round(allowance), activeCurrency)}</span>
            </div>
            <div className="relative mt-2 h-3 rounded-full bg-slate-800 overflow-hidden" role="img" aria-label={`${usedPct}% of this month's budget used, ${expectedPct}% of the month gone`}>
              <div
                className={`h-full rounded-full ${usedPct > expectedPct + 10 ? 'bg-rose-400' : usedPct > expectedPct ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${usedPct}%` }}
              />
              <div className="absolute top-0 bottom-0 w-0.5 bg-slate-200/70" style={{ left: `${expectedPct}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              The line marks today ({expectedPct}% of the month). {usedPct > expectedPct ? 'You\'re spending faster than the month is going.' : 'You\'re on track.'}
            </p>
          </div>
        ) : (
          <button
            onClick={onOpenGoalsTab}
            className="mt-4 w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-100 flex items-center justify-center gap-2"
          >
            <Target className="w-4 h-4 text-indigo-300" aria-hidden="true" />
            Set a monthly budget
          </button>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 pt-4 border-t border-slate-800">
          <div>
            <p className="text-xs text-slate-400">Income in {monthName}</p>
            <p className="text-lg font-bold text-emerald-300 tabular-nums">{formatMoney(income, activeCurrency)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Left after spending</p>
            <p className={`text-lg font-bold tabular-nums ${income - spent >= 0 ? 'text-slate-100' : 'text-rose-300'}`}>
              {formatMoney(income - spent, activeCurrency)}
            </p>
          </div>
        </div>
      </section>

      {/* Review Queue Alert Card */}
      {reviewTxs.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-amber-200">
                {reviewTxs.length} transaction{reviewTxs.length > 1 ? 's' : ''} to check
              </span>
              <p className="text-xs text-amber-300/80 mt-0.5">
                Possible duplicates or unclear alerts. They're left out of reports until you check them.
              </p>
            </div>
          </div>
          <button
            onClick={onOpenReviewTab}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shrink-0 transition-colors"
          >
            Review
          </button>
        </div>
      )}

      {/* Affordability Warning Banner (if goal is unaffordable) */}
      {goal?.isUnaffordable && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs">
            <span className="font-bold text-rose-200">Budget Warning: Savings Goal is Unaffordable</span>
            <p className="text-rose-300/80 mt-1 leading-relaxed">
              Your monthly savings target ({formatMoney(goal.monthlySavingsNeeded, activeCurrency)}/mo) plus essential expenses ({formatMoney(goal.essentialExpenses, activeCurrency)}) exceeds your monthly income ({formatMoney(goal.monthlyIncome, activeCurrency)}) by <strong className="text-rose-100">{formatMoney(goal.monthlyDeficit, activeCurrency)}/month</strong>.
            </p>
            <button
              onClick={onOpenGoalsTab}
              className="mt-2 text-rose-200 hover:text-white underline font-semibold"
            >
              Adjust your deadline or savings target in Goals →
            </button>
          </div>
        </div>
      )}

      {/* Where it went */}
      <section className="glass-card rounded-2xl p-5" aria-labelledby="cats-heading">
        <div className="flex items-center justify-between">
          <h2 id="cats-heading" className="text-sm font-bold text-white">Where it went</h2>
          {onOpenReportsTab && (
            <button onClick={onOpenReportsTab} className="text-sm font-semibold text-emerald-300 hover:text-emerald-200 h-9 px-2">Reports</button>
          )}
        </div>
        {topCats.length === 0 ? (
          <p className="text-sm text-slate-400 mt-3">No spending recorded in {monthName} yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {topCats.map(([cat, amount]) => {
              const pct = Math.round((amount / catTotal) * 100);
              return (
                <li key={cat}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-slate-200 truncate">{cat}</span>
                    <span className="text-slate-100 font-semibold tabular-nums whitespace-nowrap">
                      {formatMoney(amount, activeCurrency)} <span className="text-slate-400 font-normal">· {pct}%</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.max(3, pct)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Last 14 days */}
      <section className="glass-card rounded-2xl p-5" aria-labelledby="days-heading">
        <div className="flex items-baseline justify-between">
          <h2 id="days-heading" className="text-sm font-bold text-white">Last 14 days</h2>
          <span className="text-xs text-slate-400">
            Biggest day {formatMoney(Math.max(...days.map(d => d.total)), activeCurrency)}
          </span>
        </div>
        <div className="mt-4 flex items-end gap-1 h-28" role="img" aria-label="Daily spending for the last 14 days">
          {days.map((d, i) => (
            <div key={d.iso} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <div
                className={`w-full rounded-t-md ${i === days.length - 1 ? 'bg-emerald-300' : d.total > 0 ? 'bg-emerald-500/70' : 'bg-slate-800'}`}
                style={{ height: d.total > 0 ? `${Math.max(6, (d.total / maxDay) * 100)}%` : '4px' }}
                title={`${formatDate(d.iso)}: ${formatMoney(d.total, activeCurrency)}`}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1 text-xs text-slate-400">
          {days.map((d, i) => (
            <span key={d.iso} className={`flex-1 text-center ${i === days.length - 1 ? 'text-emerald-300 font-semibold' : ''}`}>{d.weekday}</span>
          ))}
        </div>
      </section>

      {/* Recent */}
      <section className="glass-card rounded-2xl p-5" aria-labelledby="recent-heading">
        <div className="flex items-center justify-between mb-2">
          <h2 id="recent-heading" className="text-sm font-bold text-white">Recent</h2>
          {onOpenTransactionsTab && (
            <button onClick={onOpenTransactionsTab} className="text-sm font-semibold text-emerald-300 hover:text-emerald-200 h-9 px-2">See all</button>
          )}
        </div>
        {recentTxs.length === 0 ? (
          <p className="text-sm text-slate-400">Nothing confirmed in {activeCurrency} yet.</p>
        ) : (
          <div className="-mx-2">
            {recentTxs.slice(0, 5).map((tx) => (
              <TxRow key={tx.id} tx={tx} onEdit={onEditTx} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
