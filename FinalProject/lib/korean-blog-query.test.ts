import { test } from 'node:test';
import assert from 'node:assert/strict';
import { koreanBlogQuery } from './korean-blog-query.ts';

test('Korean blog helper handles city names and longer travel phrases', () => {
  assert.equal(koreanBlogQuery('Mokpo trip'), '목포 여행');
  assert.equal(koreanBlogQuery('BUSAN things to do'), '부산 가볼만한 곳');
  assert.equal(koreanBlogQuery('Jeju Island day trip'), '제주도 당일치기');
  assert.equal(koreanBlogQuery('Seoul street food'), '서울 길거리 음식');
  assert.equal(koreanBlogQuery('  Yeosu   cafes  '), '여수 카페');
});
test('Korean blog helper preserves Korean, unknown words, and partial word matches', () => {
  assert.equal(koreanBlogQuery('목포 여행'), '목포 여행');
  assert.equal(koreanBlogQuery('목포 cafes'), '목포 카페');
  assert.equal(koreanBlogQuery('Mokpo vegan restaurants'), '목포 vegan 맛집');
  assert.equal(koreanBlogQuery('New York trip'), 'New York 여행');
  assert.equal(koreanBlogQuery('Parkinson tripadvisor'), 'Parkinson tripadvisor');
});
