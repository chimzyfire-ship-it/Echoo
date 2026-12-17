import { CORS_HEADERS, getSupabaseAdmin, jsonResponse } from '../_shared/location.ts';
import {
  INTRODUCTIONS_PAUSED,
  LINKUP_ENABLED,
  bearerToken,
  isUuid,
  checkRateLimit,
  recordAction,
  disabledResponse,
} from '../_shared/linkup.ts';

interface MatchPayload {
  action?: unknown;
  matchId?: unknown;
  response?: unknown;
}

Deno.serve(async (req) => {
  const { requireMobileAccess } = await import('../_shared/mobile-access.ts');
  const blocked = await requireMobileAccess(req);
  if (blocked) return blocked;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
  if (!LINKUP_ENABLED) return disabledResponse();

  try {
    const body = (await req.json().catch(() => ({}))) as MatchPayload;
    const action = String(body.action || '').trim();
    const matchId = String(body.matchId || '').trim();

    if (!['respond', 'end'].includes(action)) return jsonResponse({ error: 'Invalid action' }, 422);
    if (!isUuid(matchId)) return jsonResponse({ error: 'Invalid matchId' }, 422);

    const supabase = getSupabaseAdmin();
    const { data: auth, error: authError } = await supabase.auth.getUser(bearerToken(req));
    if (authError || !auth.user) return jsonResponse({ error: 'Sign in to use Link Up' }, 401);
    const userId = auth.user.id;

    const choice = action === 'end' ? 'end' : String(body.response || '');
    if (!['end', 'accepted', 'declined'].includes(choice)) return jsonResponse({ error: 'Invalid response' }, 422);
    if (INTRODUCTIONS_PAUSED && choice === 'accepted') {
      return jsonResponse({ error: 'New introductions are paused until identity verification is available.' }, 403);
    }
    const event = choice === 'end' ? 'end' : choice === 'accepted' ? 'match_accept' : 'match_decline';
    if (!(await checkRateLimit(supabase, userId, event)))
      return jsonResponse({ error: 'Please try again later.' }, 429);
    const { data: status, error } = await supabase.rpc('linkup_decide', {
      p_user: userId,
      p_match: matchId,
      p_choice: choice,
    });
    if (error) return jsonResponse({ error: 'Could not confirm this introduction. Refresh and try again.' }, 409);
    await recordAction(supabase, userId, event, matchId);
    return jsonResponse({ ok: true, status });
  } catch (error) {
    console.error('linkup-match failed', error);
    return jsonResponse({ error: 'Could not update match' }, 500);
  }
});
