import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../api.js';
import { parseInboundPayload, localDateIn } from '../utils/smsInbound.js';

async function call(method, path, { token, body, raw, contentType, query } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (contentType) headers['content-type'] = contentType;
  const res = await handler({
    httpMethod: method,
    path,
    headers,
    queryStringParameters: query || {},
    body: raw !== undefined ? raw : body ? JSON.stringify(body) : null
  }, {});
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') };
}

async function newUser() {
  const { data } = await call('POST', '/api/auth/register', {
    body: { email: `fwd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`, password: 'Password123!' }
  });
  return data;
}

const MBL = 'Dear Customer, Your A/C 01XXXXXX0012 has been debited by NPR 1,500.00 for Bhatbhateni Super Store. Avl Bal: NPR 25,340.50. -MBL';
const ESEWA = 'You have successfully paid Rs. 500.00 for NTC Topup (98XXXXXXXX). Txn ID: 0FWD12345. Balance: Rs. 1,500.00 - eSewa';

test('payload formats: JSON, list, form, plain text, query', () => {
  assert.deepEqual(parseInboundPayload(JSON.stringify({ from: 'MBL_ALERT', text: MBL, receivedStamp: 1765690000000 }), 'application/json')
    .map(m => [m.sender, m.date]), [['MBL_ALERT', 1765690000000]]);
  assert.equal(parseInboundPayload(JSON.stringify({ messages: [{ sender: 'eSewa', message: ESEWA }, { sender: 'X', message: 'hi' }] })).length, 2);
  assert.equal(parseInboundPayload('from=KHALTI&text=Rs+250+paid', 'application/x-www-form-urlencoded')[0].sender, 'KHALTI');
  const plain = parseInboundPayload(`From: eSewa\n${ESEWA}`, 'text/plain')[0];
  assert.equal(plain.sender, 'eSewa');
  assert.equal(plain.body, ESEWA);
  assert.equal(parseInboundPayload(ESEWA, 'text/plain', { from: 'eSewa' })[0].sender, 'eSewa');
  assert.equal(parseInboundPayload(null, '', { from: 'MBL', text: MBL })[0].body, MBL);
  assert.equal(parseInboundPayload('', 'text/plain').length, 0);
  assert.equal(localDateIn(Date.UTC(2026, 11, 13, 20, 0), 'Asia/Kathmandu'), '2026-12-14', 'uses the phone owner\'s timezone');
});

test('forwarding link: create, receive, duplicates, filters, reset, turn off', async () => {
  const u = await newUser();
  assert.equal(u.user.smsForwarding.enabled, false);

  const created = await call('POST', '/api/sms/forwarding', { token: u.token, body: { timeZone: 'Asia/Kathmandu' } });
  assert.equal(created.status, 200);
  assert.match(created.data.key, /^pf_[A-Za-z0-9_-]{30,}$/);
  const link = created.data.path;

  // The key is never returned again, only the status
  const me = await call('GET', '/api/auth/me', { token: u.token });
  assert.equal(me.data.user.smsForwarding.enabled, true);
  assert.equal(JSON.stringify(me.data).includes(created.data.key), false);

  // No login needed: the key in the link identifies the account
  const r1 = await call('POST', link, { contentType: 'application/json', raw: JSON.stringify({ from: 'MBL_ALERT', text: MBL }) });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.imported, 1);

  // Plain text with no sender: the source is recognised from the message text
  const r2 = await call('POST', link, { contentType: 'text/plain', raw: ESEWA });
  assert.equal(r2.data.imported, 1);

  // The same alert forwarded twice is imported once
  const r3 = await call('POST', link, { contentType: 'application/json', raw: JSON.stringify({ from: 'MBL_ALERT', text: MBL }) });
  assert.equal(r3.data.imported, 0);
  assert.equal(r3.data.alreadyImported, 1);

  // Personal messages and OTPs are skipped but still answered with 200 (no retries)
  const r4 = await call('POST', link, { contentType: 'application/json', raw: JSON.stringify({ from: '+9779800000000', text: 'Rs 500 for dinner, thanks!' }) });
  assert.equal(r4.status, 200);
  assert.equal(r4.data.imported, 0);
  const r5 = await call('POST', link, { contentType: 'application/json', raw: JSON.stringify({ from: 'MBL_ALERT', text: 'Your OTP for MBL M-Smart login is 482910.' }) });
  assert.equal(r5.data.imported, 0);

  const txs = (await call('GET', '/api/transactions', { token: u.token })).data.transactions;
  assert.equal(txs.length, 2);
  assert.deepEqual(txs.map(t => t.smsSource).sort(), ['ESEWA', 'MBL']);

  const status = (await call('GET', '/api/auth/me', { token: u.token })).data.user.smsForwarding;
  assert.equal(status.receivedCount, 5);
  assert.ok(status.lastReceivedAt);

  // Switched-off source in Settings is respected
  await call('POST', '/api/sms/config', { token: u.token, body: { enabledSources: ['MBL'] } });
  const r6 = await call('POST', link, { contentType: 'text/plain', raw: ESEWA.replace('0FWD12345', '0FWD99999') });
  assert.equal(r6.data.imported, 0);

  // Reset: the old link stops working, the new one works
  const reset = await call('POST', '/api/sms/forwarding', { token: u.token, body: {} });
  assert.equal((await call('POST', link, { raw: MBL, contentType: 'text/plain' })).status, 401);
  assert.equal((await call('POST', reset.data.path, { raw: MBL.replace('1,500.00', '1,600.00'), contentType: 'text/plain', query: { from: 'MBL' } })).data.imported, 1);

  // Turn off
  await call('DELETE', '/api/sms/forwarding', { token: u.token });
  assert.equal((await call('POST', reset.data.path, { raw: MBL, contentType: 'text/plain' })).status, 401);
});

test('forwarding links are per account and unguessable keys are rejected', async () => {
  const a = await newUser();
  const b = await newUser();
  const la = (await call('POST', '/api/sms/forwarding', { token: a.token, body: {} })).data.path;
  await call('POST', la, { contentType: 'text/plain', raw: MBL, query: { from: 'MBL' } });
  assert.equal((await call('GET', '/api/transactions', { token: a.token })).data.transactions.length, 1);
  assert.equal((await call('GET', '/api/transactions', { token: b.token })).data.transactions.length, 0);
  assert.equal((await call('POST', '/api/sms/inbound/pf_not_a_real_key_000000000000', { raw: MBL })).status, 401);
  assert.equal((await call('POST', '/api/sms/inbound/short', { raw: MBL })).status, 401, 'malformed keys need a login and are refused');
});
