/**
 * Where db.js keeps its data.
 *
 * On the server this is storage.js (Upstash Redis, or a JSON file in dev).
 * The phone-only Android app sets its own backend (IndexedDB on the phone)
 * with setBackendOverride(), so storage.js and its Node-only code never load.
 */
let override = null;
let storageModule = null;

export function setBackendOverride(backend) {
  override = backend;
}

export async function getBackend() {
  if (override) return override;
  // Kept out of the app bundle: storage.js needs Node (fs, Redis) and only runs on the server
  const storagePath = './storage.js';
  if (!storageModule) storageModule = await import(/* @vite-ignore */ storagePath);
  return storageModule.getBackend();
}
