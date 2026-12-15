/**
 * Where db.js keeps its data.
 *
 * - Server: api.js registers storage.js (Upstash Redis, or a JSON file in dev)
 *   with setBackendProvider(). Importing it statically there means every
 *   bundler (Vercel, the Vite dev API) includes it.
 * - Phone-only Android app: localApi sets its own backend (IndexedDB on the
 *   phone) with setBackendOverride(), so storage.js never loads in the app.
 * - Scripts and tests that use db.js on its own fall back to loading
 *   storage.js directly (plain Node, not bundled).
 */
let override = null;
let provider = null;
let storageModule = null;

export function setBackendOverride(backend) {
  override = backend;
}

export function setBackendProvider(getBackendFn) {
  provider = getBackendFn;
}

export async function getBackend() {
  if (override) return override;
  if (provider) return provider();
  const storagePath = './storage.js'; // a variable keeps it out of the app bundle
  if (!storageModule) storageModule = await import(/* @vite-ignore */ storagePath);
  return storageModule.getBackend();
}
