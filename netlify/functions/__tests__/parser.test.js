import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSmsToTransaction, suggestCategory, classifyType } from '../utils/smsParser.js';
import { matchSmsSource, normaliseSmsConfig } from '../utils/smsSources.js';

const parse = (body, source = 'MBL', extra = {}) =>
  parseSmsToTransaction({ id: 'x1', sender: source, body, localDate: '2026-12-14', ...extra }, { source });

test('MBL debit: amount, not balance; merchant from "for"; NPR', () => {
  const t = parse('Dear Customer, Your A/C 01XXXXXX0012 has been debited by NPR 1,500.00 on 14/12/2026 for Bhatbhateni Super Store. Avl Bal: NPR 25,340.50. -MBL');
  assert.equal(t.amount, 1500);
  assert.equal(t.currency, 'NPR');
  assert.equal(t.type, 'expense');
  assert.equal(t.merchant, 'Bhatbhateni Super Store');
  assert.equal(t.category, 'Groceries');
  assert.equal(t.date, '2026-12-14', 'uses the date the SMS arrived');
  assert.equal(t.status, 'confirmed');
});

test('MBL credit with remarks is income', () => {
  const t = parse('Dear Customer, Your A/C 01XXXXXX0012 has been credited by NPR 45,000.00. Remarks: SALARY NOV. Avl Bal NPR 70,340.50 -MBL');
  assert.equal(t.type, 'income');
  assert.equal(t.amount, 45000);
  assert.equal(t.merchant, 'Salary');
  assert.match(t.notes, /SALARY NOV/);
  assert.equal(t.category, 'Income & Salary');
});

test('Wallet loads are transfers on both the bank and the wallet side', () => {
  const bank = parse('Your A/C 01XXX0012 has been debited by NPR 2,000.00 for eSewa Load. Bal: NPR 23,340.50. Never share your OTP/MPIN. -MBL');
  const wallet = parse('Dear Customer, NPR 2,000.00 has been loaded to your eSewa account from Machhapuchchhre Bank. Txn ID: 0ABCD12345.', 'ESEWA');
  assert.equal(bank.type, 'transfer', 'the "never share your OTP" footer must not hide a real transaction');
  assert.equal(wallet.type, 'transfer');
  assert.equal(wallet.referenceNumber, '0ABCD12345');
  assert.equal(bank.category, 'Transfers & Repayments');
});

test('eSewa payment with "Rs." and a balance afterwards', () => {
  const t = parse('You have successfully paid Rs. 500.00 for NTC Topup (98XXXXXXXX). Txn ID: 0EFG67890. Balance: Rs. 1,500.00 - eSewa', 'ESEWA');
  assert.equal(t.amount, 500);
  assert.equal(t.currency, 'NPR');
  assert.equal(t.merchant, 'NTC Topup');
  assert.equal(t.category, 'Mobile & Internet');
  assert.equal(t.referenceNumber, '0EFG67890');
});

test('Money received from a person: name is the merchant, remark goes to notes', () => {
  const t = parse('Rs 1,200.00 has been received in your eSewa account from Ram Bahadur Thapa. Remarks: momo party', 'ESEWA');
  assert.equal(t.type, 'income');
  assert.equal(t.merchant, 'Ram Bahadur Thapa');
  assert.match(t.notes, /momo party/);
});

test('Khalti send and pay, whole-number amounts', () => {
  const sent = parse('You have sent Rs 300 to Sita Sharma (98XXXXXXXX). Remarks: Lunch. Txn ID: KH12345678. -Khalti', 'KHALTI');
  assert.equal(sent.amount, 300);
  assert.equal(sent.merchant, 'Sita Sharma');
  assert.equal(sent.type, 'expense');
  const paid = parse('Rs. 250 has been paid to Foodmandu via Khalti. Ref: 77812345', 'KHALTI');
  assert.equal(paid.merchant, 'Foodmandu');
  assert.equal(paid.category, 'Dining & Food');
});

test('Cashback and refunds', () => {
  assert.equal(parse('Rs 50 cashback has been credited to your Khalti wallet.', 'KHALTI').type, 'income');
  assert.equal(parse('NPR 650.00 has been refunded to your eSewa account for order 7781. Txn ID: 0REF12345', 'ESEWA').type, 'refund');
});

test('Ignored: OTPs, failed, promotions, balance-only, pending', () => {
  assert.equal(parse('Your OTP for MBL M-Smart login is 482910. Do not share it with anyone.'), null);
  assert.equal(parse('482910 is your eSewa verification code.', 'ESEWA'), null);
  assert.equal(parse('Dear Customer, your fund transfer of NPR 5,000.00 has failed. -MBL'), null);
  assert.equal(parse('eSewa: Get up to 20% cashback on NEA bill payment this Dashain! Hurry.', 'ESEWA'), null);
  assert.equal(parse('Your Khalti balance is Rs 1,250.50.', 'KHALTI'), null);
  assert.equal(parse('Dear Customer, Avl Bal of your A/C 01XXX0012 is NPR 12,000.00 -MBL'), null);
  assert.equal(parse('Your transaction of NPR 900.00 is pending. -MBL'), null);
});

test('Uses the phone date, not dates written in the message (which may be Bikram Sambat)', () => {
  const t = parse('Your A/C 01XXX0012 has been debited by NPR 900.00 on 2083-08-28 for Daraz. -MBL', 'MBL', { localDate: '2026-12-14' });
  assert.equal(t.date, '2026-12-14');
});

test('Categories match whole words only', () => {
  assert.equal(suggestCategory('MBL M-Smart'), 'General');
  assert.equal(suggestCategory('', 'branch near Lazimpat'), 'General');
  assert.equal(suggestCategory('NEA Electricity'), 'Utilities & Bills');
  assert.equal(classifyType('debited by NPR 100 for Pathao'), 'expense');
});

test('Sender matching follows the enabled sources and custom IDs', () => {
  const all = normaliseSmsConfig({});
  assert.equal(matchSmsSource('MBL_ALERT', all), 'MBL');
  assert.equal(matchSmsSource('eSewa', all), 'ESEWA');
  assert.equal(matchSmsSource('32121', all), 'ESEWA');
  assert.equal(matchSmsSource('KHALTI', all), 'KHALTI');
  assert.equal(matchSmsSource('IMEPAY', all), 'KHALTI');
  assert.equal(matchSmsSource('+9779812345678', all), null, 'personal numbers are never read');
  assert.equal(matchSmsSource('NIMBLE', all), null);

  const onlyEsewa = normaliseSmsConfig({ enabledSources: ['ESEWA'], customSenders: ['NABIL'] });
  assert.equal(matchSmsSource('MBL_ALERT', onlyEsewa), null);
  assert.equal(matchSmsSource('NABIL_ALERT', onlyEsewa), 'CUSTOM');
});
