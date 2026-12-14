/**
 * Storage backends for Penny.
 *
 * - Redis (Upstash, via the Vercel Marketplace) when KV_REST_API_URL/KV_REST_API_TOKEN
 *   or UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN are set. Used in production.
 * - A local JSON file (.data/penny_db.json) for development and tests.
 *
 * On a deployed environment without a database the app refuses to run, because
 * serverless servers wipe local files and would silently lose everyone's data.
 *
 * Redis layout (all values are JSON strings):
 *   penny:user:<userId>      user record
 *   penny:email:<email>      userId (claimed with SET NX so emails stay unique)
 *   penny:txs:<userId>       hash  txId -> transaction
 *   penny:goal:<userId>      budget goal
 *   penny:fwd:<keyHash>      userId for an SMS forwarding link (only the hash is stored)
 */

import fs from 'fs';
import path from 'path';
import { isDeployedEnvironment } from './secrets.js';

// ---------------------------------------------------------------------------
// Redis backend
// ---------------------------------------------------------------------------

function redisCredentials() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

let injectedRedis = null;

/** Tests can supply an in-memory Redis stand-in. */
export function __setRedisClientForTests(client) {
  injectedRedis = client;
  backendPromise = null;
}

const K = {
  user: (id) => `penny:user:${id}`,
  email: (email) => `penny:email:${email}`,
  txs: (userId) => `penny:txs:${userId}`,
  goal: (userId) => `penny:goal:${userId}`,
  forward: (keyHash) => `penny:fwd:${keyHash}`
};

const parse = (value) => (value == null ? null : typeof value === 'string' ? JSON.parse(value) : value);

function createRedisBackend(redis) {
  return {
    name: 'redis',

    async getUserById(id) {
      return parse(await redis.get(K.user(id)));
    },
    async getUserIdByEmail(email) {
      return (await redis.get(K.email(email))) || null;
    },
    /** Returns false if the email is already registered. */
    async insertUser(user) {
      const claimed = await redis.set(K.email(user.email), user.id, { nx: true });
      if (!claimed) return false;
      await redis.set(K.user(user.id), JSON.stringify(user));
      return true;
    },
    async putUser(user) {
      await redis.set(K.user(user.id), JSON.stringify(user));
    },
    async removeUser(user) {
      const keys = [K.user(user.id), K.email(user.email), K.txs(user.id), K.goal(user.id)];
      if (user.smsForwarding?.keyHash) keys.push(K.forward(user.smsForwarding.keyHash));
      await redis.del(...keys);
    },
    async setForwardKey(userId, newHash, oldHash) {
      if (oldHash) await redis.del(K.forward(oldHash));
      if (newHash) await redis.set(K.forward(newHash), userId);
    },
    async getUserIdByForwardKey(keyHash) {
      return (await redis.get(K.forward(keyHash))) || null;
    },

    async listTxs(userId) {
      const all = await redis.hgetall(K.txs(userId));
      if (!all) return [];
      // With automaticDeserialization off, Upstash returns HGETALL as a flat
      // [field, value, field, value, …] array; other clients return an object.
      const values = Array.isArray(all) ? all.filter((_, i) => i % 2 === 1) : Object.values(all);
      return values.map(parse);
    },
    async putTxs(userId, txs) {
      if (!txs.length) return;
      const fields = {};
      for (const tx of txs) fields[tx.id] = JSON.stringify(tx);
      await redis.hset(K.txs(userId), fields);
    },
    async removeTxs(userId, txIds) {
      if (!txIds.length) return;
      await redis.hdel(K.txs(userId), ...txIds);
    },

    async getGoal(userId) {
      return parse(await redis.get(K.goal(userId)));
    },
    async putGoal(userId, goal) {
      await redis.set(K.goal(userId), JSON.stringify(goal));
    }
  };
}

// ---------------------------------------------------------------------------
// Local JSON file backend (development / tests)
// ---------------------------------------------------------------------------

function createFileBackend(filePath) {
  let cache = null;

  const read = () => {
    if (cache) return cache;
    try {
      if (fs.existsSync(filePath)) {
        cache = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      }
    } catch (err) {
      console.error('Error reading local DB, starting fresh:', err.message);
    }
    if (!cache) cache = { users: [], transactions: [], goals: [] };
    cache.users ||= [];
    cache.transactions ||= [];
    cache.goals ||= [];
    return cache;
  };

  const write = () => {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  };

  return {
    name: 'file',

    async getUserById(id) {
      return read().users.find(u => u.id === id) || null;
    },
    async getUserIdByEmail(email) {
      const u = read().users.find(x => x.email.toLowerCase() === email);
      return u ? u.id : null;
    },
    async insertUser(user) {
      const db = read();
      if (db.users.some(u => u.email.toLowerCase() === user.email)) return false;
      db.users.push(user);
      write();
      return true;
    },
    async putUser(user) {
      const db = read();
      const i = db.users.findIndex(u => u.id === user.id);
      if (i === -1) db.users.push(user); else db.users[i] = user;
      write();
    },
    async setForwardKey() {
      // The key hash lives on the user record; nothing else to index locally
    },
    async getUserIdByForwardKey(keyHash) {
      const u = read().users.find(x => x.smsForwarding?.keyHash === keyHash);
      return u ? u.id : null;
    },
    async removeUser(user) {
      const db = read();
      db.users = db.users.filter(u => u.id !== user.id);
      db.transactions = db.transactions.filter(t => t.userId !== user.id);
      db.goals = db.goals.filter(g => g.userId !== user.id);
      write();
    },

    async listTxs(userId) {
      return read().transactions.filter(t => t.userId === userId);
    },
    async putTxs(userId, txs) {
      if (!txs.length) return;
      const db = read();
      for (const tx of txs) {
        const i = db.transactions.findIndex(t => t.id === tx.id && t.userId === userId);
        if (i === -1) db.transactions.push(tx); else db.transactions[i] = tx;
      }
      write();
    },
    async removeTxs(userId, txIds) {
      if (!txIds.length) return;
      const ids = new Set(txIds);
      const db = read();
      db.transactions = db.transactions.filter(t => !(t.userId === userId && ids.has(t.id)));
      write();
    },

    async getGoal(userId) {
      return read().goals.find(g => g.userId === userId) || null;
    },
    async putGoal(userId, goal) {
      const db = read();
      const i = db.goals.findIndex(g => g.userId === userId);
      if (i === -1) db.goals.push(goal); else db.goals[i] = goal;
      write();
    }
  };
}

// ---------------------------------------------------------------------------
// Backend selection
// ---------------------------------------------------------------------------

let backendPromise = null;

async function createBackend() {
  if (injectedRedis) return createRedisBackend(injectedRedis);

  const creds = redisCredentials();
  if (creds) {
    const { Redis } = await import('@upstash/redis');
    return createRedisBackend(new Redis({ url: creds.url, token: creds.token, automaticDeserialization: false }));
  }

  if (process.env.STORAGE_FILE_PATH) {
    return createFileBackend(process.env.STORAGE_FILE_PATH);
  }

  if (isDeployedEnvironment()) {
    throw new Error('Server misconfigured: no database connected. In Vercel, add Upstash Redis from the Storage tab (it sets KV_REST_API_URL and KV_REST_API_TOKEN) and redeploy.');
  }

  return createFileBackend(path.resolve(process.cwd(), '.data', 'penny_db.json'));
}

export function getBackend() {
  if (!backendPromise) {
    backendPromise = createBackend().catch(err => {
      backendPromise = null; // allow a retry once configuration is fixed
      throw err;
    });
  }
  return backendPromise;
}
