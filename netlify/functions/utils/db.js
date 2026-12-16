import { getBackend } from './backend.js';
import { defaultSmsConfig } from './smsSources.js';

/**
 * Data access for Penny. Every function is async and every transaction query
 * is scoped to the owning userId.
 */

const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
const normEmail = (email) => String(email || '').toLowerCase().trim();

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function findUserByEmail(email) {
  if (!email) return null;
  const db = await getBackend();
  const id = await db.getUserIdByEmail(normEmail(email));
  return id ? db.getUserById(id) : null;
}

export async function findUserById(id) {
  if (!id) return null;
  const db = await getBackend();
  return db.getUserById(id);
}

/** Returns the new user, or null if the email is already registered. */
export async function createUser(userData) {
  const db = await getBackend();
  const email = normEmail(userData.email);
  const newUser = {
    id: newId('user'),
    email,
    passwordHash: userData.passwordHash,
    name: userData.name || email.split('@')[0],
    createdAt: new Date().toISOString(),
    smsConfig: defaultSmsConfig()
  };
  const inserted = await db.insertUser(newUser);
  return inserted ? newUser : null;
}

export async function updateUser(id, updates) {
  const db = await getBackend();
  const current = await db.getUserById(id);
  if (!current) return null;
  // id and email can't be changed through updates
  const { id: _id, email: _email, ...rest } = updates || {};
  const updated = { ...current, ...rest, updatedAt: new Date().toISOString() };
  await db.putUser(updated);
  return updated;
}

/**
 * Turns the SMS forwarding link on (with a new key) or off (keyHash = null).
 * Only a SHA-256 hash of the key is stored.
 */
export async function setForwardingKey(userId, keyHash, extra = {}) {
  const db = await getBackend();
  const user = await db.getUserById(userId);
  if (!user) return null;
  const oldHash = user.smsForwarding?.keyHash || null;
  const smsForwarding = keyHash
    ? { keyHash, createdAt: new Date().toISOString(), lastReceivedAt: null, receivedCount: 0, ...extra }
    : null;
  const updated = { ...user, smsForwarding, updatedAt: new Date().toISOString() };
  await db.putUser(updated);
  await db.setForwardKey(userId, keyHash, oldHash);
  return updated;
}

export async function findUserByForwardingKey(keyHash) {
  if (!keyHash) return null;
  const db = await getBackend();
  const id = await db.getUserIdByForwardKey(keyHash);
  if (!id) return null;
  const user = await db.getUserById(id);
  // Guard against a stale index entry
  return user && user.smsForwarding?.keyHash === keyHash ? user : null;
}

export async function deleteUser(id) {
  const db = await getBackend();
  const user = await db.getUserById(id);
  if (!user) return false;
  await db.removeUser(user);
  return true;
}

// ---------------------------------------------------------------------------
// Transactions (strict user ownership)
// ---------------------------------------------------------------------------

export async function getTransactions(userId, filters = {}) {
  const db = await getBackend();
  let userTxs = await db.listTxs(userId);

  if (filters.status) {
    userTxs = userTxs.filter(t => t.status === filters.status);
  }
  if (filters.category) {
    userTxs = userTxs.filter(t => t.category === filters.category);
  }
  if (filters.type) {
    userTxs = userTxs.filter(t => t.type === filters.type);
  }
  if (filters.currency && filters.currency.toUpperCase() !== 'ALL') {
    userTxs = userTxs.filter(t => t.currency === filters.currency.toUpperCase());
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    userTxs = userTxs.filter(t =>
      (t.merchant && t.merchant.toLowerCase().includes(q)) ||
      (t.referenceNumber && t.referenceNumber.toLowerCase().includes(q)) ||
      (t.notes && t.notes.toLowerCase().includes(q)) ||
      (t.category && t.category.toLowerCase().includes(q))
    );
  }
  if (filters.startDate) {
    userTxs = userTxs.filter(t => t.date >= filters.startDate);
  }
  if (filters.endDate) {
    userTxs = userTxs.filter(t => t.date <= filters.endDate);
  }

  // Newest first (dates are YYYY-MM-DD, so string order is date order)
  return userTxs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function getTransactionById(userId, txId) {
  const txs = await (await getBackend()).listTxs(userId);
  return txs.find(t => t.id === txId) || null;
}

function buildTransaction(userId, txData, defaults = {}) {
  const now = new Date().toISOString();
  return {
    id: newId('tx'),
    userId,
    amount: Math.round((parseFloat(txData.amount) || 0) * 100) / 100,
    currency: (txData.currency || 'NPR').toUpperCase(),
    merchant: txData.merchant ? String(txData.merchant).trim() : 'Unknown Merchant',
    date: txData.date || new Date().toISOString().split('T')[0],
    type: ['expense', 'income', 'refund', 'transfer'].includes(txData.type) ? txData.type : 'expense',
    category: txData.category || 'General',
    status: txData.status === 'needs_review' ? 'needs_review' : 'confirmed',
    referenceNumber: txData.referenceNumber || null,
    messageId: txData.messageId || null,
    smsSource: txData.smsSource || null, // 'MBL' | 'ESEWA' | 'KHALTI' | 'CUSTOM'
    smsSender: txData.smsSender ? String(txData.smsSender).slice(0, 40) : null, // readable sender, e.g. 'Global IME'
    source: txData.source || defaults.source || 'manual', // 'sms' | 'manual' | 'demo'
    isPossibleDuplicate: Boolean(txData.isPossibleDuplicate),
    notes: txData.notes || '',
    rawSubject: txData.rawSubject || null,
    createdAt: now,
    updatedAt: now
  };
}

export async function createTransaction(userId, txData) {
  const db = await getBackend();
  const newTx = buildTransaction(userId, txData);
  await db.putTxs(userId, [newTx]);
  return newTx;
}

const TX_TYPES = ['expense', 'income', 'refund', 'transfer'];
const TX_STATUSES = ['confirmed', 'needs_review'];

/**
 * Only these fields can be changed by a client. Everything else (id, userId,
 * source, messageId, timestamps…) is server-controlled.
 * Throws an Error with .statusCode = 400 on invalid input.
 */
export function sanitizeTransactionUpdates(updates = {}) {
  const clean = {};
  const fail = (msg) => { const e = new Error(msg); e.statusCode = 400; throw e; };

  if (updates.amount !== undefined) {
    const amount = parseFloat(updates.amount);
    if (!Number.isFinite(amount) || amount < 0) fail('Amount must be a non-negative number.');
    clean.amount = Math.round(amount * 100) / 100;
  }
  if (updates.currency !== undefined) {
    const currency = String(updates.currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) fail('Currency must be a 3-letter code such as USD.');
    clean.currency = currency;
  }
  if (updates.merchant !== undefined) {
    clean.merchant = String(updates.merchant).trim().slice(0, 120) || 'Unknown Merchant';
  }
  if (updates.date !== undefined) {
    const date = String(updates.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date).getTime())) fail('Date must be in YYYY-MM-DD format.');
    clean.date = date;
  }
  if (updates.type !== undefined) {
    if (!TX_TYPES.includes(updates.type)) fail(`Type must be one of: ${TX_TYPES.join(', ')}.`);
    clean.type = updates.type;
  }
  if (updates.status !== undefined) {
    if (!TX_STATUSES.includes(updates.status)) fail(`Status must be one of: ${TX_STATUSES.join(', ')}.`);
    clean.status = updates.status;
  }
  if (updates.category !== undefined) {
    clean.category = String(updates.category).trim().slice(0, 60) || 'General';
  }
  if (updates.referenceNumber !== undefined) {
    clean.referenceNumber = updates.referenceNumber ? String(updates.referenceNumber).trim().slice(0, 60) : null;
  }
  if (updates.notes !== undefined) {
    clean.notes = String(updates.notes || '').slice(0, 500);
  }
  if (updates.isPossibleDuplicate !== undefined) {
    clean.isPossibleDuplicate = Boolean(updates.isPossibleDuplicate);
  }
  return clean;
}

export async function updateTransaction(userId, txId, updates) {
  const db = await getBackend();
  const current = (await db.listTxs(userId)).find(t => t.id === txId);
  if (!current) return null;

  const clean = sanitizeTransactionUpdates(updates);
  const updated = {
    ...current,
    ...clean,
    updatedAt: new Date().toISOString()
  };

  await db.putTxs(userId, [updated]);
  return updated;
}

export async function deleteTransaction(userId, txId) {
  const db = await getBackend();
  const exists = (await db.listTxs(userId)).some(t => t.id === txId);
  if (!exists) return false;
  await db.removeTxs(userId, [txId]);
  return true;
}

export async function deleteUserTransactions(userId, options = {}) {
  const db = await getBackend();
  const txs = await db.listTxs(userId);
  const toDelete = options.sourceOnly ? txs.filter(t => t.source === options.sourceOnly) : txs;
  await db.removeTxs(userId, toDelete.map(t => t.id));
  return toDelete.length;
}

/**
 * Removes earlier SMS imports of these messages that the user has not changed
 * (edited or approved), so a re-read can import them again with the latest
 * reading rules. Returns the transactions removed.
 */
export async function removeUneditedSmsImports(userId, messageIds) {
  const wanted = new Set((messageIds || []).filter(Boolean));
  if (wanted.size === 0) return [];
  const db = await getBackend();
  const txs = await db.listTxs(userId);
  const unchanged = (t) => !t.updatedAt || !t.createdAt || t.updatedAt === t.createdAt;
  const toRemove = txs.filter(t => t.source === 'sms' && t.messageId && wanted.has(t.messageId) && unchanged(t));
  if (toRemove.length) await db.removeTxs(userId, toRemove.map(t => t.id));
  return toRemove;
}

export async function batchCreateTransactions(userId, txsList) {
  const db = await getBackend();
  const existing = await db.listTxs(userId);
  const created = [];
  // Sets keep full-inbox imports fast (thousands of messages per user)
  const seenMessageIds = new Set(existing.map(t => t.messageId || t.gmailMessageId).filter(Boolean));
  const seenRefs = new Set(existing.map(t => t.referenceNumber).filter(Boolean));

  const dupKey = (t) => `${t.date}|${Number(t.amount).toFixed(2)}|${(t.currency || 'NPR').toUpperCase()}|${(t.merchant || '').toLowerCase()}`;
  const seenKeys = new Set(existing.map(dupKey));

  for (const txData of txsList) {

    // Exact duplicate: the same SMS imported before
    if (txData.messageId && seenMessageIds.has(txData.messageId)) continue;

    // Duplicate by reference number
    if (txData.referenceNumber && seenRefs.has(txData.referenceNumber)) continue;

    // Possible duplicate: same date, amount, currency and merchant
    const isPossibleDuplicate = seenKeys.has(dupKey(txData));

    const newTx = buildTransaction(userId, {
      ...txData,
      isPossibleDuplicate,
      status: (isPossibleDuplicate || txData.status === 'needs_review') ? 'needs_review' : 'confirmed',
      notes: txData.notes || (isPossibleDuplicate ? 'Possible duplicate transaction detected' : '')
    }, { source: 'sms' });
    created.push(newTx);
    seenKeys.add(dupKey(newTx));
    if (newTx.messageId) seenMessageIds.add(newTx.messageId);
    if (newTx.referenceNumber) seenRefs.add(newTx.referenceNumber);
  }

  await db.putTxs(userId, created);
  return created;
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export async function getGoal(userId) {
  return (await getBackend()).getGoal(userId);
}

export async function saveGoal(userId, goalData) {
  const db = await getBackend();
  const current = await db.getGoal(userId);
  const now = new Date().toISOString();

  const record = {
    ...(current || {}),
    userId,
    monthlyIncome: parseFloat(goalData.monthlyIncome) || 0,
    essentialExpenses: parseFloat(goalData.essentialExpenses) || 0,
    savingsTarget: parseFloat(goalData.savingsTarget) || 0,
    currentSavings: parseFloat(goalData.currentSavings) || 0,
    deadline: goalData.deadline || null,
    categoryLimits: (goalData.categoryLimits && typeof goalData.categoryLimits === 'object') ? goalData.categoryLimits : {},
    createdAt: current?.createdAt || now,
    updatedAt: now
  };

  await db.putGoal(userId, record);
  return record;
}
