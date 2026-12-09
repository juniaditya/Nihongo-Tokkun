import 'server-only';

import { getSupabaseClient } from './client';
import { kotobaIdFromSource, type ReportContext, type ReportReason } from '@/lib/contentReports';

// ---------------------------------------------------------------------------
// Red flag reports
// ---------------------------------------------------------------------------

export async function createContentReport(input: {
  username: string;
  sourceId: string;
  lessonId: string | null;
  context: ReportContext;
  reason: ReportReason;
  note: string;
}): Promise<{ duplicate: boolean }> {
  const { error } = await getSupabaseClient().from('content_reports').insert({
    username: input.username,
    source_id: input.sourceId,
    kotoba_id: kotobaIdFromSource(input.sourceId),
    lesson_id: input.lessonId,
    context: input.context,
    reason: input.reason,
    note: input.note,
  });
  // One open report per user per item: a second click is not an error.
  if (error?.code === '23505') return { duplicate: true };
  if (error) throw new Error(`[createContentReport] ${error.message}`);
  return { duplicate: false };
}

export type ReportGroup = {
  sourceId: string;
  kotobaId: string | null;
  word: string | null;
  reading: string | null;
  lessonLabel: string | null;
  count: number;
  reasons: string[];
  notes: Array<{ username: string; reason: string; note: string; createdAt: string }>;
  firstAt: string;
  lastAt: string;
};

type ReportRow = {
  id: string;
  username: string;
  source_id: string;
  kotoba_id: string | null;
  reason: string;
  note: string;
  created_at: string;
  lessons?: { lesson_number?: number; category?: string; courses?: { code?: string } | null } | null;
};

/** Open reports grouped per question/card, most reported first. */
export async function listOpenReports(): Promise<ReportGroup[]> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('content_reports')
    .select('id, username, source_id, kotoba_id, reason, note, created_at, lessons(lesson_number, category, courses(code))')
    .eq('status', 'open')
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error) throw new Error(`[listOpenReports] ${error.message}`);
  const rows = (data ?? []) as unknown as ReportRow[];

  const kotobaIds = [...new Set(rows.map((r) => r.kotoba_id).filter((v): v is string => !!v))];
  const words = new Map<string, { word: string; reading: string }>();
  if (kotobaIds.length) {
    const res = await sb.from('kotoba').select('id, word, reading').in('id', kotobaIds.slice(0, 100));
    if (res.error) throw new Error(`[listOpenReports:kotoba] ${res.error.message}`);
    for (const k of res.data ?? []) words.set(String(k.id), { word: String(k.word), reading: String(k.reading) });
  }

  const groups = new Map<string, ReportGroup>();
  for (const row of rows) {
    const lesson = row.lessons;
    const lessonLabel = lesson?.lesson_number
      ? `${lesson.courses?.code ? `${lesson.courses.code} · ` : ''}${lesson.category === 'kotoba' ? 'Kotoba' : lesson.category ?? ''} ${lesson.lesson_number}`
      : null;
    const group = groups.get(row.source_id) ?? {
      sourceId: row.source_id,
      kotobaId: row.kotoba_id,
      word: row.kotoba_id ? words.get(row.kotoba_id)?.word ?? null : null,
      reading: row.kotoba_id ? words.get(row.kotoba_id)?.reading ?? null : null,
      lessonLabel,
      count: 0,
      reasons: [],
      notes: [],
      firstAt: row.created_at,
      lastAt: row.created_at,
    };
    group.count += 1;
    if (!group.reasons.includes(row.reason)) group.reasons.push(row.reason);
    group.notes.push({ username: row.username, reason: row.reason, note: row.note, createdAt: row.created_at });
    group.lastAt = row.created_at;
    groups.set(row.source_id, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
}

export async function countOpenReports(): Promise<number> {
  const { count, error } = await getSupabaseClient()
    .from('content_reports')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'open');
  if (error) return 0;
  return count ?? 0;
}

/** Closes every open report for the given question/card ids (or for a whole kotoba). */
export async function resolveReports(input: {
  sourceIds?: string[];
  kotobaId?: string;
  status: 'resolved' | 'dismissed';
  by: string;
  note?: string;
}): Promise<number> {
  let query = getSupabaseClient()
    .from('content_reports')
    .update({ status: input.status, resolved_at: new Date().toISOString(), resolved_by: input.by, resolution_note: input.note ?? '' })
    .eq('status', 'open');
  if (input.kotobaId) query = query.eq('kotoba_id', input.kotobaId);
  else if (input.sourceIds?.length) query = query.in('source_id', input.sourceIds);
  else return 0;
  const { data, error } = await query.select('id');
  if (error) throw new Error(`[resolveReports] ${error.message}`);
  return data?.length ?? 0;
}

// ---------------------------------------------------------------------------
// Kotoba editor
// ---------------------------------------------------------------------------

export type KotobaQuestionEdit = {
  section: string;
  prompt: string;
  correct: string;
  wrong1: string;
  wrong2: string;
  wrong3: string;
  explCorrect: string;
  explWrong1: string;
  explWrong2: string;
  explWrong3: string;
  isActive: boolean;
};

export type KotobaEdit = {
  id: string;
  source: string;
  level: string | null;
  lessonNumber: number | null;
  lessonId: string;
  word: string;
  reading: string;
  meaning: string;
  flashcardMeaning: string;
  explanation: string;
  isActive: boolean;
  webEditedAt: string | null;
  webEditedBy: string | null;
  questions: KotobaQuestionEdit[];
};

type KotobaRow = {
  id: string;
  source: string;
  lesson_id: string;
  word: string;
  reading: string;
  meaning: string;
  flashcard_meaning: string | null;
  explanation: string | null;
  is_active: boolean;
  web_edited_at: string | null;
  web_edited_by: string | null;
  lessons?: { lesson_number?: number; courses?: { code?: string } | null } | null;
};

const KOTOBA_SELECT = 'id, source, lesson_id, word, reading, meaning, flashcard_meaning, explanation, is_active, web_edited_at, web_edited_by, lessons(lesson_number, courses(code))';

function toEdit(row: KotobaRow, questions: KotobaQuestionEdit[]): KotobaEdit {
  return {
    id: row.id,
    source: row.source,
    level: row.lessons?.courses?.code ?? null,
    lessonNumber: row.lessons?.lesson_number ?? null,
    lessonId: row.lesson_id,
    word: row.word,
    reading: row.reading,
    meaning: row.meaning,
    flashcardMeaning: row.flashcard_meaning ?? '',
    explanation: row.explanation ?? '',
    isActive: row.is_active,
    webEditedAt: row.web_edited_at,
    webEditedBy: row.web_edited_by,
    questions,
  };
}

export async function getKotobaForEdit(id: string): Promise<KotobaEdit | null> {
  const sb = getSupabaseClient();
  const [kRes, qRes] = await Promise.all([
    sb.from('kotoba').select(KOTOBA_SELECT).eq('id', id).maybeSingle(),
    sb.from('kotoba_questions')
      .select('section, prompt, correct, wrong1, wrong2, wrong3, expl_correct, expl_wrong1, expl_wrong2, expl_wrong3, is_active')
      .eq('kotoba_id', id),
  ]);
  if (kRes.error) throw new Error(`[getKotobaForEdit] ${kRes.error.message}`);
  if (qRes.error) throw new Error(`[getKotobaForEdit:questions] ${qRes.error.message}`);
  if (!kRes.data) return null;
  const questions = (qRes.data ?? []).map((q) => ({
    section: String(q.section),
    prompt: String(q.prompt ?? ''),
    correct: String(q.correct ?? ''),
    wrong1: String(q.wrong1 ?? ''),
    wrong2: String(q.wrong2 ?? ''),
    wrong3: String(q.wrong3 ?? ''),
    explCorrect: String(q.expl_correct ?? ''),
    explWrong1: String(q.expl_wrong1 ?? ''),
    explWrong2: String(q.expl_wrong2 ?? ''),
    explWrong3: String(q.expl_wrong3 ?? ''),
    isActive: Boolean(q.is_active),
  }));
  return toEdit(kRes.data as unknown as KotobaRow, questions);
}

export type KotobaListItem = Omit<KotobaEdit, 'questions'>;

/** Search by word, reading or meaning (case-insensitive substring). */
export async function searchKotoba(term: string, limit = 30): Promise<KotobaListItem[]> {
  const q = term.trim().replace(/[%,()]/g, ' ').slice(0, 60);
  if (!q) return [];
  const pattern = `%${q}%`;
  const { data, error } = await getSupabaseClient()
    .from('kotoba')
    .select(KOTOBA_SELECT)
    .or(`word.ilike.${pattern},reading.ilike.${pattern},meaning.ilike.${pattern},id.ilike.${pattern}`)
    .order('is_active', { ascending: false })
    .order('word')
    .limit(limit);
  if (error) throw new Error(`[searchKotoba] ${error.message}`);
  return ((data ?? []) as unknown as KotobaRow[]).map((row) => toEdit(row, []));
}

/** Kotoba edited on the web (locked against sheet pushes). */
export async function listLockedKotoba(): Promise<KotobaListItem[]> {
  const { data, error } = await getSupabaseClient()
    .from('kotoba')
    .select(KOTOBA_SELECT)
    .not('web_edited_at', 'is', null)
    .order('web_edited_at', { ascending: false })
    .limit(500);
  if (error) throw new Error(`[listLockedKotoba] ${error.message}`);
  return ((data ?? []) as unknown as KotobaRow[]).map((row) => toEdit(row, []));
}

export async function saveKotobaEdit(input: {
  id: string;
  word: string;
  reading: string;
  meaning: string;
  flashcardMeaning: string;
  explanation: string;
  questions: Array<Omit<KotobaQuestionEdit, 'isActive'>>;
  by: string;
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc('admin_edit_kotoba', {
    p_id: input.id,
    p_kotoba: {
      word: input.word,
      reading: input.reading,
      meaning: input.meaning,
      flashcard_meaning: input.flashcardMeaning,
      explanation: input.explanation,
    },
    p_questions: input.questions.map((q) => ({
      section: q.section,
      prompt: q.prompt,
      correct: q.correct,
      wrong1: q.wrong1,
      wrong2: q.wrong2,
      wrong3: q.wrong3,
      expl_correct: q.explCorrect,
      expl_wrong1: q.explWrong1,
      expl_wrong2: q.explWrong2,
      expl_wrong3: q.explWrong3,
    })),
    p_by: input.by,
  });
  if (error) throw new Error(error.message);
}

export async function unlockKotoba(id: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('admin_unlock_kotoba', { p_id: id });
  if (error) throw new Error(`[unlockKotoba] ${error.message}`);
}
