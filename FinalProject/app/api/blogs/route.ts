import { createClient } from '@supabase/supabase-js';
import { normalizeBlogs } from '../../../lib/blog-search.ts';
import { translateBlogQuery } from '../../../lib/translate-blog-query.ts';
export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() ?? '';
  const page = Number(url.searchParams.get('page') ?? 1);
  if (query.length < 2 || query.length > 100 || !Number.isInteger(page) || page < 1 || page > 5) return reply({ error: 'Enter 2–100 characters and choose a page from 1–5.' }, 400);
  const key = process.env.KAKAO_REST_API_KEY;
  const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const dbKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !dbUrl || !dbKey) return reply({ error: 'Live search is not configured yet.' }, 503);
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer \S+$/.test(authorization)) return reply({ error: 'Start a private session before searching.' }, 401);
  try {
    const db = createClient(dbUrl, dbKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization }, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) } });
    const { data: user, error: userError } = await db.auth.getUser(authorization.slice(7));
    if (userError || !user.user) return reply({ error: 'Your session expired. Reload and try again.' }, 401);
    const { data: allowed, error: limitError } = await db.rpc('claim_blog_search');
    if (limitError) return reply({ error: 'Search setup is incomplete. Apply the connected planner migration.' }, 503);
    if (!allowed) return reply({ error: 'Search limit reached. Please try again later.' }, 429);
    const translated = url.searchParams.get('translate') === '1'
      ? await translateBlogQuery(query, process.env.GOOGLE_TRANSLATION_API_KEY, async characters => {
        const { data, error } = await db.rpc('claim_blog_translation', { character_count: characters });
        return !error && data === true;
      })
      : { query, translation: 'original' };
    const upstream = new URL('https://dapi.kakao.com/v2/search/blog');
    upstream.search = new URLSearchParams({ query: translated.query, page: String(page), size: '10', sort: 'accuracy' }).toString();
    const result = await fetch(upstream, { headers: { Authorization: `KakaoAK ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!result.ok) return reply({ error: result.status === 429 ? 'Kakao search quota reached. Try again later.' : 'Blog search is temporarily unavailable. Check the Kakao key if this continues.' }, result.status === 429 ? 429 : 502);
    const body = await result.json();
    if (typeof body.meta?.is_end !== 'boolean') throw new Error('Invalid response');
    return reply({ results: normalizeBlogs(body.documents), hasMore: !body.meta.is_end && page < 5, page, ...translated });
  } catch {
    return reply({ error: 'Blog search could not finish. Please try again.' }, 502);
  }
}
