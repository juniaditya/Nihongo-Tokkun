// SERVER-ONLY MODULE
import 'server-only';

import { cache } from 'react';
import { getSupabaseClient } from './client';
import { getRuntimeUsername } from '../runtimeUser';
import { inFilterChunks } from '@/lib/inFilterChunks';
import { KOTOBA_SECTIONS } from '@/lib/contentReports';
import type { KotobaDashboardStats } from '@/lib/types';
import type { QuizOption, QuizQuestion, QuizSessionData } from '@/lib/quizTypes';

/** Stability (days) at which an FSRS card counts as "dikuasai". */
const MASTERY_STABILITY_DAYS = 21;

export const getKotobaStats = cache(async function getKotobaStats(studyLevel: string): Promise<KotobaDashboardStats | null> {
  try {
    const username = await getRuntimeUsername();
    const { data, error } = await getSupabaseClient().rpc('dashboard_kotoba_stats', {
      p_username: username,
      p_level: studyLevel,
      p_mastery_days: MASTERY_STABILITY_DAYS,
      p_tz: 'Asia/Makassar',
    });
    if (error || !data) {
      if (error) console.warn('[getDashboardSummary:kotobaStats]', error.message);
      return null;
    }
    const raw = data as {
      vocab?: { total?: number; mastered?: number; learning?: number };
      today?: { due_now?: number; cards_today?: number; answers_today?: number };
      weak?: KotobaDashboardStats['weak'];
    };
    return {
      vocab: { total: Number(raw.vocab?.total ?? 0), mastered: Number(raw.vocab?.mastered ?? 0), learning: Number(raw.vocab?.learning ?? 0) },
      today: { dueNow: Number(raw.today?.due_now ?? 0), cardsToday: Number(raw.today?.cards_today ?? 0), answersToday: Number(raw.today?.answers_today ?? 0) },
      weak: (raw.weak ?? []).map((w) => ({ ...w, wrong: Number(w.wrong), total: Number(w.total), lessonNumber: Number(w.lessonNumber) })),
    };
  } catch (error) {
    console.warn('[getDashboardSummary:kotobaStats]', error instanceof Error ? error.message : error);
    return null;
  }
});

/** Most questions in one "Latihan Kata Lemah" round. */
const WEAK_QUIZ_LIMIT = 30;

function shuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Practice quiz over the user's weakest Kotoba words (all sections, across
 * lessons). Practice-only: QuizShell never saves it, so lesson progress is untouched.
 */
export async function getWeakWordsQuizSession(studyLevel: string): Promise<QuizSessionData> {
  const stats = await getKotobaStats(studyLevel);
  const words = stats?.weak ?? [];
  const sourceIds = words.flatMap((w) => KOTOBA_SECTIONS.map((s) => `${w.id}:${s.key}`));
  const sb = getSupabaseClient();
  const groups = await Promise.all(inFilterChunks(sourceIds).map(async (ids) => {
    const { data, error } = await sb
      .from('questions')
      .select('id, source_id, prompt, section, question_index, question_options (id, option_index, text, is_correct, explanation)')
      .in('source_id', ids);
    if (error) throw new Error(`[getWeakWordsQuizSession] ${error.message}`);
    return data ?? [];
  }));

  type Row = {
    id: string; source_id: string; prompt: string; section: string; question_index: number;
    question_options: Array<{ id: string; option_index: number; text: string; is_correct: boolean; explanation: string | null }>;
  };
  const questions: QuizQuestion[] = shuffle(groups.flat() as unknown as Row[]).slice(0, WEAK_QUIZ_LIMIT).map((q) => ({
    id: q.id,
    sourceId: q.source_id,
    prompt: q.prompt,
    passageSourceId: null,
    section: q.section,
    questionIndex: q.question_index,
    options: shuffle((q.question_options ?? []).map((o): QuizOption => ({
      id: o.id,
      optionIndex: o.option_index,
      text: o.text,
      isCorrect: o.is_correct,
      explanation: o.explanation ?? null,
    }))),
  }));

  return {
    lesson: { id: 'kata-lemah', category: 'kotoba', level: studyLevel, lessonNumber: 0, label: `Latihan Kata Lemah ${studyLevel}` },
    section: 'kata_lemah',
    mode: null,
    availableSections: [],
    questions,
    passages: {},
    practice: { title: 'Latihan Kata Lemah', backHref: '/' },
  };
}
