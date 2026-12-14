/**
 * Minimal in-memory stand-in for the @upstash/redis client (string values,
 * automaticDeserialization: false). Lets the test suite exercise the Redis
 * storage backend without a network connection.
 */
export function createFakeRedis() {
  const strings = new Map();
  const hashes = new Map();
  return {
    async get(key) { return strings.has(key) ? strings.get(key) : null; },
    async set(key, value, opts = {}) {
      if (opts.nx && strings.has(key)) return null;
      strings.set(key, String(value));
      return 'OK';
    },
    async del(...keys) {
      let n = 0;
      for (const k of keys) { if (strings.delete(k)) n++; if (hashes.delete(k)) n++; }
      return n;
    },
    async hset(key, fields) {
      const h = hashes.get(key) || new Map();
      let added = 0;
      for (const [f, v] of Object.entries(fields)) { if (!h.has(f)) added++; h.set(f, String(v)); }
      hashes.set(key, h);
      return added;
    },
    async hgetall(key) {
      // Same shape as the real Upstash client with automaticDeserialization: false:
      // a flat [field, value, field, value, …] array ([] when the hash is empty)
      const h = hashes.get(key);
      if (!h) return [];
      return [...h.entries()].flat();
    },
    async hdel(key, ...fields) {
      const h = hashes.get(key);
      if (!h) return 0;
      let n = 0;
      for (const f of fields) if (h.delete(f)) n++;
      return n;
    }
  };
}
