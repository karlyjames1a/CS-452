// Only user-selected article URLs are saved, never article text or snippets.
export function blogSourceUrl(value: unknown): string | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (text.length > 2048 || /\s/.test(text) || !['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.href.length > 2048) throw new Error();
    return url.href;
  } catch { throw new Error('Enter a valid http:// or https:// blog link, or leave it blank.'); }
}
