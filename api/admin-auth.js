import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'aot_admin';
const SESSION_SECONDS = 30 * 60;

function response(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(payload);
}

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in Vercel.');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

function ipHash(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || 'unknown').split(',').at(-1).trim();
  return createHash('sha256').update(ip).digest('hex');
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

export default async function handler(req, res) {
  if (req.method === 'DELETE') {
    clearCookie(res);
    return res.status(204).end();
  }
  if (req.method !== 'POST') return response(res, 405, { error: 'Method not allowed.' });

  const expectedCode = process.env.ADMIN_PASSKEY;
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;
  if (!expectedCode || !sessionSecret) return response(res, 503, { error: 'Admin access is not configured on the server.' });

  try {
    const supabase = getSupabase();
    const addressHash = ipHash(req);
    const { data: allowed, error: rateError } = await supabase.rpc('consume_admin_login_attempt', { p_ip_hash: addressHash });
    if (rateError) throw rateError;
    if (!allowed) return response(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });

    const providedCode = typeof req.body?.code === 'string' ? req.body.code.slice(0, 80) : '';
    if (!checkCode(providedCode, expectedCode, sessionSecret)) {
      return response(res, 401, { error: 'Incorrect code.' });
    }

    const { error: resetError } = await supabase.rpc('clear_admin_login_attempt', { p_ip_hash: addressHash });
    if (resetError) throw resetError;
    res.setHeader('Set-Cookie', sessionCookie(sessionSecret));
    return response(res, 200, { ok: true, expiresIn: SESSION_SECONDS });
  } catch (error) {
    return response(res, 503, { error: `Admin sign-in unavailable: ${error.message}` });
  }
}
