import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APP_SETTINGS,
  SETTINGS_LEVELS,
  daysUntilExam,
  isJlptLevel,
  parseAppSettingsInput,
  resolveStudyLevel,
} from '../lib/settings.ts';
import { LEVELS, LEGACY_LEVEL } from '../lib/levels.ts';

describe('settings', () => {
  test('level list mirrors lib/levels', () => {
    assert.deepEqual([...SETTINGS_LEVELS], [...LEVELS]);
    assert.equal(DEFAULT_APP_SETTINGS.examLevel, LEGACY_LEVEL);
    assert.equal(DEFAULT_APP_SETTINGS.passThreshold, 90);
  });

  test('isJlptLevel', () => {
    assert.ok(isJlptLevel('N3'));
    assert.ok(!isJlptLevel('N6'));
    assert.ok(!isJlptLevel(null));
  });

  test('parseAppSettingsInput accepts valid input and trims the label', () => {
    assert.deepEqual(
      parseAppSettingsInput({ examLevel: 'N1', examDate: '2027-07-04', examLabel: '  Juli  ', passThreshold: '85' }),
      { examLevel: 'N1', examDate: '2027-07-04', examLabel: 'Juli', passThreshold: 85 },
    );
  });

  test('parseAppSettingsInput rejects bad values', () => {
    assert.throws(() => parseAppSettingsInput({ ...DEFAULT_APP_SETTINGS, examLevel: 'N6' }), /Level/);
    assert.throws(() => parseAppSettingsInput({ ...DEFAULT_APP_SETTINGS, examDate: '2026-02-30' }), /Tanggal/);
    assert.throws(() => parseAppSettingsInput({ ...DEFAULT_APP_SETTINGS, examLabel: 'x'.repeat(81) }), /Label/);
    for (const passThreshold of [49, 101, 90.5, '']) {
      assert.throws(() => parseAppSettingsInput({ ...DEFAULT_APP_SETTINGS, passThreshold }), /Nilai lulus/);
    }
  });

  test('daysUntilExam counts local calendar days', () => {
    const today = new Date(2026, 11, 1, 23, 30);
    assert.equal(daysUntilExam('2026-12-06', today), 5);
    assert.equal(daysUntilExam('2026-12-01', today), 0);
    assert.equal(daysUntilExam('2026-11-30', today), -1);
  });

  test('resolveStudyLevel prefers a saved level that has content', () => {
    assert.equal(resolveStudyLevel('N3', ['N2', 'N3']), 'N3');
    assert.equal(resolveStudyLevel('N3', ['N2']), 'N2');
    assert.equal(resolveStudyLevel(null, ['N4', 'N1']), 'N4');
    assert.equal(resolveStudyLevel(undefined, []), 'N2');
  });
});
