import React, { useState } from 'react';
import { api, API_ORIGIN } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Link2, Copy, Check, RefreshCw, PowerOff, ShieldAlert } from 'lucide-react';

/**
 * Settings card: a private link that an SMS-forwarder app on the phone sends
 * new bank / wallet alerts to. The full link is shown once, right after it is
 * created (only a hash is stored on the server).
 */
export function SmsForwardingCard() {
  const { user, refreshUser } = useAuth();
  const status = user?.smsForwarding || { enabled: false };
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const origin = API_ORIGIN || window.location.origin;

  const createLink = async (isReset) => {
    if (isReset && !confirm('Create a new link? The old link stops working, so you will need to paste the new one into your forwarder app.')) return;
    setBusy(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await api.sms.createForwarding(tz);
      setLink(`${origin}${res.path}`);
      setCopied(false);
      await refreshUser();
    } catch (err) {
      alert(`Could not create the link: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (!confirm('Turn off forwarding? Your forwarder app will stop being able to send alerts to Penny.')) return;
    setBusy(true);
    try {
      await api.sms.disableForwarding();
      setLink('');
      await refreshUser();
    } catch (err) {
      alert(`Could not turn it off: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard blocked: the user can still select the text
      setCopied(false);
    }
  };

  return (
    <div className="glass-card rounded-3xl p-5 space-y-4">
      <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
        <Link2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
        Auto-forward from your phone
      </h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2">
        A forwarder app on your phone sends each new bank or wallet SMS to your private Penny link, and Penny imports it automatically.
        The SMS Sources above still decide which senders are used.
      </p>

      {/* Status */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs">
        <div>
          {status.enabled ? (
            <>
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">Forwarding link is on</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {status.lastReceivedAt
                  ? `Last message received ${new Date(status.lastReceivedAt).toLocaleString()} · ${status.receivedCount} so far`
                  : 'Nothing received yet'}
              </p>
            </>
          ) : (
            <p className="font-semibold text-slate-600 dark:text-slate-300">No forwarding link yet</p>
          )}
        </div>
        <div className="flex gap-2">
          {status.enabled ? (
            <>
              <button
                onClick={() => createLink(true)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> New link
              </button>
              <button
                onClick={turnOff}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold disabled:opacity-50"
              >
                <PowerOff className="w-3.5 h-3.5" /> Turn off
              </button>
            </>
          ) : (
            <button
              onClick={() => createLink(false)}
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create my link'}
            </button>
          )}
        </div>
      </div>

      {/* The link, shown once */}
      {link && (
        <div className="space-y-2 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/30">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Your private link — copy it now</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={link}
              onFocus={e => e.target.select()}
              aria-label="Your forwarding link"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F131C] border border-slate-200/80 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-200"
            />
            <button
              onClick={copy}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            For your security Penny only keeps a fingerprint of this link, so it can't show it again. If you lose it, tap New link.
            Anyone with the link can add transactions to your account, so don't share it.
          </p>
        </div>
      )}

      {/* Setup steps */}
      <details className="text-xs text-slate-600 dark:text-slate-300 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3">
        <summary className="cursor-pointer font-semibold">How to set it up on your phone</summary>
        <ol className="list-decimal pl-4 mt-2 space-y-1.5 text-slate-500 dark:text-slate-400 text-xs leading-relaxed">
          <li>Install <strong className="text-slate-700 dark:text-slate-200">SMS Forwarder</strong> (by Zerogic) from the Google Play Store and allow it to receive SMS.</li>
          <li>Create a new forwarding rule (filter).</li>
          <li>As the recipient, choose <strong className="text-slate-700 dark:text-slate-200">URL / webhook</strong> and paste your Penny link.</li>
          <li>Set the condition to senders containing <strong className="text-slate-700 dark:text-slate-200">MBL</strong>, <strong className="text-slate-700 dark:text-slate-200">eSewa</strong> or <strong className="text-slate-700 dark:text-slate-200">Khalti</strong> (one rule each if needed), so other messages never leave your phone.</li>
          <li>Save, then send yourself a test or wait for the next alert. "Last message received" above updates when it arrives.</li>
        </ol>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Penny accepts JSON, form or plain-text messages. If your app can't send the sender name, add <code className="text-emerald-700 dark:text-emerald-400">?from=MBL</code> (or eSewa, Khalti) to the end of the link in that rule.
        </p>
      </details>

      <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300/90">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        The forwarder app can read your SMS. Limit its rules to MBL, eSewa and Khalti, and check its privacy settings.
      </p>
    </div>
  );
}
