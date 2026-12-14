import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { findUserById } from './db.js';
import { getJwtSecret } from './secrets.js';

const SALT_ROUNDS = 10;

export async function hashPassword(plainPassword) {
  return await bcrypt.hash(plainPassword, SALT_ROUNDS);
}

export async function verifyPassword(plainPassword, hash) {
  return await bcrypt.compare(plainPassword, hash);
}

export function generateToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email
    },
    getJwtSecret(),
    { expiresIn: '30d' }
  );
}

export function verifyToken(token) {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    // OAuth state tokens are signed with the same secret; never accept them as a login
    if (decoded && decoded.purpose) return null;
    return decoded;
  } catch (err) {
    if (err.message && err.message.startsWith('Server misconfigured')) throw err;
    return null;
  }
}

/**
 * Signed, short-lived OAuth "state" value that ties a Google consent screen
 * to the Penny user who started it (prevents connecting someone else's Gmail).
 */
export function createOAuthState(userId) {
  return jwt.sign({ purpose: 'gmail_oauth', uid: userId }, getJwtSecret(), { expiresIn: '15m' });
}

export function verifyOAuthState(state, userId) {
  if (!state) return false;
  try {
    const decoded = jwt.verify(state, getJwtSecret());
    return decoded.purpose === 'gmail_oauth' && decoded.uid === userId;
  } catch {
    return false;
  }
}

/**
 * Authenticates request based on Authorization header.
 * Enforces user ownership and validity.
 */
export async function authenticateRequest(headers) {
  const authHeader = headers.authorization || headers.Authorization;
  if (!authHeader) {
    return { user: null, error: 'Missing Authorization header' };
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') {
    return { user: null, error: 'Invalid Authorization format. Expected Bearer <token>' };
  }

  const token = parts[1];
  const decoded = verifyToken(token);
  if (!decoded || !decoded.userId) {
    return { user: null, error: 'Invalid or expired authentication token' };
  }

  const user = await findUserById(decoded.userId);
  if (!user) {
    return { user: null, error: 'User account not found' };
  }

  return { user, error: null };
}
