import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

let ephemeralSecretWarned = false;
const SESSION_SECRET = (() => {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.NODE_ENV === 'production' && !ephemeralSecretWarned) {
    ephemeralSecretWarned = true;
    console.warn(
      '[SECURITY] SESSION_SECRET env var is missing or shorter than 16 chars; using ephemeral per-process secret.'
    );
  }
  return crypto.randomBytes(32).toString('hex');
})();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface SessionPayload {
  uid: string;
  userId: number;
  email: string;
  role: string;
  exp: number;
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  rememberMe = false
): string {
  const ttlMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('base64url');
  return `ksai.${data}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('ksai.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, data, sig] = parts;
  if (!data || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeText(input: unknown, maxLen = 255): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

export function parsePositiveNumber(input: unknown, allowZero = false): number | null {
  const num = typeof input === 'number' ? input : Number(input);
  if (!Number.isFinite(num)) return null;
  if (allowZero ? num < 0 : num <= 0) return null;
  return Math.round(num * 100) / 100;
}

// Bounded sliding-window in-memory rate limiter
const rateBuckets = new Map<string, { timestamps: number[]; windowMs: number }>();
let limiterTick = 0;

function pruneRateBuckets(now: number) {
  for (const [k, entry] of rateBuckets.entries()) {
    const fresh = entry.timestamps.filter((ts) => now - ts < entry.windowMs);
    if (fresh.length === 0) {
      rateBuckets.delete(k);
    } else {
      entry.timestamps = fresh;
    }
  }
}

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    limiterTick = (limiterTick + 1) % 200;
    if (limiterTick === 0 || rateBuckets.size > 5000) {
      pruneRateBuckets(now);
    }
    const existing = rateBuckets.get(key);
    const history = (existing ? existing.timestamps : []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }
    history.push(now);
    if (rateBuckets.size >= 10000 && !rateBuckets.has(key)) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey !== undefined) rateBuckets.delete(oldestKey);
    }
    rateBuckets.set(key, { timestamps: history, windowMs });
    next();
  };
}
