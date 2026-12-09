import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { fetchAllPages } from '../lib/fetchAllPages.ts';

/** Simulates PostgREST: returns rows[from..to] but never more than `maxRows`. */
function fakeTable(total: number, maxRows = 1000) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: Array<[number, number]> = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    return { data: rows.slice(from, Math.min(to + 1, from + maxRows)), error: null };
  };
  return { rows, calls, page };
}

describe('fetchAllPages', () => {
  test('reads past the 1000-row cap', async () => {
    const t = fakeTable(2511);
    const result = await fetchAllPages(t.page);
    assert.equal(result.error, null);
    assert.deepEqual(result.data, t.rows);
    assert.deepEqual(t.calls, [[0, 999], [1000, 1999], [2000, 2999]]);
  });

  test('stops after one request when the first page is short', async () => {
    const t = fakeTable(335);
    const result = await fetchAllPages(t.page);
    assert.equal(result.data?.length, 335);
    assert.equal(t.calls.length, 1);
  });

  test('an exact multiple of the page size ends with one empty page', async () => {
    const t = fakeTable(2000);
    const result = await fetchAllPages(t.page);
    assert.equal(result.data?.length, 2000);
    assert.equal(t.calls.length, 3);
  });

  test('returns the error from any page', async () => {
    let n = 0;
    const result = await fetchAllPages(async () => (n++ === 0
      ? { data: Array.from({ length: 1000 }, () => ({})), error: null }
      : { data: null, error: { message: 'boom' } }));
    assert.equal(result.data, null);
    assert.equal(result.error?.message, 'boom');
  });
});
