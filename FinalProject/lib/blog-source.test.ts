import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blogSourceUrl } from './blog-source.ts';
test('optional article links preserve paths, queries and fragments', () => {
  assert.equal(blogSourceUrl(' '), null);
  assert.equal(blogSourceUrl(null), null);
  assert.equal(blogSourceUrl(' https://blog.example.com/post?city=mokpo#food '), 'https://blog.example.com/post?city=mokpo#food');
  assert.equal(blogSourceUrl('http://example.com'), 'http://example.com/');
});
test('rejects script URLs, missing hosts, credentials and oversized or whitespace URLs', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,test', '/relative', 'not a URL', 'https://u:p@example.com/', 'https://example.com/a b', 'https://', 'https://example.com/' + 'a'.repeat(2048)]) assert.throws(() => blogSourceUrl(url));
});
