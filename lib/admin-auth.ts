import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

export const ADMIN_SESSION_SECONDS = 8 * 60 * 60;
export const adminCookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const, path: '/', maxAge: ADMIN_SESSION_SECONDS,
};

function signingKey() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('Admin authentication is not configured');
  return createHash('sha256').update(JSON.stringify(['interactjob-admin-v1', process.env.ADMIN_SECRET || '', password])).digest();
}

export function validAdminPassword(value: unknown): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof value !== 'string') return false;
  return timingSafeEqual(createHash('sha256').update(value).digest(), createHash('sha256').update(expected).digest());
}

export function createAdminSession(now = Date.now()): string {
  const issued = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({ v: 1, role: 'admin', iat: issued, exp: issued + ADMIN_SESSION_SECONDS, nonce: randomBytes(24).toString('base64url') })).toString('base64url');
  return `${payload}.${createHmac('sha256', signingKey()).update(payload).digest('base64url')}`;
}

export function verifyAdminSession(token: string | undefined, now = Date.now()): boolean {
  try {
    if (!token || token.length > 1024) return false;
    const parts = token.split('.');
    if (parts.length !== 2 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return false;
    const signature = createHmac('sha256', signingKey()).update(parts[0]).digest();
    const actual = Buffer.from(parts[1], 'base64url');
    if (actual.length !== signature.length || !timingSafeEqual(actual, signature)) return false;
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    const seconds = Math.floor(now / 1000);
    return payload.v === 1 && payload.role === 'admin' && Number.isInteger(payload.iat) && Number.isInteger(payload.exp)
      && payload.iat <= seconds && payload.exp > seconds && payload.exp - payload.iat === ADMIN_SESSION_SECONDS;
  } catch { return false; }
}

export function sameOriginAdminRequest(req: NextRequest): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if (req.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = req.headers.get('origin');
  return !origin || origin === new URL(req.url).origin;
}

export function isAdminRequest(req: NextRequest): boolean {
  return verifyAdminSession(req.cookies.get('admin_session')?.value) && sameOriginAdminRequest(req);
}
