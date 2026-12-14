/**
 * SMS sources Penny can import from. Shared by the server and the app, so the
 * phone filters messages before anything is uploaded: OTPs, personal texts and
 * messages from other senders never leave the device.
 *
 * Matching is on the SMS sender ID (address), case-insensitive. Sender IDs vary
 * by network and over time, so users can add extra IDs in Settings.
 */

export const SMS_SOURCES = [
  {
    id: 'MBL',
    label: 'MBL (Machhapuchchhre Bank)',
    shortLabel: 'MBL',
    kind: 'bank',
    senderPatterns: [/(^|[^a-z])mbl/i, /machh?apuchh?(h)?re/i, /machbank/i]
  },
  {
    id: 'ESEWA',
    label: 'eSewa',
    shortLabel: 'eSewa',
    kind: 'wallet',
    // 32121 is eSewa's SMS short code
    senderPatterns: [/e-?sewa/i, /^\+?32121$/]
  },
  {
    id: 'KHALTI',
    label: 'Khalti (incl. IME Pay)',
    shortLabel: 'Khalti',
    kind: 'wallet',
    senderPatterns: [/khalti/i, /ime\s*_?pay/i]
  }
];

export const SOURCE_IDS = SMS_SOURCES.map(s => s.id);

export function defaultSmsConfig() {
  return {
    enabledSources: [...SOURCE_IDS],
    customSenders: [],
    autoImport: true,
    lastSync: null
  };
}

/** Normalises a stored or submitted config, filling in defaults. */
export function normaliseSmsConfig(cfg = {}) {
  const base = defaultSmsConfig();
  const enabled = Array.isArray(cfg.enabledSources)
    ? cfg.enabledSources.filter(id => SOURCE_IDS.includes(id))
    : base.enabledSources;
  const custom = Array.isArray(cfg.customSenders)
    ? [...new Set(cfg.customSenders.map(s => String(s).trim()).filter(s => s.length >= 2 && s.length <= 40))].slice(0, 20)
    : [];
  return {
    enabledSources: enabled,
    customSenders: custom,
    autoImport: cfg.autoImport === undefined ? base.autoImport : Boolean(cfg.autoImport),
    lastSync: cfg.lastSync || null
  };
}

/**
 * Returns the source id ('MBL', 'ESEWA', 'KHALTI', 'CUSTOM') that an SMS sender
 * belongs to under this config, or null if the message should be ignored.
 */
export function matchSmsSource(sender, config) {
  const cfg = normaliseSmsConfig(config);
  const address = String(sender || '').trim();
  if (!address) return null;

  for (const source of SMS_SOURCES) {
    if (!cfg.enabledSources.includes(source.id)) continue;
    if (source.senderPatterns.some(p => p.test(address))) return source.id;
  }
  const lower = address.toLowerCase();
  if (cfg.customSenders.some(c => lower.includes(c.toLowerCase()))) return 'CUSTOM';
  return null;
}

export function sourceLabel(id) {
  return SMS_SOURCES.find(s => s.id === id)?.shortLabel || 'SMS';
}
