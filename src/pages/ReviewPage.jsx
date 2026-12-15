import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney } from '../utils/currency';
import { formatDate } from '../utils/formatters';
import { CategoryBadge } from '../components/CategoryBadge';
import {
  AlertCircle,
  Check,
  Edit2,
  Trash2,
  AlertTriangle,
  Mail,
  ShieldCheck,
  Sparkles
} from 'lucide-react';

export function ReviewPage({
  transactions,
  onApproveTx,
  onEditTx,
  onDeleteTx
}) {
  const { activeCurrency } = useAuth();
  const [processingId, setProcessingId] = useState(null);

  const reviewItems = transactions.filter(t => t.status === 'needs_review');

  // The confirmed transaction a possible duplicate matches
  const findOriginal = (tx) => transactions.find(t =>
    t.id !== tx.id && t.status === 'confirmed' && t.date === tx.date &&
    Math.abs(t.amount - tx.amount) < 0.01 && (t.currency || 'NPR') === (tx.currency || 'NPR') &&
    (t.merchant || '').toLowerCase() === (tx.merchant || '').toLowerCase()
  );

  const handleApprove = async (tx) => {
    setProcessingId(tx.id);
    try {
      await onApproveTx(tx.id);
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (tx) => {
    if (confirm(`Delete this ${formatMoney(tx.amount, tx.currency)} entry for ${tx.merchant}?`)) {
      setProcessingId(tx.id);
      try {
        await onDeleteTx(tx.id);
      } finally {
        setProcessingId(null);
      }
    }
  };

  return (
    <div className="space-y-6 pb-24">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Review</h1>
          {reviewItems.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
              {reviewItems.length} to check
            </span>
          )}
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
          Alerts Penny wasn't sure about. They don't count in reports until you keep them.
        </p>
      </div>

      {reviewItems.length === 0 ? (
        <div className="glass-card rounded-3xl p-12 text-center">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-3">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">All caught up</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Any alert Penny isn't sure about, like a possible duplicate, will show up here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviewItems.map((tx) => {
            const isProcessing = processingId === tx.id;
            const match = tx.isPossibleDuplicate ? findOriginal(tx) : null;
            const sign = tx.type === 'income' || tx.type === 'refund' ? '+' : tx.type === 'transfer' ? '' : '-';
            return (
              <div key={tx.id} className="glass-card rounded-3xl border-amber-500/30 overflow-hidden">
                {/* Why it's here */}
                <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-sm font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  {tx.isPossibleDuplicate ? 'Possible duplicate' : 'Please check the details'}
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-slate-900 dark:text-white truncate">{tx.merchant}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatDate(tx.date)} · {tx.category || 'General'} · <span className="capitalize">{tx.type}</span>
                      </p>
                    </div>
                    <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                      {sign}{formatMoney(tx.amount, tx.currency)}
                    </p>
                  </div>

                  {match && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 rounded-lg px-3 py-2">
                      Same date, amount and merchant as <strong className="text-slate-900 dark:text-white">{match.merchant}</strong>, {formatMoney(match.amount, match.currency)} on {formatDate(match.date)}, already in Activity.
                    </p>
                  )}

                  {tx.rawSubject && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/70 rounded-lg px-3 py-2 break-words leading-relaxed">
                      “{tx.rawSubject}”
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      onClick={() => handleReject(tx)}
                      disabled={isProcessing}
                      className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      Delete
                    </button>
                    <button
                      onClick={() => onEditTx(tx)}
                      disabled={isProcessing}
                      className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Edit2 className="w-4 h-4" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      onClick={() => handleApprove(tx)}
                      disabled={isProcessing}
                      className="h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      {isProcessing ? 'Saving…' : 'Keep'}
                    </button>
                  </div>
                  {tx.isPossibleDuplicate && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Keep it if you really paid twice; delete it if it's the same payment.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
