/**
 * Real alert formats from Nepali banks, wallets and NTC (names, numbers,
 * accounts and amounts changed). Each one once read wrongly: wrong type,
 * "Available" or "SMS" as the merchant, own transfers counted as spending.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../api.js';
import { readSms, learnIdentity, tidyName, suggestCategory } from '../utils/smsParser.js';

// The user: first name Ram, phone 9800000001, accounts ending 0012, 1234, 5678 and 0001
const IDENTITY = { names: ['ram'], phones: ['9800000001'], accounts: ['0012', '1234', '5678', '0001'] };

const read = (body, { sender = 'MBL_ALERT', source = 'MBL', identity = IDENTITY } = {}) =>
  readSms({ id: 'x', sender, body, localDate: '2026-12-01' }, { source, identity });
const tx = (body, opts) => read(body, opts).tx;
const gibl = { sender: 'GBIME_ALERT', source: 'CUSTOM' };
const nabil = { sender: 'NABIL_ALERT', source: 'CUSTOM' };
const ntc = { sender: '1415', source: 'CUSTOM' };

test('MBL account alerts: remarks never run into "Available Bal"', () => {
  const atm = tx('Dear RAM,NPR 20,000.00 Withdrawn from your A/C ###0012 on 12/08/2026 Remarks: CWD ATM @ Available Bal: 16853.79. For app: http://bit.ly/x MBL');
  assert.equal(atm.amount, 20000);
  assert.equal(atm.type, 'expense');
  assert.equal(atm.merchant, 'ATM withdrawal');
  assert.equal(atm.category, 'Cash & ATM');

  const cafe = tx('Dear RAM,NPR 450.00 Withdrawn from your A/C ###0012 on 01/12/2026 Remarks: food,CAFE Available Bal: 9000.00. MBL');
  assert.equal(cafe.merchant, 'Cafe');
  assert.equal(cafe.category, 'Dining & Food');

  const person = tx('Dear RAM,NPR 10,000.00 Withdrawn from your A/C ###0012 on 18/08/2026 Remarks: HARI BAHAD Available Bal: 9303.79. MBL');
  assert.equal(person.merchant, 'Hari Bahad');
  assert.doesNotMatch(person.merchant, /available/i);

  const salary = tx('Dear RAM,NPR 59,625.89 Deposited in your A/C ###0012 on 03/09/2026 Remarks: SALARY AUG Available Bal: 65999.68. MBL');
  assert.equal(salary.type, 'income');
  assert.equal(salary.merchant, 'Salary');
  assert.equal(salary.category, 'Income & Salary');

  const fromBank = tx('Dear RAM,NPR 1,070.00 Deposited in your A/C ###0012 on 17/09/2026 Remarks: SIDDNPKA22 Available Bal: 10573.68. MBL');
  assert.equal(fromBank.type, 'income');
  assert.equal(fromBank.merchant, 'From Siddhartha Bank');
});

test('MBL: wallet loads, wallet withdrawals and card bills are transfers', () => {
  for (const remark of ['ESEWA,1309', 'IME KHALTI', 'Credit Car']) {
    const t = tx(`Dear RAM,NPR 1,000.00 Withdrawn from your A/C ###0012 on 19/09/2026 Remarks: ${remark} Available Bal: 9972.68. MBL`);
    assert.equal(t.type, 'transfer', remark);
    assert.equal(t.category, 'Transfers & Repayments');
  }
  const back = tx('Dear RAM,NPR 6,000.00 Deposited in your A/C ###0012 on 04/09/2026 Remarks: WD:1788499 Available Bal: 71999.68. MBL');
  assert.equal(back.type, 'transfer');
});

test('MBL FoneLoan: the loan and its repayment are transfers, its fees are spending', () => {
  const loan = tx('Dear RAM,NPR 30,000.00 Deposited in your A/C ###0012 on 24/09/2026 Remarks: FoneLoan D Available Bal: 38732.68. MBL');
  assert.equal(loan.type, 'transfer');
  const fee = tx('Dear RAM,NPR 339.00 Withdrawn from your A/C ###0012 on 24/09/2026 Remarks: FoneLoan D Available Bal: 8732.68. MBL');
  assert.equal(fee.type, 'expense');
  assert.equal(fee.category, 'Fees & Banking');
  const repay = tx('Dear RAM,NPR 30,221.92 Withdrawn from your A/C ###0012 on 03/08/2026 Remarks: FoneLoan S Available Bal: 1000.00. MBL');
  assert.equal(repay.type, 'transfer');
  assert.equal(repay.merchant, 'FoneLoan repayment');
});

test('MBL card alerts: full merchant name, card currency', () => {
  const mart = tx('Dear RAM , your Credit Card ***1111 was used at MEGA MART PVT LTD, NP for purchase of NPR 3816.00 with authid 476531 on 23.11.26 15:57. Thank you, MBL.');
  assert.equal(mart.amount, 3816);
  assert.equal(mart.merchant, 'Mega Mart');
  assert.equal(mart.category, 'Groceries');
  assert.equal(mart.type, 'expense');

  const google = tx('Dear RAM , your Dollar Card ***2222 was used at GOOGLE *CHROME TEMP, US for purchase of AUD 2.00 with authid 371034 on 25.08.26 12:19. Thank you, MBL.');
  assert.equal(google.currency, 'AUD');
  assert.equal(google.merchant, 'Google Chrome Temp');
  assert.equal(google.category, 'Subscriptions & Software');

  const cafe = tx('Dear RAM , your Credit Card ***1111 was used at AMA BAKERY CAFE AND TRAINING CENTER PVT , NP for purchase of NPR 2303.00 with authid 273262 on 12.12.26 10:1');
  assert.equal(cafe.merchant, 'Ama Bakery Cafe and Training Center');
  assert.equal(cafe.category, 'Dining & Food');
});

test('Global IME: QR payments, ATM, transfers to people and to yourself', () => {
  const qr = tx('Dear user, Your account ##1234 has been Debited by NPR 710 on 2025-07-05 19:58:03 by:FonePay:FPQR:570892999:Global IME Mutual Fund Opens from Ashad 22', gibl);
  assert.equal(qr.amount, 710);
  assert.equal(qr.merchant, 'Fonepay QR', 'the advert after the QR id is not the shop');

  const shop = tx('Dear user, Your account ##1234 has been Debited by NPR 350 on 2025-04-11 20:30:11 by R6BMFNUIDN5,HIMALAYAN BEANS BREW', gibl);
  assert.equal(shop.merchant, 'Himalayan Beans Brew');
  assert.equal(shop.category, 'Dining & Food');

  const fuel = tx('Dear user, Your account ##1234 has been Debited by NPR 2000 on 2025-04-03 14:04:39 by OV584S511PZ,Three Brothers Oil Store', gibl);
  assert.equal(fuel.category, 'Transport & Fuel', '"oil store" beats "store"');

  const atm = tx('Dear user, Your account ##1234 has been Debited by NPR 5000 on 2025-06-26 19:50:47 by from:ATM/Gibl Swoyambhu Atm D912 K', gibl);
  assert.equal(atm.merchant, 'ATM withdrawal');

  const own = tx('Dear user, Your account ##1234 has been Debited by NPR 30000 on 2025-06-12 21:46:27 by FPS:IBFT:883300991:4472:GLBBNPKA:LXBLNNXT:RAM', gibl);
  assert.equal(own.type, 'transfer', 'sent to your own name at another bank');

  const friend = tx('Dear user, Your account ##1234 has been Debited by NPR 1420 on 2025-06-29 21:37:02 by FPS:IBFT:910552980:4523:GLBBNPKA:NARBNPKA:SITA', gibl);
  assert.equal(friend.type, 'expense');
  assert.equal(friend.merchant, 'Sita');
  assert.equal(friend.category, 'Transfers & Repayments');

  const salary = tx('Dear user, Your account ##1234 has been Credited by NPR 47599 on 2025-03-02 15:59:29 by:CIPS/salary of Feb 2025/NMB', gibl);
  assert.equal(salary.type, 'income');
  assert.equal(salary.merchant, 'Salary');

  const usd = tx('Dear user, Your account ##5678 has been Debited by USD 3.0100000000000002 on 2025-04-24 02:05:33 by from:POS/Google*Chato Video Ch G.C', gibl);
  assert.equal(usd.amount, 3.01);
  assert.equal(usd.currency, 'USD');
});

test('Moves between your own accounts are transfers, both sides', () => {
  const out = tx('Withdrawn Rs 682.75 From A/C:###1234 To A/C:###5678 with Remarks:MOS//ECOMTOPUP charge:0 Txn ID:2ZMZYZMYOQ3', gibl);
  assert.equal(out.type, 'transfer');
  assert.equal(out.merchant, 'Dollar card top-up');
  assert.equal(out.referenceNumber, '2ZMZYZMYOQ3');

  const inn = tx('Deposited 682.75 from A/C:###1234 on 4/22/2025, 10:15:31 PM. TX ID: 2ZMZYZMYOQ3', gibl);
  assert.equal(inn.type, 'transfer');
  assert.equal(inn.referenceNumber, '2ZMZYZMYOQ3', 'same id as the other side, so it is imported once');

  const fromStranger = tx('Deposited 500.00 from A/C:###9999 on 4/22/2025, 10:15:31 PM. TX ID: ZZZ999', { ...gibl, identity: IDENTITY });
  assert.equal(fromStranger.type, 'income');
});

test('Wallet payments: your own wallet is a transfer, someone else\'s is spending', () => {
  const own = tx('Payment successful to eSewa with amount 1,300.00 and remarks MOS/eSewa/9800000001/esewa From a/c : ###1234 Txn ID : NBNABIXSATO', gibl);
  assert.equal(own.type, 'transfer');
  assert.equal(own.merchant, 'eSewa load');

  const other = tx('Payment successful to eSewa with amount 1,400.00 and remarks MOS/eSewa/9800000002/drinks From a/c : ###1234 Txn ID : HWEGCUEOTWL', gibl);
  assert.equal(other.type, 'expense');
  assert.equal(other.merchant, 'eSewa to 9800000002');
  assert.equal(other.category, 'Dining & Food');

  const unknownNumber = tx('Payment successful to Khalti with amount 500.00 and remarks MOS/Khalti/9800000003/v From a/c : ###1234 TXN : K92P2YCWCG0', { ...gibl, identity: {} });
  assert.equal(unknownNumber.type, 'transfer');
  assert.equal(unknownNumber.status, 'needs_review', 'not sure whose wallet it is yet');

  const qr = tx('Payment successful to SMART QR with amount 775.00 and remarks Payment for NPAY SMART QR|775 From a/c : ###1234 TXN : 3AHP9XIS722', gibl);
  assert.equal(qr.type, 'expense');
  assert.equal(qr.amount, 775);

  const internet = tx('Payment successful to Vianet with amount 13,170.00 and remarks MOS/Vianet/96562 From a/c : ###1234 TXN : LKBWEGGQ9WJ', gibl);
  assert.equal(internet.category, 'Mobile & Internet');
});

test('Nabil-style remarks: wallet loads, interest, tax, NEA bills', () => {
  const load = tx('Dear Customer, Your #10000001 has been debited by NPR 329.0 on 2025-10-06 10:15:18. Remarks: ESEWA LOAD to 9800000001, TraceID UP-8828-5018409', nabil);
  assert.equal(load.type, 'transfer');
  assert.equal(load.referenceNumber, 'UP-8828-5018409');

  const interest = tx('Dear Customer, Your #10000001 has been credited by NPR 57.53 on 2025-08-01 10:12:00. Remarks: 7770001110000001:Int.Pd:25-05-2025 to 31-07-2025', nabil);
  assert.equal(interest.type, 'income');
  assert.equal(interest.merchant, 'Interest');

  const tax = tx('Dear Customer, Your #10000001 has been withdrawn by NPR 3.45 on 2025-08-01 10:11:59. Remarks: 7770001110000001:WTax Pd:25-05-2025 to 31-07-2025', nabil);
  assert.equal(tax.type, 'expense');
  assert.equal(tax.category, 'Fees & Banking');

  const nea = tx('Dear Customer, Your #10000001 has been debited by NPR 677.0 on 2025-09-05 14:12:54. Remarks: SC NO.:204.12.075KA, Consumer ID: 100121489', nabil);
  assert.equal(nea.merchant, 'NEA electricity');
  assert.equal(nea.category, 'Utilities & Bills');

  const atm = tx('Dear Customer, Your 147##00953 has been withdrawn by NPR 1,015.00 on 31/12/2024 20:16:33, Remarks: ATM WDL -5790KP01- Activate bit.ly/2U2dzlO for a/c balance', nabil);
  assert.equal(atm.merchant, 'ATM withdrawal', 'the advert after the remark is ignored');
});

test('NTC: recharges are mobile spending; packs and balance gifts are skipped', () => {
  const recharge = tx('Service Number 9800000001 has been credited for 294.09Rupees, your new balance is 568.77Rupees , Transaction ID:F1SOFT0001856549788. -NT', ntc);
  assert.equal(recharge.type, 'expense', 'a recharge is not income');
  assert.equal(recharge.amount, 294.09);
  assert.equal(recharge.category, 'Mobile & Internet');

  const card = tx('Your account has been credited for 98.03 NPR. Your new balance is 98.14 NPR by 9800000001. Valid until 07-25-2027, Card SN. 1125030091351831.-NT', ntc);
  assert.equal(card.type, 'expense');
  assert.equal(card.amount, 98.03);

  assert.equal(read('GSM Prepaid Combo Pack_Rs 299_30days has been activated successfully on 9800000001,298.99Rupees has been deducted from balance.Offer is valid till 2026/11/24.NT', ntc).skip, 'phone_balance');
  assert.equal(read('9800000005 has transferred 300.00Rupees to your account for service 9800000001.', ntc).skip, 'phone_balance');
});

test('SSF deposits are savings, not income; bill reminders are not payments', () => {
  const ssf = tx('Dear Ram, NPR 11874.11 deposited in your SSF account 2082*****83 for 2083-Kartik on 2083.08.21 from Example Company Pvt. Ltd. Thank you!', { sender: 'SSF_Alert', source: 'CUSTOM' });
  assert.equal(ssf.type, 'transfer');
  assert.equal(ssf.merchant, 'SSF contribution');
  assert.match(ssf.notes, /Example Company/);

  const reminder = read('Your Vianet Internet is renewed ID: 96562 Service: ram96562 Package: FiberHome Pro TV+ (1 year) Due Amount: 19230.00 Kindly pay online by 2026-12-10 to avoid disconnection', { sender: 'VianetAlert', source: 'CUSTOM' });
  assert.equal(reminder.tx, null);
  assert.equal(reminder.skip, 'reminder');
});

test('A real transaction that mentions an OTP or a due date is still imported', () => {
  assert.ok(tx('Dear Customer, Your A/C 01XXX0012 has been debited by NPR 2,000.00 for Daraz. Never share your PIN or OTP. TXN : 12345678 -MBL'));
  assert.ok(tx('Dear Customer, Your A/C 01XXX0012 has been debited by NPR 7,681.00. Remarks: Credit card bill. Next due date 15/01/2027 -MBL'));
  assert.equal(read('Your OTP for the payment of NPR 5,000.00 at Daraz is 482910. Do not share it.').skip, 'otp');
});

test('learnIdentity finds your name, phone numbers and account endings', () => {
  const id = learnIdentity([
    'Dear RAM,NPR 100.00 Withdrawn from your A/C ###0012 on 01/12/2026 Remarks: x Available Bal: 1. MBL',
    'Dear Customer, Your #10000001 has been debited by NPR 1.0 on 2025-10-06 10:15:18. Remarks: y',
    'Dear user, Your account ##1234 has been Debited by NPR 1 on 2025-07-05 19:58:03 by:z',
    'Service Number 9800000001 has been credited for 98.03Rupees, your new balance is 98.15Rupees , Transaction ID:ESEWA1. -NT'
  ]);
  assert.deepEqual(id.names, ['ram']);
  assert.deepEqual(id.phones, ['9800000001']);
  assert.deepEqual(id.accounts.sort(), ['0001', '0012', '1234']);
});

test('Names are tidied for display', () => {
  assert.equal(tidyName('JEEVEE HEALTH PVT LTD BA'), 'Jeevee Health');
  assert.equal(tidyName('Lotus Mart Pvt. Ltd.'), 'Lotus Mart');
  assert.equal(tidyName("AUNTY'S SEKUWA CORNER AND PRODUCTION"), "Aunty's Sekuwa Corner and Production");
  assert.equal(tidyName('S.G. ENGINEERING PVT LTD'), 'S.G. Engineering');
  assert.equal(tidyName('YOUR CHOICE COLLECTION..'), 'Your Choice Collection');
  assert.equal(suggestCategory('City Chasma Ghar'), 'Health & Fitness');
  assert.equal(suggestCategory('Kankeshwari Kirana Pasal'), 'Groceries');
});

// End to end through the API: skipped alerts are reported, and re-reading
// replaces earlier imports except the ones the user changed.
async function call(method, path, { body, token } = {}) {
  const res = await handler({
    httpMethod: method,
    path,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    queryStringParameters: {},
    body: body ? JSON.stringify(body) : null
  }, {});
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') };
}

test('Import reports skipped alerts; re-read updates unchanged imports and keeps edited ones', async () => {
  const { data: u } = await call('POST', '/api/auth/register', {
    body: { email: `reread_${Date.now()}@example.com`, password: 'Password123!' }
  });
  const token = u.token;
  await call('POST', '/api/sms/config', { token, body: { enabledSources: ['MBL'], customSenders: ['GBIME_ALERT', '1415'] } });

  const messages = [
    { id: 'm1', sender: 'MBL_ALERT', localDate: '2026-09-24', body: 'Dear RAM,NPR 339.00 Withdrawn from your A/C ###0012 on 24/09/2026 Remarks: FoneLoan D Available Bal: 8732.68. MBL' },
    { id: 'm2', sender: 'GBIME_ALERT', localDate: '2025-04-22', body: 'Withdrawn Rs 682.75 From A/C:###1234 To A/C:###5678 with Remarks:MOS//ECOMTOPUP charge:0 Txn ID:2ZMZYZMYOQ3' },
    { id: 'm3', sender: '1415', localDate: '2026-11-29', body: 'GSM Prepaid Combo Pack_Rs 229_30days has been activated successfully on 9800000001,228.99Rupees has been deducted from balance.Offer is valid till 2026/12/29.NT' }
  ];
  const first = await call('POST', '/api/sms/sync', { token, body: { messages } });
  assert.equal(first.data.imported, 2);
  assert.equal(first.data.ignored, 1);
  assert.equal(first.data.skipped[0].reason, 'phone_balance');
  assert.equal(first.data.skipped[0].label, 'Paid from phone balance');

  // The user edits one transaction; then an older import is "wrong" in storage
  const list = (await call('GET', '/api/transactions', { token })).data.transactions;
  const fee = list.find(t => t.messageId === 'sms_m1');
  const topup = list.find(t => t.messageId === 'sms_m2');
  assert.equal(topup.type, 'transfer');
  await call('PUT', `/api/transactions/${fee.id}`, { token, body: { merchant: 'Loan fee (mine)' } });

  const again = await call('POST', '/api/sms/sync', { token, body: { messages, reread: true } });
  assert.equal(again.data.updated, 1, 'the unchanged import was read again');
  assert.equal(again.data.changed, 0, 'and it already read the same');
  assert.equal(again.data.imported, 0, 'nothing new');
  assert.equal(again.data.alreadyImported, 1, 'the edited one was kept');

  const after = (await call('GET', '/api/transactions', { token })).data.transactions;
  assert.equal(after.length, 2);
  assert.equal(after.find(t => t.messageId === 'sms_m1').merchant, 'Loan fee (mine)');

  // What was learned is kept for later imports
  const cfg = (await call('GET', '/api/sms/config', { token })).data.smsConfig;
  assert.ok(cfg.identity.accounts.includes('0012'));
  assert.ok(cfg.identity.phones.includes('9800000001'));
});
