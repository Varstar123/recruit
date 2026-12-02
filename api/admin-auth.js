import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'aot_admin';
const SESSION_SECONDS = 30 * 60;

function response(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(payload);
}

function clearCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0`);
}

function sessionCookie(secret) {
  const payload = `${Date.now() + SESSION_SECONDS * 1000}.${randomBytes(24).toString('base64url')}`;
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  const token = `${payload}.${signature}`;
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${SESSION_SECONDS}`;
}

function checkCode(provided, expected, sessionSecret) {
  const suppliedMac = createHmac('sha256', sessionSecret).update(String(provided || '')).digest();
  const expectedMac = createHmac('sha256', sessionSecret).update(expected).digest();
  return timingSafeEqual(suppliedMac, expectedMac);
}

// Best-effort per-instance throttling keeps sign-in independent of an optional
// Supabase RPC/schema-cache update. Vercel instances can be ephemeral, so the
// code remains a server secret and the signed session still expires quickly.
const attemptsByAddress = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function addressKey(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || 'unknown').split(',')[0].trim();
  return createHmac('sha256', process.env.ADMIN_SESSION_SECRET).update(ip).digest('hex');
}

function mayAttempt(req) {
  const now = Date.now();
  for (const [key, record] of attemptsByAddress) {
    if (now - record.startedAt > WINDOW_MS) attemptsByAddress.delete(key);
  }
  const key = addressKey(req);
  const record = attemptsByAddress.get(key);
  if (!record || now - record.startedAt > WINDOW_MS) {
    attemptsByAddress.set(key, { startedAt: now, count: 1 });
    return true;
  }
  if (record.count >= MAX_ATTEMPTS) return false;
  record.count += 1;
  return true;
}

export default async function handler(req, res) {
  if (req.method === 'DELETE') {
    clearCookie(res);
    return res.status(204).end();
  }
  if (req.method !== 'POST') return response(res, 405, { error: 'Method not allowed.' });

  const expectedCode = process.env.ADMIN_PASSKEY;
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;
  if (!expectedCode || !sessionSecret) return response(res, 503, { error: 'Admin access is not configured on the server.' });

  if (!mayAttempt(req)) return response(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });

  const providedCode = typeof req.body?.code === 'string' ? req.body.code.slice(0, 80) : '';
  if (!checkCode(providedCode, expectedCode, sessionSecret)) {
    return response(res, 401, { error: 'Incorrect code.' });
  }

  res.setHeader('Set-Cookie', sessionCookie(sessionSecret));
  return response(res, 200, { ok: true, expiresIn: SESSION_SECONDS });
}
