// SERVER-ONLY MODULE — never imported by client components
import 'server-only';

/**
 * Single read path for course content (Fase 6).
 *
 * Kotoba lives in `kotoba` / `kotoba_questions` (source of truth, pushed from
 * the Kotoba Master sheet). Bunpou and Dokkai still live in the legacy
 * `questions` / `question_options` / `flashcards` / `passages` tables.
 *
 * Every function returns rows in the legacy shape, so callers do not care where
 * a row came from. Kotoba ids keep the same `source_id` values the legacy copy
 * used (`Kotoba_<word>_<reading>:<section>` and `…:card`), so learning history
 * stays linked. Kotoba rows have no UUID: `id` is the source id and option ids
 * are `<source_id>#<index>`.
 */

import { getSupabaseClient } from './client';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { inFilterChunks } from '@/lib/inFilterChunks';
import { CHUNK_CONCURRENCY, mapLimit } from '@/lib/mapLimit';

export type OptionRow = {
  id: string;
  question_id: string;
  option_index: number;
  text: string;
  is_correct: boolean;
  explanation: string | null;
};

export type QuestionRow = {
  id: string;
  source_id: string;
  lesson_id: string;
  prompt: string;
  section: string;
  question_index: number;
  passage_id: string | null;
  question_options: OptionRow[];
};

export type CardRow = {
  id: string;
  source_id: string;
  lesson_id: string;
  section: string;
  front: Record<string, string>;
  back: Record<string, string>;
};

export type LessonMeta = {
  id: string;
  category: string;
  lesson_number: number;
  label: string | null;
  level: string | null;
};

const KOTOBA_PREFIX = 'Kotoba_';
export const isKotobaSourceId = (id: string) => id.startsWith(KOTOBA_PREFIX);

/** Kotoba source id -> kotoba id (`Kotoba_x_y:arti` -> `Kotoba_x_y`). */
const kotobaIdOf = (sourceId: string) => sourceId.replace(/:[^:]*$/, '');

/* ------------------------------------------------------------------ */
/* Kotoba: questions                                                   */
/* ------------------------------------------------------------------ */

const KQ_SELECT =
  'id, section, prompt, correct, wrong1, wrong2, wrong3, expl_correct, expl_wrong1, expl_wrong2, expl_wrong3, ' +
  'kotoba!inner(id, lesson_id, sort_order, is_active)';

type KqRow = {
  id: string; section: string; prompt: string;
  correct: string; wrong1: string; wrong2: string; wrong3: string;
  expl_correct: string; expl_wrong1: string; expl_wrong2: string; expl_wrong3: string;
  kotoba: { id: string; lesson_id: string; sort_order: number; is_active: boolean } | Array<{ id: string; lesson_id: string; sort_order: number; is_active: boolean }>;
};

function kqKotoba(row: KqRow) {
  return Array.isArray(row.kotoba) ? row.kotoba[0] : row.kotoba;
}

function toQuestionRow(row: KqRow, questionIndex: number): QuestionRow {
  const k = kqKotoba(row);
  const texts = [row.correct, row.wrong1, row.wrong2, row.wrong3];
  const expls = [row.expl_correct, row.expl_wrong1, row.expl_wrong2, row.expl_wrong3];
  return {
    id: row.id,
    source_id: row.id,
    lesson_id: k.lesson_id,
    prompt: row.prompt,
    section: row.section,
    question_index: questionIndex,
    passage_id: null,
    question_options: texts.map((text, i) => ({
      id: `${row.id}#${i}`,
      question_id: row.id,
      option_index: i,
      text,
      is_correct: i === 0,
      explanation: expls[i] || null,
    })),
  };
}

/** Same numbering as the legacy copy: per lesson + section, ordered by sheet order. */
function numberKotobaRows(rows: KqRow[]): QuestionRow[] {
  const sorted = rows.slice().sort((a, b) => {
    const ka = kqKotoba(a), kb = kqKotoba(b);
    return ka.lesson_id.localeCompare(kb.lesson_id) || a.section.localeCompare(b.section)
      || ka.sort_order - kb.sort_order || ka.id.localeCompare(kb.id);
  });
  const counters = new Map<string, number>();
  return sorted.map((row) => {
    const key = `${kqKotoba(row).lesson_id}|${row.section}`;
    const index = counters.get(key) ?? 0;
    counters.set(key, index + 1);
    return toQuestionRow(row, index);
  });
}

async function kotobaQuestionsForLessons(lessonIds: string[], section?: string | null): Promise<QuestionRow[]> {
  if (!lessonIds.length) return [];
  const sb = getSupabaseClient();
  const { data, error } = await fetchAllPages((from, to) => {
    let q = sb.from('kotoba_questions').select(KQ_SELECT)
      .eq('is_active', true)
      .eq('kotoba.is_active', true)
      .in('kotoba.lesson_id', lessonIds);
    if (section) q = q.eq('section', section);
    return q.order('id').range(from, to);
  });
  if (error) throw new Error(`[contentRepo:kotobaQuestions] ${error.message}`);
  return numberKotobaRows((data ?? []) as unknown as KqRow[]);
}

async function kotobaQuestionsBySourceIds(ids: string[]): Promise<QuestionRow[]> {
  if (!ids.length) return [];
  const sb = getSupabaseClient();
  const pages = await mapLimit(inFilterChunks(ids), CHUNK_CONCURRENCY, async (group) => sb
    .from('kotoba_questions').select(KQ_SELECT)
    .eq('is_active', true)
    .eq('kotoba.is_active', true)
    .in('id', group));
  const rows: KqRow[] = [];
  for (const { data, error } of pages) {
    if (error) throw new Error(`[contentRepo:kotobaQuestionsBySource] ${error.message}`);
    rows.push(...((data ?? []) as unknown as KqRow[]));
  }
  // Subset of a lesson: keep sheet order as the index.
  return rows.map((row) => toQuestionRow(row, kqKotoba(row).sort_order));
}

/* ------------------------------------------------------------------ */
/* Kotoba: flashcards                                                  */
/* ------------------------------------------------------------------ */

const KOTOBA_CARD_SELECT = 'id, lesson_id, source, word, reading, meaning, flashcard_meaning, explanation, sort_order';

type KotobaRow = {
  id: string; lesson_id: string; source: string; word: string; reading: string;
  meaning: string; flashcard_meaning: string | null; explanation: string | null; sort_order: number;
};

function toCardRow(k: KotobaRow): CardRow {
  return {
    id: `${k.id}:card`,
    source_id: `${k.id}:card`,
    lesson_id: k.lesson_id,
    section: k.source === 'admin' ? 'kotoba_kalimat' : 'latihan',
    front: { depan: k.word },
    back: { arti: k.flashcard_meaning || k.meaning, hiragana: k.reading, penjelasan: k.explanation ?? '' },
  };
}

async function kotobaCardsForLessons(lessonIds: string[]): Promise<CardRow[]> {
  if (!lessonIds.length) return [];
  const sb = getSupabaseClient();
  const { data, error } = await fetchAllPages((from, to) => sb
    .from('kotoba').select(KOTOBA_CARD_SELECT)
    .eq('is_active', true)
    .in('lesson_id', lessonIds)
    .order('id')
    .range(from, to));
  if (error) throw new Error(`[contentRepo:kotobaCards] ${error.message}`);
  return ((data ?? []) as KotobaRow[]).map(toCardRow);
}

async function kotobaCardsBySourceIds(sourceIds: string[]): Promise<CardRow[]> {
  const ids = [...new Set(sourceIds.map(kotobaIdOf))];
  if (!ids.length) return [];
  const sb = getSupabaseClient();
  const pages = await mapLimit(inFilterChunks(ids), CHUNK_CONCURRENCY, async (group) => sb
    .from('kotoba').select(KOTOBA_CARD_SELECT).eq('is_active', true).in('id', group));
  const out: CardRow[] = [];
  for (const { data, error } of pages) {
    if (error) throw new Error(`[contentRepo:kotobaCardsBySource] ${error.message}`);
    out.push(...((data ?? []) as KotobaRow[]).map(toCardRow));
  }
  const wanted = new Set(sourceIds);
  return out.filter((c) => wanted.has(c.source_id));
}

/* ------------------------------------------------------------------ */
/* Legacy (Bunpou / Dokkai)                                            */
/* ------------------------------------------------------------------ */

const LEGACY_Q_SELECT =
  'id, source_id, lesson_id, prompt, section, question_index, passage_id, ' +
  'question_options (id, question_id, option_index, text, is_correct, explanation)';

async function legacyQuestionsForLesson(lessonId: string, section?: string | null): Promise<QuestionRow[]> {
  const sb = getSupabaseClient();
  let q = sb.from('questions').select(LEGACY_Q_SELECT).eq('lesson_id', lessonId);
  if (section) q = q.eq('section', section);
  const { data, error } = await q.order('section').order('question_index');
  if (error) throw new Error(`[contentRepo:legacyQuestions] ${error.message}`);
  return (data ?? []) as unknown as QuestionRow[];
}

async function legacyQuestionsBySourceIds(ids: string[]): Promise<QuestionRow[]> {
  if (!ids.length) return [];
  const sb = getSupabaseClient();
  const pages = await mapLimit(inFilterChunks(ids), CHUNK_CONCURRENCY, async (group) => sb
    .from('questions').select(LEGACY_Q_SELECT).in('source_id', group));
  const out: QuestionRow[] = [];
  for (const { data, error } of pages) {
    if (error) throw new Error(`[contentRepo:legacyQuestionsBySource] ${error.message}`);
    out.push(...((data ?? []) as unknown as QuestionRow[]));
  }
  return out;
}

const LEGACY_CARD_SELECT = 'id, source_id, lesson_id, section, front, back';

function normalizeLegacyCard(raw: unknown): CardRow {
  const row = raw as { id: string; source_id: string; lesson_id: string; section: string | null; front: unknown; back: unknown };
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, string>) : {});
  return { id: row.id, source_id: row.source_id, lesson_id: row.lesson_id, section: row.section ?? 'latihan',
    front: obj(row.front), back: obj(row.back) };
}

async function legacyCardsForLesson(lessonId: string): Promise<CardRow[]> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.from('flashcards').select(LEGACY_CARD_SELECT).eq('lesson_id', lessonId).order('source_id');
  if (error) throw new Error(`[contentRepo:legacyCards] ${error.message}`);
  return (data ?? []).map(normalizeLegacyCard);
}

async function legacyCardsBySourceIds(ids: string[]): Promise<CardRow[]> {
  if (!ids.length) return [];
  const sb = getSupabaseClient();
  const pages = await mapLimit(inFilterChunks(ids), CHUNK_CONCURRENCY, async (group) => sb
    .from('flashcards').select(LEGACY_CARD_SELECT).in('source_id', group));
  const out: CardRow[] = [];
  for (const { data, error } of pages) {
    if (error) throw new Error(`[contentRepo:legacyCardsBySource] ${error.message}`);
    out.push(...(data ?? []).map(normalizeLegacyCard));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/** All questions of a lesson (optionally one section), ordered by section + question_index. */
export async function fetchLessonQuestions(lessonId: string, category: string, section?: string | null): Promise<QuestionRow[]> {
  const rows = category === 'kotoba'
    ? await kotobaQuestionsForLessons([lessonId], section)
    : await legacyQuestionsForLesson(lessonId, section);
  return rows.sort((a, b) => a.section.localeCompare(b.section) || a.question_index - b.question_index);
}

/** Questions of several Kotoba lessons (Mini-test). */
export async function fetchKotobaQuestionsForLessons(lessonIds: string[], section?: string | null): Promise<QuestionRow[]> {
  return kotobaQuestionsForLessons(lessonIds, section);
}

/** Distinct sections that have at least one question in the lesson. */
export async function fetchLessonSections(lessonId: string, category: string): Promise<string[]> {
  const sb = getSupabaseClient();
  if (category === 'kotoba') {
    const { data, error } = await fetchAllPages((from, to) => sb
      .from('kotoba_questions').select('id, section, kotoba!inner(lesson_id, is_active)')
      .eq('is_active', true).eq('kotoba.is_active', true).eq('kotoba.lesson_id', lessonId)
      .order('id').range(from, to));
    if (error) throw new Error(`[contentRepo:sections] ${error.message}`);
    return [...new Set((data ?? []).map((r) => String((r as { section: string }).section)))].sort();
  }
  const { data, error } = await sb.from('questions').select('section').eq('lesson_id', lessonId).order('section');
  if (error) throw new Error(`[contentRepo:sections] ${error.message}`);
  return [...new Set((data ?? []).map((r) => String(r.section)))];
}

/** Questions by source id, from either store. Unknown ids are simply absent. */
export async function fetchQuestionsBySourceIds(sourceIds: string[]): Promise<QuestionRow[]> {
  const unique = [...new Set(sourceIds.filter(Boolean))];
  const [kotoba, legacy] = await Promise.all([
    kotobaQuestionsBySourceIds(unique.filter(isKotobaSourceId)),
    legacyQuestionsBySourceIds(unique.filter((id) => !isKotobaSourceId(id))),
  ]);
  return [...kotoba, ...legacy];
}

/** Flashcards of a lesson (all sections). */
export async function fetchLessonCards(lessonId: string, category: string): Promise<CardRow[]> {
  const rows = category === 'kotoba' ? await kotobaCardsForLessons([lessonId]) : await legacyCardsForLesson(lessonId);
  return rows.sort((a, b) => a.source_id.localeCompare(b.source_id));
}

/** Flashcards by source id, from either store. */
export async function fetchCardsBySourceIds(sourceIds: string[]): Promise<CardRow[]> {
  const unique = [...new Set(sourceIds.filter(Boolean))];
  const [kotoba, legacy] = await Promise.all([
    kotobaCardsBySourceIds(unique.filter(isKotobaSourceId)),
    legacyCardsBySourceIds(unique.filter((id) => !isKotobaSourceId(id))),
  ]);
  return [...kotoba, ...legacy];
}

/** Every Kotoba card (active) plus legacy Bunpou cards, for Search. */
export async function fetchAllSearchCards(): Promise<CardRow[]> {
  const sb = getSupabaseClient();
  const [kotoba, legacy] = await Promise.all([
    fetchAllPages((from, to) => sb.from('kotoba').select(KOTOBA_CARD_SELECT).eq('is_active', true).eq('source', 'sheet')
      .order('id').range(from, to)),
    fetchAllPages((from, to) => sb.from('flashcards').select(`${LEGACY_CARD_SELECT}, lessons!inner(category)`)
      .neq('lessons.category', 'kotoba').in('section', ['latihan', 'flashcard'])
      .order('source_id').order('id').range(from, to)),
  ]);
  if (kotoba.error) throw new Error(`[contentRepo:searchKotoba] ${kotoba.error.message}`);
  if (legacy.error) throw new Error(`[contentRepo:searchLegacy] ${legacy.error.message}`);
  return [...((kotoba.data ?? []) as KotobaRow[]).map(toCardRow), ...(legacy.data ?? []).map(normalizeLegacyCard)];
}

/** Lesson category/number/label/level for a set of lesson ids. */
export async function fetchLessonMeta(lessonIds: string[]): Promise<Map<string, LessonMeta>> {
  const ids = [...new Set(lessonIds.filter(Boolean))];
  const out = new Map<string, LessonMeta>();
  if (!ids.length) return out;
  const sb = getSupabaseClient();
  const pages = await mapLimit(inFilterChunks(ids), CHUNK_CONCURRENCY, async (group) => sb
    .from('lessons').select('id, category, lesson_number, label, courses(code)').in('id', group));
  for (const { data, error } of pages) {
    if (error) throw new Error(`[contentRepo:lessonMeta] ${error.message}`);
    for (const raw of data ?? []) {
      const row = raw as unknown as { id: string; category: string; lesson_number: number; label: string | null;
        courses?: { code?: string } | Array<{ code?: string }> | null };
      const course = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      out.set(row.id, { id: row.id, category: row.category, lesson_number: Number(row.lesson_number) || 0,
        label: row.label, level: course?.code ?? null });
    }
  }
  return out;
}

/** Content totals for the dashboard (Kotoba counted once, from the Kotoba tables). */
export async function fetchContentCounts(): Promise<{ questions: number; flashcards: number; passages: number }> {
  const sb = getSupabaseClient();
  const [kq, lq, kc, lc, ps] = await Promise.all([
    sb.from('kotoba_questions').select('id, kotoba!inner(is_active)', { count: 'exact', head: true })
      .eq('is_active', true).eq('kotoba.is_active', true),
    sb.from('questions').select('id, lessons!inner(category)', { count: 'exact', head: true }).neq('lessons.category', 'kotoba'),
    sb.from('kotoba').select('id', { count: 'exact', head: true }).eq('is_active', true),
    sb.from('flashcards').select('id, lessons!inner(category)', { count: 'exact', head: true }).neq('lessons.category', 'kotoba'),
    sb.from('passages').select('id', { count: 'exact', head: true }),
  ]);
  for (const r of [kq, lq, kc, lc, ps]) if (r.error) throw new Error(`[contentRepo:counts] ${r.error.message}`);
  return {
    questions: (kq.count ?? 0) + (lq.count ?? 0),
    flashcards: (kc.count ?? 0) + (lc.count ?? 0),
    passages: ps.count ?? 0,
  };
}

/** Active Kotoba card/question counts per lesson (view kotoba_lesson_counts). */
export async function fetchKotobaLessonCounts(): Promise<Map<string, { cards: number; questions: number }>> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.from('kotoba_lesson_counts').select('lesson_id, cards, questions');
  if (error) throw new Error(`[contentRepo:lessonCounts] ${error.message}`);
  return new Map((data ?? []).map((r) => [String(r.lesson_id), { cards: Number(r.cards) || 0, questions: Number(r.questions) || 0 }]));
}
