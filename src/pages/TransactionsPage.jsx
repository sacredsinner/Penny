import React, { useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney } from '../utils/currency';
import { parseLocalDate, todayLocalIso } from '../utils/formatters';
import { exportTransactionsToCsv } from '../utils/exportCsv';
import { TxRow } from '../components/TxRow';
import { Search, Download, Plus, X, SearchX } from 'lucide-react';

const CATEGORIES = [
  'All categories',
  'Groceries',
  'Dining & Food',
  'Utilities & Bills',
  'Subscriptions & Software',
  'Transport & Fuel',
  'Shopping',
  'Health & Fitness',
  'Travel',
  'Income & Salary',
  'Transfers & Repayments',
  'Fees & Banking',
  'General'
];

// Filter chips: type, or the review queue
const CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'expense', label: 'Expenses' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfers' },
  { id: 'refund', label: 'Refunds' },
  { id: 'review', label: 'To review' }
];

const pill = 'h-9 px-3 rounded-xl bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs focus:outline-none focus:border-indigo-500';

function dayLabel(iso) {
  const today = todayLocalIso();
  const d = parseLocalDate(iso);
  if (!d || isNaN(d)) return iso || 'No date';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yIso = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  if (iso === today) return 'Today';
  if (iso === yIso) return 'Yesterday';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

export function TransactionsPage({ transactions, onOpenAddModal, onEditTx, onDeleteTx }) {
  const { activeCurrency } = useAuth();
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [currencyFilter, setCurrencyFilter] = useState(activeCurrency);

  const reviewCount = transactions.filter(t => t.status === 'needs_review').length;

  const filteredTxs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter(t => {
      if (currencyFilter !== 'ALL' && (t.currency || 'NPR') !== currencyFilter) return false;
      if (chip === 'review') {
        if (t.status !== 'needs_review') return false;
      } else {
        if (t.status !== 'confirmed') return false;
        if (chip !== 'all' && t.type !== chip) return false;
      }
      if (categoryFilter !== 'All categories' && t.category !== categoryFilter) return false;
      if (q) {
        const hay = [t.merchant, t.referenceNumber, t.notes, t.category].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, chip, categoryFilter, currencyFilter]);

  // Group by day, newest first (the list is already sorted)
  const groups = useMemo(() => {
    const out = [];
    for (const tx of filteredTxs) {
      const last = out[out.length - 1];
      if (last && last.date === tx.date) last.items.push(tx);
      else out.push({ date: tx.date, items: [tx] });
    }
    return out;
  }, [filteredTxs]);

  const spentShown = filteredTxs.reduce((s, t) => s + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0);
  const filtersOn = search || chip !== 'all' || categoryFilter !== 'All categories';

  return (
    <div className="space-y-3.5">
      {/* Title */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Activity</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
            {filteredTxs.length} entr{filteredTxs.length === 1 ? 'y' : 'ies'}
            {spentShown > 0 && currencyFilter !== 'ALL' && <> · {formatMoney(spentShown, currencyFilter)} spent</>}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => exportTransactionsToCsv(filteredTxs)}
            aria-label="Export these transactions as CSV"
            title="Export CSV"
            className="w-9 h-9 rounded-xl bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 grid place-items-center text-slate-600 dark:text-slate-300 shadow-2xs hover:border-indigo-400"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            onClick={onOpenAddModal}
            className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            New
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search merchants, notes or Txn IDs"
          aria-label="Search transactions"
          className="w-full pl-10 pr-10 h-11 rounded-2xl bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 shadow-2xs focus:outline-none focus:border-indigo-500 dark:focus:border-emerald-500"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 grid place-items-center rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Filter chips */}
      <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="Filter">
        {CHIPS.map(c => {
          const active = chip === c.id;
          return (
            <button
              key={c.id}
              role="tab"
              aria-selected={active}
              onClick={() => setChip(c.id)}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-2xs'
                  : 'bg-white dark:bg-[#151A24] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800'
              }`}
            >
              {c.label}
              {c.id === 'review' && reviewCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold">{reviewCount}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Category" className={`${pill} flex-1 min-w-0`}>
          {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
        </select>
        <select value={currencyFilter} onChange={(e) => setCurrencyFilter(e.target.value)} aria-label="Currency" className={pill}>
          {['NPR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD'].map(c => <option key={c} value={c}>{c}</option>)}
          <option value="ALL">All currencies</option>
        </select>
      </div>

      {/* List, grouped by day */}
      {groups.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/75 dark:border-slate-800/90 shadow-2xs p-10 text-center">
          <span className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 grid place-items-center text-slate-400">
            <SearchX className="w-6 h-6" aria-hidden="true" />
          </span>
          <p className="text-sm font-bold text-slate-900 dark:text-white mt-3">
            {chip === 'review' ? 'Nothing to review' : 'No matching transactions'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {filtersOn ? 'Try another filter or search.' : 'Import your SMS or add one with the + button.'}
          </p>
          {filtersOn && (
            <button
              onClick={() => { setSearch(''); setChip('all'); setCategoryFilter('All categories'); }}
              className="mt-3 h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(g => {
            const daySpent = g.items.reduce((s, t) => s + (t.type === 'expense' ? t.amount : 0), 0);
            return (
              <section key={g.date || 'none'}>
                <div className="flex items-center justify-between px-1 mb-1.5">
                  <h2 className="text-xs font-bold text-slate-600 dark:text-slate-400">{dayLabel(g.date)}</h2>
                  {daySpent > 0 && (
                    <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-400">
                      −{formatMoney(daySpent, g.items[0].currency)}
                    </span>
                  )}
                </div>
                <div className="rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/75 dark:border-slate-800/90 shadow-2xs divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
                  {g.items.map(tx => (
                    <TxRow key={tx.id} tx={tx} onEdit={onEditTx} showSource showDate={false} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
