import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { handler } from '../api.js';
import { parseEmailToTransaction } from '../utils/gmailParser.js';
import { aggregateReports, calculateGoalMetrics } from '../utils/budgetCalculations.js';
import { extractBodyText, getRedirectUri } from '../utils/googleClient.js';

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

test('Gmail callback requires a state value issued to the same user', async () => {
  const a = await newUser('oauth_a');
  const b = await newUser('oauth_b');
  const noState = await call('POST', '/api/gmail/callback', { token: a.token, body: { code: 'abc' } });
  assert.equal(noState.status, 400);

  // A state created for user B (or forged) must not work for user A
  const { createOAuthState } = await import('../utils/auth.js');
  const otherState = createOAuthState(b.user.id);
  const wrongUser = await call('POST', '/api/gmail/callback', { token: a.token, body: { code: 'abc', state: otherState } });
  assert.equal(wrongUser.status, 400);

  // An OAuth state token can never be used as a login token
  const asLogin = await call('GET', '/api/auth/me', { token: createOAuthState(a.user.id) });
  assert.equal(asLogin.status, 401);
});

test('redirect URI points at the web app, not the API', () => {
  const saved = process.env.GOOGLE_REDIRECT_URI;
  delete process.env.GOOGLE_REDIRECT_URI;
  assert.equal(getRedirectUri('penny.netlify.app'), 'https://penny.netlify.app/oauth/callback');
  assert.equal(getRedirectUri('localhost:5173'), 'http://localhost:5173/oauth/callback');
  if (saved !== undefined) process.env.GOOGLE_REDIRECT_URI = saved;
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

test('dates in emails are not shifted by timezone and handle day-first dates', () => {
  const tx = parseEmailToTransaction({ id: 'd1', sender: 'alerts@chase.com', subject: 'Card used', body: 'You spent $12.00 at CAFE on Nov 3, 2026. Ref #ABC12345', date: '2026-11-04T00:00:00Z' });
  assert.equal(tx.date, '2026-11-03');
  const dayFirst = parseEmailToTransaction({ id: 'd2', sender: 'alerts@bank.com', subject: 'Debit', body: 'You spent $9.50 at SHOP on 25/11/2026. Ref #XYZ98765', date: '2026-11-26T00:00:00Z' });
  assert.equal(dayFirst.date, '2026-11-25');
});

test('amounts without decimals and NPR/AUD amounts are parsed', () => {
  const npr = parseEmailToTransaction({ id: 'n1', sender: 'NABIL', subject: 'SMS', body: 'Your A/C XX123 has been debited by NPR 1,500 at DARAZ on 2026-11-10. Ref #NB001234' });
  assert.equal(npr.amount, 1500);
  assert.equal(npr.currency, 'NPR');

  const aud = parseEmailToTransaction({ id: 'a1', sender: 'CommBank', subject: 'Purchase', body: 'You spent A$42.80 at WOOLWORTHS on 2026-11-11. Ref #CB998877' });
  assert.equal(aud.amount, 42.8);
  assert.equal(aud.currency, 'AUD');

  const noisy = parseEmailToTransaction({ id: 'x1', sender: 'shop@store.com', subject: 'Update', body: 'Your card was charged 3 times this month. See statement.' });
  assert.equal(noisy, null, 'a bare count is not an amount');
});

test('Gmail body text is found in nested multipart and HTML-only emails', () => {
  const b64 = (t) => Buffer.from(t).toString('base64url');
  const nested = {
    mimeType: 'multipart/mixed',
    parts: [{ mimeType: 'multipart/alternative', parts: [
      { mimeType: 'text/plain', body: { data: b64('You spent $5.00 at CAFE') } },
      { mimeType: 'text/html', body: { data: b64('<p>html</p>') } }
    ] }]
  };
  assert.match(extractBodyText(nested), /You spent \$5\.00/);
  const htmlOnly = { mimeType: 'text/html', body: { data: b64('<div>Total paid: <b>$19.99</b>&nbsp;to Netflix</div>') } };
  assert.match(extractBodyText(htmlOnly), /Total paid: \$19\.99 to Netflix/);
});
