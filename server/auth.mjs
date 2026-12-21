import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { config } from './config.mjs';
import { db } from './db.mjs';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [algorithm, salt, expected] = String(stored).split(':');
  if (algorithm !== 'scrypt' || !salt || !expected) return false;
  const actual = scryptSync(String(password), salt, 64);
  const expectedBuffer = Buffer.from(expected, 'hex');
  return expectedBuffer.length === actual.length && timingSafeEqual(actual, expectedBuffer);
}

export function ensureSuperadmin() {
  const existing = db.prepare("SELECT id FROM users WHERE role = 'superadmin' LIMIT 1").get();
  if (existing) return;
  db.prepare(`
    INSERT INTO users (company_id, email, name, password_hash, role, active)
    VALUES (NULL, ?, 'Superadmin Verlys', ?, 'superadmin', 1)
  `).run(config.superadminEmail.toLowerCase(), hashPassword(config.superadminPassword));
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function parseCookies(req) {
  const cookies = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return cookies;
}

export function createSession(userId, companyId = null) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = Date.now() + config.sessionDays * 24 * 60 * 60 * 1000;
  db.prepare('INSERT INTO sessions (token_hash, user_id, company_id, expires_at) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, companyId, expiresAt);
  return token;
}

export function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `verlys_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${config.sessionDays * 24 * 60 * 60}`);
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'verlys_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

export function getSession(req) {
  const token = parseCookies(req).verlys_session;
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash);
  if (!session) return null;
  if (session.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(session.user_id);
  if (!user) return null;
  const company = session.company_id
    ? db.prepare('SELECT * FROM companies WHERE id = ? AND active = 1').get(session.company_id)
    : null;
  const impersonator = session.impersonator_id
    ? db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(session.impersonator_id)
    : null;
  return { token, tokenHash, ...session, user, company, impersonator };
}

export function destroySession(session) {
  if (session?.tokenHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
}
