import { verifyToken } from '../utils/token.js';
import { db } from '../db/store.js';
import { unauthorized, forbidden } from '../utils/errors.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7);
  if (req.cookies && req.cookies.token) return req.cookies.token;
  return null;
}

export function authenticate(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next(unauthorized());
  try {
    const payload = verifyToken(token);
    const user = db.users.findById(payload.sub);
    if (!user) return next(unauthorized('Account no longer exists'));
    if (user.status === 'suspended') return next(forbidden('Account suspended'));
    req.user = user;
    return next();
  } catch {
    return next(unauthorized('Session expired, please sign in again'));
  }
}

export function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') return next(forbidden('Admin access required'));
  return next();
}
