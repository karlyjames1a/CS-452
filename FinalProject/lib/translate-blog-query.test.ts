import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateBlogQuery } from './translate-blog-query.ts';

test('translation sends only query text as NMT and reserves usage first', async () => {
  let reserved = 0;
  const result = await translateBlogQuery('Mokpo vegan cafes', 'test-key', async n => { reserved = n; return true; }, async (_url, init) => {
    assert.equal(reserved, 17);
    assert.deepEqual(JSON.parse(String(init?.body)), { q: 'Mokpo vegan cafes', target: 'ko', format: 'text', model: 'nmt' });
    return Response.json({ data: { translations: [{ translatedText: '목포 비건 카페' }] } });
  });
  assert.deepEqual(result, { query: '목포 비건 카페', translation: 'google' });
});

test('missing key, exhausted quota and provider errors use dictionary fallback', async () => {
  const neverFetch: typeof fetch = async () => { throw new Error('Must not fetch'); };
  const expected = { query: '목포 여행', translation: 'dictionary' };
  assert.deepEqual(await translateBlogQuery('Mokpo trip', undefined, async () => { throw new Error(); }, neverFetch), expected);
  assert.deepEqual(await translateBlogQuery('Mokpo trip', 'key', async () => false, neverFetch), expected);
  assert.deepEqual(await translateBlogQuery('Mokpo trip', 'key', async () => true, async () => new Response('', { status: 403 })), expected);
  assert.deepEqual(await translateBlogQuery('Mokpo trip', 'key', async () => true, async () => Response.json({ data: {} })), expected);
});

test('Korean queries skip translation and usage reservation', async () => {
  assert.deepEqual(await translateBlogQuery('목포 여행', 'key', async () => { throw new Error('Must not reserve'); }), { query: '목포 여행', translation: 'original' });
});
