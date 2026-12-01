import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBlogs, plainText } from './blog-search.ts';
import { GET } from '../app/api/blogs/route.ts';

test('blog normalization removes provider markup and rejects unsafe source links', () => {
  const results = normalizeBlogs([
    { title: '<b>Jeonju</b> &amp; food', contents: '<script>text</script> &#x1f338;', url: 'https://example.com/blog', blogname: 'Writer', datetime: '2026-12-01T00:00:00+09:00' },
    { url: 'javascript:alert(1)' }, { url: 'https://user:password@example.com' }, null,
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Jeonju & food');
  assert.equal(results[0].publishedAt, '2026-12-01');
  assert.equal(plainText('&#999999999;'), '');
});

test('blog endpoint validates sessions, enforces quotas, and keeps provider failures private', async () => {
  const originalFetch = globalThis.fetch;
  const names = ['KAKAO_REST_API_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
  const previous = names.map(name => process.env[name]);
  process.env.KAKAO_REST_API_KEY = 'synthetic-secret';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://supabase.test';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'synthetic-publishable';
  let calls = 0;
  let mode = 'success';
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('/auth/v1/user')) return Response.json({ id: 'a0000000-0000-4000-8000-000000000001', aud: 'authenticated' });
    if (url.includes('/rest/v1/rpc/claim_blog_search')) return Response.json(mode !== 'quota');
    assert.ok(url.startsWith('https://dapi.kakao.com/v2/search/blog?'));
    calls++;
    assert.equal(new Headers(init?.headers).get('Authorization'), 'KakaoAK synthetic-secret');
    if (mode === 'failure') return Response.json({ message: 'synthetic-secret details' }, { status: 403 });
    if (mode === 'timeout') throw new DOMException('Timeout', 'TimeoutError');
    return Response.json({ documents: [{ title: '<b>Travel</b>', url: 'https://example.com/post' }], meta: { is_end: false } });
  };
  const request = (q: string, auth = true) => new Request(`http://localhost/api/blogs?${q}`, { headers: auth ? { Authorization: 'Bearer synthetic-token' } : {} });
  try {
    assert.equal((await GET(request('q=a'))).status, 400);
    assert.equal((await GET(request('q=Jeonju&page=99'))).status, 400);
    assert.equal((await GET(request('q=Jeonju', false))).status, 401);
    assert.equal(calls, 0);
    const response = await GET(request('q=Jeonju'));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const body = await response.json();
    assert.equal(body.results[0].title, 'Travel'); assert.equal(body.hasMore, true);
    mode = 'quota';
    assert.equal((await GET(request('q=Jeonju'))).status, 429);
    assert.equal(calls, 1);
    mode = 'failure';
    const failed = await GET(request('q=Jeonju'));
    assert.equal(failed.status, 502); assert.ok(!(await failed.text()).includes('synthetic-secret'));
    mode = 'timeout';
    assert.equal((await GET(request('q=Jeonju'))).status, 502);
  } finally {
    globalThis.fetch = originalFetch;
    names.forEach((name, i) => { if (previous[i] === undefined) delete process.env[name]; else process.env[name] = previous[i]; });
  }
});
