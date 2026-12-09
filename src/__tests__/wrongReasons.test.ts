import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { groupWrongReasons } from '../lib/wrongReasons.ts';

describe('groupWrongReasons', () => {
  test('merges legacy key spellings into one label and recomputes percentages', () => {
    const grouped = groupWrongReasons([
      { reason: 'terkecoh', count: 135 },
      { reason: 'terkecoh_pilihan', count: 73 },
      { reason: 'tidak_mengerti_soal', count: 17 },
      { reason: 'tidak_ngerti', count: 11 },
      { reason: 'custom_reason', count: 4 },
    ]);
    assert.deepEqual(grouped.map((g) => [g.label, g.count]), [
      ['Terkecoh pilihan lain', 208],
      ['Tidak mengerti soal/bacaan', 28],
      ['custom reason', 4],
    ]);
    assert.equal(grouped[0].percentage, 87);
  });
});
