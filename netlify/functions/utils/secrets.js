import crypto from 'crypto';

/**
 * Central place for server secrets.
 *
 * On a deployed (serverless) environment the secrets MUST be set as environment
 * variables — the app refuses to run without them instead of silently falling
 * back to a value that is published in the source code.
 *
 * For local development only, a random secret is generated per process so the
 * app still starts. Sessions and stored Gmail tokens then reset when the dev
 * server restarts; set the variables in .env to keep them.
 */

export function isDeployedEnvironment() {
  return Boolean(
    process.env.NETLIFY ||
    process.env.VERCEL ||
    process.env.LAMBDA_TASK_ROOT ||
    process.env.AWS_EXECUTION_ENV ||
    process.env.NODE_ENV === 'production'
  );
}

const devFallbacks = {};
let warned = false;

function readSecret(names) {
  for (const name of names) {
    const value = process.env[name];
    if (value && String(value).trim() !== '') return String(value);
  }

  if (isDeployedEnvironment()) {
    throw new Error(`Server misconfigured: set the ${names[0]} environment variable.`);
  }

  const key = names.join('|');
  if (!devFallbacks[key]) {
    devFallbacks[key] = crypto.randomBytes(32).toString('hex');
    if (!warned) {
      console.warn(`[penny] ${names[0]} is not set — using a random development secret. Sessions reset on restart.`);
      warned = true;
    }
  }
  return devFallbacks[key];
}

export function getJwtSecret() {
  return readSecret(['JWT_SECRET']);
}

export function getEncryptionSecret() {
  return readSecret(['ENCRYPTION_KEY', 'JWT_SECRET']);
}
