import React, { useState, useEffect, useRef } from 'react';
import { smsService } from '../services/smsService';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { SMS_SOURCES } from '../../netlify/functions/utils/smsSources.js';
import {
  X,
  MessageSquare,
  Check,
  Smartphone,
  RefreshCw,
  Send,
  AlertTriangle,
  ChevronDown,
  Copy
} from 'lucide-react';

// Sender name used for pasted messages of each source
const PASTE_SENDERS = { MBL: 'MBL_ALERT', ESEWA: 'eSewa', KHALTI: 'KHALTI' };

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

function shortDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function resultHeadline(r) {
  if (r.reread) return `Re-read ${plural(r.fromYourSources, 'alert')}`;
  return r.imported > 0 ? `Imported ${plural(r.imported, 'new transaction')}` : 'No new transactions found';
}

function resultDetail(r) {
  const parts = [`${plural(r.scanned, 'message')} checked`, `${r.fromYourSources.toLocaleString()} from your sources`];
  if (r.reread) {
    parts.push(`${r.changed.toLocaleString()} corrected`);
    if (r.updated - r.changed) parts.push(`${(r.updated - r.changed).toLocaleString()} already right`);
    if (r.imported) parts.push(`${r.imported.toLocaleString()} new`);
    if (r.removed) parts.push(`${r.removed.toLocaleString()} removed`);
    if (r.alreadyImported) parts.push(`${r.alreadyImported.toLocaleString()} kept as they were`);
  } else if (r.alreadyImported) {
    parts.push(`${r.alreadyImported.toLocaleString()} already imported`);
  }
  if (r.ignored) parts.push(`${r.ignored.toLocaleString()} skipped`);
  return parts.join(' · ');
}

export function SmsSyncModal({ isOpen, onClose, onSyncComplete, onOpenSettings }) {
  const { user, refreshUser } = useAuth();
  const smsConfig = user?.smsConfig;
  const enabled = (smsConfig?.enabledSources || []);
  const customSenders = smsConfig?.customSenders || [];

  const [loading, setLoading] = useState(false);
  const [pastedSms, setPastedSms] = useState('');
  const [pasteSource, setPasteSource] = useState(enabled[0] || customSenders[0] || '');
  const [result, setResult] = useState(null);
  const [progress, setProgress] = useState(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const [copied, setCopied] = useState(null);
  const dialogRef = useRef(null);

  // Escape closes the sheet; focus moves into it for screen readers
  useEffect(() => {
    if (!isOpen) return undefined;
    dialogRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const nothingEnabled = enabled.length === 0 && customSenders.length === 0;

  const finish = async (res) => {
    setResult(res);
    setShowSkipped(false);
    await refreshUser();
    if (onSyncComplete) onSyncComplete();
  };

  const copySkipped = async (item, index) => {
    try {
      await navigator.clipboard.writeText(`${item.sender}: ${item.body}`);
      setCopied(index);
      setTimeout(() => setCopied(c => (c === index ? null : c)), 1500);
    } catch {
      alert('Could not copy. Press and hold the text to select it instead.');
    }
  };

  const handleScanDeviceSms = async ({ reread = false } = {}) => {
    if (reread && !confirm(
      'Read your imported alerts again with Penny\'s latest rules?\n\n' +
      'This fixes amounts, names, types and categories on alerts imported earlier. ' +
      'Transactions you edited or approved stay as they are.'
    )) return;
    setResult(null);

    // Explain first, before Android shows its permission prompt
    const state = await smsService.checkPermission().catch(() => 'prompt');
    if (state === 'denied') {
      if (confirm('SMS permission is turned off for Penny. Open Penny\'s settings to allow it (Permissions → SMS → Allow)?')) {
        smsService.openAppSettings();
      }
      return;
    }
    if (state !== 'granted') {
      const ok = confirm(
        'Penny will ask Android for permission to read SMS.\n\n' +
        'It only uses messages from the senders you chose in Settings (MBL, eSewa, Khalti). ' +
        'Everything else, including OTPs and personal texts, stays on your phone.'
      );
      if (!ok) return;
    }

    setLoading(true);
    try {
      await finish(await smsService.scanAndImport(smsConfig, { onProgress: setProgress, reread }));
    } catch (err) {
      if (err?.code === 'PERMISSION_DENIED_PERMANENTLY') {
        if (confirm('SMS permission is turned off for Penny. Open Penny\'s settings to allow it?')) {
          smsService.openAppSettings();
        }
      } else if (err?.code === 'PERMISSION_DENIED') {
        alert('Penny can\'t import alerts without SMS permission. You can still paste an alert below.');
      } else {
        alert(`SMS scan failed: ${err.message}`);
      }
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  const handleAddSender = async (sender) => {
    try {
      await api.sms.saveConfig({ customSenders: [...customSenders, sender] });
      await refreshUser();
    } catch (err) {
      alert(`Could not add ${sender}: ${err.message}`);
    }
  };

  const handleImportPasted = async (e) => {
    e.preventDefault();
    if (!pastedSms.trim() || !pasteSource) return;
    setLoading(true);
    setResult(null);
    try {
      const sender = PASTE_SENDERS[pasteSource] || pasteSource;
      // Several messages can be pasted at once, separated by a blank line
      const messages = pastedSms.split(/\n\s*\n/).map((text, i) => ({
        id: `paste_${Date.now()}_${i}`,
        sender,
        body: text.trim(),
        date: Date.now()
      })).filter(m => m.body);
      await finish(await smsService.importPasted(messages, smsConfig));
      setPastedSms('');
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadDemo = async () => {
    setLoading(true);
    setResult(null);
    try {
      await finish(await api.sms.demo());
    } catch (err) {
      alert(`Demo import failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const sourceOptions = [
    ...SMS_SOURCES.filter(s => enabled.includes(s.id)).map(s => ({ value: s.id, label: s.shortLabel })),
    ...customSenders.map(c => ({ value: c, label: c }))
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Import from SMS" className="relative w-full sm:max-w-lg focus:outline-none max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800 shadow-2xl p-5 pb-8 sm:pb-5 text-slate-800 dark:text-slate-100 safe-bottom">
        <div className="mx-auto -mt-2 mb-3 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between pb-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl grid place-items-center bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <MessageSquare className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Import from SMS</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reading: {[...SMS_SOURCES.filter(s => enabled.includes(s.id)).map(s => s.shortLabel), ...customSenders].join(', ') || 'no sources'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 grid place-items-center text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {nothingEnabled && (
          <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              All SMS sources are switched off.{' '}
              {onOpenSettings && <button className="underline font-semibold" onClick={onOpenSettings}>Choose sources in Settings</button>}
            </span>
          </div>
        )}

        {/* Native scan */}
        {smsService.isAvailable() ? (
          <div className="my-4">
            <button
              onClick={() => handleScanDeviceSms()}
              disabled={loading || nothingEnabled}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-600 to-sky-500 hover:from-indigo-500 hover:to-sky-400 text-white font-bold text-sm shadow-lg shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {!loading
                ? 'Scan SMS inbox'
                : progress?.phase === 'importing'
                ? `Importing ${progress.done.toLocaleString()} of ${progress.total.toLocaleString()} alerts...`
                : progress?.phase === 'reading'
                ? `Reading SMS ${progress.done.toLocaleString()} of ${progress.total.toLocaleString()}...`
                : 'Reading your SMS...'}
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Checks every message in your inbox and keeps only alerts from the sources above. Already-imported ones are skipped.
            </p>
            <button
              type="button"
              onClick={() => handleScanDeviceSms({ reread: true })}
              disabled={loading || nothingEnabled}
              className="mt-3 w-full h-11 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Re-read imported alerts
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Reads alerts you imported before with the latest rules. Anything you edited or approved stays as it is.
            </p>
          </div>
        ) : user?.isLocal ? null : (
          <div className="my-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-sky-700 dark:text-sky-400">
              <Smartphone className="w-4 h-4" />
              <span>New alerts can arrive automatically</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 text-xs">
              Set up <strong className="text-slate-700 dark:text-slate-200">Auto-forward from your phone</strong> in{' '}
              {onOpenSettings ? <button className="underline" onClick={onOpenSettings}>Settings</button> : 'Settings'}
              {' '}so alerts are imported as they arrive. You can also paste an alert below.
            </p>
          </div>
        )}

        {/* Result */}
        {result && (
          <div role="status" className="mb-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-emerald-500/30 text-xs space-y-1">
            <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400">
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{resultHeadline(result)}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{resultDetail(result)}</p>
            {result.reread && result.removed > 0 && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Removed ones weren't separate money movements: bill reminders, packs bought from phone balance, or the second message about the same transfer between your own accounts.
              </p>
            )}
            {result.skipped?.length > 0 && (
              <div className="pt-2 mt-2 border-t border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  aria-expanded={showSkipped}
                  onClick={() => setShowSkipped(v => !v)}
                  className="h-9 -my-1 inline-flex items-center gap-1 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:text-indigo-800 dark:hover:text-indigo-200"
                >
                  {showSkipped ? 'Hide' : 'See'} skipped alerts ({result.skipped.length.toLocaleString()})
                  <ChevronDown className={`w-4 h-4 transition-transform ${showSkipped ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {showSkipped && (
                  <>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Messages from your senders that Penny didn't count, and why. If a real payment is here, copy it and share it so Penny can learn the format.
                    </p>
                    <ul className="mt-2 space-y-2 max-h-80 overflow-y-auto no-scrollbar">
                      {result.skipped.map((item, i) => (
                        <li key={i} className="p-2.5 rounded-lg bg-white dark:bg-[#151A24] border border-slate-200/80 dark:border-slate-800">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 dark:text-slate-100">{item.label}</p>
                              <p className="text-slate-600 dark:text-slate-400 truncate">{item.sender}{item.date ? ` · ${shortDate(item.date)}` : ''}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => copySkipped(item, i)}
                              aria-label={copied === i ? 'Copied' : 'Copy this message'}
                              className="shrink-0 h-9 px-2.5 -my-1 -mr-1 rounded-lg inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {copied === i ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                              {copied === i ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <p className="mt-1 text-slate-700 dark:text-slate-300 line-clamp-3 break-words">{item.body}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            {result.otherMoneySenders?.length > 0 && (
              <div className="pt-2 mt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  These senders also sent money alerts but aren't switched on. Add any that are yours, then scan again:
                </p>
                <div className="flex flex-wrap gap-2">
                  {result.otherMoneySenders.map(({ sender, count }) => (
                    <button
                      key={sender}
                      type="button"
                      onClick={() => handleAddSender(sender)}
                      disabled={loading || customSenders.some(c => c.toLowerCase() === sender.toLowerCase())}
                      className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold disabled:opacity-50"
                    >
                      {customSenders.some(c => c.toLowerCase() === sender.toLowerCase()) ? `✓ ${sender}` : `+ ${sender}`} <span className="text-slate-500 dark:text-slate-400">({count})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Paste */}
        <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Paste an SMS alert</span>
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loading}
              className="h-9 -my-2 px-1 inline-flex items-center text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300"
            >
              Load demo alerts
            </button>
          </div>

          <form onSubmit={handleImportPasted} className="space-y-2">
            <select
              value={pasteSource}
              onChange={(e) => setPasteSource(e.target.value)}
              disabled={sourceOptions.length === 0}
              aria-label="Who sent this SMS"
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            >
              {sourceOptions.length === 0 && <option value="">No sources switched on</option>}
              {sourceOptions.map(o => <option key={o.value} value={o.value}>From: {o.label}</option>)}
            </select>
            <textarea
              rows={4}
              value={pastedSms}
              onChange={(e) => setPastedSms(e.target.value)}
              placeholder="e.g. Your A/C 01XXXX0012 has been debited by NPR 1,500.00 for Bhatbhateni. Avl Bal: NPR 25,340.50 -MBL"
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-sky-500 font-mono"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">Paste several messages at once by leaving a blank line between them.</p>
            <button
              type="submit"
              disabled={loading || !pastedSms.trim() || !pasteSource}
              className="w-full h-11 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {loading ? 'Processing...' : 'Import'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
