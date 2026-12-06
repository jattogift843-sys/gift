import { verifyToken } from '../utils/token.js';
import { db } from '../db/store.js';
import { unauthorized, forbidden } from '../utils/errors.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7);
  if (req.cookies && req.cookies.token) return req.cookies.token;
  return null;
}

/**
 * Account restrictions.
 *  - frozen:    can sign in and look around (read-only) — every change is refused,
 *               except reading/clearing notifications and writing to support.
 *  - suspended: can sign in, but only to reach the support screen — nothing else.
 */
const FROZEN_WRITE_OK = [/^\/me\/notifications(\/|$)/, /^\/me\/popups\//, /^\/me\/support(\/|$)/];
const SUSPENDED_OK = [
  { method: 'GET', re: /^\/auth\/me$/ },
  { method: 'GET', re: /^\/me\/notifications$/ },
  { method: 'GET', re: /^\/files\/[^/]+$/ },
  { method: '*', re: /^\/me\/support(\/|$)/ },
];

function restrictionFor(user, req) {
  const method = req.method.toUpperCase();
  const path = req.path;
  if (user.status === 'frozen') {
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
    if (FROZEN_WRITE_OK.some((re) => re.test(path))) return null;
    const e = forbidden('Your account is frozen, so this action is not available. You can still view your account — contact support to have it restored.');
    e.code = 'ACCOUNT_FROZEN';
    return e;
  }
  if (user.status === 'suspended') {
    if (SUSPENDED_OK.some((r) => (r.method === '*' || r.method === method) && r.re.test(path))) return null;
    const e = forbidden('Your account is suspended. Please contact support.');
    e.code = 'ACCOUNT_SUSPENDED';
    return e;
  }
  return null;
}

export async function authenticate(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next(unauthorized());
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return next(unauthorized('Session expired, please sign in again'));
  }
  try {
    const user = await db.users.findById(payload.sub);
    if (!user) return next(unauthorized('Account no longer exists'));
    if (user.status === 'pending') return next(forbidden('Your account is awaiting MT5 Smart Market approval.'));
    req.user = user;
    req.tokenIat = payload.iat;
    const blocked = restrictionFor(user, req);
    if (blocked) return next(blocked);
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') return next(forbidden('Admin access required'));
  return next();
}
