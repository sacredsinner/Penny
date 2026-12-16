import React from 'react';
import { Trash2 } from 'lucide-react';
import { formatMoney } from '../utils/currency';
import { formatDate, parseLocalDate } from '../utils/formatters';
import { categoryStyle } from '../utils/categoryStyle';

const SOURCE_LABELS = { MBL: 'MBL', ESEWA: 'eSewa', KHALTI: 'Khalti' };

// Expenses read in the normal text colour with a minus sign; money in is green
const AMOUNT = {
  income: { cls: 'text-emerald-700 dark:text-emerald-400', sign: '+' },
  refund: { cls: 'text-emerald-700 dark:text-emerald-400', sign: '+' },
  transfer: { cls: 'text-sky-700 dark:text-sky-400', sign: '' },
  expense: { cls: 'text-slate-900 dark:text-white', sign: '−' }
};

/**
 * One transaction line (Aurea ledger row): tinted category icon · merchant /
 * date · category · source · amount. The whole row opens the editor; delete
 * is an optional trailing button.
 */
export function TxRow({ tx, onEdit, onDelete, showSource = false, showDate = true }) {
  const amt = AMOUNT[tx.type] || AMOUNT.expense;
  const { icon: Icon, tone } = categoryStyle(tx.type === 'transfer' ? 'Transfers & Repayments' : tx.category);
  const sourceLabel = tx.source === 'sms' ? (SOURCE_LABELS[tx.smsSource] || tx.smsSender || 'SMS') : null;

  // Date first so it never gets cut off; drop the year for this year's entries
  const shortDate = (() => {
    const d = parseLocalDate(tx.date);
    if (!d || isNaN(d)) return formatDate(tx.date);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  })();
  const meta = [showDate && shortDate, tx.category || 'General', showSource && sourceLabel].filter(Boolean).join(' · ');
  const money = `${amt.sign}${formatMoney(tx.amount, tx.currency)}`;

  return (
    <div className="flex items-center hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
      <button
        type="button"
        onClick={() => onEdit?.(tx)}
        className="flex-1 min-w-0 flex items-center gap-3 p-3.5 text-left touch-press"
      >
        <span className={`w-10 h-10 rounded-2xl grid place-items-center shrink-0 ${tone}`}>
          <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{tx.merchant}</span>
            {tx.source === 'demo' && (
              <span className="shrink-0 text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-500/15 px-1.5 rounded-md">Demo</span>
            )}
            {tx.status === 'needs_review' && (
              <span className="shrink-0 text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-500/15 px-1.5 rounded-md">Review</span>
            )}
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{meta}</span>
        </span>
        <span className="text-right shrink-0">
          <span className={`block text-sm font-extrabold tabular-nums whitespace-nowrap ${amt.cls}`}>{money}</span>
          {(tx.type === 'transfer' || tx.type === 'refund') && (
            <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 capitalize">{tx.type}</span>
          )}
        </span>
        <span className="sr-only">, edit</span>
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={() => {
            if (confirm(`Delete ${tx.merchant} (${formatMoney(tx.amount, tx.currency)})?`)) onDelete(tx.id);
          }}
          className="w-10 h-10 mr-1.5 grid place-items-center rounded-full text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
          aria-label={`Delete ${tx.merchant}`}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
