import { Capacitor } from '@capacitor/core';
import { api } from './api';
import { matchSmsSource, smsMessageId } from '../../netlify/functions/utils/smsSources.js';

export const isNative = Capacitor.isNativePlatform();

/** YYYY-MM-DD in the phone's own timezone (not UTC). */
function localDateOf(ts) {
  const d = new Date(Number(ts) || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Keeps only messages from the user's enabled sources. Runs on the phone, so
 * OTPs from other senders and personal texts are never uploaded.
 */
export function filterToSources(messages, smsConfig) {
  return messages
    .filter(m => matchSmsSource(m.sender, smsConfig))
    .map(m => {
      const localDate = localDateOf(m.date);
      return {
        // Same id whether the alert arrives live or is found later in an inbox scan
        id: smsMessageId(m.sender, m.body, localDate),
        sender: m.sender,
        body: m.body,
        date: m.date,
        localDate
      };
    });
}

// Looks like a money alert: an NPR / Rs amount, or debited / credited
const MONEY_RE = /\b(?:NPR|Rs\.?|INR)\s?[\d,]+|\b(?:debited|credited|deposited|withdrawn)\b/i;

/**
 * Senders that are NOT switched on but sent money-looking messages, so the
 * user can add them (e.g. another bank). Most frequent first.
 */
function moneySendersNotSelected(all, relevant) {
  const keyOf = (m) => `${m.sender}|${m.date}|${m.body}`;
  const kept = new Set(relevant.map(keyOf));
  const counts = new Map();
  for (const m of all) {
    if (kept.has(keyOf(m)) || !m.sender || !MONEY_RE.test(m.body || '')) continue;
    // Phone numbers are people, not banks
    if (/^\+?\d{10,}$/.test(m.sender.replace(/[\s-]/g, ''))) continue;
    counts.set(m.sender, (counts.get(m.sender) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([sender, count]) => ({ sender, count }));
}

export const smsService = {
  isAvailable: () => isNative && Boolean(Capacitor.Plugins.SmsReader),

  /** 'granted' | 'prompt' | 'prompt-with-rationale' | 'denied' (checked fresh each time). */
  checkPermission: async () => {
    if (!smsService.isAvailable()) return 'denied';
    const res = await Capacitor.Plugins.SmsReader.checkSmsPermission();
    return res.sms;
  },

  openAppSettings: () => Capacitor.Plugins.SmsReader.openAppSettings(),

  /**
   * Reads the inbox newest first, in pages of 1,000 so even very large inboxes
   * pass safely from Android to the app. limit 0 = the whole inbox.
   */
  readInbox: async (limit = 0, onPage) => {
    if (!smsService.isAvailable()) {
      throw new Error('Reading SMS is only available in the Penny Android app.');
    }
    const PAGE = 1000;
    const all = [];
    for (let offset = 0; ; offset += PAGE) {
      const want = limit > 0 ? Math.min(PAGE, limit - all.length) : PAGE;
      if (want <= 0) break;
      const res = await Capacitor.Plugins.SmsReader.readInboxSms({ limit: want, offset });
      const page = res.messages || [];
      all.push(...page);
      onPage?.({ read: all.length, total: res.total ?? all.length });
      if (page.length < want) break;
      if (res.total != null && all.length >= res.total) break;
    }
    return all;
  },

  /**
   * Reads the whole inbox (or `limit` messages), keeps messages from enabled
   * sources and imports them in batches so large inboxes stay within the
   * server's request limits. onProgress({ done, total }) reports the upload.
   * reread: true reads already-imported alerts again with the latest rules.
   */
  scanAndImport: async (smsConfig, { limit = 0, onProgress, reread = false } = {}) => {
    const all = await smsService.readInbox(limit, ({ read, total }) => onProgress?.({ phase: 'reading', done: read, total }));
    const relevant = filterToSources(all, smsConfig);
    const totals = {
      reread,
      scanned: all.length,
      fromYourSources: 0,
      imported: 0,
      alreadyImported: 0,
      updated: 0,
      changed: 0,
      removed: 0,
      ignored: 0,
      skipped: [],
      skippedOtherSenders: all.length - relevant.length,
      otherMoneySenders: moneySendersNotSelected(all, relevant)
    };
    if (relevant.length === 0) return totals;

    const BATCH = 400;
    onProgress?.({ phase: 'importing', done: 0, total: relevant.length });
    for (let i = 0; i < relevant.length; i += BATCH) {
      const res = await api.sms.sync(relevant.slice(i, i + BATCH), { reread });
      totals.fromYourSources += res.fromYourSources || 0;
      totals.imported += res.imported || 0;
      totals.alreadyImported += res.alreadyImported || 0;
      totals.updated += res.updated || 0;
      totals.changed += res.changed || 0;
      totals.removed += res.removed || 0;
      totals.ignored += res.ignored || 0;
      totals.skippedOtherSenders += res.skippedOtherSenders || 0;
      if (Array.isArray(res.skipped)) totals.skipped.push(...res.skipped.slice(0, 200 - totals.skipped.length));
      onProgress?.({ phase: 'importing', done: Math.min(i + BATCH, relevant.length), total: relevant.length });
    }
    totals.message = `Imported ${totals.imported} new transaction${totals.imported === 1 ? '' : 's'} from ${totals.fromYourSources} alert${totals.fromYourSources === 1 ? '' : 's'} (${totals.scanned} messages checked).`;
    return totals;
  },

  /** Imports messages typed or pasted by the user (sender chosen in the form). */
  importPasted: async (messages, smsConfig) => {
    const relevant = filterToSources(messages, smsConfig);
    if (relevant.length === 0) {
      throw new Error('That sender is switched off or not recognised. Check SMS Sources in Settings.');
    }
    return api.sms.sync(relevant);
  },

  listenForIncoming: (onMessage) => {
    if (!smsService.isAvailable()) return () => {};
    const listener = Capacitor.Plugins.SmsReader.addListener('smsReceived', onMessage);
    return () => {
      Promise.resolve(listener).then(l => l?.remove?.());
    };
  }
};
