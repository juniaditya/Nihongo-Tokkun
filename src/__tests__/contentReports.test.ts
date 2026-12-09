import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isReportReason, kotobaIdFromSource, reportReasonLabel } from '../lib/contentReports.ts';

describe('content reports', () => {
  test('kotobaIdFromSource maps Kotoba Master question/card ids only', () => {
    assert.equal(kotobaIdFromSource('Kotoba_晴れる_はれる:arti'), 'Kotoba_晴れる_はれる');
    assert.equal(kotobaIdFromSource('Kotoba_晴れる_はれる:cara_baca'), 'Kotoba_晴れる_はれる');
    assert.equal(kotobaIdFromSource('Kotoba_晴れる_はれる:card'), 'Kotoba_晴れる_はれる');
    assert.equal(kotobaIdFromSource('arti-6b7d1054'), null);
    assert.equal(kotobaIdFromSource('uk-123'), null);
    assert.equal(kotobaIdFromSource(''), null);
  });

  test('reasons', () => {
    assert.ok(isReportReason('typo'));
    assert.ok(!isReportReason('spam'));
    assert.equal(reportReasonLabel('arti'), 'Arti salah');
  });
});
