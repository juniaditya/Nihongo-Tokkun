import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mapLimit } from '../lib/mapLimit.ts';

describe('mapLimit', () => {
  test('keeps input order and never exceeds the limit', async () => {
    let active = 0;
    let peak = 0;
    const out = await mapLimit([30, 5, 20, 1, 10], 2, async (ms, i) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, ms));
      active -= 1;
      return i * 10;
    });
    assert.deepEqual(out, [0, 10, 20, 30, 40]);
    assert.equal(peak, 2);
  });

  test('empty input and failures', async () => {
    assert.deepEqual(await mapLimit([], 4, async () => 1), []);
    await assert.rejects(mapLimit([1, 2], 2, async (n) => { if (n === 2) throw new Error('boom'); return n; }), /boom/);
  });
});
