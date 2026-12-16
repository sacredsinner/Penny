/**
 * Phone-only Penny: the same API as the server (see netlify/functions/api.js),
 * but running inside the Android app against storage on this phone.
 * No account, no sign-in, and no SMS or transactions leave the phone.
 */
import { setBackendOverride } from '../../netlify/functions/utils/backend.js';
import {
  findUserById,
  createUser,
  updateUser,
  getTransactions,
  sanitizeTransactionUpdates,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  deleteUserTransactions,
  getGoal,
  saveGoal
} from '../../netlify/functions/utils/db.js';
import { importSms, demoMessages } from '../../netlify/functions/utils/smsImport.js';
import { suggestCategory } from '../../netlify/functions/utils/smsParser.js';
import { normaliseSmsConfig } from '../../netlify/functions/utils/smsSources.js';
import { calculateGoalMetrics, aggregateReports } from '../../netlify/functions/utils/budgetCalculations.js';
import { createLocalBackend } from './localBackend.js';

const backend = createLocalBackend();
setBackendOverride(backend);

const LOCAL_EMAIL = 'me@this-phone.local';
const BACKUP_FORMAT = 'penny-phone-backup';

function fail(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

/** The single owner of the data on this phone (created on first launch). */
async function localUser() {
  const all = await backend.exportAll();
  const existing = all.users[0];
  if (existing) return findUserById(existing.id);
  return createUser({ email: LOCAL_EMAIL, name: 'Me', passwordHash: null });
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isLocal: true,
    smsConfig: normaliseSmsConfig(user.smsConfig),
    smsForwarding: { enabled: false }
  };
}

const emptyGoal = () => ({
  monthlyIncome: 0,
  essentialExpenses: 0,
  savingsTarget: 0,
  currentSavings: 0,
  deadline: null,
  categoryLimits: {}
});

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const localApi = {
  isLocal: true,

  auth: {
    login: async () => ({ token: 'local', user: publicUser(await localUser()) }),
    register: async () => ({ token: 'local', user: publicUser(await localUser()) }),
    getMe: async () => ({ user: publicUser(await localUser()) })
  },

  sms: {
    getConfig: async () => ({ smsConfig: normaliseSmsConfig((await localUser()).smsConfig) }),
    saveConfig: async (body = {}) => {
      const user = await localUser();
      const current = normaliseSmsConfig(user.smsConfig);
      const next = normaliseSmsConfig({
        ...current,
        enabledSources: body.enabledSources ?? current.enabledSources,
        customSenders: body.customSenders ?? current.customSenders,
        autoImport: body.autoImport ?? current.autoImport
      });
      await updateUser(user.id, { smsConfig: next });
      return { success: true, smsConfig: next };
    },
    sync: async (messages = [], options = {}) => {
      const result = await importSms(await localUser(), Array.isArray(messages) ? messages : [], {
        collectSkipped: true,
        reread: Boolean(options.reread)
      });
      return {
        success: true,
        ...result,
        message: `Imported ${plural(result.imported, 'new transaction')} from ${plural(result.fromYourSources, 'message')} from your selected sources.`
      };
    },
    demo: async () => {
      const user = await localUser();
      const demoUser = { ...user, smsConfig: { ...normaliseSmsConfig(user.smsConfig), enabledSources: ['MBL', 'ESEWA', 'KHALTI'] } };
      const result = await importSms(demoUser, demoMessages(), { source: 'demo' });
      await updateUser(user.id, { smsConfig: normaliseSmsConfig(user.smsConfig) });
      return {
        success: true,
        isDemoData: true,
        ...result,
        message: 'Sample MBL, eSewa and Khalti alerts imported as demo data. Remove them any time in Settings.'
      };
    },
    createForwarding: async () => fail('The phone-only app reads SMS directly, so it does not need a forwarding link.'),
    disableForwarding: async () => ({ success: true, smsForwarding: { enabled: false } })
  },

  data: {
    delete: async (sourceOnly) => {
      const count = await deleteUserTransactions((await localUser()).id, { sourceOnly: sourceOnly || null });
      return { success: true, deletedCount: count, message: `Deleted ${plural(count, 'transaction')}.` };
    }
  },

  transactions: {
    list: async (params = {}) => ({ transactions: await getTransactions((await localUser()).id, params) }),
    create: async (body = {}) => {
      const { amount, currency, merchant, date, type, category, referenceNumber, notes } = body;
      if (!amount || isNaN(parseFloat(amount))) fail('Valid amount is required.');
      try {
        sanitizeTransactionUpdates({ amount, currency, date, type });
      } catch (err) {
        fail(err.message);
      }
      const transaction = await createTransaction((await localUser()).id, {
        amount,
        currency: currency || 'NPR',
        merchant: merchant || 'Manual Entry',
        date: date || new Date().toISOString().split('T')[0],
        type: type || 'expense',
        category: category || suggestCategory(merchant, notes),
        status: 'confirmed',
        referenceNumber,
        notes,
        source: 'manual'
      });
      return { transaction };
    },
    update: async (id, updates) => {
      let transaction;
      try {
        transaction = await updateTransaction((await localUser()).id, id, updates);
      } catch (err) {
        fail(err.message);
      }
      if (!transaction) fail('Transaction not found.', 404);
      return { transaction };
    },
    delete: async (id) => {
      const ok = await deleteTransaction((await localUser()).id, id);
      if (!ok) fail('Transaction not found.', 404);
      return { success: true, message: 'Transaction deleted.' };
    },
    approve: async (id) => {
      const transaction = await updateTransaction((await localUser()).id, id, { status: 'confirmed', isPossibleDuplicate: false });
      if (!transaction) fail('Transaction not found.', 404);
      return { transaction };
    },
    clearAll: async () => {
      const count = await deleteUserTransactions((await localUser()).id);
      return { success: true, deletedCount: count, message: `Deleted ${plural(count, 'transaction')}.` };
    }
  },

  reports: {
    get: async () => ({ reports: aggregateReports(await getTransactions((await localUser()).id)) })
  },

  goals: {
    get: async () => {
      const user = await localUser();
      const goal = (await getGoal(user.id)) || emptyGoal();
      return { goal: calculateGoalMetrics(goal, await getTransactions(user.id)) };
    },
    save: async (goalData) => {
      const user = await localUser();
      const saved = await saveGoal(user.id, goalData);
      return { success: true, goal: calculateGoalMetrics(saved, await getTransactions(user.id)) };
    }
  },

  backup: {
    /** Everything on this phone as one JSON object. */
    export: async () => ({
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      data: await backend.exportAll()
    }),
    /** Replaces the data on this phone with a backup made by export(). */
    restore: async (backup) => {
      if (!backup || backup.format !== BACKUP_FORMAT || !backup.data || !Array.isArray(backup.data.transactions)) {
        fail('That file is not a Penny backup.');
      }
      await backend.importAll(backup.data);
      const count = backup.data.transactions.length;
      return { success: true, message: `Restored ${plural(count, 'transaction')}.` };
    }
  }
};
