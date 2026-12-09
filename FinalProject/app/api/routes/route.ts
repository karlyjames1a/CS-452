import { createClient } from '@supabase/supabase-js';
import { routeMinutes } from '../../../lib/route-times.ts';
export const runtime = 'nodejs';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export async function POST(request: Request) {
  const key = process.env.GOOGLE_ROUTES_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !url || !publicKey) return reply({ error: 'Travel times are not configured. Add the server Routes API key.' }, 503);
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return reply({ error: 'Sign in to calculate travel times.' }, 401);
  try {
    const raw = await request.text();
    if (raw.length > 1000) return reply({ error: 'Invalid route.' }, 400);
    const { tripId, from, to, mode } = JSON.parse(raw);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (![tripId, from, to].every(id => typeof id === 'string' && uuid.test(id)) || from === to || !['WALK', 'DRIVE', 'TRANSIT'].includes(mode)) return reply({ error: 'Invalid route.' }, 400);
    const db = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization }, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) } });
    const user = await db.auth.getUser(authorization.slice(7));
    if (user.error || !user.data.user) return reply({ error: 'Your session expired. Sign in again.' }, 401);
    // RLS checks membership; callers cannot route arbitrary provider IDs.
    const saved = await db.from('google_trip_stops').select('id,place_id').eq('trip_id', tripId).in('id', [from, to]);
    if (saved.error || saved.data?.length !== 2) return reply({ error: 'These stops are no longer accessible. Refresh the trip.' }, 403);
    const claim = await db.rpc('claim_google_route');
    if (claim.error) return reply({ error: 'Apply the Routes usage-limit migration in Supabase first.' }, 503);
    if (claim.data !== true) return reply({ error: 'Travel-time usage limit reached. The 20-minute fallback is still available.' }, 429);
    // One basic request per leg; never retry, optimize, or request traffic features.
    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.duration' },
      body: JSON.stringify({ origin: { placeId: saved.data.find(p => p.id === from)!.place_id }, destination: { placeId: saved.data.find(p => p.id === to)!.place_id }, travelMode: mode, ...(mode === 'DRIVE' ? { routingPreference: 'TRAFFIC_UNAWARE' } : {}) }),
      cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return reply({ error: 'Google could not calculate this route. Check API settings or try another travel mode.' }, 502);
    const body = await response.json();
    const minutes = routeMinutes(body.routes?.[0]?.duration);
    if (minutes === null) return reply({ error: 'No route available for this travel mode. Using the 20-minute fallback.' }, 422);
    return reply({ minutes });
  } catch { return reply({ error: 'Travel times could not load. Using the 20-minute fallback.' }, 502); }
}
