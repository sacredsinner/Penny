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

export const smsService = {
  isAvailable: () => isNative && Boolean(Capacitor.Plugins.SmsReader),

  /** 'granted' | 'prompt' | 'prompt-with-rationale' | 'denied' (checked fresh each time). */
  checkPermission: async () => {
    if (!smsService.isAvailable()) return 'denied';
    const res = await Capacitor.Plugins.SmsReader.checkSmsPermission();
    return res.sms;
  },

  openAppSettings: () => Capacitor.Plugins.SmsReader.openAppSettings(),

  /** limit 0 = the whole inbox */
  readInbox: async (limit = 0) => {
    if (!smsService.isAvailable()) {
      throw new Error('Reading SMS is only available in the Penny Android app.');
    }
    const result = await Capacitor.Plugins.SmsReader.readInboxSms({ limit });
    return result.messages || [];
  },

  /**
   * Reads the whole inbox (or `limit` messages), keeps messages from enabled
   * sources and imports them in batches so large inboxes stay within the
   * server's request limits. onProgress({ done, total }) reports the upload.
   */
  scanAndImport: async (smsConfig, { limit = 0, onProgress } = {}) => {
    const all = await smsService.readInbox(limit);
    const relevant = filterToSources(all, smsConfig);
    const totals = { scanned: all.length, fromYourSources: 0, imported: 0, alreadyImported: 0, ignored: 0, skippedOtherSenders: all.length - relevant.length };
    if (relevant.length === 0) return totals;

    const BATCH = 400;
    onProgress?.({ done: 0, total: relevant.length });
    for (let i = 0; i < relevant.length; i += BATCH) {
      const res = await api.sms.sync(relevant.slice(i, i + BATCH));
      totals.fromYourSources += res.fromYourSources || 0;
      totals.imported += res.imported || 0;
      totals.alreadyImported += res.alreadyImported || 0;
      totals.ignored += res.ignored || 0;
      totals.skippedOtherSenders += res.skippedOtherSenders || 0;
      onProgress?.({ done: Math.min(i + BATCH, relevant.length), total: relevant.length });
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
