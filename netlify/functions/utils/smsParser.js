/**
 * Reads bank, wallet and phone-company SMS alerts (Nepal) into transactions.
 *
 * Dedicated readers handle the formats banks really send: MBL account and card
 * alerts, Global IME, Nabil and similar "Your account ... has been debited"
 * alerts, transfers between your own accounts, wallet loads, NTC recharges and
 * SSF deposits. Anything else goes through a general reader.
 *
 * Skipped, with a reason the app can show:
 * - OTPs, PINs and verification codes
 * - failed, declined or unsuccessful transactions, and pending holds
 * - offers and promotions without a transaction
 * - bill and payment reminders ("Due Amount", "Kindly pay by")
 * - packs bought from phone balance (the recharge is already counted)
 * - balance-only messages (balances are never read as the transaction amount)
 *
 * Money moved between your own accounts and wallets is a transfer, so it never
 * counts as spending or income. The reader learns your own name, phone numbers
 * and account endings from your alerts (see learnIdentity) to tell these apart.
 */

import { sourceLabel, senderLabel } from './smsSources.js';
import { CATEGORY_KEYWORDS } from './categories.js';

// ---------------------------------------------------------------------------
// Currency and amounts
// ---------------------------------------------------------------------------

// Currency tokens accepted next to an amount
const CUR = String.raw`(?:NPR|NRs\.?|Rs\.?|रु\.?|USD|AUD|EUR|GBP|INR|A\$|AU\$|NZ\$|C\$|[$€£₹])`;
// Long decimals happen ("USD 3.0100000000000002"); toAmount rounds to paisa
const AMT = String.raw`(\d[\d,]*(?:\.\d+)?)`;

function currencyCode(token, defaultCurrency) {
  if (!token) return defaultCurrency;
  const t = token.trim().replace(/\.$/, '').toUpperCase();
  const map = {
    'NPR': 'NPR', 'NRS': 'NPR', 'RS': defaultCurrency === 'INR' ? 'INR' : 'NPR', 'रु': 'NPR', 'RUPEES': 'NPR',
    'USD': 'USD', '$': 'USD', 'AUD': 'AUD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD',
    'C$': 'CAD', 'EUR': 'EUR', '€': 'EUR', 'GBP': 'GBP', '£': 'GBP', 'INR': 'INR', '₹': 'INR'
  };
  return map[t] || defaultCurrency;
}

function toAmount(raw) {
  const n = parseFloat(String(raw ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const ACRONYMS = new Set(['CIC', 'NTC', 'NEA', 'ATM', 'BBQ', 'KFC', 'MBL', 'NMB', 'HBL', 'NIC', 'SSF', 'QR', 'KUKL', 'POS',
  'IME', 'CIPS', 'IBFT', 'EMI', 'RD', 'FD', 'TV', 'NP', 'US', 'UK', 'USA', 'HR', 'IT', 'PC', 'CCTV', 'ADSL', 'LPG', 'BMTCL']);
const SMALL_WORDS = new Set(['and', 'of', 'the', 'for', 'to', 'at', 'in', 'by', 'on', 'with']);
const COMPANY_SUFFIX = /\s*\b(?:pvt\.?\s*ltd|pvt|private\s+limited|p\.?\s*ltd|ltd|limited|inc|llc|co\.?\s*ltd)\b\.?.*$/i;

function titleWord(word, index) {
  if (/[a-z]/.test(word)) return word; // already mixed case: keep as written
  const letters = word.replace(/[^A-Za-z]/g, '');
  if (letters.length <= 1 || ACRONYMS.has(letters)) return word;
  const lower = word.toLowerCase();
  if (index > 0 && SMALL_WORDS.has(lower)) return lower;
  // Capitalise the first letter and any letter after a dot or hyphen: "H.TWO" -> "H.Two"
  return lower.replace(/(^|[.\-/])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
}

/** Cleans a merchant or person name for display: no "PVT LTD", no shouting. */
export function tidyName(raw) {
  let s = String(raw || '').replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(COMPANY_SUFFIX, '');
  s = s.replace(/^[\s,.;:|/\\-]+|[\s,;:|/\\-]+$/g, '');
  // Drop trailing dots ("COLLECTION..") but keep initials ("S.G.")
  if (!/(?:^|\s)(?:[A-Za-z]\.)+$/.test(s)) s = s.replace(/\.+$/, '');
  s = s.trim();
  if (!s) return '';
  // all lower case ("food", "nee loan"): just a capital first letter
  if (!/[A-Z]/.test(s)) return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 48);
  return s.split(' ').map(titleWord).join(' ').slice(0, 48);
}

// "GP7T2HAVRN", "81VJ3GUFAM": a reference, not a name
const looksLikeId = (s) => /^[A-Z0-9]{6,}$/i.test(s) && /\d/.test(s) && /[A-Z]/i.test(s);

// SWIFT / connectIPS codes seen in Nepali alerts
const BANK_CODES = {
  NARB: 'Nabil Bank', NABIL: 'Nabil Bank',
  MBLN: 'Machhapuchchhre Bank',
  GLBB: 'Global IME Bank', GLOBAL: 'Global IME Bank',
  NICE: 'NIC Asia Bank', NICA: 'NIC Asia Bank',
  NMBB: 'NMB Bank', NMB: 'NMB Bank',
  CTZN: 'Citizens Bank',
  PRVU: 'Prabhu Bank',
  SIDD: 'Siddhartha Bank', SIDBL: 'Siddhartha Bank',
  NIBL: 'Nepal Investment Mega Bank', NIMB: 'Nepal Investment Mega Bank',
  KMBL: 'Kumari Bank',
  EVBL: 'Everest Bank',
  LXBL: 'Laxmi Sunrise Bank', SUNR: 'Laxmi Sunrise Bank',
  HIMA: 'Himalayan Bank', HBL: 'Himalayan Bank',
  SCBL: 'Standard Chartered', SCBN: 'Standard Chartered'
};

function bankName(code) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  return BANK_CODES[c] || BANK_CODES[c.slice(0, 5)] || BANK_CODES[c.slice(0, 4)] || null;
}

const BANK_CODE_RE = /^[A-Z]{4}(?:NP|NN|XP)[A-Z0-9]{0,5}$/;

// ---------------------------------------------------------------------------
// The user's own identity: names, phone numbers, account endings
// ---------------------------------------------------------------------------

const NOT_NAMES = new Set(['customer', 'user', 'sir', 'madam', 'member', 'client', 'valued', 'subscriber', 'account', 'holder', 'all']);

const lastDigits = (token) => {
  const digits = String(token || '').replace(/\D/g, '');
  return digits.length >= 3 ? digits.slice(-4) : null;
};

/**
 * Learns the user's first name, own phone numbers and account endings from
 * their alerts, merged with what was learned before. Nothing leaves the
 * device in the phone-only app.
 */
export function learnIdentity(bodies = [], base = {}) {
  const names = new Set(base.names || []);
  const phones = new Set(base.phones || []);
  const accounts = new Set(base.accounts || []);
  const walletNumbers = new Map();

  for (const raw of bodies) {
    const body = String(raw || '').replace(/\s+/g, ' ');
    const dear = body.match(/^Dear\s+([A-Za-z]{3,20})\b/);
    if (dear && !NOT_NAMES.has(dear[1].toLowerCase())) names.add(dear[1].toLowerCase());

    // Phone company messages about this phone
    for (const re of [/\bService\s+Number\s+(9\d{9})\b/i, /\bactivated\s+successfully\s+on\s+(9\d{9})\b/i, /\bfor\s+service\s+(9\d{9})\b/i, /\bby\s+(9\d{9})\.\s*Valid\s+until\b/i]) {
      const m = body.match(re);
      if (m) phones.add(m[1]);
    }

    // "your A/C ###0018", "Your account ##2740", "Your #24700001 has been", "From A/C:###2740 To", "From a/c : ###2740"
    for (const re of [
      /\byour\s+A\/C\s+(?:no\.?\s*)?([#*Xx\d]{4,})/i,
      /\bYour\s+account\s+(?:no\.?\s*)?([#*Xx\d]{4,})/i,
      /\bYour\s+(#?\d[\d#*Xx]{3,})\s+has\s+been\b/i,
      /^Withdrawn\b.*?\bFrom\s+A\/C\s*:?\s*([#*Xx\d]{4,})/i,
      /\bFrom\s+a\/c\s*:\s*([#*Xx\d]{4,})/i
    ]) {
      const m = body.match(re);
      const last = m && lastDigits(m[1]);
      if (last) accounts.add(last);
    }

    const wallet = body.match(/\b(?:e-?sewa|khalti|ime\s*pay)\s*(?:load\s+(?:to|for)\s+|\/)(9\d{9})\b/i);
    if (wallet) walletNumbers.set(wallet[1], (walletNumbers.get(wallet[1]) || 0) + 1);
  }

  // No phone company messages: the wallet most often loaded is almost always your own
  if (phones.size === 0 && walletNumbers.size > 0) {
    const [top, count] = [...walletNumbers.entries()].sort((a, b) => b[1] - a[1])[0];
    if (count >= 3) phones.add(top);
  }

  const cap = (set, n) => [...set].slice(-n);
  return { names: cap(names, 5), phones: cap(phones, 5), accounts: cap(accounts, 12) };
}

const isOwnAccount = (token, id) => {
  const last = lastDigits(token);
  return Boolean(last && (id.accounts || []).includes(last));
};
const isOwnPhone = (phone, id) => (id.phones || []).includes(String(phone));
const isOwnName = (name, id) => {
  const first = String(name || '').trim().split(/\s+/)[0]?.toLowerCase();
  return Boolean(first && first.length >= 3 && (id.names || []).includes(first));
};

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const CATEGORY_RULES = CATEGORY_KEYWORDS.flatMap(({ category, words }) =>
  words.map(word => ({
    category,
    length: word.replace(/\\[a-z]|[\\?*+()[\]]/g, '').length,
    // whole words only ("nea" must not match "near", "mart" not "M-Smart")
    pattern: new RegExp(`(?:^|[^a-z0-9])(?:${word})(?=$|[^a-z0-9])`, 'i')
  }))
);

/** Best category for a merchant and remarks: the longest matching keyword wins. */
export function suggestCategory(merchant, text = '') {
  const combined = `${merchant || ''} ${text || ''}`;
  let best = null;
  for (const rule of CATEGORY_RULES) {
    if ((!best || rule.length > best.length) && rule.pattern.test(combined)) best = rule;
  }
  return best ? best.category : 'General';
}

// ---------------------------------------------------------------------------
// Exclusions
// ---------------------------------------------------------------------------

export const SKIP_REASONS = {
  otp: 'OTP or security code',
  failed: 'Failed or declined',
  pending: 'Pending or on hold',
  promo: 'Offer or promotion',
  reminder: 'Bill or payment reminder',
  phone_balance: 'Paid from phone balance',
  balance: 'Balance only',
  no_amount: 'No amount found',
  not_money: 'Not a transaction'
};

// Only messages that actually carry a code count. Many real transaction alerts
// end with "Never share your OTP/MPIN", and those must still be imported.
function isOtpOrSecurityCode(text) {
  return [
    /\b(?:otp|one[\s-]time\s+pass(?:word|code)?|verification\s+code|security\s+code|auth(?:entication|orization)?\s+code|login\s+code|code|pin)\b(?:\s+(?:for|to)\b[^.:]{0,50}?)?\s*(?:is|:|-)\s*\d{4,8}\b/i,
    /\b(?:otp|verification\s+code|security\s+code)\b.{0,80}?\bis\s+\d{4,8}\b/i,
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

// "has been debited", "payment successful": a real transaction, even if it mentions a due date
const STRONG_TX = /\b(?:debited|credited|withdrawn|deposited|payment\s+(?:was\s+)?successful|has\s+been\s+paid|you\s+have\s+paid|successfully\s+paid|was\s+used)\b/i;

function isReminder(text) {
  if (STRONG_TX.test(text)) return false;
  return /\b(?:kindly|please)\s+pay\b|\bdue\s+amount\b|\bamount\s+due\b|\bminimum\s+(?:amount\s+)?due\b|\bpay\s+(?:it\s+)?(?:online\s+)?(?:by|before)\s+\d|\bis\s+due\s+(?:on|by)\b|\bdue\s+date\b/i.test(text);
}

// Packs and balance gifts move phone balance, not your money
function isPhoneBalanceOnly(text) {
  return /\bdeducted\s+from\s+(?:your\s+)?(?:main\s+)?balance\b/i.test(text) ||
    /\bhas\s+transferred\s+[\d,.]+\s*(?:Rupees|NPR|Rs\.?)\s+to\s+your\s+account\s+for\s+service\b/i.test(text);
}

const TX_VERB = /\b(debited|credited|deducted|received|paid|sent|transferred|withdrawn|deposited|loaded|charged|spent|purchase|payment\s+of|refunded|payment\s+successful)\b/i;

function isPromotionWithoutTransaction(text) {
  const promo = /\b(offer|discount|win\b|winner|lucky\s+draw|get\s+up\s+to|cashback\s+up\s+to|hurry|limited\s+time|apply\s+now|download\s+now|campaign|festive)\b/i.test(text);
  return promo && !TX_VERB.test(text);
}

function exclusion(body) {
  if (isOtpOrSecurityCode(body)) return 'otp';
  if (isFailedOrDeclined(body)) return 'failed';
  if (isPendingOrHold(body)) return 'pending';
  if (isPromotionWithoutTransaction(body)) return 'promo';
  if (isReminder(body)) return 'reminder';
  if (isPhoneBalanceOnly(body)) return 'phone_balance';
  return null;
}

// ---------------------------------------------------------------------------
// Readings: what a reader returns
// ---------------------------------------------------------------------------

const TRANSFER = 'Transfers & Repayments';
const INCOME = 'Income & Salary';

function reading(fields) {
  return { review: false, ...fields };
}

const transferOut = (amount, currency, merchant, extra = {}) =>
  reading({ amount, currency, type: 'transfer', merchant, category: TRANSFER, ...extra });

const ownAccountLabel = (token) => `your A/C ···${lastDigits(token) || ''}`.trim();

/** Wallet load to a phone number: your own wallet is a transfer, someone else's is a payment. */
function walletLoad(wallet, phone, amount, currency, ctx, extra = {}) {
  const name = /khalti/i.test(wallet) ? 'Khalti' : /ime/i.test(wallet) ? 'IME Pay' : 'eSewa';
  const remark = extra.remark || null;
  if (!phone || isOwnPhone(phone, ctx.identity)) {
    return transferOut(amount, currency, `${name} load`, {
      ...extra,
      // Not sure it was your own wallet when we don't know your number yet
      review: Boolean(phone) && (ctx.identity.phones || []).length === 0
    });
  }
  if ((ctx.identity.phones || []).length === 0) {
    return transferOut(amount, currency, `${name} load`, { ...extra, review: true, note: `${name} ${phone}` });
  }
  const category = remark ? suggestCategory(remark) : 'General';
  return reading({
    amount, currency, type: 'expense',
    merchant: `${name} to ${phone}`,
    category: category === 'General' ? TRANSFER : category,
    ...extra
  });
}

// ---------------------------------------------------------------------------
// Readers for specific alert formats
// ---------------------------------------------------------------------------

// NTC recharge: "Service Number 98XXXXXXXX has been credited for 294.09Rupees, your new balance is ..."
// Recharge card: "Your account has been credited for 98.03 NPR. ... Card SN. 1125..."
function readTelecom(body) {
  let m = body.match(new RegExp(String.raw`\bService\s+Number\s+(9\d{9})\s+has\s+been\s+credited\s+(?:for|with|by)\s+${AMT}\s*(?:Rupees|NPR|Rs\.?)`, 'i'));
  if (!m) m = body.match(new RegExp(String.raw`\bYour\s+account\s+has\s+been\s+credited\s+(?:for|with|by)\s+${AMT}\s*(?:NPR|Rupees|Rs\.?)\b.*\bCard\s+SN\b`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[2] ?? m[1]);
  if (!amount) return null;
  const ref = body.match(/\bTransaction\s+ID\s*:\s*([A-Z0-9-]{6,})/i)?.[1] || null;
  const card = /\bCard\s+SN\b/i.test(body);
  return reading({
    amount, currency: 'NPR', type: 'expense',
    merchant: card ? 'NTC recharge card' : 'NTC recharge',
    category: 'Mobile & Internet',
    ref,
    note: card ? null : 'Amount added to your phone balance'
  });
}

// SSF: "NPR 11874.11 deposited in your SSF account ... from B.L.C. International Pvt. Ltd."
function readSsf(body, ctx) {
  const m = body.match(new RegExp(String.raw`(${CUR})\s*${AMT}\s+(?:has\s+been\s+)?deposited\s+in(?:to)?\s+your\s+SSF\s+account\b(?:.*?\bfrom\s+(.+?)(?:\s+Thank\b|$))?`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[2]);
  if (!amount) return null;
  const employer = m[3] ? tidyName(m[3]) : null;
  return transferOut(amount, currencyCode(m[1], ctx.defaultCurrency), 'SSF contribution', {
    note: employer ? `Social Security Fund contribution from ${employer}` : 'Social Security Fund contribution'
  });
}

// "your Credit Card ***4975 was used at MEGA MART PVT LTD, NP for purchase of NPR 3816.00 with authid ..."
function readCardAlert(body, ctx) {
  const m = body.match(new RegExp(String.raw`\b(?:your\s+)?(credit|debit|dollar|prepaid|virtual|visa|master(?:card)?)?\s*card\s+[*xX#\d]*\d{3,4}\s+(?:was|has\s+been|is)\s+used\s+(?:at|on|for)\s+(.+?)\s+for\s+(?:a\s+)?(purchase|refund|payment|withdrawal|cash\s+withdrawal)\s+of\s+(${CUR})\s*${AMT}`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[5]);
  if (!amount) return null;
  const currency = currencyCode(m[4], ctx.defaultCurrency);
  const place = m[2].replace(/\s*,\s*[A-Z]{2}\s*$/, '').replace(/\s*,\s*$/, '');
  const merchant = tidyName(place) || 'Card payment';
  const cardType = m[1] ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} card` : 'Card';
  const action = m[3].toLowerCase();
  if (action === 'refund') {
    return reading({ amount, currency, type: 'refund', merchant, category: suggestCategory(merchant), note: cardType });
  }
  if (/withdrawal/.test(action)) {
    return reading({ amount, currency, type: 'expense', merchant: 'ATM withdrawal', category: 'Cash & ATM', note: `${cardType} at ${merchant}` });
  }
  return reading({ amount, currency, type: 'expense', merchant, category: suggestCategory(merchant), note: cardType });
}

// MBL keeps only the first 10 characters of the remarks: "food,CAFE", "CWD ATM @", "SALARY FMO"
function readBankRemark(remark, dir, amount, currency, ctx) {
  const r = String(remark || '').trim();
  const debit = dir === 'debit';

  if (!r) {
    return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: ctx.fallbackName, category: debit ? 'General' : INCOME });
  }
  if (/^(?:CWD|ATM)\b|\bATM\b/i.test(r)) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'ATM withdrawal', category: 'Cash & ATM' })
      : reading({ amount, currency, type: 'refund', merchant: 'ATM reversal', category: 'Cash & ATM' });
  }
  if (/^POS\b/i.test(r)) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'Card payment', category: 'General', note: 'Debit card (POS)' })
      : reading({ amount, currency, type: 'refund', merchant: 'Card refund', category: 'General' });
  }
  if (/^SALARY\b|\bSALARY$/i.test(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: 'Salary', category: INCOME, remark: r });
  }
  if (/fone\s*loan|\bloan\b/i.test(r)) {
    const lender = /fone\s*loan/i.test(r) ? 'FoneLoan' : 'Loan';
    if (!debit) return transferOut(amount, currency, lender, { note: 'Loan received' });
    if (/fone\s*loan\s*S/i.test(r) || /repay|settle|emi/i.test(r)) return transferOut(amount, currency, `${lender} repayment`);
    if (/fone\s*loan/i.test(r)) {
      return reading({ amount, currency, type: 'expense', merchant: 'FoneLoan fee', category: 'Fees & Banking', note: 'Charged when the loan was paid out' });
    }
  }
  if (/^(?:ESEWA|E-SEWA|IME\s*KHALTI|KHALTI|IME\s*PAY)\b/i.test(r)) {
    const wallet = /khalti/i.test(r) ? 'Khalti' : /ime\s*pay/i.test(r) ? 'IME Pay' : 'eSewa';
    return debit
      ? transferOut(amount, currency, `${wallet} load`)
      : transferOut(amount, currency, `From ${wallet}`, { note: 'Moved from your wallet to your bank' });
  }
  if (/^WD\s*:\s*\d/i.test(r) && !debit) {
    return transferOut(amount, currency, 'Wallet to bank', { note: 'Moved from your wallet to your bank' });
  }
  if (/^credit\s*car|^\d{4,6}X{3,}/i.test(r)) {
    return transferOut(amount, currency, 'Credit card payment');
  }
  if (/\bcharges?\b|\bfee\b|\bannual\b|^MSMART\s*ANN|^CIC\b|\bcommission\b/i.test(r)) {
    const fee = /^MSMART/i.test(r) ? 'M-Smart annual fee' : /^CIC\b/i.test(r) ? 'CIC charge' : tidyName(r);
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: fee, category: 'Fees & Banking' });
  }
  if (/^(?:own|self)\b|\b(?:own|self)\s+(?:a\/c|account|transfer)\b/i.test(r)) {
    return transferOut(amount, currency, 'Transfer between your accounts');
  }

  // A bank code: money from or to another bank, no name given ("SIDDNPKA22", "NIMBXP1166")
  const code = r.match(/^([A-Z]{4}(?:NP|XP)[A-Z0-9]{0,6})$/);
  if (code && BANK_CODE_RE.test(code[1].slice(0, 8)) || /^[A-Z]{4}XP\d+$/.test(r)) {
    const bank = bankName(r) || 'another bank';
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: `Transfer to ${bank}`, category: TRANSFER })
      : reading({ amount, currency, type: 'income', merchant: `From ${bank}`, category: INCOME });
  }
  if (/^ACCOUNT\s*FT/i.test(r)) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'Fund transfer', category: TRANSFER })
      : reading({ amount, currency, type: 'income', merchant: 'Fund transfer', category: INCOME });
  }
  if (/^DEP\b/i.test(r) && !debit) {
    return reading({ amount, currency, type: 'income', merchant: 'Cash deposit', category: INCOME, remark: r });
  }
  if (/\b(?:ntc|ncell)\b/i.test(r)) {
    const telco = /ncell/i.test(r) ? 'Ncell' : 'NTC';
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: /data/i.test(r) ? `${telco} data pack` : `${telco} top-up`, category: 'Mobile & Internet' });
  }
  if (/^MBL\d{5,}$/i.test(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: 'MBL transfer', category: debit ? 'General' : INCOME, note: r });
  }
  if (looksLikeId(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: debit ? 'Payment' : 'Deposit', category: debit ? 'General' : INCOME, note: `Ref ${r}` });
  }

  // "food,CAFE": your remark, then who was paid. "food,IBFT": no name, only the channel.
  let mine = r;
  let party = '';
  const comma = r.match(/^([^,;]*)[,;](.*)$/);
  if (comma) {
    mine = comma[1].trim();
    party = comma[2].trim();
  }
  const channelOnly = !party || party.replace(/[^A-Za-z]/g, '').length < 2 ||
    /^(?:IBFT?|IB|I|C|FT|NPS?|IPS|CIPS|QR|FPQR|Sale|Sales|Remarks?)\b\s*\S{0,3}$/i.test(party) || /^Remarks?\s*\d*$/i.test(mine);
  const generic = /^(?:Remarks?\s*\d*|Sales?|Payment(?:\s+to)?|Pay|Transfer|Trf)$/i.test(mine);
  const name = channelOnly
    ? (generic || mine.length < 2 ? 'Payment' : tidyName(mine))
    : tidyName(party);
  const words = `${channelOnly ? '' : party} ${mine}`;
  if (/^(?:transfer|trf|fund\s*transfer)$/i.test(mine)) {
    return reading({ amount, currency, type: debit ? 'transfer' : 'income', merchant: debit ? 'Transfer' : 'Fund transfer', category: debit ? TRANSFER : INCOME, review: debit, remark: r });
  }
  if (!debit) {
    return reading({ amount, currency, type: 'income', merchant: name, category: INCOME, remark: channelOnly ? null : mine || null });
  }
  return reading({
    amount, currency, type: 'expense',
    merchant: name,
    category: suggestCategory(words),
    remark: !channelOnly && mine && mine.length > 1 ? mine : null
  });
}

// MBL: "Dear NAME,NPR 22,800.00 Withdrawn from your A/C ###0018 on 24/09/2026 Remarks: Redmi phon Available Bal: ..."
function readMblAccount(body, ctx) {
  const m = body.match(new RegExp(String.raw`^Dear\s+[^,]{1,40}?\s*,\s*(${CUR})\s*${AMT}\s+(Withdrawn|Debited|Deposited|Credited)\s+(?:from|in|into|to)\s+your\s+A\/C\s+([#*Xx\d]+)(?:\s+on\s+\S+)?(?:\s+Remarks?\s*:\s*(.*?))?\s*(?:Available\s+Bal|Avl\.?\s*Bal|Bal\s*:|For\s+app|-?\s*MBL\b|$)`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[2]);
  if (!amount) return null;
  const dir = /withdrawn|debited/i.test(m[3]) ? 'debit' : 'credit';
  return readBankRemark(m[5], dir, amount, currencyCode(m[1], ctx.defaultCurrency), ctx);
}

// Remarks such as "ESEWA LOAD to 98XXXXXXXX", "NXT:FPQR:...:Name", ":Int.Pd:", "SC NO.: ..., Consumer ID: ..."
function readLongRemark(remark, dir, amount, currency, ctx) {
  const r = String(remark || '').trim().replace(/[.,;:\s]+$/, '');
  const debit = dir === 'debit';
  let m;

  if ((m = r.match(/\b(e-?sewa|khalti|ime\s*pay)\s+load\b(?:\s+(?:to|for))?\s*(\d{7,10})?/i))) {
    const phone = m[2] && /^9\d{9}$/.test(m[2]) ? m[2] : null;
    return debit ? walletLoad(m[1], phone, amount, currency, ctx) : transferOut(amount, currency, 'From wallet');
  }
  if (/\bATM\b|\bCWD\b/i.test(r)) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'ATM withdrawal', category: 'Cash & ATM' })
      : reading({ amount, currency, type: 'refund', merchant: 'ATM reversal', category: 'Cash & ATM' });
  }
  if (/^POS\b/i.test(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: debit ? 'Card payment' : 'Card refund', category: 'General', note: 'Debit card (POS)' });
  }
  if (/\b(?:fee|charges?|commission|penalty)\b/i.test(r) && !/\b(?:fee\s+refund|reversal)\b/i.test(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: /debit\s*card|card/i.test(r) ? 'Card fee' : 'Bank fee', category: 'Fees & Banking', remark: r.slice(0, 40) });
  }
  if (/[:\s]Int\.?\s*Pd\b|\binterest\b/i.test(r) && !/charge/i.test(r)) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'Interest charged', category: 'Fees & Banking' })
      : reading({ amount, currency, type: 'income', merchant: 'Interest', category: INCOME });
  }
  if (/W\.?\s*Tax\s*Pd|\bTDS\b|withholding/i.test(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: 'Tax on interest', category: 'Fees & Banking' });
  }
  if (/\bRD\s+INSTALL?MENT\b|\b(?:RD|recurring\s+deposit)\b.*\b(?:install?ment|deposit(?:ed)?)\b/i.test(r)) {
    return transferOut(amount, currency, 'Recurring deposit', { note: debit ? 'To your deposit account' : 'Into your deposit account' });
  }
  if (/\b(?:RD|FD|fixed\s+deposit|recurring\s+deposit)\b.*\b(?:prematur\w*|maturity|matured|clos\w*)/i.test(r)) {
    return transferOut(amount, currency, /\bFD\b|fixed/i.test(r) ? 'Fixed deposit' : 'Recurring deposit', { note: 'From your deposit account' });
  }
  if (/\bSC\s*NO\.?\s*:.*\bConsumer\s+ID\b/i.test(r) || /\bNEA\b/i.test(r)) {
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: 'NEA electricity', category: 'Utilities & Bills' });
  }
  // QR payments: "NXT:FPQR:683017304:4808:98XXXXXXXX:BOALNPKA:Shop name", "MPAY FPQR,20300736"
  if (/\bFPQR\b/i.test(r)) {
    const parts = r.split(/[:,]/).map(s => s.trim()).filter(Boolean);
    const last = parts[parts.length - 1] || '';
    const shop = /^(?:fonepay\w*|\d+|[A-Z]{4}NP[A-Z]{2})$/i.test(last) || /^fonepa/i.test(last) ? null : tidyName(last);
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: shop || 'Fonepay QR', category: shop ? suggestCategory(shop) : 'General' });
  }
  // Bank transfers: "NXT:IBFT:888997690:4484:LXBLNNXT:NARBNPKA:NAME", "FON:IBFT:113893728"
  if (/\bIBFT\b/i.test(r)) {
    const parts = r.split(':').map(s => s.trim()).filter(Boolean);
    const codes = parts.filter(p => BANK_CODE_RE.test(p.toUpperCase()) || /^[A-Z]{4}N[A-Z]{3,5}$/.test(p));
    const last = parts[parts.length - 1] || '';
    const person = /^[A-Za-z][A-Za-z .]{1,40}$/.test(last) && !codes.includes(last) && !/^IBFT$/i.test(last) ? last : null;
    if (person && isOwnName(person, ctx.identity)) return transferOut(amount, currency, 'Transfer between your accounts');
    const otherBank = codes.length ? bankName(debit ? codes[codes.length - 1] : codes[0]) : null;
    const who = person ? tidyName(person) : otherBank ? (debit ? `Transfer to ${otherBank}` : `From ${otherBank}`) : 'Fund transfer';
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: who, category: TRANSFER })
      : reading({ amount, currency, type: 'income', merchant: who, category: INCOME });
  }
  // Mobile banking to another bank: "MPAY MBLNNPKA;1710"
  if ((m = r.match(/^MPAY\s+([A-Z]{4}NP[A-Z0-9]{2})/i))) {
    const bank = bankName(m[1]) || 'another bank';
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: `Transfer to ${bank}`, category: TRANSFER })
      : reading({ amount, currency, type: 'income', merchant: `From ${bank}`, category: INCOME });
  }
  if (/\bsalary\b/i.test(r) && !debit) {
    return reading({ amount, currency, type: 'income', merchant: 'Salary', category: INCOME, remark: r });
  }
  if (/\bremit/i.test(r) && !debit) {
    return reading({ amount, currency, type: 'income', merchant: 'Remittance', category: INCOME });
  }
  // Otherwise the remark itself, cut at the first separator
  const head = r.split(/[;,|]|\s+Trace\s*ID\b/i)[0].trim();
  const name = /^[A-Za-z][A-Za-z0-9 &'.\-]{1,40}$/.test(head) ? tidyName(head) : ctx.fallbackName;
  return debit
    ? reading({ amount, currency, type: 'expense', merchant: name, category: suggestCategory(head) })
    : reading({ amount, currency, type: 'income', merchant: name, category: INCOME });
}

// Nabil and similar: "Dear Customer, Your #24700001 has been debited by NPR 329.0 on 2025-10-06 10:15:18. Remarks: ..."
function readAccountRemarks(body, ctx) {
  const m = body.match(new RegExp(String.raw`\bYour\s+(?:a\/c\s+|account\s+)?(?:no\.?\s*)?(#?\d[\dXx#*]{3,}|[#*Xx]+\d{3,})\s+has\s+been\s+(debited|credited|withdrawn|deposited)\s+(?:by|with|for)\s+(${CUR})\s*${AMT}(?:\s+on\s+[^,]+?)?[.,]\s*Remarks?\s*:\s*(.*?)\s*(?:Download\s+App|For\s+app|Activate\s+bit\.ly|bit\.ly|https?:|Available\s+Bal|Avl\.?\s*Bal|$)`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[4]);
  if (!amount) return null;
  const dir = /debited|withdrawn/i.test(m[2]) ? 'debit' : 'credit';
  return readLongRemark(m[5], dir, amount, currencyCode(m[3], ctx.defaultCurrency), ctx);
}

const AD_WORDS = /\b(?:mutual\s+fund|apply|opens?|meroshare|download|visit|https?|www\.|offer|ipo|scheme|install|app\b)/i;

// What follows "by" in Global IME alerts
function readByPart(by, dir, amount, currency, ctx) {
  const b = String(by || '').trim();
  const debit = dir === 'debit';
  let m;

  if (!b) return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: ctx.fallbackName, category: debit ? 'General' : INCOME });

  if ((m = b.match(/^from\s*:\s*ATM\s*\/\s*(.+)$/i))) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'ATM withdrawal', category: 'Cash & ATM', note: tidyName(m[1]) })
      : reading({ amount, currency, type: 'refund', merchant: 'ATM reversal', category: 'Cash & ATM' });
  }
  if ((m = b.match(/^from\s*:\s*POS\s*\/\s*(.+)$/i))) {
    const shop = tidyName(m[1]);
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: shop || 'Card payment', category: suggestCategory(shop) });
  }
  if ((m = b.match(/^FonePay\s*:\s*FPQR\s*:\s*(\d+)(?:\s*:\s*(.*))?$/i))) {
    // Anything after the QR id is usually the bank's advert, not the shop
    const tail = (m[2] || '').trim();
    const shop = tail && !AD_WORDS.test(tail) && tail.length <= 40 ? tidyName(tail) : null;
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: shop || 'Fonepay QR', category: shop ? suggestCategory(shop) : 'General', note: `QR ${m[1]}` });
  }
  if ((m = b.match(/^FonePay\s*:\s*IBFT\s*:\s*(\d+)/i))) {
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: 'Fonepay transfer', category: TRANSFER })
      : reading({ amount, currency, type: 'income', merchant: 'Fonepay transfer', category: INCOME });
  }
  // "FPS:FPQR:id:n:id:BANKCODE:SHOP"
  if ((m = b.match(/^FPS\s*:\s*FPQR\s*:(?:[^:]*:){2,3}\s*([A-Z]{4}[A-Z0-9]{2,6})\s*:\s*(.+)$/i))) {
    const shop = tidyName(m[2]);
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: shop || 'Fonepay QR', category: suggestCategory(shop) });
  }
  // "FPS:IBFT:id:n:YOURBANK:THEIRBANK:NAME"
  if ((m = b.match(/^FPS\s*:\s*IBFT\s*:(?:[^:]*:){1,2}\s*([A-Z]{4}[A-Z0-9]{2,6})\s*:\s*([A-Z]{4}[A-Z0-9]{2,6})\s*:\s*(.+)$/i))) {
    const person = m[3].trim();
    if (isOwnName(person, ctx.identity)) {
      const bank = bankName(m[2]);
      return transferOut(amount, currency, 'Transfer between your accounts', { note: bank ? `${debit ? 'To' : 'From'} your ${bank} account` : null });
    }
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: tidyName(person), category: TRANSFER, note: bankName(m[2]) ? `To ${bankName(m[2])}` : null })
      : reading({ amount, currency, type: 'income', merchant: tidyName(person), category: INCOME, note: bankName(m[2]) ? `From ${bankName(m[2])}` : null });
  }
  // connectIPS: "CIPS/NETRADHAM EYECARE CENTER/HBL", "CIPS/salary of Feb 2025/NMB", "CIPS/50V7CLK91Q0-1/SUNR"
  if ((m = b.match(/^CIPS\s*\/\s*(.+?)\s*\/\s*([A-Za-z_]+)\s*$/i))) {
    const desc = m[1].trim();
    const bank = bankName(m[2]) || m[2].toUpperCase();
    const idLike = !/\s/.test(desc) && /\d/.test(desc);
    if (/\bsalary\b/i.test(desc)) {
      return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: 'Salary', category: INCOME, remark: desc });
    }
    if (idLike) {
      return debit
        ? reading({ amount, currency, type: 'expense', merchant: `connectIPS to ${bank}`, category: TRANSFER, review: true, note: 'If this went to your own account, change it to Transfer' })
        : reading({ amount, currency, type: 'income', merchant: `connectIPS from ${bank}`, category: INCOME });
    }
    if (isOwnName(desc, ctx.identity)) return transferOut(amount, currency, 'Transfer between your accounts');
    const who = tidyName(desc);
    return debit
      ? reading({ amount, currency, type: 'expense', merchant: who, category: suggestCategory(who) === 'General' ? TRANSFER : suggestCategory(who), note: `connectIPS · ${bank}` })
      : reading({ amount, currency, type: 'income', merchant: who, category: INCOME, note: `connectIPS · ${bank}` });
  }
  if ((m = b.match(/^as\s*:\s*(.+)$/i))) {
    const what = m[1].trim();
    const remit = /remit/i.test(what);
    return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: remit ? 'Remittance' : tidyName(what), category: debit ? suggestCategory(what) : INCOME });
  }
  if (/\bfund\s*load\b|\bwallet\s*load\b/i.test(b)) {
    return debit ? transferOut(amount, currency, 'Wallet load') : transferOut(amount, currency, 'From wallet');
  }
  // "R6BMFNUIDN5,HIMALAYAN BEANS BREW": QR reference, then the shop
  if ((m = b.match(/^([A-Z0-9]{5,16}),\s*(.+)$/))) {
    const shop = tidyName(m[2]);
    if (/\bsaving\s+and\s+credit\b|\bcooperative\b|\bco-?op/i.test(m[2])) {
      return transferOut(amount, currency, shop, { note: 'Cooperative savings or loan' });
    }
    return reading({ amount, currency, type: debit ? 'expense' : 'refund', merchant: shop || 'Payment', category: suggestCategory(shop), ref: m[1] });
  }
  // "ITNL032/AUSTRALIAN COLLEGE"
  if ((m = b.match(/^([A-Z0-9]{4,24})\s*\/\s*([A-Za-z].+)$/i)) && /\d/.test(m[1])) {
    m = [m[0], m[2]];
    const who = tidyName(m[1]);
    return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: who, category: debit ? suggestCategory(who) : INCOME });
  }
  const who = /^[A-Za-z][A-Za-z0-9 &'.\-]{1,40}$/.test(b) && !AD_WORDS.test(b) ? tidyName(b) : ctx.fallbackName;
  return reading({ amount, currency, type: debit ? 'expense' : 'income', merchant: who, category: debit ? suggestCategory(who) : INCOME });
}

// Global IME: "Dear user, Your account ##2740 has been Debited by NPR 710 on 2025-07-05 19:58:03 by:FonePay:FPQR:..."
function readAccountBy(body, ctx) {
  const m = body.match(new RegExp(String.raw`\bYour\s+account\s+([#*Xx\d]+)\s+(?:has\s+been|is|was)\s+(debited|credited)\s+(?:by|with|for)\s+(${CUR})\s*${AMT}(?:\s+on\s+\d[\d\-\/]*(?:\s+[\d:]+)?)?\s*(?:by\s*:?\s*(.*))?$`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[4]);
  if (!amount) return null;
  const dir = /debited/i.test(m[2]) ? 'debit' : 'credit';
  return readByPart(m[5], dir, amount, currencyCode(m[3], ctx.defaultCurrency), ctx);
}

// "Withdrawn Rs 682.75 From A/C:###2740 To A/C:###2929 with Remarks:MOS//ECOMTOPUP charge:0 Txn ID:2ZMZYZMYOQ3"
function readAccountToAccount(body, ctx) {
  const m = body.match(new RegExp(String.raw`^Withdrawn\s+(${CUR})?\s*${AMT}\s+From\s+A\/C\s*:?\s*([#*Xx\d]+)\s+To\s+A\/C\s*:?\s*([#*Xx\d]+)(?:\s+with\s+Remarks?\s*:\s*(.*?))?(?:\s+charge\s*:\s*[\d.]+)?\s+(?:Txn|TX)\s*ID\s*:\s*([A-Z0-9]+)`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[2]);
  if (!amount) return null;
  const currency = currencyCode(m[1], ctx.defaultCurrency);
  const remark = (m[5] || '').trim();
  const ref = m[6];
  if (/ECOM\s*TOP\s*UP/i.test(remark)) return transferOut(amount, currency, 'Dollar card top-up', { ref, note: `To ${ownAccountLabel(m[4])}` });
  if (isOwnAccount(m[4], ctx.identity) || /\b(?:own|self)\b/i.test(remark)) {
    return transferOut(amount, currency, 'Transfer between your accounts', { ref, note: `To ${ownAccountLabel(m[4])}` });
  }
  const purpose = remark.replace(/^MOS\/+/i, '').replace(/\/+/g, ' ').trim();
  const payee = purpose.match(/\b(?:trf|transfer|sent)\s+to\s+([A-Za-z][A-Za-z .]{1,30}?)(?:\s+from\b|\s*$)/i)?.[1];
  if (payee && isOwnName(payee, ctx.identity)) return transferOut(amount, currency, 'Transfer between your accounts', { ref });
  return reading({ amount, currency, type: 'expense', merchant: payee ? tidyName(payee) : `Transfer to A/C ···${lastDigits(m[4]) || ''}`, category: purpose ? suggestCategory(purpose) === 'General' ? TRANSFER : suggestCategory(purpose) : TRANSFER, ref, remark: purpose || null });
}

// "Deposited 682.75 from A/C:###2740 on 4/22/2025, 10:15:31 PM. TX ID: 2ZMZYZMYOQ3"
function readDepositFromAccount(body, ctx) {
  const m = body.match(new RegExp(String.raw`^Deposited\s+(${CUR})?\s*${AMT}\s+from\s+A\/C\s*:?\s*([#*Xx\d]+)(?:\s+on\s+.+?)?[.,]?\s*(?:(?:Txn|TX)\s*ID\s*:\s*([A-Z0-9]+))?\s*$`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[2]);
  if (!amount) return null;
  const currency = currencyCode(m[1], ctx.defaultCurrency);
  const ref = m[4] || null;
  if (isOwnAccount(m[3], ctx.identity)) {
    return transferOut(amount, currency, 'Transfer between your accounts', { ref, note: `From ${ownAccountLabel(m[3])}` });
  }
  return reading({ amount, currency, type: 'income', merchant: `From A/C ···${lastDigits(m[3]) || ''}`, category: INCOME, ref });
}

// "Payment successful to eSewa with amount 1,300.00 and remarks MOS/eSewa/98XXXXXXXX/esewa From a/c : ###2740 Txn ID : NBNABIXSATO"
function readPaymentSuccessful(body, ctx) {
  const m = body.match(new RegExp(String.raw`\bPayment\s+(?:was\s+)?successful\s+(?:to|for)\s+(.+?)\s+with\s+amount\s+(?:of\s+)?(${CUR})?\s*${AMT}(?:\s+and\s+remarks?\s+(.*?))?(?:\s+From\s+a\/c\s*:?\s*[#*Xx\d]+)?(?:\s+(?:Txn\s*ID|TXN)\s*:?\s*([A-Z0-9]+))?\s*\.?$`, 'i'));
  if (!m) return null;
  const amount = toAmount(m[3]);
  if (!amount) return null;
  const currency = currencyCode(m[2], ctx.defaultCurrency);
  const biller = m[1].trim();
  const remarks = (m[4] || '').trim();
  const ref = m[5] || null;

  if (/^(?:e-?sewa|khalti|ime\s*pay)$/i.test(biller)) {
    const pm = remarks.match(/\/(9\d{9})(?:\/(.*))?$/);
    const remark = pm?.[2]?.trim();
    const own = /^(?:e-?sewa|khalti|imepay|ime pay|load|v|call)$/i.test(remark || '');
    return walletLoad(biller, pm?.[1] || null, amount, currency, ctx, { ref, remark: remark && !own ? remark : null });
  }
  if (/smart\s*qr|fonepay|\bQR\b/i.test(biller)) {
    return reading({ amount, currency, type: 'expense', merchant: 'QR payment', category: 'General', ref });
  }
  const name = tidyName(biller);
  return reading({ amount, currency, type: 'expense', merchant: name, category: suggestCategory(name, remarks.replace(/^MOS\/+/i, '')), ref });
}

const READERS = [
  readTelecom,
  readSsf,
  readCardAlert,
  readMblAccount,
  readAccountToAccount,
  readDepositFromAccount,
  readAccountRemarks,
  readAccountBy,
  readPaymentSuccessful
];

// ---------------------------------------------------------------------------
// General reader, for any other format
// ---------------------------------------------------------------------------

function maskBalances(text) {
  return text.replace(
    new RegExp(String.raw`\b(?:avl\.?|avail(?:able)?\.?|current|curr\.?|ledger|ac|a\/c|account|wallet|new|remaining|closing|total)?\s*bal(?:ance)?\.?(?:\s+(?:is|of|as\s+on\s+\S+))?\s*[:\-]?\s*${CUR}?\s*\d[\d,]*(?:\.\d+)?\s*(?:Rupees|NPR)?`, 'gi'),
    ' [BALANCE] '
  );
}

const AMOUNT_PATTERNS = [
  // "debited by NPR 1,500.00", "paid Rs. 500 for", "received Rs 200 from", "credited with NPR 10,000"
  new RegExp(String.raw`\b(?:debited|credited|deducted|withdrawn|deposited|transferred|loaded|charged|spent|paid|sent|received|refunded|refund|withdrawal|deposit|payment|purchase|debit|credit|transfer|cashback)(?:\s+(?:by|with|of|for|amount|amt))*\s*[:\-]?\s*(${CUR})?\s*${AMT}`, 'i'),
  // "NPR 1,500.00 has been debited", "Rs. 500 received", "Rs 200 is credited"
  new RegExp(String.raw`(${CUR})\s*${AMT}\s+(?:(?:has|have)\s+been\s+|is\s+|was\s+)?(?:successfully\s+)?(?:debited|credited|deducted|received|sent|paid|transferred|withdrawn|deposited|loaded|charged|refunded)`, 'i'),
  // "Amount: NPR 500" / "Amt: Rs 500" / "with amount 500.00"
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
    const amount = toAmount(raw);
    if (!amount) continue;
    // A bare whole number with no currency next to it ("used 3 times") is not an amount,
    // unless "Rupees" or "NPR" follows it ("credited for 200Rupees")
    const after = sanitized.slice(m.index + m[0].length, m.index + m[0].length + 8);
    const suffix = /^\s*(?:Rupees|NPR|Rs\b)/i.test(after);
    if (!token && !raw.includes('.') && !suffix) continue;
    return { amount, currency: currencyCode(token || (suffix ? 'NPR' : null), defaultCurrency) };
  }

  // "200.00Rupees", "98.03 NPR"
  const suffixed = sanitized.match(new RegExp(String.raw`${AMT}\s*(Rupees|NPR)\b`, 'i'));
  if (suffixed && toAmount(suffixed[1])) {
    return { amount: toAmount(suffixed[1]), currency: 'NPR', weak: true };
  }

  // Last resort: any currency-tagged amount that is not a balance
  const any = sanitized.match(new RegExp(String.raw`(${CUR})\s*${AMT}`, 'i'));
  if (any && toAmount(any[2])) {
    return { amount: toAmount(any[2]), currency: currencyCode(any[1], defaultCurrency), weak: true };
  }
  return null;
}

const WALLET_LOAD = /\b(wallet\s+load|load(?:ed)?\s+(?:to|into|in|from)\b|(?:e-?sewa|khalti|ime\s*pay)\s+load|load\s+fund|fund\s+load|top\s*up\s+(?:of\s+)?(?:your\s+)?wallet|bank\s+to\s+wallet|wallet\s+to\s+bank|to\s+(?:your\s+)?(?:e-?sewa|khalti)\b|from\s+(?:your\s+)?(?:e-?sewa|khalti)\b|fund\s+transfer\s+to\s+own|own\s+account)\b/i;

export function classifyType(text) {
  if (/\b(refund(ed)?|reversal|reversed|charge\s*back)\b/i.test(text)) return 'refund';
  if (/\b(cashback|salary|payroll|remittance|interest\s+credited|dividend)\b/i.test(text)) return 'income';
  if (WALLET_LOAD.test(text)) return 'transfer';
  if (/\b(credited|received|deposited|deposit\s+of|salary|remittance|cashback|interest\s+credited)\b/i.test(text)) return 'income';
  return 'expense';
}

const NOT_A_NAME = /^(your|you|a\/?c|ac|account|acc|wallet|the|a|an|my|mobile|no|number|available|avl|bal|balance|xx+|\*+|\d+)\b/i;

function cleanName(raw) {
  if (!raw) return null;
  const name = raw
    .replace(/\[BALANCE\]/g, ' ')
    .replace(/\b(on|via|using|with|ref|txn|trace|dated?|date|time|at\s+\d|avl|avail|available|bal|balance|remarks?|thank|thanks|call|helpline|for\s+details|for\s+app|download|npr|rs|nrs)\b.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s.,;:\-]+$/, '')
    .trim();
  if (name.length < 2 || NOT_A_NAME.test(name) || /^[\d\s*xX\/-]+$/.test(name)) return null;
  return name.slice(0, 40);
}

const REMARKS = /\b(?:remarks?|rmks?|narration|purpose|desc(?:ription)?|particulars?)\s*[:\-]\s*([^;]{2,50}?)(?=\.\s|\s-\s|\s+(?:txn|ref|trace|avl|bal|available|for\s+app|download)\b|$)/i;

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

function readGeneral(body, ctx) {
  const amountInfo = extractAmount(body, ctx.defaultCurrency);
  if (!amountInfo) return { skip: /\bbal(?:ance)?\b/i.test(body) ? 'balance' : 'no_amount' };
  // A currency amount with no transaction wording at all (e.g. "Your limit is Rs 50,000") is not a transaction
  if (amountInfo.weak && !TX_VERB.test(body)) return { skip: 'not_money' };

  const type = classifyType(body);
  const counterparty = extractMerchant(body);
  const remarks = extractRemarks(body);

  let confidence = 100;
  if (!counterparty) confidence -= 15;
  if (amountInfo.weak) confidence -= 20;
  if (type === 'refund' || type === 'transfer') confidence -= 10;
  if (!extractReference(body)) confidence -= 5;

  let merchant = counterparty ? (/^salary\b/i.test(counterparty) ? 'Salary' : tidyName(counterparty)) : ctx.fallbackName;
  const category = type === 'transfer' ? TRANSFER
    : type === 'income' ? INCOME
    : suggestCategory(counterparty || '', remarks || '');
  if (!merchant) merchant = ctx.fallbackName;

  return {
    reading: reading({
      amount: amountInfo.amount,
      currency: amountInfo.currency,
      type,
      merchant,
      category,
      remark: remarks && remarks !== counterparty ? remarks : null,
      review: confidence < 75
    })
  };
}

// ---------------------------------------------------------------------------
// Reference and date
// ---------------------------------------------------------------------------

function extractReference(text) {
  const m = text.match(/\b(?:transaction\s*(?:id|no\.?|number)|txn\s*(?:id|no\.?)?|tx\s*id|ref(?:erence)?\s*(?:no\.?|id|#)?|trace\s*(?:no\.?|id)?|rrn|stan)\s*[:.#-]*\s*([A-Z0-9][A-Z0-9-]{4,30})\b/i);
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
// Entry points
// ---------------------------------------------------------------------------

/**
 * Reads one SMS. Returns { tx } for a transaction, or { tx: null, skip } with
 * the reason it is not one (see SKIP_REASONS).
 *
 * @param {Object} sms  { id, sender, body, date (ms), localDate (YYYY-MM-DD, phone's timezone) }
 * @param {Object} [opts]
 * @param {string} [opts.source]   matched source id (MBL, ESEWA, KHALTI, CUSTOM)
 * @param {string} [opts.defaultCurrency] currency when the message has none (default NPR)
 * @param {Object} [opts.identity] the user's names, phones and account endings (learnIdentity)
 */
export function readSms(sms, opts = {}) {
  const body = String(sms?.body || '').replace(/\s+/g, ' ').trim();
  if (!body) return { tx: null, skip: 'not_money' };
  const source = opts.source || 'CUSTOM';
  const ctx = {
    source,
    defaultCurrency: opts.defaultCurrency || 'NPR',
    identity: opts.identity || {},
    fallbackName: senderLabel(sms?.sender, source)
  };

  const skip = exclusion(body);
  if (skip) return { tx: null, skip };

  let read = null;
  for (const reader of READERS) {
    read = reader(body, ctx);
    if (read) break;
  }
  if (!read) {
    const general = readGeneral(body, ctx);
    if (general.skip) return { tx: null, skip: general.skip };
    read = general.reading;
  }

  // The SMS arrives when the transaction happens, so its received date is the
  // most reliable date (bank messages may carry Bikram Sambat dates in the text).
  const date = (sms.localDate && /^\d{4}-\d{2}-\d{2}$/.test(sms.localDate))
    ? sms.localDate
    : (isoDateFromTimestamp(sms.date) || new Date().toISOString().split('T')[0]);

  const label = senderLabel(sms?.sender, source);
  const details = [read.remark ? `Remarks: ${read.remark}` : null, read.note || null].filter(Boolean).join(' · ');
  const type = read.type;

  return {
    tx: {
      messageId: sms.id ? `sms_${sms.id}` : null,
      amount: read.amount,
      currency: read.currency,
      merchant: read.merchant || label,
      date,
      type,
      category: type === 'transfer' ? TRANSFER : (read.category || 'General'),
      status: read.review ? 'needs_review' : 'confirmed',
      referenceNumber: read.ref || extractReference(body),
      source: 'sms',
      smsSource: source,
      smsSender: label,
      isPossibleDuplicate: false,
      rawSubject: body.slice(0, 400),
      notes: details ? `${details} · imported from ${label} SMS` : `Imported from ${label} SMS`
    },
    skip: null
  };
}

/** The transaction for one SMS, or null when it is not a transaction. */
export function parseSmsToTransaction(sms, opts = {}) {
  return readSms(sms, opts).tx;
}
