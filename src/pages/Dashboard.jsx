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

  return (
    <div className="space-y-6 pb-20">
      {/* Metric Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Net Cash Flow */}
        <div className="glass-card p-4 rounded-2xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold">Net Cash Flow</span>
            <div className={`p-1.5 rounded-lg ${currencyReport.netCashFlow >= 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight">
            <span className={currencyReport.netCashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {formatMoney(currencyReport.netCashFlow, activeCurrency)}
            </span>
          </div>
          <span className="text-xs text-slate-400 mt-1 block">
            {currencyReport.netCashFlow >= 0 ? 'Surplus this period' : 'Deficit this period'}
          </span>
        </div>

        {/* Total Expenses */}
        <div className="glass-card p-4 rounded-2xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold">Total Expenses</span>
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-rose-400 tracking-tight">
            {formatMoney(currencyReport.totalExpenses, activeCurrency)}
          </div>
          <span className="text-xs text-slate-400 mt-1 block">
            {currencyReport.totalRefunds > 0 ? `Net after ${formatMoney(currencyReport.totalRefunds, activeCurrency)} refunds` : 'Active spending'}
          </span>
        </div>

        {/* Total Income */}
        <div className="glass-card p-4 rounded-2xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold">Total Income</span>
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 tracking-tight">
            {formatMoney(currencyReport.totalIncome, activeCurrency)}
          </div>
          <span className="text-xs text-slate-400 mt-1 block">
            Deposits & earnings
          </span>
        </div>

        {/* Savings Goal Status */}
        <div
          onClick={onOpenGoalsTab}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:border-slate-600 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold">Discretionary Budget</span>
            <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400">
              <Target className="w-4 h-4" />
            </div>
          </div>
          {goal?.monthlyIncome > 0 ? (
            <>
              <div className="text-xl sm:text-2xl font-extrabold text-indigo-400 tracking-tight">
                {formatMoney(goal.remainingDiscretionaryBudget || 0, activeCurrency)}
              </div>
              <span className="text-xs text-slate-400 mt-1 block truncate">
                {goal.isUnaffordable ? '⚠️ Goal exceeds income' : `${goal.monthsRemaining || 0} month${goal.monthsRemaining === 1 ? '' : 's'} left`}
              </span>
            </>
          ) : (
            <>
              <div className="text-base font-bold text-indigo-300 mt-1">Set a budget</div>
              <span className="text-xs text-slate-400 mt-1 block">Add your income in Goals →</span>
            </>
          )}
        </div>
      </div>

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

      {/* Recent Transactions List */}
      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-white">Recent Activity ({activeCurrency})</h2>
            <p className="text-xs text-slate-400">From your SMS alerts and manual entries</p>
          </div>
          <button
            onClick={onOpenAddModal}
            className="shrink-0 flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-sm font-bold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {recentTxs.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-xl border border-dashed border-slate-800">
            <div className="w-12 h-12 mx-auto rounded-full bg-slate-900 flex items-center justify-center text-slate-400 mb-3">
              <Wallet className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-slate-300">No transactions recorded yet</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Import your MBL, eSewa or Khalti SMS alerts, or add a transaction yourself.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                onClick={onOpenSmsModal}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Import SMS
              </button>
              <button
                onClick={onOpenAddModal}
                className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-semibold"
              >
                Add Manual
              </button>
            </div>
          </div>
        ) : (
          <div className="-mx-2">
            {recentTxs.map((tx) => (
              <TxRow key={tx.id} tx={tx} onEdit={onEditTx} />
            ))}
          </div>
        )}
      </div>

      {/* Data Coverage Disclaimer */}
      <div className="p-3.5 rounded-xl bg-slate-900/50 border border-slate-800 text-center">
        <p className="text-xs text-slate-400 leading-relaxed">
          <strong>Notice:</strong> Reports cover your imported SMS alerts and manual entries. Cash transactions, unlinked bank accounts, or alerts outside your import filters may not be included.
        </p>
      </div>
    </div>
  );
}
