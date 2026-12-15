import React from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Trash2 } from 'lucide-react';
import { formatMoney } from '../utils/currency';
import { formatDate, parseLocalDate } from '../utils/formatters';

const SOURCE_LABELS = { MBL: 'MBL', ESEWA: 'eSewa', KHALTI: 'Khalti' };

const TONES = {
  income: { icon: 'bg-emerald-500/15 text-emerald-400', amount: 'text-emerald-400', sign: '+' },
  refund: { icon: 'bg-amber-500/15 text-amber-400', amount: 'text-amber-400', sign: '+' },
  transfer: { icon: 'bg-sky-500/15 text-sky-400', amount: 'text-sky-400', sign: '' },
  expense: { icon: 'bg-rose-500/15 text-rose-400', amount: 'text-rose-300', sign: '-' },
};

/**
 * One compact transaction line: icon · merchant / category · date · amount.
 * The whole row opens the editor; delete is an optional trailing button.
 */
export function TxRow({ tx, onEdit, onDelete, showSource = false }) {
  const tone = TONES[tx.type] || TONES.expense;
  const Icon = tx.type === 'transfer' ? ArrowLeftRight : (tx.type === 'income' || tx.type === 'refund') ? ArrowDownLeft : ArrowUpRight;
  const sourceLabel = tx.source === 'sms' ? (SOURCE_LABELS[tx.smsSource] || 'SMS') : null;

  // Date first so it never gets cut off; drop the year for this year's entries
  const shortDate = (() => {
    const d = parseLocalDate(tx.date);
    if (!d || isNaN(d)) return formatDate(tx.date);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  })();
  const meta = [
    shortDate,
    tx.category || 'General',
    showSource && sourceLabel,
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex items-center gap-1 pr-1 hover:bg-slate-800/40 rounded-xl transition-colors">
      <button
        type="button"
        onClick={() => onEdit?.(tx)}
        className="flex-1 min-w-0 flex items-center gap-3 py-3 pl-2 text-left touch-press"
        aria-label={`${tx.merchant}, ${tone.sign}${formatMoney(tx.amount, tx.currency)}, ${meta}. Edit`}
      >
        <span className={`w-10 h-10 rounded-full grid place-items-center shrink-0 ${tone.icon}`}>
          <Icon className="w-4 h-4" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-white truncate">{tx.merchant}</span>
            {tx.source === 'demo' && (
              <span className="shrink-0 text-xs font-semibold text-amber-300 bg-amber-500/15 px-1.5 rounded">Demo</span>
            )}
            {tx.status === 'needs_review' && (
              <span className="shrink-0 text-xs font-semibold text-amber-300 bg-amber-500/15 px-1.5 rounded">Review</span>
            )}
          </span>
          <span className="block text-xs text-slate-400 truncate mt-0.5">{meta}</span>
        </span>
        <span className="text-right shrink-0">
          <span className={`block text-sm font-bold tabular-nums whitespace-nowrap ${tone.amount}`}>
            {tone.sign}{formatMoney(tx.amount, tx.currency)}
          </span>
          {(tx.type === 'transfer' || tx.type === 'refund') && (
            <span className="block text-xs text-slate-400 capitalize">{tx.type}</span>
          )}
        </span>
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={() => {
            if (confirm(`Delete ${tx.merchant} (${formatMoney(tx.amount, tx.currency)})?`)) onDelete(tx.id);
          }}
          className="w-10 h-10 grid place-items-center rounded-full text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
          aria-label={`Delete ${tx.merchant}`}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
