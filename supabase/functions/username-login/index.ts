import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS_HEADERS, getSupabaseAdmin, jsonResponse, sha256Hex } from '../_shared/location.ts';
import { consumeLimit } from '../_shared/security.ts';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
  try {
    const { username, password } = await req.json();
    if (typeof username !== 'string' || !/^[a-z0-9_]{3,24}$/i.test(username) ||
        typeof password !== 'string' || !password || password.length > 1024)
      return jsonResponse({ error: 'Invalid username or password.' }, 401);
    const db = getSupabaseAdmin();
    // Global budget bounds anonymous identities; per-username budget also limits guessing.
    if (!await consumeLimit(db, 'username-login:global', 100, 60) ||
        !await consumeLimit(db, `username-login:${await sha256Hex(username.toLowerCase())}`, 5, 300))
      return jsonResponse({ error: 'Too many sign-in attempts. Please try again later.' }, 429);
    const { data: email, error } = await db.rpc('lookup_email_by_username_secure', { p_username: username });
    if (error) throw error;
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Run the password check even for an unknown username; never return a lookup result.
    const result = await client.auth.signInWithPassword({ email: email || 'unknown-user@invalid.invalid', password });
    if (!email || result.error || !result.data.session)
      return jsonResponse({ error: 'Invalid username or password.' }, 401);
    return jsonResponse({ session: result.data.session });
  } catch {
    return jsonResponse({ error: 'Sign-in is temporarily unavailable.' }, 503);
  }
});
