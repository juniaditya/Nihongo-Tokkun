/**
 * App-wide (admin) and per-user settings. Client-safe: no server imports.
 * Stored in Supabase: public.app_settings (single row) and profiles.study_level.
 */
import type { JlptLevel } from './levels';

// Mirrors LEVELS / LEGACY_LEVEL in ./levels. Kept local (type-only import above) so this
// module stays importable by the node:test runner, which does not resolve extensionless
// imports; a unit test asserts both lists stay equal.
export const SETTINGS_LEVELS: readonly JlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];
const LEGACY_LEVEL: JlptLevel = 'N2';

export type StudyCategory = 'kotoba' | 'bunpou' | 'dokkai';
export const STUDY_CATEGORIES: readonly StudyCategory[] = ['kotoba', 'bunpou', 'dokkai'];
export const CATEGORY_LABELS: Record<StudyCategory, string> = { kotoba: 'Kotoba', bunpou: 'Bunpou', dokkai: 'Dokkai' };

export function isStudyCategory(value: unknown): value is StudyCategory {
  return typeof value === 'string' && (STUDY_CATEGORIES as readonly string[]).includes(value);
}

export type AppSettings = {
  /** JLPT level of the exam counted down on the dashboard. */
  examLevel: JlptLevel;
  /** Exam day as YYYY-MM-DD (local calendar date). */
  examDate: string;
  /** Optional free text shown under the countdown, e.g. "JLPT Desember 2026". */
  examLabel: string;
  /** Minimum best score (%) for a section/lesson to count as passed. */
  passThreshold: number;
  /** Categories shown to users. Hidden ones keep all their data. */
  enabledCategories: StudyCategory[];
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  examLevel: LEGACY_LEVEL,
  examDate: '2026-12-06',
  examLabel: '',
  passThreshold: 90,
  enabledCategories: ['kotoba', 'bunpou', 'dokkai'],
};

export const PASS_THRESHOLD_MIN = 50;
export const PASS_THRESHOLD_MAX = 100;
export const EXAM_LABEL_MAX = 80;

export function isJlptLevel(value: unknown): value is JlptLevel {
  return typeof value === 'string' && (SETTINGS_LEVELS as readonly string[]).includes(value);
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Validates an admin form payload. Throws an Indonesian message on bad input. */
export function parseAppSettingsInput(input: Record<string, unknown>): AppSettings {
  const examLevel = String(input.examLevel ?? '');
  if (!isJlptLevel(examLevel)) throw new Error('Level ujian harus salah satu dari N5–N1.');

  const examDate = String(input.examDate ?? '').trim();
  if (!isIsoDate(examDate)) throw new Error('Tanggal ujian tidak valid (format YYYY-MM-DD).');

  const examLabel = String(input.examLabel ?? '').trim();
  if (examLabel.length > EXAM_LABEL_MAX) throw new Error(`Label ujian maksimal ${EXAM_LABEL_MAX} karakter.`);

  const passThreshold = Number(input.passThreshold);
  if (!Number.isInteger(passThreshold) || passThreshold < PASS_THRESHOLD_MIN || passThreshold > PASS_THRESHOLD_MAX) {
    throw new Error(`Nilai lulus harus bilangan bulat ${PASS_THRESHOLD_MIN}–${PASS_THRESHOLD_MAX}.`);
  }

  const rawCategories = Array.isArray(input.enabledCategories) ? input.enabledCategories : DEFAULT_APP_SETTINGS.enabledCategories;
  if (!rawCategories.every(isStudyCategory)) throw new Error('Kategori tidak dikenal.');
  // Canonical order, no duplicates.
  const enabledCategories = STUDY_CATEGORIES.filter((c) => rawCategories.includes(c));
  if (!enabledCategories.length) throw new Error('Minimal satu kategori harus aktif.');

  return { examLevel, examDate, examLabel, passThreshold, enabledCategories };
}

/** Whole days from `today` (local midnight) until the exam date; negative once it has passed. */
export function daysUntilExam(examDate: string, today = new Date()): number {
  const [y, m, d] = examDate.split('-').map(Number);
  const exam = new Date(y, (m || 1) - 1, d || 1);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((exam.getTime() - start.getTime()) / 86400000);
}

/** "6 Desember 2026" */
export function formatExamDate(examDate: string): string {
  const [y, m, d] = examDate.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(y, (m || 1) - 1, d || 1));
}

/**
 * The level a user studies: their saved choice when content exists for it,
 * otherwise the legacy N2 course, otherwise the first level with content.
 */
export function resolveStudyLevel(saved: string | null | undefined, available: readonly string[]): JlptLevel {
  if (isJlptLevel(saved) && available.includes(saved)) return saved;
  if (available.includes(LEGACY_LEVEL)) return LEGACY_LEVEL;
  const first = available.find(isJlptLevel);
  return first ?? LEGACY_LEVEL;
}
