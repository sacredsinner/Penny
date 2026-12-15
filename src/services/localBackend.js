/**
 * Phone-only storage for the Android app: everything lives in IndexedDB inside
 * the app on this phone. Implements the same interface as the server's
 * storage.js backends, so db.js works unchanged.
 *
 * The whole database is one small JSON record (a few MB even for thousands of
 * transactions), held in memory and written back after every change.
 */
const DB_NAME = 'penny';
const STORE = 'kv';
const KEY = 'db';

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(idb, value) {
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const empty = () => ({ users: [], transactions: [], goals: [] });

export function createLocalBackend() {
  let idbPromise = null;
  let cache = null;
  let writeChain = Promise.resolve();

  const idb = () => (idbPromise ||= openIdb());

  const read = async () => {
    if (cache) return cache;
    const stored = await idbGet(await idb());
    cache = stored || empty();
    cache.users ||= [];
    cache.transactions ||= [];
    cache.goals ||= [];
    return cache;
  };

  // Writes run one after another so a slow write never overwrites a newer one
  const write = () => {
    const snapshot = JSON.parse(JSON.stringify(cache));
    writeChain = writeChain.then(async () => idbPut(await idb(), snapshot));
    return writeChain;
  };

  return {
    name: 'phone',

    /** Whole database, for backups. */
    async exportAll() {
      return JSON.parse(JSON.stringify(await read()));
    },
    /** Replaces everything with a backup. */
    async importAll(data) {
      cache = { ...empty(), ...data };
      await write();
    },

    async getUserById(id) {
      return (await read()).users.find(u => u.id === id) || null;
    },
    async getUserIdByEmail(email) {
      const u = (await read()).users.find(x => (x.email || '').toLowerCase() === email);
      return u ? u.id : null;
    },
    async insertUser(user) {
      const db = await read();
      if (db.users.some(u => (u.email || '').toLowerCase() === user.email)) return false;
      db.users.push(user);
      await write();
      return true;
    },
    async putUser(user) {
      const db = await read();
      const i = db.users.findIndex(u => u.id === user.id);
      if (i === -1) db.users.push(user); else db.users[i] = user;
      await write();
    },
    async setForwardKey() {},
    async getUserIdByForwardKey() {
      return null;
    },
    async removeUser(user) {
      const db = await read();
      db.users = db.users.filter(u => u.id !== user.id);
      db.transactions = db.transactions.filter(t => t.userId !== user.id);
      db.goals = db.goals.filter(g => g.userId !== user.id);
      await write();
    },

    async listTxs(userId) {
      return (await read()).transactions.filter(t => t.userId === userId);
    },
    async putTxs(userId, txs) {
      if (!txs.length) return;
      const db = await read();
      const index = new Map(db.transactions.map((t, i) => [t.id, i]));
      for (const tx of txs) {
        const i = index.get(tx.id);
        if (i === undefined) {
          index.set(tx.id, db.transactions.length);
          db.transactions.push(tx);
        } else {
          db.transactions[i] = tx;
        }
      }
      await write();
    },
    async removeTxs(userId, txIds) {
      if (!txIds.length) return;
      const ids = new Set(txIds);
      const db = await read();
      db.transactions = db.transactions.filter(t => !(t.userId === userId && ids.has(t.id)));
      await write();
    },

    async getGoal(userId) {
      return (await read()).goals.find(g => g.userId === userId) || null;
    },
    async putGoal(userId, goal) {
      const db = await read();
      const i = db.goals.findIndex(g => g.userId === userId);
      if (i === -1) db.goals.push(goal); else db.goals[i] = goal;
      await write();
    }
  };
}
