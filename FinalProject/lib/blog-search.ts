export type BlogResult = { title: string; snippet: string; url: string; blogName: string; publishedAt: string };
export function plainText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    if (entity[0] !== '#') return named[entity.toLowerCase()] ?? match;
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  }).slice(0, 2000);
}
export function normalizeBlogs(documents: unknown): BlogResult[] {
  if (!Array.isArray(documents)) throw new Error('Invalid search response');
  return documents.flatMap(doc => {
    if (!doc || typeof doc !== 'object' || typeof doc.url !== 'string') return [];
    try {
      const url = new URL(doc.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return [];
      return [{ title: plainText(doc.title), snippet: plainText(doc.contents), url: url.href, blogName: plainText(doc.blogname), publishedAt: typeof doc.datetime === 'string' ? doc.datetime.slice(0, 10) : '' }];
    } catch { return []; }
  });
}
