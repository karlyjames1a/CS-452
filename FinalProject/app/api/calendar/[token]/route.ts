import { createClient } from '@supabase/supabase-js';
import { exportTripCalendar } from '../../../../lib/calendar-export';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[0-9a-f]{64}\.ics$/.test(token)) return new Response('Calendar unavailable', { status: 404, headers });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return new Response('Calendar temporarily unavailable', { status: 503, headers });
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store', signal: AbortSignal.timeout(8000) }) } });
    const { data, error } = await db.rpc('read_trip_calendar', { secret: token.slice(0, -4) });
    if (error) return new Response('Calendar temporarily unavailable', { status: 503, headers });
    if (!data) return new Response('Calendar unavailable', { status: 404, headers });
    // Use saved labels only. Calendar refreshes never call a paid Google API.
    const { content } = exportTripCalendar(data.trip, data.places, new Date(), true);
    return new Response(content, { headers: { ...headers, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="trip-itinerary.ics"' } });
  } catch { return new Response('Calendar temporarily unavailable', { status: 503, headers }); }
}
