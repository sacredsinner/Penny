import React, { useState, useEffect, useRef } from 'react';
import { X, Check, CalendarDays, Hash, StickyNote, Trash2 } from 'lucide-react';
import { todayLocalIso } from '../utils/formatters';
import { CURRENCY_SYMBOLS } from '../utils/currency';
import { categoryStyle } from '../utils/categoryStyle';
import { suggestCategory } from '../../netlify/functions/utils/smsParser.js';

const CATEGORIES = [
  'Groceries',
  'Dining & Food',
  'Shopping',
  'Transport & Fuel',
  'Utilities & Bills',
  'Health & Fitness',
  'Subscriptions & Software',
  'Travel',
  'Fees & Banking',
  'Income & Salary',
  'Transfers & Repayments',
  'General'
];

// Short labels for the category tiles
const SHORT = {
  'Dining & Food': 'Dining',
  'Transport & Fuel': 'Transport',
  'Utilities & Bills': 'Bills',
  'Health & Fitness': 'Health',
  'Subscriptions & Software': 'Subs',
  'Fees & Banking': 'Fees',
  'Income & Salary': 'Income',
  'Transfers & Repayments': 'Transfers'
};

const TYPES = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'refund', label: 'Refund' }
];

const QUICK_AMOUNTS = { NPR: [100, 500, 1000, 5000], default: [10, 25, 50, 100] };

const field =
  'w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 dark:focus:border-emerald-500';
const label = 'flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5';

export function TransactionModal({ isOpen, onClose, onSave, onDelete, editingTx, defaultCurrency = 'NPR' }) {
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState(todayLocalIso());
  const [type, setType] = useState('expense');
  const [category, setCategory] = useState('General');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const categoryTouched = useRef(false);

  useEffect(() => {
    categoryTouched.current = Boolean(editingTx);
    if (editingTx) {
      setAmount(editingTx.amount || '');
      setCurrency(editingTx.currency || defaultCurrency);
      setMerchant(editingTx.merchant || '');
      setDate(editingTx.date || todayLocalIso());
      setType(editingTx.type || 'expense');
      setCategory(editingTx.category || 'General');
      setReferenceNumber(editingTx.referenceNumber || '');
      setNotes(editingTx.notes || '');
    } else {
      setAmount('');
      setCurrency(defaultCurrency);
      setMerchant('');
      setDate(todayLocalIso());
      setType('expense');
      setCategory('General');
      setReferenceNumber('');
      setNotes('');
    }
  }, [editingTx, defaultCurrency, isOpen]);

  // Escape closes the sheet (keyboard and switch users)
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Suggest a category from the merchant name (same rules as SMS imports),
  // until the user picks one themselves
  const handleMerchantChange = (e) => {
    const val = e.target.value;
    setMerchant(val);
    if (!categoryTouched.current && val.trim().length >= 3) {
      const suggested = suggestCategory(val, '');
      if (suggested && suggested !== 'General') setCategory(suggested);
    }
  };

  const chooseType = (id) => {
    setType(id);
    if (!categoryTouched.current) {
      if (id === 'income') setCategory('Income & Salary');
      else if (id === 'transfer') setCategory('Transfers & Repayments');
      else if (category === 'Income & Salary' || category === 'Transfers & Repayments') setCategory('General');
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
      alert('Please enter an amount above zero.');
      return;
    }

    setLoading(true);
    try {
      await onSave({
        amount: parseFloat(amount),
        currency: currency.toUpperCase(),
        merchant: merchant.trim() || 'Manual Entry',
        date,
        type,
        category,
        referenceNumber: referenceNumber.trim() || null,
        notes: notes.trim()
      });
      onClose();
    } catch (err) {
      alert(`Couldn't save: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const symbol = (CURRENCY_SYMBOLS[currency] || currency).trim();
  const quick = QUICK_AMOUNTS[currency] || QUICK_AMOUNTS.default;
  const typeLabel = TYPES.find(t => t.id === type)?.label.toLowerCase() || 'transaction';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-sheet-title"
        className="relative w-full sm:max-w-md max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 shadow-2xl p-5 pb-8 sm:pb-5 space-y-4 text-slate-900 dark:text-white safe-bottom"
      >
        <div className="mx-auto -mt-2 mb-1 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" aria-hidden="true" />

        {/* Title */}
        <div className="flex items-center justify-between">
          <div>
            <h2 id="tx-sheet-title" className="text-base font-extrabold">
              {editingTx ? 'Edit transaction' : 'New transaction'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {editingTx?.source === 'sms' ? 'Imported from an SMS alert' : 'Budgets and reports update right away'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 grid place-items-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Type */}
        <div className="grid grid-cols-4 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 text-xs font-bold" role="radiogroup" aria-label="Type">
          {TYPES.map(t => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={type === t.id}
              onClick={() => chooseType(t.id)}
              className={`h-9 rounded-xl transition-all ${
                type === t.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Amount */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0F131C] border border-slate-200/60 dark:border-slate-800/80 text-center">
          <div className="flex items-center justify-center gap-2">
            <label htmlFor="tx-amount" className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Amount</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              aria-label="Currency"
              className="h-8 text-xs font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 px-2 text-slate-700 dark:text-slate-300"
            >
              {['NPR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD'].map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="text-2xl font-extrabold text-slate-500 dark:text-slate-400">{symbol}</span>
            <input
              id="tx-amount"
              autoFocus={!editingTx}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              style={{ width: `${Math.min(10, Math.max(1, String(amount || '0').length)) + 0.6}ch` }}
              className="text-left text-4xl font-extrabold tabular-nums bg-transparent text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none"
            />
          </div>
          <div className="mt-2 flex justify-center gap-1.5">
            {quick.map(q => (
              <button
                key={q}
                type="button"
                onClick={() => setAmount(String(q))}
                className="px-2.5 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-xs font-bold tabular-nums text-slate-600 dark:text-slate-300 hover:border-indigo-400"
              >
                {symbol} {q.toLocaleString()}
              </button>
            ))}
          </div>
        </div>

        {/* Merchant */}
        <div>
          <label htmlFor="tx-merchant" className={label}>{type === 'income' ? 'From' : 'Merchant / payee'}</label>
          <input
            id="tx-merchant"
            type="text"
            required
            value={merchant}
            onChange={handleMerchantChange}
            placeholder="e.g. Bhatbhateni, Foodmandu, NTC"
            className={field}
          />
        </div>

        {/* Category tiles */}
        <fieldset>
          <legend className={label}>Category</legend>
          <div className="grid grid-cols-4 gap-2">
            {CATEGORIES.map(cat => {
              const { icon: Icon, tone } = categoryStyle(cat);
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => { categoryTouched.current = true; setCategory(cat); }}
                  className={`p-2 rounded-2xl border flex flex-col items-center gap-1 transition-all ${
                    selected
                      ? 'border-indigo-600 dark:border-emerald-400 bg-indigo-500/10 dark:bg-emerald-500/10'
                      : 'border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className={`w-8 h-8 rounded-xl grid place-items-center ${tone}`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="text-[11px] min-[380px]:text-xs font-semibold text-slate-700 dark:text-slate-300 truncate w-full text-center">{SHORT[cat] || cat}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Date & reference */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="tx-date" className={label}><CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />Date</label>
            <input id="tx-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          </div>
          <div>
            <label htmlFor="tx-ref" className={label}><Hash className="w-3.5 h-3.5" aria-hidden="true" />Ref / Txn ID</label>
            <input
              id="tx-ref"
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="Optional"
              className={field}
            />
          </div>
        </div>

        {/* Notes */}
        <div>
          <label htmlFor="tx-notes" className={label}><StickyNote className="w-3.5 h-3.5" aria-hidden="true" />Note</label>
          <input
            id="tx-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional"
            className={field}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Check className="w-4 h-4" aria-hidden="true" />
          {loading ? 'Saving…' : editingTx ? 'Save changes' : `Save ${typeLabel}`}
        </button>

        {editingTx && onDelete && (
          <button
            type="button"
            disabled={loading}
            onClick={async () => {
              if (!confirm(`Delete ${editingTx.merchant} (${symbol} ${Number(editingTx.amount).toLocaleString()})? This can't be undone.`)) return;
              setLoading(true);
              try {
                await onDelete(editingTx.id);
                onClose();
              } catch (err) {
                alert(`Couldn't delete: ${err.message}`);
              } finally {
                setLoading(false);
              }
            }}
            className="w-full h-11 rounded-2xl text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Delete transaction
          </button>
        )}
      </form>
    </div>
  );
}
