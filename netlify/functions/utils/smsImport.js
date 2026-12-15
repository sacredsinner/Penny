/**
 * SMS import shared by the server (api.js) and the phone-only Android app.
 * No Node-only code here: it runs in the app's WebView too.
 */
import { batchCreateTransactions, updateUser } from './db.js';
import { parseSmsToTransaction } from './smsParser.js';
import { normaliseSmsConfig, matchSmsSource, matchSmsSourceWithBody } from './smsSources.js';

// Sample SMS alerts for Demo Mode (imported with source "demo" and clearly labelled)
export const SAMPLE_SMS = [
  { id: 'demo_mbl_1', sender: 'MBL_ALERT', daysAgo: 0, body: 'Dear Customer, Your A/C 01XXXXXX0012 has been debited by NPR 1,500.00 for Bhatbhateni Super Store. Avl Bal: NPR 25,340.50. -MBL' },
  { id: 'demo_mbl_2', sender: 'MBL_ALERT', daysAgo: 1, body: 'Dear Customer, Your A/C 01XXXXXX0012 has been debited by NPR 2,000.00 for eSewa Load. Avl Bal: NPR 26,840.50. Never share your OTP/MPIN. -MBL' },
  { id: 'demo_mbl_3', sender: 'MBL_ALERT', daysAgo: 14, body: 'Dear Customer, Your A/C 01XXXXXX0012 has been credited by NPR 45,000.00. Remarks: SALARY. Avl Bal NPR 70,340.50 -MBL' },
  { id: 'demo_esewa_1', sender: 'eSewa', daysAgo: 1, body: 'Dear Customer, NPR 2,000.00 has been loaded to your eSewa account from Machhapuchchhre Bank. Txn ID: 0DEMO12345.' },
  { id: 'demo_esewa_2', sender: 'eSewa', daysAgo: 1, body: 'You have successfully paid Rs. 500.00 for NTC Topup (98XXXXXXXX). Txn ID: 0DEMO67890. Balance: Rs. 1,500.00 - eSewa' },
  { id: 'demo_esewa_3', sender: 'eSewa', daysAgo: 2, body: 'You have successfully paid Rs. 1,850.00 for NEA Electricity Bill. Txn ID: 0DEMO24680. Balance: Rs. 3,500.00 - eSewa' },
  { id: 'demo_khalti_1', sender: 'KHALTI', daysAgo: 0, body: 'Rs. 650 has been paid to Foodmandu via Khalti. Ref: 77DEMO345' },
  { id: 'demo_khalti_2', sender: 'KHALTI', daysAgo: 3, body: 'You have sent Rs 300 to Sita Sharma (98XXXXXXXX). Remarks: Lunch. Txn ID: KHDEMO5678. -Khalti' },
  // These must be ignored by the parser:
  { id: 'demo_otp', sender: 'MBL_ALERT', daysAgo: 0, body: 'Your OTP for MBL M-Smart login is 482910. Do not share it with anyone.' },
  { id: 'demo_failed', sender: 'MBL_ALERT', daysAgo: 0, body: 'Dear Customer, your fund transfer of NPR 5,000.00 has failed. -MBL' },
  { id: 'demo_promo', sender: 'eSewa', daysAgo: 0, body: 'eSewa: Get up to 20% cashback on NEA bill payment this Dashain! Hurry.' },
  { id: 'demo_balance', sender: 'KHALTI', daysAgo: 0, body: 'Your Khalti balance is Rs 1,250.50.' }
];

/** Sample alerts dated relative to today, ready for importSms(). */
export function demoMessages(now = Date.now()) {
  return SAMPLE_SMS.map(m => {
    const d = new Date(now - m.daysAgo * 86400000);
    const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { ...m, date: d.getTime(), localDate };
  });
}

/**
 * Parses SMS messages, keeping only those from the user's enabled sources,
 * and saves new transactions. Returns counts for the UI.
 */
export async function importSms(user, messages, { source = 'sms', matchBody = false } = {}) {
  const config = normaliseSmsConfig(user.smsConfig);
  const parsed = [];
  let skippedSender = 0;
  let ignored = 0;

  for (const sms of messages.slice(0, 1000)) {
    const smsSource = matchBody
      ? matchSmsSourceWithBody(sms.sender, sms.body, config)
      : matchSmsSource(sms.sender, config);
    if (!smsSource) { skippedSender++; continue; }
    const tx = parseSmsToTransaction({
      id: sms.id,
      sender: String(sms.sender || '').slice(0, 60),
      body: String(sms.body || '').slice(0, 2000),
      date: sms.date,
      localDate: sms.localDate
    }, { source: smsSource });
    if (!tx) { ignored++; continue; }
    tx.source = source;
    parsed.push(tx);
  }

  const imported = await batchCreateTransactions(user.id, parsed);
  await updateUser(user.id, { smsConfig: { ...config, lastSync: new Date().toISOString() } });

  return {
    scanned: messages.length,
    fromYourSources: messages.length - skippedSender,
    imported: imported.length,
    alreadyImported: parsed.length - imported.length,
    ignored,
    skippedOtherSenders: skippedSender
  };
}

