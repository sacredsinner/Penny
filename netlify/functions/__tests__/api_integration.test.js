import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../api.js';

const call = async (method, path, { token, body, query } = {}) => {
  const res = await handler({
    httpMethod: method,
    path,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    queryStringParameters: query || {},
    body: body ? JSON.stringify(body) : null
  }, {});
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') };
};

test('End-to-end: register, SMS demo import, duplicates, review, goals and reports', async () => {
  // 1. Register
  const reg = await call('POST', '/api/auth/register', {
    body: { email: `e2e_${Date.now()}@example.com`, password: 'SuperSecretPassword123!', name: 'Integration Tester' }
  });
  assert.equal(reg.status, 201);
  const token = reg.data.token;
  assert.ok(token);
  assert.deepEqual(reg.data.user.smsConfig.enabledSources, ['MBL', 'ESEWA', 'KHALTI'], 'all three sources on by default');
  assert.equal(reg.data.user.gmailConfig, undefined, 'no Gmail settings any more');

  // 2. Unauthenticated access is refused
  assert.equal((await call('GET', '/api/transactions')).status, 401);

  // 3. Gmail routes are gone
  assert.equal((await call('GET', '/api/gmail/status', { token })).status, 404);

  // 4. Demo SMS import
  const demo = await call('POST', '/api/sms/demo', { token });
  assert.equal(demo.status, 200);
  assert.equal(demo.data.isDemoData, true);
  assert.equal(demo.data.imported, 8);
  assert.equal(demo.data.ignored, 4, 'OTP, failed, promotion and balance-only messages are ignored');

  const txs = (await call('GET', '/api/transactions', { token, query: { currency: 'ALL' } })).data.transactions;
  assert.equal(txs.length, 8);
  assert.ok(txs.every(t => t.currency === 'NPR'));

  const groceries = txs.find(t => t.merchant === 'Bhatbhateni Super Store');
  assert.equal(groceries.amount, 1500, 'transaction amount, not the balance');
  assert.equal(groceries.type, 'expense');
  assert.equal(groceries.category, 'Groceries');
  assert.equal(groceries.smsSource, 'MBL');

  const salary = txs.find(t => t.type === 'income');
  assert.equal(salary.amount, 45000);

  const loads = txs.filter(t => t.type === 'transfer');
  assert.equal(loads.length, 2, 'bank debit and wallet credit for the same eSewa load are both transfers');

  const topup = txs.find(t => t.merchant === 'NTC Topup');
  assert.equal(topup.category, 'Mobile & Internet');
  assert.equal(topup.smsSource, 'ESEWA');

  // 5. Importing the same messages again adds nothing
  const again = await call('POST', '/api/sms/demo', { token });
  assert.equal(again.data.imported, 0);

  // 6. Review queue: approve one if any need review
  const review = txs.find(t => t.status === 'needs_review');
  if (review) {
    const approved = await call('POST', `/api/transactions/${review.id}/approve`, { token });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.transaction.status, 'confirmed');
  }

  // 7. Manual entry defaults to NPR
  const manual = await call('POST', '/api/transactions', { token, body: { amount: 450, merchant: 'Himalayan Java Coffee', type: 'expense' } });
  assert.equal(manual.status, 201);
  assert.equal(manual.data.transaction.currency, 'NPR');
  assert.equal(manual.data.transaction.category, 'Dining & Food');

  // 8. Goal
  const goal = await call('POST', '/api/budget-goals', {
    token,
    body: { monthlyIncome: 80000, essentialExpenses: 40000, savingsTarget: 100000, currentSavings: 10000, deadline: '2027-12-31' }
  });
  assert.equal(goal.status, 200);
  assert.equal(goal.data.goal.remainingSavingsNeeded, 90000);
  assert.equal(goal.data.goal.isUnaffordable, false);

  // 9. Reports: transfers kept out of spending and income
  const rep = (await call('GET', '/api/reports', { token })).data.reports.NPR;
  assert.ok(rep);
  assert.equal(rep.totalTransfers, 4000);
  assert.equal(rep.totalIncome, 45000);
  assert.ok(rep.totalExpenses > 0);

  // 10. Remove demo data only
  const del = await call('POST', '/api/data/delete', { token, body: { sourceOnly: 'demo' } });
  assert.equal(del.data.deletedCount, 8);
  const left = (await call('GET', '/api/transactions', { token })).data.transactions;
  assert.equal(left.length, 1, 'manual entry kept');
});
