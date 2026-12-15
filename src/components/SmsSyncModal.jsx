import React, { useState } from 'react';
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
  AlertTriangle
} from 'lucide-react';

// Sender name used for pasted messages of each source
const PASTE_SENDERS = { MBL: 'MBL_ALERT', ESEWA: 'eSewa', KHALTI: 'KHALTI' };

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

  if (!isOpen) return null;

  const nothingEnabled = enabled.length === 0 && customSenders.length === 0;

  const finish = async (res) => {
    setResult(res);
    await refreshUser();
    if (onSyncComplete) onSyncComplete();
  };

  const handleScanDeviceSms = async () => {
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
      await finish(await smsService.scanAndImport(smsConfig, { onProgress: setProgress }));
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-lg glass-panel rounded-2xl border border-slate-700/80 shadow-2xl p-6 text-slate-100">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Import from SMS</h2>
              <p className="text-xs text-slate-400">
                Reading: {[...SMS_SOURCES.filter(s => enabled.includes(s.id)).map(s => s.shortLabel), ...customSenders].join(', ') || 'no sources'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {nothingEnabled && (
          <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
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
              onClick={handleScanDeviceSms}
              disabled={loading || nothingEnabled}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-bold text-xs shadow-lg shadow-sky-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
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
            <p className="text-xs text-slate-400 mt-2">
              Checks every message in your inbox and keeps only alerts from the sources above. Already-imported ones are skipped.
            </p>
          </div>
        ) : user?.isLocal ? null : (
          <div className="my-4 p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-sky-400">
              <Smartphone className="w-4 h-4" />
              <span>New alerts can arrive automatically</span>
            </div>
            <p className="text-slate-400 text-xs">
              Set up <strong className="text-slate-200">Auto-forward from your phone</strong> in{' '}
              {onOpenSettings ? <button className="underline" onClick={onOpenSettings}>Settings</button> : 'Settings'}
              {' '}so alerts are imported as they arrive. You can also paste an alert below.
            </p>
          </div>
        )}

        {/* Result */}
        {result && (
          <div className="mb-4 p-3.5 rounded-xl bg-slate-900 border border-emerald-500/30 text-xs space-y-1">
            <div className="flex items-center gap-2 font-bold text-emerald-400">
              <Check className="w-4 h-4" />
              <span>
                {result.imported > 0
                  ? `Imported ${result.imported} new transaction${result.imported === 1 ? '' : 's'}`
                  : 'No new transactions found'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {result.scanned.toLocaleString()} message{result.scanned === 1 ? '' : 's'} checked · {result.fromYourSources.toLocaleString()} from your sources
              {result.alreadyImported ? ` · ${result.alreadyImported} already imported` : ''}
              {result.ignored ? ` · ${result.ignored} skipped (OTPs, balances, failed or promo)` : ''}
            </p>
            {result.otherMoneySenders?.length > 0 && (
              <div className="pt-2 mt-2 border-t border-slate-800 space-y-2">
                <p className="text-xs text-slate-300">
                  These senders also sent money alerts but aren't switched on. Add any that are yours, then scan again:
                </p>
                <div className="flex flex-wrap gap-2">
                  {result.otherMoneySenders.map(({ sender, count }) => (
                    <button
                      key={sender}
                      type="button"
                      onClick={() => handleAddSender(sender)}
                      disabled={loading || customSenders.some(c => c.toLowerCase() === sender.toLowerCase())}
                      className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold disabled:opacity-50"
                    >
                      {customSenders.some(c => c.toLowerCase() === sender.toLowerCase()) ? `✓ ${sender}` : `+ ${sender}`} <span className="text-slate-400">({count})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Paste */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300">Paste an SMS alert</span>
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loading}
              className="text-xs font-semibold text-sky-400 hover:text-sky-300"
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
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
            >
              {sourceOptions.length === 0 && <option value="">No sources switched on</option>}
              {sourceOptions.map(o => <option key={o.value} value={o.value}>From: {o.label}</option>)}
            </select>
            <textarea
              rows={4}
              value={pastedSms}
              onChange={(e) => setPastedSms(e.target.value)}
              placeholder="e.g. Your A/C 01XXXX0012 has been debited by NPR 1,500.00 for Bhatbhateni. Avl Bal: NPR 25,340.50 -MBL"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 font-mono"
            />
            <p className="text-xs text-slate-400">Paste several messages at once by leaving a blank line between them.</p>
            <button
              type="submit"
              disabled={loading || !pastedSms.trim() || !pasteSource}
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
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
