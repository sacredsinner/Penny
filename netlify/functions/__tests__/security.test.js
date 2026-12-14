import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createUser,
  findUserById,
  createTransaction,
  getTransactions,
  batchCreateTransactions,
  updateTransaction,
  deleteTransaction
} from '../utils/db.js';

test('Strict User Ownership: User A cannot see or mutate User B data', async () => {
  const userA = await createUser({ email: `alice_${Date.now()}@example.com`, passwordHash: 'hashA', name: 'Alice' });
  const userB = await createUser({ email: `bob_${Date.now()}@example.com`, passwordHash: 'hashB', name: 'Bob' });

  // Create transaction for User A
  const txA = await createTransaction(userA.id, {
    amount: 150,
    currency: 'USD',
    merchant: 'Apple Store',
    category: 'Shopping'
  });

  // User B queries transactions
  const userBTxs = await getTransactions(userB.id);
  assert.equal(userBTxs.some(t => t.id === txA.id), false, 'User B must NOT see User A transaction');

  // User B tries to update User A's transaction
  const unauthorizedUpdate = await updateTransaction(userB.id, txA.id, { amount: 999 });
  assert.equal(unauthorizedUpdate, null, 'User B cannot update User A transaction');

  // User B tries to delete User A's transaction
  const unauthorizedDelete = await deleteTransaction(userB.id, txA.id);
  assert.equal(unauthorizedDelete, false, 'User B cannot delete User A transaction');

  // Verify User A's transaction is unmodified
  const userATxs = await getTransactions(userA.id);
  const found = userATxs.find(t => t.id === txA.id);
  assert.ok(found);
  assert.equal(found.amount, 150);
});

test('Duplicate prevention and fuzzy duplicate flagging', async () => {
  const user = await createUser({ email: `duptest_${Date.now()}@example.com`, passwordHash: 'hash', name: 'Dup Tester' });

  const tx1 = {
    amount: 25.00,
    currency: 'USD',
    merchant: 'Chipotle',
    date: '2026-11-01',
    referenceNumber: 'REF-CHIP-001',
    messageId: 'sms_001'
  };

  const batch1 = await batchCreateTransactions(user.id, [tx1]);
  assert.equal(batch1.length, 1);

  // Exact duplicate with same messageId should be dropped
  const batch2 = await batchCreateTransactions(user.id, [tx1]);
  assert.equal(batch2.length, 0, 'The same SMS must not be imported twice');

  // Same reference number with different messageId should also be prevented
  const txDuplicateRef = {
    amount: 25.00,
    currency: 'USD',
    merchant: 'Chipotle',
    date: '2026-11-01',
    referenceNumber: 'REF-CHIP-001',
    messageId: 'sms_002'
  };
  const batch3 = await batchCreateTransactions(user.id, [txDuplicateRef]);
  assert.equal(batch3.length, 0, 'Exact reference number duplicate must be prevented');

  // Fuzzy duplicate without reference number (same amount, merchant, date, currency)
  const txFuzzy = {
    amount: 25.00,
    currency: 'USD',
    merchant: 'Chipotle',
    date: '2026-11-01',
    referenceNumber: null,
    messageId: 'sms_003'
  };
  const batch4 = await batchCreateTransactions(user.id, [txFuzzy]);
  assert.equal(batch4.length, 1);
  assert.equal(batch4[0].isPossibleDuplicate, true, 'Fuzzy duplicate must be flagged');
  assert.equal(batch4[0].status, 'needs_review', 'Fuzzy duplicate must be sent to review queue');
});
