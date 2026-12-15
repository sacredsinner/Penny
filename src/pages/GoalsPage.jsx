import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney, CURRENCY_SYMBOLS } from '../utils/currency';
import { parseLocalDate } from '../utils/formatters';
import { categoryStyle } from '../utils/categoryStyle';
import { AlertTriangle, CheckCircle2, SlidersHorizontal, Sparkles, Info, Save, Wallet, PiggyBank, CalendarDays } from 'lucide-react';

const card = 'rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/75 dark:border-slate-800/90 shadow-2xs';
const field =
  'w-full pl-10 pr-3 h-11 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-sm font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 dark:focus:border-emerald-500';
const label = 'block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5';
const ENVELOPES = ['Groceries', 'Dining & Food', 'Shopping', 'Transport & Fuel', 'Subscriptions & Software'];

// A year from today, as a starting point when no deadline is saved yet
function defaultDeadline() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function MoneyInput({ id, value, onChange, symbol, ...rest }) {
  return (
    <div className="relative">
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-600 dark:text-slate-400">{symbol}</span>
      <input id={id} type="number" min="0" inputMode="numeric" value={value} onChange={onChange} className={field} {...rest} />
    </div>
  );
}

export function GoalsPage({ goal, transactions = [], onSaveGoal }) {
  const { activeCurrency } = useAuth();
  const symbol = (CURRENCY_SYMBOLS[activeCurrency] || activeCurrency).trim();

  const [monthlyIncome, setMonthlyIncome] = useState(goal?.monthlyIncome || 0);
  const [essentialExpenses, setEssentialExpenses] = useState(goal?.essentialExpenses || 0);
  const [savingsTarget, setSavingsTarget] = useState(goal?.savingsTarget || 0);
  const [currentSavings, setCurrentSavings] = useState(goal?.currentSavings || 0);
  const [deadline, setDeadline] = useState(goal?.deadline || defaultDeadline());
  const [categoryLimits, setCategoryLimits] = useState(goal?.savedCategoryLimits || {});
  const [tuning, setTuning] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (goal) {
      setMonthlyIncome(goal.monthlyIncome || 0);
      setEssentialExpenses(goal.essentialExpenses || 0);
      setSavingsTarget(goal.savingsTarget || 0);
      setCurrentSavings(goal.currentSavings || 0);
      setDeadline(goal.deadline || defaultDeadline());
      setCategoryLimits(goal.savedCategoryLimits || goal.suggestedLimits || {});
    }
  }, [goal]);

  // Live preview while typing
  const now = new Date();
  const targetDate = deadline ? parseLocalDate(deadline) : null;
  let monthsRemaining = 1;
  if (targetDate && !isNaN(targetDate.getTime())) {
    const diffMonths = (targetDate.getFullYear() - now.getFullYear()) * 12 + (targetDate.getMonth() - now.getMonth());
    monthsRemaining = Math.max(1, diffMonths <= 0 ? 1 : diffMonths);
  }
  const income = parseFloat(monthlyIncome) || 0;
  const essentials = parseFloat(essentialExpenses) || 0;
  const target = parseFloat(savingsTarget) || 0;
  const savedSoFar = parseFloat(currentSavings) || 0;
  const remainingSavingsNeeded = Math.max(0, target - savedSoFar);
  const monthlySavingsNeeded = Math.round((remainingSavingsNeeded / monthsRemaining) * 100) / 100;
  const baselineDiscretionary = income - essentials;
  const isUnaffordable = (income > 0 && monthlySavingsNeeded > baselineDiscretionary) || baselineDiscretionary < 0;
  const monthlyDeficit = isUnaffordable ? Math.max(0, Math.round((monthlySavingsNeeded - baselineDiscretionary) * 100) / 100) : 0;
  const goalPct = target > 0 ? Math.min(100, Math.round((savedSoFar / target) * 100)) : 0;

  // This month's spending (confirmed, active currency)
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthTxs = transactions.filter(t => t.status === 'confirmed' && (t.currency || 'NPR') === activeCurrency && (t.date || '').startsWith(ym));
  const spent = Math.max(0, monthTxs.reduce((s, t) => s + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0));
  const spentBy = {};
  monthTxs.filter(t => t.type === 'expense').forEach(t => { spentBy[t.category || 'General'] = (spentBy[t.category || 'General'] || 0) + t.amount; });

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate() + 1;
  const allowance = Math.max(0, income - monthlySavingsNeeded);
  const safeToSpend = allowance - spent;
  const usedPct = allowance > 0 ? Math.min(100, Math.round((spent / allowance) * 100)) : 0;
  const expectedPct = Math.round((now.getDate() / daysInMonth) * 100);
  const hasBudget = income > 0;
  const monthName = now.toLocaleDateString(undefined, { month: 'long' });

  const envelopes = [...new Set([...ENVELOPES, ...Object.keys(spentBy).filter(c => !['Income & Salary', 'Transfers & Repayments'].includes(c))])];
  const overCats = envelopes.filter(c => (Number(categoryLimits[c]) || 0) > 0 && (spentBy[c] || 0) / Number(categoryLimits[c]) >= 0.85);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);
    try {
      await onSaveGoal({
        monthlyIncome: income,
        essentialExpenses: essentials,
        savingsTarget: target,
        currentSavings: savedSoFar,
        deadline,
        // All zeros means "not set": save nothing so the suggested limits apply
        categoryLimits: Object.values(categoryLimits).some(v => Number(v) > 0) ? categoryLimits : {}
      });
      setSaveSuccess(true);
      setTuning(null);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      alert(`Couldn't save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const statusPill = !hasBudget
    ? { text: 'Not set', cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-300' }
    : usedPct <= expectedPct
    ? { text: 'On track', cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' }
    : { text: 'Spending fast', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl mx-auto">
      {/* Title */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Budget & goals</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">{monthName} · {daysLeft} day{daysLeft === 1 ? '' : 's'} left</p>
        </div>
        <span className={`h-8 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 ${statusPill.cls}`}>
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          {statusPill.text}
        </span>
      </div>

      {/* Safe to spend */}
      <section className="p-5 rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white shadow-lg shadow-indigo-600/15 space-y-4" aria-label="This month's budget">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-indigo-200">Safe to spend in {monthName}</p>
            <p className="text-3xl font-extrabold tabular-nums tracking-tight mt-0.5">
              {hasBudget ? formatMoney(Math.round(safeToSpend), activeCurrency) : '—'}
            </p>
          </div>
          {hasBudget && (
            <div className="text-right">
              <p className="text-xs font-medium text-indigo-200">Per day</p>
              <p className="text-sm font-extrabold tabular-nums text-emerald-300">
                {formatMoney(Math.max(0, Math.round(safeToSpend / daysLeft)), activeCurrency)}
              </p>
            </div>
          )}
        </div>
        {hasBudget ? (
          <>
            <div className="relative h-2.5 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-white" style={{ width: `${Math.max(2, usedPct)}%` }} />
              <div className="absolute top-0 bottom-0 w-0.5 bg-amber-300" style={{ left: `${expectedPct}%` }} title="Today" />
            </div>
            <div className="flex justify-between text-xs font-semibold text-indigo-100">
              <span>Spent {formatMoney(Math.round(spent), activeCurrency)} ({usedPct}%)</span>
              <span>Plan {formatMoney(Math.round(allowance), activeCurrency)}</span>
            </div>
          </>
        ) : (
          <p className="text-sm text-indigo-100">Add your monthly income below and Penny works out what you can safely spend.</p>
        )}
      </section>

      {/* Alerts */}
      {isUnaffordable && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
          <div className="text-xs">
            <p className="font-extrabold text-slate-900 dark:text-white">This goal doesn't fit your income</p>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              Saving {formatMoney(monthlySavingsNeeded, activeCurrency)} a month leaves you {formatMoney(monthlyDeficit, activeCurrency)} short after essentials. Move the deadline or lower the target.
            </p>
          </div>
        </div>
      )}
      {!isUnaffordable && overCats.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <div className="text-xs">
            <p className="font-extrabold text-slate-900 dark:text-white">{overCats.length} categor{overCats.length === 1 ? 'y is' : 'ies are'} near the limit</p>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">{overCats.join(', ')} used 85% or more of this month's limit.</p>
          </div>
        </div>
      )}

      {/* Envelopes */}
      <section aria-labelledby="env-heading" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 id="env-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Category limits</h2>
          <button
            type="button"
            onClick={() => goal?.suggestedLimits && setCategoryLimits(goal.suggestedLimits)}
            className="h-8 text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Use suggested
          </button>
        </div>
        {envelopes.map(cat => {
          const { icon: Icon, tone } = categoryStyle(cat);
          const limit = Number(categoryLimits[cat]) || 0;
          const used = spentBy[cat] || 0;
          const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;
          const leftAmt = limit - used;
          const tone2 = limit === 0 ? 'text-slate-500 dark:text-slate-400' : pct >= 100 ? 'text-rose-600 dark:text-rose-400' : pct >= 85 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400';
          const bar = pct >= 100 ? 'bg-rose-500' : pct >= 85 ? 'bg-amber-500' : 'bg-emerald-500';
          return (
            <div key={cat} className={`${card} p-3.5 space-y-2.5`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${tone}`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{cat}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatMoney(used, activeCurrency)}{limit > 0 ? ` of ${formatMoney(limit, activeCurrency)}` : ' spent · no limit'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {limit > 0 && (
                    <div className="text-right">
                      <p className={`text-sm font-extrabold tabular-nums ${tone2}`}>
                        {leftAmt >= 0 ? `${formatMoney(Math.round(leftAmt), activeCurrency)} left` : `${formatMoney(Math.round(-leftAmt), activeCurrency)} over`}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{pct}% used</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setTuning(tuning === cat ? null : cat)}
                    aria-label={`Change the ${cat} limit`}
                    aria-expanded={tuning === cat}
                    className={`w-9 h-9 rounded-xl grid place-items-center ${tuning === cat ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                  >
                    <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {limit > 0 && (
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
                </div>
              )}
              {tuning === cat && (
                <div className="flex items-center gap-2 pt-1">
                  <label htmlFor={`limit-${cat}`} className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Monthly limit</label>
                  <div className="flex-1">
                    <MoneyInput
                      id={`limit-${cat}`}
                      symbol={symbol}
                      value={categoryLimits[cat] ?? ''}
                      onChange={(e) => setCategoryLimits({ ...categoryLimits, [cat]: parseFloat(e.target.value) || 0 })}
                      placeholder="0"
                      autoFocus
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Monthly plan */}
      <section aria-labelledby="plan-heading" className={`${card} p-4 space-y-3.5`}>
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 grid place-items-center">
            <Wallet className="w-4 h-4" aria-hidden="true" />
          </span>
          <h2 id="plan-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Monthly plan</h2>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="g-income" className={label}>Income</label>
            <MoneyInput id="g-income" symbol={symbol} required value={monthlyIncome} onChange={(e) => setMonthlyIncome(e.target.value)} />
          </div>
          <div>
            <label htmlFor="g-ess" className={label}>Essentials</label>
            <MoneyInput id="g-ess" symbol={symbol} required value={essentialExpenses} onChange={(e) => setEssentialExpenses(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">Essentials are rent, bills, school fees and loan payments.</p>
      </section>

      {/* Savings goal */}
      <section aria-labelledby="goal-heading" className={`${card} p-4 space-y-3.5`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300 grid place-items-center">
              <PiggyBank className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2 id="goal-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Savings goal</h2>
          </div>
          {target > 0 && <span className="text-sm font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">{goalPct}%</span>}
        </div>
        {target > 0 && (
          <div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-500" style={{ width: `${Math.max(2, goalPct)}%` }} />
            </div>
            <div className="flex justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              <span>{formatMoney(savedSoFar, activeCurrency)} saved</span>
              <span>Goal {formatMoney(target, activeCurrency)}</span>
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="g-target" className={label}>Target</label>
            <MoneyInput id="g-target" symbol={symbol} required value={savingsTarget} onChange={(e) => setSavingsTarget(e.target.value)} />
          </div>
          <div>
            <label htmlFor="g-saved" className={label}>Saved so far</label>
            <MoneyInput id="g-saved" symbol={symbol} required value={currentSavings} onChange={(e) => setCurrentSavings(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="g-deadline" className={label}>By</label>
          <div className="relative">
            <CalendarDays className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input id="g-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={field} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            ['Still to save', formatMoney(remainingSavingsNeeded, activeCurrency), 'text-slate-900 dark:text-white'],
            ['Per month', formatMoney(Math.round(monthlySavingsNeeded), activeCurrency), isUnaffordable ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'],
            ['Months left', String(monthsRemaining), 'text-slate-900 dark:text-white']
          ].map(([k, v, cls]) => (
            <div key={k} className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 min-w-0">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{k}</p>
              <p className={`text-sm font-extrabold tabular-nums truncate ${cls}`}>{v}</p>
            </div>
          ))}
        </div>
      </section>

      <button
        type="submit"
        disabled={saving}
        className="w-full h-12 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {saveSuccess ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
        {saving ? 'Saving…' : saveSuccess ? 'Saved' : 'Save budget'}
      </button>

      <p className="flex items-start gap-2 px-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        Budgets use the alerts and entries in Penny, so cash spending only counts if you add it.
      </p>
    </form>
  );
}
