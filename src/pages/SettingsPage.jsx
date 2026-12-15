import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { smsService } from '../services/smsService';
import { SMS_SOURCES } from '../../netlify/functions/utils/smsSources.js';
import { SmsForwardingCard } from '../components/SmsForwardingCard';
import { shareBackupFile, readJsonFile } from '../services/backupFile';
import { useTheme, setThemePref } from '../utils/theme';
import {
  MessageSquare,
  ShieldCheck,
  Lock,
  Database,
  CheckCircle,
  Smartphone,
  Save,
  Download,
  Upload,
  Sun,
  Moon,
  SmartphoneNfc
} from 'lucide-react';

export function SettingsPage({
  onOpenSmsModal,
  onResetData,
  onTriggerDemoSync
}) {
  const { user, logout, refreshUser } = useAuth();
  const [themePref] = useTheme();
  const [clearing, setClearing] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const isLocal = Boolean(user?.isLocal);

  const handleBackup = async () => {
    setBackupBusy(true);
    try {
      const fileName = await shareBackupFile(await api.backup.export());
      if (!smsService.isAvailable()) alert(`Saved ${fileName}.`);
    } catch (err) {
      if (!/cancel/i.test(err?.message || '')) alert(`Backup failed: ${err.message}`);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestore = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm('Restore this backup? It replaces all transactions, goals and settings on this phone.')) return;
    setBackupBusy(true);
    try {
      const res = await api.backup.restore(await readJsonFile(file));
      await refreshUser();
      await onResetData?.();
      alert(res.message);
    } catch (err) {
      alert(`Restore failed: ${err.message}`);
    } finally {
      setBackupBusy(false);
    }
  };

  const saved = user?.smsConfig || { enabledSources: SMS_SOURCES.map(s => s.id), customSenders: [], autoImport: true };
  const [enabled, setEnabled] = useState(saved.enabledSources);
  const [customText, setCustomText] = useState((saved.customSenders || []).join(', '));
  const [autoImport, setAutoImport] = useState(saved.autoImport !== false);
  const [savingSources, setSavingSources] = useState(false);
  const [savedNote, setSavedNote] = useState('');

  useEffect(() => {
    setEnabled(saved.enabledSources);
    setCustomText((saved.customSenders || []).join(', '));
    setAutoImport(saved.autoImport !== false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.smsConfig]);

  const toggleSource = (id) => {
    setSavedNote('');
    setEnabled(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleSaveSources = async () => {
    setSavingSources(true);
    setSavedNote('');
    try {
      const customSenders = customText.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
      await api.sms.saveConfig({ enabledSources: enabled, customSenders, autoImport });
      await refreshUser();
      setSavedNote('Saved');
    } catch (err) {
      alert(`Could not save: ${err.message}`);
    } finally {
      setSavingSources(false);
    }
  };

  const handleClearImported = async () => {
    if (!confirm('Delete all transactions imported from SMS? Manually entered transactions will remain.')) return;
    setClearing(true);
    try {
      await api.data.delete('sms');
      if (onResetData) onResetData();
      alert('SMS-imported transactions deleted.');
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setClearing(false);
    }
  };

  const handleClearDemoData = async () => {
    if (!confirm('Delete all demo data?')) return;
    setClearingDemo(true);
    try {
      await api.data.delete('demo');
      if (onResetData) onResetData();
      alert('Demo data removed.');
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setClearingDemo(false);
    }
  };

  const handleClearAll = async () => {
    if (!confirm('CAUTION: This will delete ALL transactions (both manual and imported). This action cannot be undone!')) return;
    setClearing(true);
    try {
      await api.transactions.clearAll();
      if (onResetData) onResetData();
      alert('All transactions cleared.');
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setClearing(false);
    }
  };

  const unsaved =
    JSON.stringify([...enabled].sort()) !== JSON.stringify([...(saved.enabledSources || [])].sort()) ||
    customText.split(/[,\n]/).map(s => s.trim()).filter(Boolean).join(',') !== (saved.customSenders || []).join(',') ||
    autoImport !== (saved.autoImport !== false);

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {/* Title */}
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">Settings</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          SMS sources, look, backups and privacy
        </p>
      </div>

      {/* Appearance */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Appearance</h2>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white">Theme</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{themePref === 'system' ? 'Follows your phone' : themePref === 'dark' ? 'Charcoal dark' : 'Light'}</p>
          </div>
          <div className="grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold shrink-0" role="radiogroup" aria-label="Theme">
            {[
              { id: 'system', label: 'Auto', icon: SmartphoneNfc },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={themePref === id}
                onClick={() => setThemePref(id)}
                className={`h-9 px-2.5 rounded-lg flex items-center gap-1.5 transition-all ${
                  themePref === id ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Phone-only storage */}
      {isLocal ? (
        <div className="glass-card rounded-3xl p-5 space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            Stored on this phone
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Penny keeps everything on this phone. No account, no sign-in, and no SMS or transactions are sent anywhere.
            Uninstalling the app or clearing its storage deletes your data, so save a backup now and then.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleBackup}
              disabled={backupBusy}
              className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Back up
            </button>
            <label className={`h-10 px-4 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center gap-2 cursor-pointer ${backupBusy ? 'opacity-50 pointer-events-none' : ''}`}>
              <Upload className="w-4 h-4" aria-hidden="true" />
              Restore
              <input type="file" accept="application/json,.json" className="sr-only" onChange={handleRestore} />
            </label>
          </div>
        </div>
      ) : (
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          Account
        </h2>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-slate-700 dark:text-slate-200">{user?.name || 'User'}</p>
            <p className="text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
          <button
            onClick={logout}
            className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold border border-rose-500/20 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
      )}

      {/* SMS Sources */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          SMS Sources
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2">
          Penny only reads messages from the senders switched on here. {isLocal ? 'Everything else is skipped, and nothing leaves your phone.' : 'Everything else on your phone is skipped before anything is uploaded.'}
        </p>

        <div className="space-y-2">
          {SMS_SOURCES.map(source => {
            const on = enabled.includes(source.id);
            return (
              <label
                key={source.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                  on ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="text-xs">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">{source.label}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{source.kind === 'bank' ? 'Bank account alerts' : 'Digital wallet alerts'}</p>
                </div>
                <span className="relative inline-flex items-center">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={on}
                    onChange={() => toggleSource(source.id)}
                    aria-label={`Import ${source.label} SMS`}
                  />
                  <span className="w-10 h-6 rounded-full bg-slate-200 dark:bg-slate-700 peer-checked:bg-emerald-500 transition-colors"></span>
                  <span className="absolute left-1 top-1 w-4 h-4 rounded-full bg-white transition-transform peer-checked:translate-x-4"></span>
                </span>
              </label>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="customSenders" className="text-xs font-semibold text-slate-600 dark:text-slate-300">Other sender IDs (optional)</label>
          <input
            id="customSenders"
            value={customText}
            onChange={e => { setCustomText(e.target.value); setSavedNote(''); }}
            placeholder="e.g. NABIL, NICASIA"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0F131C] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-indigo-500 dark:focus:border-emerald-500"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Comma-separated. Use this if your bank's sender name isn't matched, or to add another bank or wallet.
          </p>
        </div>

        {smsService.isAvailable() && <label className="flex items-center justify-between gap-3 text-xs p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-700 dark:text-slate-200">Import new alerts automatically</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">While the Penny app is open on your phone</p>
          </div>
          <input
            type="checkbox"
            checked={autoImport}
            onChange={e => { setAutoImport(e.target.checked); setSavedNote(''); }}
            className="w-4 h-4 accent-emerald-500"
          />
        </label>}

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSaveSources}
            disabled={savingSources || !unsaved}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" />
            {savingSources ? 'Saving...' : 'Save sources'}
          </button>
          {savedNote && !unsaved && <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">{savedNote}</span>}
          <button
            onClick={onOpenSmsModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
          >
            <Smartphone className="w-3.5 h-3.5" />
            {smsService.isAvailable() ? 'Scan SMS now' : 'Paste an SMS'}
          </button>
        </div>

        {user?.smsConfig?.lastSync && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Last import: {new Date(user.smsConfig.lastSync).toLocaleString()}
          </p>
        )}

        {/* Demo Mode Trigger */}
        <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-between gap-3">
          <div className="text-xs">
            <span className="font-bold text-indigo-600 dark:text-indigo-300">Try with sample alerts (demo data)</span>
            <p className="text-slate-600 dark:text-slate-400 text-xs">
              Imports example MBL, eSewa and Khalti messages so you can see how parsing and reports work.
            </p>
          </div>
          <button
            onClick={onTriggerDemoSync}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
          >
            Load demo
          </button>
        </div>
      </div>

      {!isLocal && <SmsForwardingCard />}

      {/* Data Management & Deletion */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <Database className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          Data Management & Deletion
        </h2>

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-200">Delete SMS-Imported Data</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Erases transactions imported from SMS. Manual entries are kept.</p>
            </div>
            <button
              onClick={handleClearImported}
              disabled={clearing}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {clearing ? 'Deleting...' : 'Delete'}
            </button>
          </div>

          <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-200">Delete Demo Data</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Removes all sample demo transactions.</p>
            </div>
            <button
              onClick={handleClearDemoData}
              disabled={clearingDemo}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {clearingDemo ? 'Deleting...' : 'Delete'}
            </button>
          </div>

          <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-rose-500/5 border border-rose-500/20">
            <div>
              <p className="font-semibold text-rose-700 dark:text-rose-300">Reset All Transactions</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">{isLocal ? 'Permanently clears all transactions from this phone.' : 'Permanently clears all transactions from your account.'}</p>
            </div>
            <button
              onClick={handleClearAll}
              disabled={clearing}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              Reset All
            </button>
          </div>
        </div>
      </div>

      {/* Privacy */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          Privacy
        </h2>
        <div className="text-xs text-slate-500 dark:text-slate-400 space-y-2 leading-relaxed">
          <div className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            {isLocal
              ? <span><strong>Stays on your phone:</strong> alerts are read and parsed on this phone and stored here. Nothing is uploaded.</span>
              : <span><strong>Filtered on your phone:</strong> only messages from the sources above are sent to Penny. Personal texts and other senders never leave your device.</span>}
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span><strong>Codes ignored:</strong> OTPs, PINs and verification codes are skipped, as are failed transactions and promotions.</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span><strong>Minimal storage:</strong> Penny keeps the amount, date, merchant, reference and a short excerpt of the alert to help you review it.</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            {isLocal
              ? <span><strong>Backups are yours:</strong> a backup file holds your transactions; keep it somewhere private.</span>
              : <span><strong>Your data only:</strong> every request is checked against your login, and data is kept separate per account.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
