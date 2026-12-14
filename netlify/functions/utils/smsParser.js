/**
 * Rule-based parser for bank and wallet SMS alerts (MBL, eSewa, Khalti and
 * similar Nepali senders).
 *
 * Extracts amount, currency, type (expense / income / refund / transfer),
 * merchant or counterparty, reference number and date.
 *
 * Ignores:
 * - OTPs, PINs and verification codes
 * - failed, declined or unsuccessful transactions
 * - pending holds
 * - promotions without a transaction
 * - balance-only messages (balances are never read as the transaction amount)
 *
 * Anything uncertain is imported with status "needs_review" so the user can
 * check it in the Review queue.
 */

import { sourceLabel } from './smsSources.js';

// ---------------------------------------------------------------------------
// Currency
// ---------------------------------------------------------------------------

// Currency tokens accepted next to an amount
const CUR = String.raw`(?:NPR|NRs\.?|Rs\.?|रु\.?|USD|AUD|EUR|GBP|INR|A\$|AU\$|NZ\$|C\$|[$€£₹])`;
const AMT = String.raw`(\d[\d,]*(?:\.\d{1,2})?)`;

function currencyCode(token, defaultCurrency) {
  if (!token) return defaultCurrency;
  const t = token.trim().replace(/\.$/, '').toUpperCase();
  const map = {
    'NPR': 'NPR', 'NRS': 'NPR', 'RS': defaultCurrency === 'INR' ? 'INR' : 'NPR', 'रु': 'NPR',
    'USD': 'USD', '$': 'USD', 'AUD': 'AUD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD',
    'C$': 'CAD', 'EUR': 'EUR', '€': 'EUR', 'GBP': 'GBP', '£': 'GBP', 'INR': 'INR', '₹': 'INR'
  };
  return map[t] || defaultCurrency;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const CATEGORY_KEYWORDS = [
  { category: 'Transfers & Repayments', words: ['wallet load', 'esewa load', 'khalti load', 'load fund', 'fund transfer to own', 'internal transfer', 'credit card payment', 'loan repayment', 'emi'] },
  { category: 'Groceries', words: ['bhatbhateni', 'bhat-bhateni', 'big mart', 'bigmart', 'salesberry', 'saleways', 'supermarket', 'grocery', 'kirana'] },
  { category: 'Dining & Food', words: ['foodmandu', 'pathao food', 'bhojdeals', 'restaurant', 'cafe', 'coffee', 'bakery', 'momo', 'pizza', 'burger', 'kfc', 'tea house', 'canteen'] },
  { category: 'Utilities & Bills', words: ['nea', 'electricity', 'khanepani', 'water bill', 'ntc', 'nepal telecom', 'ncell', 'worldlink', 'vianet', 'subisu', 'classic tech', 'dishhome', 'internet', 'topup', 'top-up', 'recharge', 'landline', 'adsl'] },
  { category: 'Subscriptions & Software', words: ['netflix', 'spotify', 'youtube premium', 'google play', 'apple.com', 'icloud', 'chatgpt', 'openai', 'canva', 'adobe', 'prime video', 'disney'] },
  { category: 'Transport & Fuel', words: ['pathao', 'indrive', 'tootle', 'uber', 'yango', 'petrol', 'fuel', 'diesel', 'nepal oil', 'bus ticket', 'sajha', 'parking'] },
  { category: 'Shopping', words: ['daraz', 'sastodeal', 'hamrobazar', 'okdam', 'amazon', 'clothing', 'apparel', 'electronics', 'store'] },
  { category: 'Health & Fitness', words: ['pharmacy', 'hospital', 'clinic', 'medical', 'dental', 'pathology', 'lab ', 'gym', 'fitness'] },
  { category: 'Education', words: ['school fee', 'college fee', 'tuition', 'university', 'exam fee', 'admission'] },
  { category: 'Travel', words: ['buddha air', 'yeti airlines', 'shree airlines', 'flight', 'airlines', 'hotel', 'resort', 'booking.com'] },
  { category: 'Insurance', words: ['insurance', 'premium'] },
  { category: 'Income & Salary', words: ['salary', 'payroll', 'remittance', 'remit', 'cashback', 'interest credited', 'dividend', 'bonus'] },
  { category: 'Fees & Banking', words: ['service charge', 'sms charge', 'annual fee', 'card fee', 'atm fee', 'commission', 'penalty', 'interest charge'] }
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CATEGORY_RULES = CATEGORY_KEYWORDS.map(({ category, words }) => ({
  category,
  // whole-word matches only ("nea" must not match "near", "mart" not "M-Smart")
  pattern: new RegExp(`(^|[^a-z0-9])(${words.map(w => escapeRe(w.trim())).join('|')})(?=$|[^a-z0-9])`, 'i')
}));

export function suggestCategory(merchant, text = '') {
  const combined = `${merchant || ''} ${text || ''}`;
  for (const { category, pattern } of CATEGORY_RULES) {
    if (pattern.test(combined)) return category;
  }
  return 'General';
}

// ---------------------------------------------------------------------------
// Exclusions
// ---------------------------------------------------------------------------

// Only messages that actually carry a code count. Many real transaction alerts
// end with "Never share your OTP/MPIN", and those must still be imported.
function isOtpOrSecurityCode(text) {
  return [
    /\b(otp|one[\s-]time\s+pass(?:word|code)?|verification\s+code|security\s+code|auth(?:entication|orization)?\s+code|code|pin)\b[^.]{0,60}?\b(?:is|:)\s*\d{4,8}\b/i,
    /\b\d{4,8}\s+is\s+(?:your|the)\b[^.]{0,40}\b(?:otp|code|pin|password)\b/i,
    /\buse\s+(?:code\s+|otp\s+)?\d{4,8}\s+(?:to|for|as)\b/i
  ].some(p => p.test(text));
}

function isFailedOrDeclined(text) {
  return [
    /\b(failed|unsuccessful|declined|rejected|not\s+approved|could\s+not\s+be\s+processed)\b/i,
    /\binsufficient\s+(funds|balance)\b/i
  ].some(p => p.test(text));
}

function isPendingOrHold(text) {
  return /\b(pre-?authori[sz]ation|temporary\s+hold|hold\s+(of|placed)|is\s+pending|awaiting\s+approval)\b/i.test(text);
}

const TX_VERB = /\b(debited|credited|deducted|received|paid|sent|transferred|withdrawn|deposited|loaded|charged|spent|purchase|payment\s+of|refunded)\b/i;

function isPromotionWithoutTransaction(text) {
  const promo = /\b(offer|discount|win\b|winner|lucky\s+draw|get\s+up\s+to|cashback\s+up\s+to|hurry|limited\s+time|apply\s+now|download\s+now|campaign|festive)\b/i.test(text);
  return promo && !TX_VERB.test(text);
}

// ---------------------------------------------------------------------------
// Amount
// ---------------------------------------------------------------------------

function maskBalances(text) {
  return text.replace(
    new RegExp(String.raw`\b(?:avl\.?|avail(?:able)?\.?|current|curr\.?|ledger|ac|a\/c|account|wallet|new|remaining|closing|total)?\s*bal(?:ance)?\.?(?:\s+(?:is|of|as\s+on\s+\S+))?\s*[:\-]?\s*${CUR}?\s*\d[\d,]*(?:\.\d{1,2})?`, 'gi'),
    ' [BALANCE] '
  );
}

const AMOUNT_PATTERNS = [
  // "debited by NPR 1,500.00", "paid Rs. 500 for", "received Rs 200 from", "credited with NPR 10,000"
  new RegExp(String.raw`\b(?:debited|credited|deducted|withdrawn|deposited|transferred|loaded|charged|spent|paid|sent|received|refunded|refund|withdrawal|deposit|payment|purchase|debit|credit|transfer|cashback)(?:\s+(?:by|with|of|for|amount|amt))*\s*[:\-]?\s*(${CUR})?\s*${AMT}`, 'i'),
  // "NPR 1,500.00 has been debited", "Rs. 500 received", "Rs 200 is credited"
  new RegExp(String.raw`(${CUR})\s*${AMT}\s+(?:(?:has|have)\s+been\s+|is\s+|was\s+)?(?:successfully\s+)?(?:debited|credited|deducted|received|sent|paid|transferred|withdrawn|deposited|loaded|charged|refunded)`, 'i'),
  // "Amount: NPR 500" / "Amt: Rs 500"
  new RegExp(String.raw`\b(?:amount|amt|txn\s*amt)\s*[:\-]?\s*(${CUR})?\s*${AMT}`, 'i'),
  // "Rs 500 to Ram", "NPR 250 at Bhatbhateni"
  new RegExp(String.raw`(${CUR})\s*${AMT}\s+(?:to|at|from|for)\s+\S`, 'i')
];

function extractAmount(text, defaultCurrency) {
  const sanitized = maskBalances(text);

  for (const pattern of AMOUNT_PATTERNS) {
    const m = sanitized.match(pattern);
    if (!m) continue;
    const token = m[1];
    const raw = m[2];
    const amount = parseFloat(raw.replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    // A bare whole number with no currency next to it ("used 3 times") is not an amount
    if (!token && !raw.includes('.')) continue;
    return { amount: Math.round(amount * 100) / 100, currency: currencyCode(token, defaultCurrency) };
  }

  // Last resort: any currency-tagged amount that is not a balance
  const any = sanitized.match(new RegExp(String.raw`(${CUR})\s*${AMT}`, 'i'));
  if (any) {
    const amount = parseFloat(any[2].replace(/,/g, ''));
    if (Number.isFinite(amount) && amount > 0) {
      return { amount: Math.round(amount * 100) / 100, currency: currencyCode(any[1], defaultCurrency), weak: true };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Type
// ---------------------------------------------------------------------------

const WALLET_LOAD = /\b(wallet\s+load|load(?:ed)?\s+(?:to|into|in|from)\b|(?:e-?sewa|khalti|ime\s*pay)\s+load|load\s+fund|fund\s+load|top\s*up\s+(?:of\s+)?(?:your\s+)?wallet|bank\s+to\s+wallet|wallet\s+to\s+bank|to\s+(?:your\s+)?(?:e-?sewa|khalti)\b|from\s+(?:your\s+)?(?:e-?sewa|khalti)\b|fund\s+transfer\s+to\s+own|own\s+account)\b/i;

export function classifyType(text) {
  if (/\b(refund(ed)?|reversal|reversed|charge\s*back)\b/i.test(text)) return 'refund';
  if (/\b(cashback|salary|payroll|remittance|interest\s+credited|dividend)\b/i.test(text)) return 'income';
  if (WALLET_LOAD.test(text)) return 'transfer';
  if (/\b(credited|received|deposited|deposit\s+of|salary|remittance|cashback|interest\s+credited)\b/i.test(text)) return 'income';
  return 'expense';
}

// ---------------------------------------------------------------------------
// Merchant / counterparty
// ---------------------------------------------------------------------------

const NOT_A_NAME = /^(your|you|a\/?c|ac|account|acc|wallet|the|a|an|my|mobile|no|number|xx+|\*+|\d+)\b/i;

function cleanName(raw) {
  if (!raw) return null;
  const name = raw
    .replace(/\[BALANCE\]/g, ' ')
    .replace(/\b(on|via|using|with|ref|txn|trace|dated?|date|time|at\s+\d|avl|avail|bal|balance|remarks?|thank|thanks|call|helpline|for\s+details|npr|rs|nrs)\b.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s.,;:\-]+$/, '')
    .trim();
  if (name.length < 2 || NOT_A_NAME.test(name) || /^[\d\s*xX\/-]+$/.test(name)) return null;
  return name.slice(0, 40);
}

const REMARKS = /\b(?:remarks?|rmks?|narration|purpose|desc(?:ription)?|particulars?)\s*[:\-]\s*([^;]{2,50}?)(?=\.\s|\s-\s|\s+(?:txn|ref|trace|avl|bal)\b|$)/i;

function extractRemarks(text) {
  const m = text.match(REMARKS);
  return m ? cleanName(m[1]) : null;
}

/** Who the money went to or came from; falls back to the remarks. */
function extractMerchant(text) {
  const patterns = [
    /\b(?:paid|payment|purchase)\b.{0,50}?\b(?:for|at|to)\s+([A-Za-z][A-Za-z0-9 &'._-]{1,40})/i,
    /\bat\s+([A-Za-z][A-Za-z0-9 &'._-]{1,40})/i,
    /\b(?:sent|transferred)\b.{0,50}?\bto\s+([A-Za-z][A-Za-z0-9 &'._-]{1,40})/i,
    /\b(?:received|credited)\b.{0,50}?\bfrom\s+([A-Za-z][A-Za-z0-9 &'._-]{1,40})/i,
    /\b(?:debited|deducted)\b.{0,50}?\bfor\s+([A-Za-z][A-Za-z0-9 &'._-]{1,40})/i
  ];
  for (const p of patterns) {
    const m = text.match(p);
    const name = m && cleanName(m[1]);
    if (name) return name;
  }
  return extractRemarks(text);
}

// ---------------------------------------------------------------------------
// Reference and date
// ---------------------------------------------------------------------------

function extractReference(text) {
  const m = text.match(/\b(?:transaction\s*(?:id|no\.?|number)|txn\s*(?:id|no\.?)?|ref(?:erence)?\s*(?:no\.?|id|#)?|trace\s*(?:no\.?|id)?|rrn|stan)\s*[:.#-]*\s*([A-Z0-9][A-Z0-9-]{4,30})\b/i);
  if (!m) return null;
  // A reference must contain at least one digit (avoids grabbing words)
  return /\d/.test(m[1]) ? m[1] : null;
}

function isoDateFromTimestamp(ts) {
  const d = new Date(typeof ts === 'string' && /^\d+$/.test(ts) ? Number(ts) : ts);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().split('T')[0];
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * @param {Object} sms
 * @param {string} [sms.id]        phone's message id (used to skip duplicates)
 * @param {string} sms.sender      sender ID / address
 * @param {string} sms.body        message text
 * @param {number|string} [sms.date]  received time (ms since epoch)
 * @param {string} [sms.localDate] received date as YYYY-MM-DD in the phone's timezone
 * @param {Object} [opts]
 * @param {string} [opts.source]   matched source id (MBL, ESEWA, KHALTI, CUSTOM)
 * @param {string} [opts.defaultCurrency] currency when the message has none (default NPR)
 * @returns {Object|null} transaction data, or null if the message is not a transaction
 */
export function parseSmsToTransaction(sms, opts = {}) {
  const body = String(sms?.body || '').replace(/\s+/g, ' ').trim();
  if (!body) return null;
  const source = opts.source || 'CUSTOM';
  const defaultCurrency = opts.defaultCurrency || 'NPR';

  if (isOtpOrSecurityCode(body)) return null;
  if (isFailedOrDeclined(body)) return null;
  if (isPendingOrHold(body)) return null;
  if (isPromotionWithoutTransaction(body)) return null;

  const amountInfo = extractAmount(body, defaultCurrency);
  if (!amountInfo) return null;
  // A currency amount with no transaction wording at all (e.g. "Your limit is Rs 50,000") is not a transaction
  if (amountInfo.weak && !TX_VERB.test(body)) return null;

  const type = classifyType(body);
  const counterparty = extractMerchant(body);
  const remarks = extractRemarks(body);
  const merchant = counterparty || sourceLabel(source);
  const referenceNumber = extractReference(body);

  // The SMS arrives when the transaction happens, so its received date is the
  // most reliable date (bank messages may carry Bikram Sambat dates in the text).
  const date = (sms.localDate && /^\d{4}-\d{2}-\d{2}$/.test(sms.localDate))
    ? sms.localDate
    : (isoDateFromTimestamp(sms.date) || new Date().toISOString().split('T')[0]);

  let confidence = 100;
  if (!counterparty) confidence -= 15;
  if (!referenceNumber) confidence -= 5;
  if (amountInfo.weak) confidence -= 20;
  if (type === 'refund' || type === 'transfer') confidence -= 10;

  return {
    messageId: sms.id ? `sms_${sms.id}` : null,
    amount: amountInfo.amount,
    currency: amountInfo.currency,
    merchant,
    date,
    type,
    category: type === 'transfer' ? 'Transfers & Repayments'
      : type === 'income' ? 'Income & Salary'
      : suggestCategory(counterparty || '', body),
    status: confidence >= 75 ? 'confirmed' : 'needs_review',
    referenceNumber,
    source: 'sms',
    smsSource: source,
    isPossibleDuplicate: false,
    rawSubject: body.slice(0, 160),
    notes: remarks && remarks !== counterparty
      ? `Remarks: ${remarks} · imported from ${sourceLabel(source)} SMS`
      : `Imported from ${sourceLabel(source)} SMS`
  };
}
