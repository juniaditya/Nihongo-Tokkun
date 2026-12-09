import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { inFilterChunks, IN_FILTER_MAX_ENCODED_CHARS, IN_FILTER_MAX_ITEMS } from '../lib/inFilterChunks.ts';

const encodedCost = (value: string) => encodeURIComponent(`"${value}",`).length;

describe('inFilterChunks', () => {
  test('returns no groups for an empty list', () => {
    assert.deepEqual(inFilterChunks([]), []);
  });

  test('caps ASCII ids (uuids) by item count', () => {
    const ids = Array.from({ length: 250 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const groups = inFilterChunks(ids);
    assert.ok(groups.every((g) => g.length <= IN_FILTER_MAX_ITEMS));
    assert.deepEqual(groups.flat(), ids);
  });

  test('caps Japanese source ids by encoded length so headers cannot overflow', () => {
    const ids = Array.from({ length: 300 }, (_, i) => `Kotoba_独特な_どくとくな:arti:${i}`);
    const groups = inFilterChunks(ids);
    assert.ok(groups.length > 3, 'Japanese ids must be split into more groups than the item cap alone');
    for (const group of groups) {
      const chars = group.reduce((sum, id) => sum + encodedCost(id), 0);
      assert.ok(chars <= IN_FILTER_MAX_ENCODED_CHARS, `group too long: ${chars}`);
    }
    assert.deepEqual(groups.flat(), ids, 'order and membership are preserved');
  });

  test('never drops a single value longer than the budget', () => {
    const huge = 'あ'.repeat(2000);
    assert.deepEqual(inFilterChunks(['a', huge, 'b']), [['a'], [huge], ['b']]);
  });
});
