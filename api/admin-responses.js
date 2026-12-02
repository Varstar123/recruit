import { createClient } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'aot_admin';

function respond(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store, private');
  return res.status(status).json(payload);
}

function authorized(req) {
  const token = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!token || !secret) return false;
  const pieces = token.split('.');
  if (pieces.length !== 3) return false;
  const payload = `${pieces[0]}.${pieces[1]}`;
  const expected = createHmac('sha256', secret).update(payload).digest();
  let provided;
  try { provided = Buffer.from(pieces[2], 'base64url'); } catch { return false; }
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return false;
  const expiry = Number(pieces[0]);
  return Number.isFinite(expiry) && expiry > Date.now();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return respond(res, 405, { error: 'Method not allowed.' });
  if (!authorized(req)) return respond(res, 401, { error: 'Enter the access code to continue.' });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return respond(res, 503, { error: 'Response access is not configured on the server.' });

  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await supabase.from('responses')
    .select('id,username,question,typed_text,final_answer,status,updated_at,submitted_at')
    .order('updated_at', { ascending: false }).limit(500);
  if (error) return respond(res, 503, { error: 'Could not load responses from Supabase.' });
  return respond(res, 200, { responses: data || [] });
}
