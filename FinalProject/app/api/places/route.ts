import { createClient } from '@supabase/supabase-js';
import { normalizeGooglePlace } from '../../../lib/google-places.ts';
export const runtime = 'nodejs';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const hoursOnly = !!id && url.searchParams.get('hoursOnly') === '1';
  const titleOnly = !!id && url.searchParams.get('titleOnly') === '1';
  const q = url.searchParams.get('q')?.trim() ?? '';
  if (id ? !/^[A-Za-z0-9_-]{1,255}$/.test(id) : q.length < 2 || q.length > 160) return reply({ error: 'Enter a place name and city (2–160 characters).' }, 400);
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL, dbKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !dbUrl || !dbKey) return reply({ error: 'Google place search is not configured yet.' }, 503);
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return reply({ error: 'Connect your private session before searching.' }, 401);
  try {
    const db = createClient(dbUrl, dbKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization }, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) } });
    const { data: user, error } = await db.auth.getUser(authorization.slice(7));
    if (error || !user.user) return reply({ error: 'Your session expired. Reload and try again.' }, 401);
    if (hoursOnly) {
      const saved = await db.from('google_trip_stops').select('id').eq('place_id', id!).limit(1);
      if (saved.error) return reply({ error: 'Saved places could not be checked.' }, 503);
      if (!saved.data?.length) return reply({ error: 'Add this place to an accessible trip before checking hours.' }, 403);
    }
    const limit = await db.rpc('claim_google_search');
    if (limit.error) return reply({ error: 'Apply the Google places migration in Supabase to enable search.' }, 503);
    if (!limit.data) return reply({ error: 'Google search limit reached. Try again later.' }, 429);
    // editorialSummary upgrades these requests to Enterprise + Atmosphere billing.
    const fields = hoursOnly ? 'id,businessStatus,regularOpeningHours,currentOpeningHours,timeZone,attributions' : titleOnly ? 'id,displayName' : 'id,displayName,formattedAddress,addressComponents,location,editorialSummary';
    const response = await fetch(id ? `https://places.googleapis.com/v1/places/${encodeURIComponent(id)}?languageCode=en` : 'https://places.googleapis.com/v1/places:searchText', {
      method: id ? 'GET' : 'POST',
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': id ? fields : fields.split(',').map(f => `places.${f}`).join(','), 'Content-Type': 'application/json' },
      ...(id ? {} : { body: JSON.stringify({ textQuery: q, pageSize: 5, languageCode: 'en' }) }),
      cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return reply({ error: response.status === 429 ? 'Google quota reached. Try again tomorrow.' : 'Google could not load these places. Check the key and API settings if this continues.' }, response.status === 429 ? 429 : 502);
    const body = await response.json();
    if (hoursOnly) return reply({ hours: { ...body, checkedDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) } });
    if (titleOnly) return reply({ results: typeof body.displayName?.text === 'string' ? [{ id: body.id, name: body.displayName.text }] : [] });
    return reply({ results: (id ? [body] : body.places ?? []).map(normalizeGooglePlace).filter(Boolean) });
  } catch { return reply({ error: 'Place search could not finish. Please retry.' }, 502); }
}
