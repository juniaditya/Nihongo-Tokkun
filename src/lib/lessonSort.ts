import type { LessonSummary } from './types';

// Kept local (not imported from ./levels) so node:test can load this file
// directly with --experimental-strip-types.
const LEVEL_ORDER = ['N5', 'N4', 'N3', 'N2', 'N1'];
function levelRank(level: string | undefined): number {
  const i = LEVEL_ORDER.indexOf(level ?? '');
  return i === -1 ? LEVEL_ORDER.length : i;
}

/**
 * Deterministic category display order.
 * Never infer category from array position — always use lesson.category.
 *
 * Order: Kotoba (1) → Bunpou (2) → Dokkai (3), then level (N5 → N1),
 * then lesson_number ASC.
 */
export const CATEGORY_RANK: Record<LessonSummary['category'], number> = {
  kotoba: 1,
  bunpou: 2,
  dokkai: 3,
};

/**
 * Sort lessons into a stable, deterministic display order.
 * Does NOT rely on PostgreSQL row-order or array index position.
 */
export function sortLessons(lessons: LessonSummary[]): LessonSummary[] {
  return [...lessons].sort((a, b) => {
    const rankDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
    if (rankDiff !== 0) return rankDiff;
    const levelDiff = levelRank(a.level) - levelRank(b.level);
    if (levelDiff !== 0) return levelDiff;
    return a.dayNumber - b.dayNumber;
  });
}
