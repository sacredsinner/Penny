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
    lastSync: cfg.lastSync || null,
    identity: normaliseIdentity(cfg.identity)
  };
}

const keepList = (value, pattern, max) => (Array.isArray(value)
  ? [...new Set(value.map(v => String(v).trim().toLowerCase()).filter(v => pattern.test(v)))].slice(-max)
  : []);

/**
 * What the SMS reader has learned about the user from their own alerts: first
 * name, phone numbers and the last digits of their accounts. It tells money
 * moved between their own accounts and wallets (a transfer) from payments.
 */
export function normaliseIdentity(identity) {
  const id = identity && typeof identity === 'object' ? identity : {};
  return {
    names: keepList(id.names, /^[a-z]{3,20}$/, 5),
    phones: keepList(id.phones, /^9\d{9}$/, 5),
    accounts: keepList(id.accounts, /^\d{3,4}$/, 12)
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

// Readable names for sender IDs people add themselves
const SENDER_NAMES = [
  [/gbime|gibl|global\s*ime/i, 'Global IME'],
  [/nabil/i, 'Nabil Bank'],
  [/^1415$|^ntc|nepal\s*telecom/i, 'NTC'],
  [/ncell/i, 'Ncell'],
  [/ssf/i, 'SSF'],
  [/vianet/i, 'Vianet'],
  [/wlink|worldlink/i, 'Worldlink'],
  [/kukl/i, 'KUKL'],
  [/fonepay|fonepoints/i, 'Fonepay'],
  [/nmb/i, 'NMB Bank'],
  [/nic\s*asia|^nica/i, 'NIC Asia'],
  [/siddhartha/i, 'Siddhartha Bank'],
  [/prabhu/i, 'Prabhu Bank'],
  [/laxmi|sunrise/i, 'Laxmi Sunrise'],
  [/kumari/i, 'Kumari Bank'],
  [/everest/i, 'Everest Bank'],
  [/himalayan/i, 'Himalayan Bank'],
  [/citizens/i, 'Citizens Bank'],
  [/sanima/i, 'Sanima Bank']
];

/** Name to show for a sender: the source's own label, or a tidy version of the sender ID. */
export function senderLabel(sender, sourceId) {
  if (sourceId && sourceId !== 'CUSTOM') return sourceLabel(sourceId);
  const s = String(sender || '').trim();
  for (const [pattern, name] of SENDER_NAMES) {
    if (pattern.test(s)) return name;
  }
  const cleaned = s.replace(/[_\-\s]*(?:alerts?|info|sms|notify|notice)$/i, '').replace(/[_-]+/g, ' ').trim();
  if (!cleaned || /^\+?\d+$/.test(cleaned)) return 'SMS';
  return cleaned.slice(0, 30);
}

/** Short stable hash (FNV-1a, base36). */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * Message id used for duplicate detection. The same alert gets the same id
 * whether it is scanned on the phone, arrives live, or is forwarded.
 */
export function smsMessageId(sender, body, localDate) {
  const cleanBody = String(body || '').replace(/\s+/g, ' ').trim();
  return `${localDate}_${fnv1a(`${String(sender || '').trim()}|${cleanBody}`)}`;
}

// Words in the message itself that identify the source, used when a
// forwarding app does not pass the sender along.
const BODY_HINTS = [
  { id: 'MBL', pattern: /\b(machh?apuchh?h?re|-\s?MBL\b|MBL\s+(?:alert|bank)|machbank)/i },
  { id: 'ESEWA', pattern: /\be-?sewa\b/i },
  { id: 'KHALTI', pattern: /\b(khalti|ime\s*pay)\b/i }
];

/**
 * Like matchSmsSource, but when the sender is missing or unrecognised it looks
 * for the source's name in the message text. Only enabled sources count.
 */
export function matchSmsSourceWithBody(sender, body, config) {
  const bySender = matchSmsSource(sender, config);
  if (bySender) return bySender;
  const cfg = normaliseSmsConfig(config);
  // A personal phone number is never treated as a bank or wallet
  if (/^\+?\d{7,15}$/.test(String(sender || '').trim())) return null;
  for (const hint of BODY_HINTS) {
    if (cfg.enabledSources.includes(hint.id) && hint.pattern.test(String(body || ''))) return hint.id;
  }
  return null;
}
