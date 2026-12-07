import { koreanBlogQuery } from './korean-blog-query.ts';

// Only search terms are sent to Google; blog titles and articles are never sent.
export async function translateBlogQuery(query: string, key: string | undefined,
  claim: (characters: number) => Promise<boolean>, fetcher: typeof fetch = fetch) {
  const fallback = () => ({ query: koreanBlogQuery(query), translation: 'dictionary' as const });
  if (!key) return fallback();
  if (!/[\p{L}]/u.test(query.replace(/[\p{Script=Hangul}]/gu, ''))) {
    return { query, translation: 'original' as const };
  }
  try {
    // Reserve before calling the provider. Failed requests still count.
    if (!await claim(Array.from(query).length)) return fallback();
    const response = await fetcher('https://translation.googleapis.com/language/translate/v2', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
      body: JSON.stringify({ q: query, target: 'ko', format: 'text', model: 'nmt' }),
      cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return fallback();
    const body = await response.json();
    const translated = body.data?.translations?.[0]?.translatedText;
    if (typeof translated !== 'string' || !translated.trim() || translated.length > 100) return fallback();
    return { query: translated.trim(), translation: 'google' as const };
  } catch { return fallback(); }
}
