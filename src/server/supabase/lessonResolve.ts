import 'server-only';

import { getSupabaseClient } from './client';
import { LEGACY_LEVEL } from '@/lib/levels';

export type LessonRef = {
  id: string;
  category: string;
  lessonNumber: number;
  level: string | null;
};

type LessonRow = {
  id: string;
  category: string;
  lesson_number: number;
  courses?: { code?: string } | Array<{ code?: string }> | null;
};

function toRef(row: LessonRow): LessonRef {
  const course = Array.isArray(row.courses) ? row.courses[0] : row.courses;
  return {
    id: String(row.id),
    category: String(row.category),
    lessonNumber: Number(row.lesson_number) || 0,
    level: course?.code ?? null,
  };
}

/**
 * Resolves the lesson an attempt belongs to.
 * Preferred: lessonId (UUID) sent by the client. Fallback for clients built
 * before multi-level support: category + nomor inside the legacy N2 course.
 * The returned category always comes from the database, never the client.
 */
export async function resolveLesson(
  lessonId: string | null | undefined,
  category: string,
  nomor: number,
): Promise<LessonRef | null> {
  const sb = getSupabaseClient();
  const id = String(lessonId ?? '').trim();
  if (id) {
    const { data, error } = await sb
      .from('lessons')
      .select('id, category, lesson_number, courses(code)')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`[resolveLesson] ${error.message}`);
    if (!data) return null;
    const ref = toRef(data as unknown as LessonRow);
    return ref.category === category ? ref : null;
  }
  const { data, error } = await sb
    .from('lessons')
    .select('id, category, lesson_number, courses!inner(code)')
    .eq('category', category)
    .eq('lesson_number', nomor)
    .eq('courses.code', LEGACY_LEVEL)
    .maybeSingle();
  if (error) throw new Error(`[resolveLesson:legacy] ${error.message}`);
  return data ? toRef(data as unknown as LessonRow) : null;
}

/** id → lesson metadata for every lesson (small table; one round-trip). */
export async function getLessonIndex(): Promise<Map<string, LessonRef>> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('lessons')
    .select('id, category, lesson_number, courses(code)');
  if (error) throw new Error(`[getLessonIndex] ${error.message}`);
  const out = new Map<string, LessonRef>();
  for (const row of data ?? []) {
    const ref = toRef(row as unknown as LessonRow);
    out.set(ref.id, ref);
  }
  return out;
}

/**
 * Finds the lesson for a stored attempt row: its lesson_id when present,
 * otherwise the legacy N2 lesson with the same category + nomor.
 */
export function lessonForAttempt(
  index: Map<string, LessonRef>,
  legacy: Map<string, LessonRef>,
  row: { lesson_id?: string | null; kategori: string; nomor: number },
): LessonRef | null {
  if (row.lesson_id && index.has(row.lesson_id)) return index.get(row.lesson_id)!;
  return legacy.get(`${row.kategori}|${row.nomor}`) ?? null;
}

/** category|nomor → N2 lesson, for attempts saved before lesson_id existed. */
export function legacyLessonMap(index: Map<string, LessonRef>): Map<string, LessonRef> {
  const out = new Map<string, LessonRef>();
  for (const ref of index.values()) {
    if (ref.level === LEGACY_LEVEL) out.set(`${ref.category}|${ref.lessonNumber}`, ref);
  }
  return out;
}
