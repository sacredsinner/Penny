import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney } from '../utils/currency';
import { exportTransactionsToCsv } from '../utils/exportCsv';
import { categoryStyle, CHART_COLORS } from '../utils/categoryStyle';
import { Download, Info, ArrowLeftRight } from 'lucide-react';

const card = 'rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/75 dark:border-slate-800/90 shadow-2xs';
const PERIODS = [
  { id: 3, label: '3M' },
  { id: 6, label: '6M' },
  { id: 12, label: '1Y' }
];

const monthShort = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short' });
};

/** Rs 45k style labels for tight spaces. */
function compact(amount, currency) {
  const sym = currency === 'NPR' ? 'Rs ' : '';
  const abs = Math.abs(amount);
  const s = abs >= 1e7 ? `${+(abs / 1e7).toFixed(1)}Cr` : abs >= 1e5 ? `${+(abs / 1e5).toFixed(1)}L` : abs >= 1e3 ? `${+(abs / 1e3).toFixed(1)}k` : `${Math.round(abs)}`;
  return `${amount < 0 ? '−' : ''}${sym}${s}`;
}

/** Last n calendar months ending this month, filled from the report. */
function lastMonths(trends, n) {
  const byKey = Object.fromEntries((trends || []).map(t => [t.month, t]));
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const t = byKey[key] || {};
    return { key, income: t.income || 0, expenses: Math.max(0, (t.expenses || 0) - (t.refunds || 0)) };
  });
}

/** Income area + spending dashed line, drawn in a fixed viewBox that stretches to the card. */
function CashFlowChart({ months, currency }) {
  const W = 300;
  const H = 120;
  const max = Math.max(1, ...months.map(m => Math.max(m.income, m.expenses)));
  const x = (i) => (months.length === 1 ? W / 2 : (i / (months.length - 1)) * W);
  const y = (v) => H - 6 - (v / max) * (H - 16);
  const line = (key) => months.map((m, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(m[key]).toFixed(1)}`).join(' ');
  const area = `${line('income')} L${x(months.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;
  const last = months[months.length - 1];

  return (
    <div>
      <div className="relative h-36">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map(f => (
            <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="stroke-slate-100 dark:stroke-slate-800" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area} fill="url(#incomeFill)" />
          <path d={line('income')} fill="none" stroke="#10B981" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <path d={line('expenses')} fill="none" stroke="#4F46E5" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        {/* End-point dots (HTML so they stay round when the chart stretches) */}
        {['income', 'expenses'].map(k => (
          <span
            key={k}
            className={`absolute w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#151A24] ${k === 'income' ? 'bg-emerald-500' : 'bg-indigo-600'}`}
            style={{ left: `calc(${(x(months.length - 1) / W) * 100}% - 5px)`, top: `calc(${(y(last[k]) / H) * 100}% - 5px)` }}
            aria-hidden="true"
          />
        ))}
      </div>
      <div className="flex justify-between mt-2 text-xs text-slate-500 dark:text-slate-400">
        {months.map((m, i) => (
          <span key={m.key} className={i === months.length - 1 ? 'font-bold text-slate-900 dark:text-white' : ''}>{monthShort(m.key)}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Income and spending by month</caption>
        <thead><tr><th>Month</th><th>Income</th><th>Spending</th></tr></thead>
        <tbody>
          {months.map(m => (
            <tr key={m.key}><td>{monthShort(m.key)}</td><td>{formatMoney(m.income, currency)}</td><td>{formatMoney(m.expenses, currency)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ring chart: one arc per category. */
function Donut({ parts, total, currency }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative w-40 h-40 shrink-0">
      <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="70" cy="70" r={r} fill="none" className="stroke-slate-100 dark:stroke-slate-800" strokeWidth="16" />
        {parts.map(p => {
          const len = (p.value / total) * c;
          const gap = parts.length > 1 ? Math.min(3, len / 3) : 0;
          const el = (
            <circle
              key={p.label}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth="16"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total spend</p>
          <p className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">{compact(total, currency)}</p>
        </div>
      </div>
    </div>
  );
}

export function ReportsPage({ reports, transactions }) {
  const { activeCurrency } = useAuth();
  const [period, setPeriod] = useState(6);

  const currenciesAvailable = Object.keys(reports || {});
  const currency = currenciesAvailable.includes(activeCurrency) ? activeCurrency : (currenciesAvailable[0] || activeCurrency || 'NPR');
  const rep = reports?.[currency] || { totalExpenses: 0, totalIncome: 0, netCashFlow: 0, totalRefunds: 0, totalTransfers: 0, byCategory: {}, monthlyTrends: [] };

  const months = lastMonths(rep.monthlyTrends, period);
  const inflow = months.reduce((s, m) => s + m.income, 0);
  const outflow = months.reduce((s, m) => s + m.expenses, 0);
  const netSaved = inflow - outflow;
  const savingsRate = inflow > 0 ? Math.round((netSaved / inflow) * 100) : null;
  const hasTrend = months.some(m => m.income || m.expenses);

  const cats = Object.entries(rep.byCategory || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const catTotal = cats.reduce((s, [, v]) => s + v, 0);
  const parts = cats.map(([label, value], i) => ({ label, value, color: categoryStyle(label).color || CHART_COLORS[i % CHART_COLORS.length] }));

  const handleExport = () => {
    exportTransactionsToCsv(transactions.filter(t => (t.currency || 'NPR') === currency && t.status === 'confirmed'));
  };

  return (
    <div className="space-y-4">
      {/* Title + period */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Reports</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">Cash flow and where your money goes · {currency}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold" role="radiogroup" aria-label="Period">
            {PERIODS.map(p => (
              <button
                key={p.id}
                role="radio"
                aria-checked={period === p.id}
                onClick={() => setPeriod(p.id)}
                className={`h-8 px-2.5 rounded-lg transition-all ${period === p.id ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            onClick={handleExport}
            aria-label="Export CSV"
            title="Export CSV"
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 grid place-items-center text-slate-600 dark:text-slate-300 shadow-2xs"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Inflow / outflow / saved */}
      <div className="grid grid-cols-3 gap-2">
        <div className={`${card} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Inflow</p>
          <p className="text-[15px] min-[380px]:text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">{compact(inflow, currency)}</p>
        </div>
        <div className={`${card} p-3`}>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Outflow</p>
          <p className="text-[15px] min-[380px]:text-base font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5 truncate">{compact(outflow, currency)}</p>
        </div>
        <div className={`p-3 rounded-3xl border ${netSaved >= 0 ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-rose-500/10 border-rose-500/25'}`}>
          <p className={`text-[11px] font-bold uppercase tracking-wider ${netSaved >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>Net saved</p>
          <p className={`text-[15px] min-[380px]:text-base font-extrabold tabular-nums mt-0.5 truncate ${netSaved >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
            {netSaved >= 0 ? '+' : ''}{compact(netSaved, currency)}
          </p>
        </div>
      </div>

      {/* Cash flow */}
      <section aria-labelledby="flow-heading" className={`${card} p-4`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="flow-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Income vs spending</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {savingsRate !== null ? `You kept ${savingsRate}% of what came in` : 'No income recorded in this period'}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 text-xs font-semibold shrink-0">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><span className="w-2 h-2 rounded-full bg-emerald-500" />Income</span>
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><span className="w-2 h-2 rounded-full bg-indigo-600" />Spending</span>
          </div>
        </div>
        <div className="mt-3 flex items-baseline justify-between text-xs">
          <span className="font-semibold text-slate-500 dark:text-slate-400">{monthShort(months[months.length - 1].key)}</span>
          <span className="font-bold tabular-nums text-slate-900 dark:text-white">
            {formatMoney(months[months.length - 1].income, currency)}
            <span className="text-indigo-600 dark:text-indigo-400"> · out {formatMoney(months[months.length - 1].expenses, currency)}</span>
          </span>
        </div>
        <div className="mt-3">
          {hasTrend ? (
            <CashFlowChart months={months} currency={currency} />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No transactions in this period yet.</p>
          )}
        </div>
      </section>

      {/* Spending breakdown */}
      <section aria-labelledby="mix-heading" className={`${card} p-4`}>
        <h2 id="mix-heading" className="text-sm font-extrabold text-slate-900 dark:text-white">Spending breakdown</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">All confirmed spending in {currency}</p>
        {parts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No spending recorded yet.</p>
        ) : (
          <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
            <Donut parts={parts} total={catTotal} currency={currency} />
            <ul className="w-full space-y-2.5">
              {parts.map(p => {
                const pct = Math.round((p.value / catTotal) * 100);
                return (
                  <li key={p.label} className="flex items-center gap-2.5 text-sm">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} aria-hidden="true" />
                    <span className="flex-1 min-w-0 truncate font-semibold text-slate-700 dark:text-slate-200">{p.label}</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400 text-xs font-semibold">{pct}%</span>
                    <span className="w-24 text-right tabular-nums font-extrabold text-slate-900 dark:text-white whitespace-nowrap">{formatMoney(p.value, currency)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Transfers and coverage */}
      <div className={`${card} p-4 flex items-start gap-3`}>
        <span className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 grid place-items-center shrink-0">
          <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
        </span>
        <div className="text-xs">
          <p className="font-extrabold text-slate-900 dark:text-white">
            {formatMoney(rep.totalTransfers || 0, currency)} in transfers and wallet loads
          </p>
          <p className="text-slate-500 dark:text-slate-400 mt-0.5">Moving money between your own accounts isn't counted as spending.</p>
        </div>
      </div>

      <p className="flex items-start gap-2 px-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        Reports cover imported SMS alerts and manual entries. Cash and accounts that don't send SMS to this phone aren't included.
      </p>
    </div>
  );
}
