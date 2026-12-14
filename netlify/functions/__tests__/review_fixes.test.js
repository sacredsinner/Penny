import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { handler } from '../api.js';
import { aggregateReports, calculateGoalMetrics } from '../utils/budgetCalculations.js';

async function call(method, path, { body, token, query } = {}) {
  const res = await handler({
    httpMethod: method,
    path,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    queryStringParameters: query || {},
    body: body ? JSON.stringify(body) : null
  }, {});
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') };
}

async function newUser(prefix) {
  const { data } = await call('POST', '/api/auth/register', {
    body: { email: `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`, password: 'Password123!' }
  });
  return data;
}

test('currency=ALL returns every transaction', async () => {
  const u = await newUser('all');
  await call('POST', '/api/transactions', { token: u.token, body: { amount: 10, currency: 'USD', merchant: 'A', date: '2026-11-01' } });
  await call('POST', '/api/transactions', { token: u.token, body: { amount: 20, currency: 'AUD', merchant: 'B', date: '2026-11-02' } });
  const all = await call('GET', '/api/transactions', { token: u.token, query: { currency: 'ALL' } });
  assert.equal(all.data.transactions.length, 2);
  const aud = await call('GET', '/api/transactions', { token: u.token, query: { currency: 'AUD' } });
  assert.equal(aud.data.transactions.length, 1);
});

test('a user cannot move a transaction to another account or save invalid fields', async () => {
  const a = await newUser('owner');
  const b = await newUser('victim');
  const created = await call('POST', '/api/transactions', { token: a.token, body: { amount: 5, merchant: 'Shop', date: '2026-11-01' } });
  const txId = created.data.transaction.id;

  const moved = await call('PUT', `/api/transactions/${txId}`, { token: a.token, body: { userId: b.user.id, id: 'hijack', merchant: 'Renamed' } });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.transaction.userId, a.user.id, 'userId must not change');
  assert.equal(moved.data.transaction.id, txId, 'id must not change');
  assert.equal(moved.data.transaction.merchant, 'Renamed');

  const bList = await call('GET', '/api/transactions', { token: b.token });
  assert.equal(bList.data.transactions.length, 0);

  const badAmount = await call('PUT', `/api/transactions/${txId}`, { token: a.token, body: { amount: 'abc' } });
  assert.equal(badAmount.status, 400);
  const badType = await call('PUT', `/api/transactions/${txId}`, { token: a.token, body: { type: 'gift' } });
  assert.equal(badType.status, 400);
  const badDate = await call('POST', '/api/transactions', { token: a.token, body: { amount: 3, date: 'yesterday' } });
  assert.equal(badDate.status, 400);
});

test('clear-all deletes only the caller\'s transactions', async () => {
  const a = await newUser('clear');
  const b = await newUser('keep');
  await call('POST', '/api/transactions', { token: a.token, body: { amount: 1, merchant: 'X' } });
  await call('POST', '/api/transactions', { token: b.token, body: { amount: 1, merchant: 'Y' } });
  const res = await call('POST', '/api/transactions/clear-all', { token: a.token });
  assert.equal(res.status, 200);
  assert.equal(res.data.deletedCount, 1);
  assert.equal((await call('GET', '/api/transactions', { token: b.token })).data.transactions.length, 1);
});

test('tokens signed with the old hard-coded secret are rejected', async () => {
  const u = await newUser('forge');
  const forged = jwt.sign({ userId: u.user.id }, 'penny-secure-jwt-secret-key-1234567890');
  const res = await call('GET', '/api/auth/me', { token: forged });
  assert.equal(res.status, 401);
});

test('refunds are subtracted regardless of transaction order', () => {
  const expense = { type: 'expense', amount: 50, currency: 'USD', category: 'Shopping', date: '2026-11-01', status: 'confirmed' };
  const refund = { type: 'refund', amount: 50, currency: 'USD', category: 'Shopping', date: '2026-11-05', status: 'confirmed' };
  for (const order of [[expense, refund], [refund, expense]]) {
    const rep = aggregateReports(order).USD;
    assert.equal(rep.totalExpenses, 0);
    assert.equal(rep.byCategory.Shopping, 0);
    assert.equal(rep.totalRefunds, 50);
    assert.equal(rep.monthlyTrends[0].expenses, 0);
  }
});

test('saved category limits fall back to suggestions when none are saved', () => {
  const m = calculateGoalMetrics({ monthlyIncome: 5000, essentialExpenses: 2000, categoryLimits: {} });
  assert.ok(Object.keys(m.savedCategoryLimits).length > 0);
  const custom = calculateGoalMetrics({ monthlyIncome: 5000, essentialExpenses: 2000, categoryLimits: { Groceries: 400 } });
  assert.deepEqual(custom.savedCategoryLimits, { Groceries: 400 });
});

test('SMS settings: sources can be switched off and custom sender IDs added', async () => {
  const u = await newUser('smscfg');
  const saved = await call('POST', '/api/sms/config', { token: u.token, body: { enabledSources: ['ESEWA', 'BOGUS'], customSenders: ['NABIL', ' '] } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.smsConfig.enabledSources, ['ESEWA']);
  assert.deepEqual(saved.data.smsConfig.customSenders, ['NABIL']);

  const me = await call('GET', '/api/auth/me', { token: u.token });
  assert.deepEqual(me.data.user.smsConfig.enabledSources, ['ESEWA']);

  // Only eSewa and the custom sender are imported; MBL and a personal number are skipped
  const sync = await call('POST', '/api/sms/sync', { token: u.token, body: { messages: [
    { id: 1, sender: 'eSewa', body: 'You have successfully paid Rs. 500.00 for NTC Topup. Txn ID: 0EF67890.', localDate: '2026-12-14' },
    { id: 2, sender: 'MBL_ALERT', body: 'Your A/C 01XX has been debited by NPR 1,500.00 for Daraz. -MBL', localDate: '2026-12-14' },
    { id: 3, sender: 'NABIL_ALERT', body: 'Your A/C has been debited by NPR 700.00 for Pathao. -NABIL', localDate: '2026-12-14' },
    { id: 4, sender: '+9779800000000', body: 'Sent you Rs 500 for dinner', localDate: '2026-12-14' }
  ] } });
  assert.equal(sync.status, 200);
  assert.equal(sync.data.imported, 2);
  assert.equal(sync.data.skippedOtherSenders, 2);

  const list = (await call('GET', '/api/transactions', { token: u.token })).data.transactions;
  assert.deepEqual(list.map(t => t.smsSource).sort(), ['CUSTOM', 'ESEWA']);

  // Same messages again: nothing new
  const again = await call('POST', '/api/sms/sync', { token: u.token, body: { messages: [
    { id: 1, sender: 'eSewa', body: 'You have successfully paid Rs. 500.00 for NTC Topup. Txn ID: 0EF67890.', localDate: '2026-12-14' }
  ] } });
  assert.equal(again.data.imported, 0);
  assert.equal(again.data.alreadyImported, 1);
});

