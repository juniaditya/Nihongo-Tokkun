/**
 * JLPT level helpers. Client-safe (no server imports).
 *
 * Lessons are identified by lessons.id (UUID). Category + lesson number alone
 * is NOT unique once more than one level exists (N1 Lesson 1 vs N2 Lesson 1).
 */
export const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'] as const;
export type JlptLevel = (typeof LEVELS)[number];

/** Level used for legacy rows that predate multi-level support. */
export const LEGACY_LEVEL: JlptLevel = 'N2';

export function levelRank(level: string | null | undefined): number {
  const i = LEVELS.indexOf(String(level ?? '') as JlptLevel);
  return i === -1 ? LEVELS.length : i;
}

/** Progress map key for one quiz section of one lesson. */
export function sectionProgressKey(lessonId: string, bagian: string): string {
  return `${lessonId}|${bagian}`;
}

/** Progress map key for the flashcard unit of one lesson. */
export function flashcardUnitKey(lessonId: string): string {
  return lessonId;
}

/** "N2 · Kotoba 3" style location label; level omitted when unknown. */
export function lessonLocation(category: string, nomor: number, level?: string | null): string {
  const cat = category === 'kotoba' ? 'Kotoba' : category === 'bunpou' ? 'Bunpou' : category === 'dokkai' ? 'Dokkai' : category;
  return level ? `${level} · ${cat} ${nomor}` : `${cat} ${nomor}`;
}
