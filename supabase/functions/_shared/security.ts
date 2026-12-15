import { timingSafeEqual } from 'node:crypto';

export function secretMatches(expected: string | undefined, provided: string | null): boolean {
  if (!expected || !provided) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(expected), b = encoder.encode(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function verifiedUser(req: Request, db: any) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  if (!match) return null;
  const { data, error } = await db.auth.getUser(match[1]);
  return error || !data?.user?.email_confirmed_at ? null : data.user;
}

export async function consumeLimit(db: any, bucket: string, limit: number, seconds: number) {
  const { data, error } = await db.rpc('consume_security_limit', {
    p_bucket: bucket, p_limit: limit, p_seconds: seconds,
  });
  if (error) throw new Error('Request limits are temporarily unavailable.');
  return data === true;
}

export function cronAuthorized(req: Request) {
  return secretMatches(Deno.env.get('CRON_SECRET'), req.headers.get('x-cron-secret')) ||
    secretMatches(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null);
}

export function withOperatorOrigin(handler: (req: Request) => Response | Promise<Response>) {
  return async (req: Request) => {
    const origin = req.headers.get('origin');
    const trusted = new Set(['https://echoocity.com', 'https://www.echoocity.com']);
    if (origin && !trusted.has(origin)) return new Response('Forbidden origin', { status: 403 });
    const response = await handler(req);
    const headers = new Headers(response.headers);
    headers.delete('Access-Control-Allow-Origin');
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
    headers.set('Cache-Control', 'no-store');
    return new Response(response.body, { status: response.status, headers });
  };
}
