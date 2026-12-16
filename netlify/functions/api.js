import {
  findUserByEmail,
  findUserById,
  createUser,
  updateUser,
  getTransactions,
  sanitizeTransactionUpdates,
  getTransactionById,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  deleteUserTransactions,
  batchCreateTransactions,
  getGoal,
  saveGoal,
  setForwardingKey,
  findUserByForwardingKey
} from './utils/db.js';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  authenticateRequest
} from './utils/auth.js';
import crypto from 'crypto';
import { parseSmsToTransaction, suggestCategory } from './utils/smsParser.js';
import { normaliseSmsConfig, matchSmsSource, matchSmsSourceWithBody, smsMessageId } from './utils/smsSources.js';
import { parseInboundPayload, localDateIn } from './utils/smsInbound.js';
import {
  calculateGoalMetrics,
  aggregateReports
} from './utils/budgetCalculations.js';
import { getJwtSecret } from './utils/secrets.js';
import { importSms, demoMessages } from './utils/smsImport.js';
import { getBackend as getStorageBackend } from './utils/storage.js';
import { setBackendProvider } from './utils/backend.js';

// The server stores data in Upstash Redis (or a local JSON file in development)
setBackendProvider(getStorageBackend);



function publicUser(user) {
  const fwd = user.smsForwarding;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    smsConfig: normaliseSmsConfig(user.smsConfig),
    smsForwarding: fwd?.keyHash
      ? { enabled: true, createdAt: fwd.createdAt, lastReceivedAt: fwd.lastReceivedAt || null, receivedCount: fwd.receivedCount || 0 }
      : { enabled: false }
  };
}

const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
    },
    body: JSON.stringify(data)
  };
}

export async function handler(event, context) {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
      },
      body: ''
    };
  }

  // Normalize path
  let path = event.path || '';
  if (path.startsWith('/.netlify/functions/api')) {
    path = path.replace('/.netlify/functions/api', '/api');
  }
  const method = event.httpMethod.toUpperCase();
  const headers = event.headers || {};
  const rawBody = event.body || null;
  let body = {};
  if (event.body) {
    try {
      body = JSON.parse(event.body);
    } catch {
      body = {};
    }
  }
  const query = event.queryStringParameters || {};

  try {
    // Fail fast (before writing anything) if the server secrets are missing
    getJwtSecret();

    // ==========================================
    // PUBLIC AUTH ROUTES
    // ==========================================

    if (method === 'POST' && path === '/api/auth/register') {
      const { email, password, name } = body;
      if (!email || !password || password.length < 6) {
        return jsonResponse(400, { error: 'Valid email and password (min 6 characters) are required.' });
      }

      const existing = await findUserByEmail(email);
      if (existing) {
        return jsonResponse(409, { error: 'An account with this email already exists. Please log in.' });
      }

      const passwordHash = await hashPassword(password);
      const user = await createUser({ email, passwordHash, name });
      if (!user) {
        return jsonResponse(409, { error: 'An account with this email already exists. Please log in.' });
      }
      const token = generateToken(user);

      return jsonResponse(201, {
        token,
        user: publicUser(user)
      });
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const { email, password } = body;
      if (!email || !password) {
        return jsonResponse(400, { error: 'Email and password are required.' });
      }

      const user = await findUserByEmail(email);
      if (!user) {
        return jsonResponse(401, { error: 'Invalid email or password.' });
      }

      const isValid = await verifyPassword(password, user.passwordHash);
      if (!isValid) {
        return jsonResponse(401, { error: 'Invalid email or password.' });
      }

      const token = generateToken(user);
      return jsonResponse(200, {
        token,
        user: publicUser(user)
      });
    }

    // ==========================================
    // SMS FORWARDING LINK (public; the secret key in the path identifies the account)
    // POST/GET /api/sms/inbound/<key>
    // ==========================================
    const inbound = path.match(/^\/api\/sms\/inbound\/([A-Za-z0-9_-]{20,100})\/?$/);
    if (inbound && ['POST', 'GET', 'PUT'].includes(method)) {
      const owner = await findUserByForwardingKey(hashKey(inbound[1]));
      if (!owner) {
        return jsonResponse(401, { error: 'This forwarding link is not valid. Create a new one in Penny → Settings.' });
      }

      const contentType = headers['content-type'] || headers['Content-Type'] || '';
      const items = parseInboundPayload(rawBody, contentType, query);
      if (items.length === 0) {
        return jsonResponse(400, { error: 'No SMS text found in the request.' });
      }

      const timeZone = owner.smsForwarding?.timeZone;
      const messages = items.map(m => {
        const localDate = localDateIn(m.date, timeZone);
        return { ...m, localDate, id: smsMessageId(m.sender, m.body, localDate) };
      });

      const result = await importSms(owner, messages, { matchBody: true });

      const fresh = await findUserById(owner.id);
      await updateUser(owner.id, {
        smsForwarding: {
          ...fresh.smsForwarding,
          lastReceivedAt: new Date().toISOString(),
          receivedCount: (fresh.smsForwarding?.receivedCount || 0) + messages.length
        }
      });

      // Always 200 for a valid link, so forwarder apps don't keep retrying messages Penny chose to skip
      return jsonResponse(200, {
        ok: true,
        received: messages.length,
        imported: result.imported,
        alreadyImported: result.alreadyImported,
        ignored: result.ignored,
        notFromYourSources: result.skippedOtherSenders
      });
    }

    // ==========================================
    // AUTHENTICATED ROUTES
    // (Enforce User Ownership On Every Request)
    // ==========================================

    const { user, error: authError } = await authenticateRequest(headers);
    if (authError || !user) {
      return jsonResponse(401, { error: authError || 'Unauthorized access' });
    }

    // GET /api/auth/me
    if (method === 'GET' && path === '/api/auth/me') {
      return jsonResponse(200, {
        user: publicUser(user)
      });
    }

    // ==========================================
    // SMS IMPORT ROUTES
    // ==========================================

    // GET /api/sms/config
    if (method === 'GET' && path === '/api/sms/config') {
      return jsonResponse(200, { smsConfig: normaliseSmsConfig(user.smsConfig) });
    }

    // POST /api/sms/config  { enabledSources: ['MBL','ESEWA','KHALTI'], customSenders: [], autoImport }
    if (method === 'POST' && path === '/api/sms/config') {
      const current = normaliseSmsConfig(user.smsConfig);
      const next = normaliseSmsConfig({
        ...current,
        enabledSources: body.enabledSources ?? current.enabledSources,
        customSenders: body.customSenders ?? current.customSenders,
        autoImport: body.autoImport ?? current.autoImport
      });
      await updateUser(user.id, { smsConfig: next });
      return jsonResponse(200, { success: true, smsConfig: next });
    }

    // POST /api/sms/forwarding  { timeZone }  → creates (or replaces) the forwarding link
    if (method === 'POST' && path === '/api/sms/forwarding') {
      const key = `pf_${crypto.randomBytes(24).toString('base64url')}`;
      const timeZone = typeof body.timeZone === 'string' && body.timeZone.length < 64 ? body.timeZone : 'Asia/Kathmandu';
      const updated = await setForwardingKey(user.id, hashKey(key), { timeZone });
      return jsonResponse(200, {
        success: true,
        // Shown once: only a hash is stored, so a lost link has to be replaced
        key,
        path: `/api/sms/inbound/${key}`,
        smsForwarding: publicUser(updated).smsForwarding
      });
    }

    // DELETE /api/sms/forwarding  → turns the link off
    if (method === 'DELETE' && path === '/api/sms/forwarding') {
      const updated = await setForwardingKey(user.id, null);
      return jsonResponse(200, { success: true, smsForwarding: publicUser(updated).smsForwarding });
    }

    // POST /api/sms/sync  { messages: [{ id, sender, body, date, localDate }] }
    if (method === 'POST' && path === '/api/sms/sync') {
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const result = await importSms(user, messages, { collectSkipped: true, reread: body.reread === true });
      return jsonResponse(200, {
        success: true,
        ...result,
        message: `Imported ${result.imported} new transaction${result.imported === 1 ? '' : 's'} from ${result.fromYourSources} message${result.fromYourSources === 1 ? '' : 's'} from your selected sources.`
      });
    }

    // POST /api/sms/demo  (sample MBL / eSewa / Khalti alerts, labelled as demo data)
    if (method === 'POST' && path === '/api/sms/demo') {
      const messages = demoMessages();
      // Demo always uses all three sources, whatever is selected in Settings
      const demoUser = { ...user, smsConfig: { ...normaliseSmsConfig(user.smsConfig), enabledSources: ['MBL', 'ESEWA', 'KHALTI'] } };
      const result = await importSms(demoUser, messages, { source: 'demo' });
      await updateUser(user.id, { smsConfig: normaliseSmsConfig(user.smsConfig) });
      return jsonResponse(200, {
        success: true,
        isDemoData: true,
        ...result,
        message: 'Sample MBL, eSewa and Khalti alerts imported as demo data. Remove them any time in Settings.'
      });
    }

    // POST /api/transactions/clear-all (Settings → "Clear all transactions")
    if (method === 'POST' && path === '/api/transactions/clear-all') {
      const count = await deleteUserTransactions(user.id);
      return jsonResponse(200, {
        success: true,
        deletedCount: count,
        message: `Deleted ${count} transactions.`
      });
    }

    // POST /api/data/delete  { sourceOnly: 'sms' | 'demo' | 'manual' }
    if (method === 'POST' && path === '/api/data/delete') {
      const { sourceOnly } = body;
      const count = await deleteUserTransactions(user.id, { sourceOnly: sourceOnly || null });
      return jsonResponse(200, {
        success: true,
        deletedCount: count,
        message: `Deleted ${count} transactions.`
      });
    }

    // ==========================================
    // TRANSACTION MANAGEMENT ROUTES
    // ==========================================

    // GET /api/transactions
    if (method === 'GET' && path === '/api/transactions') {
      const txs = await getTransactions(user.id, query);
      return jsonResponse(200, { transactions: txs });
    }

    // POST /api/transactions
    if (method === 'POST' && path === '/api/transactions') {
      const { amount, currency, merchant, date, type, category, referenceNumber, notes } = body;
      if (!amount || isNaN(parseFloat(amount))) {
        return jsonResponse(400, { error: 'Valid amount is required.' });
      }
      // Validates amount, currency, date and type (throws a 400 on bad input)
      sanitizeTransactionUpdates({ amount, currency, date, type });

      const autoCategory = category || suggestCategory(merchant, notes);
      const newTx = await createTransaction(user.id, {
        amount,
        currency: currency || 'NPR',
        merchant: merchant || 'Manual Entry',
        date: date || new Date().toISOString().split('T')[0],
        type: type || 'expense',
        category: autoCategory,
        status: 'confirmed',
        referenceNumber,
        notes,
        source: 'manual'
      });

      return jsonResponse(201, { transaction: newTx });
    }

    // PUT /api/transactions/:id
    if (method === 'PUT' && path.startsWith('/api/transactions/')) {
      const txId = path.split('/')[3];
      const updated = await updateTransaction(user.id, txId, body);
      if (!updated) {
        return jsonResponse(404, { error: 'Transaction not found or permission denied.' });
      }
      return jsonResponse(200, { transaction: updated });
    }

    // POST /api/transactions/:id/approve
    if (method === 'POST' && /^\/api\/transactions\/[^/]+\/approve$/.test(path)) {
      const txId = path.split('/')[3];
      const updated = await updateTransaction(user.id, txId, {
        status: 'confirmed',
        isPossibleDuplicate: false
      });
      if (!updated) {
        return jsonResponse(404, { error: 'Transaction not found or permission denied.' });
      }
      return jsonResponse(200, { transaction: updated });
    }

    // DELETE /api/transactions/:id
    if (method === 'DELETE' && path.startsWith('/api/transactions/')) {
      const txId = path.split('/')[3];
      const deleted = await deleteTransaction(user.id, txId);
      if (!deleted) {
        return jsonResponse(404, { error: 'Transaction not found or permission denied.' });
      }
      return jsonResponse(200, { success: true, message: 'Transaction deleted.' });
    }

    // ==========================================
    // REPORTS & BUDGET GOALS ROUTES
    // ==========================================

    // GET /api/reports
    if (method === 'GET' && path === '/api/reports') {
      const txs = await getTransactions(user.id);
      const reports = aggregateReports(txs);
      return jsonResponse(200, {
        reports,
        disclaimer: 'Reports reflect imported SMS alerts and manually logged transactions. Cash spending, other accounts, or alerts the parser could not read may not be included.'
      });
    }

    // GET /api/budget-goals
    if (method === 'GET' && path === '/api/budget-goals') {
      const goal = (await getGoal(user.id)) || {
        monthlyIncome: 0,
        essentialExpenses: 0,
        savingsTarget: 0,
        currentSavings: 0,
        deadline: null,
        categoryLimits: {}
      };

      const txs = await getTransactions(user.id);
      const metrics = calculateGoalMetrics(goal, txs);

      return jsonResponse(200, { goal: metrics });
    }

    // POST /api/budget-goals
    if (method === 'POST' && path === '/api/budget-goals') {
      const saved = await saveGoal(user.id, body);
      const txs = await getTransactions(user.id);
      const metrics = calculateGoalMetrics(saved, txs);
      return jsonResponse(200, {
        success: true,
        goal: metrics
      });
    }

    return jsonResponse(404, { error: `Endpoint not found: ${method} ${path}` });
  } catch (err) {
    if (err.statusCode && err.statusCode < 500) {
      return jsonResponse(err.statusCode, { error: err.message });
    }
    console.error('API Error:', err);
    const isConfigError = err.message && err.message.startsWith('Server misconfigured');
    return jsonResponse(500, { error: isConfigError ? err.message : 'Internal server error. Please try again.' });
  }
}
