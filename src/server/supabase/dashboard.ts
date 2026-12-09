// SERVER-ONLY MODULE
import 'server-only';

import { getSupabaseClient } from './client';
import { getLearningSummary } from './learning';
import { getAppSettings, getStudyLevel } from './settings';
import type { DashboardSummary, KotobaDashboardStats, LearningCategory } from '@/lib/types';
import { getRuntimeUsername } from '../runtimeUser';
import { LEGACY_LEVEL, flashcardUnitKey, sectionProgressKey } from '@/lib/levels';

const BUNPOU_SECTIONS = ['arti_fungsi', 'bentuk_koneksi', 'perbedaan_grammar', 'penggunaan_kalimat'] as const;

/** Stability (days) at which an FSRS card counts as "dikuasai". */
const MASTERY_STABILITY_DAYS = 21;

async function getKotobaStats(studyLevel: string): Promise<KotobaDashboardStats | null> {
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
}

function best(summary: Awaited<ReturnType<typeof getLearningSummary>>, lessonId: string, section: string): number | null {
  const value = summary.completion.byDayBagian[sectionProgressKey(lessonId, section)]?.bestScore;
  return value == null ? null : Number(value);
}

/**
 * Dashboard payload mirroring the mature Apps Script dashboard, sourced only
 * from Supabase. The personal history scope comes from the authenticated runtime profile.
 */
export async function getDashboardSummary(): Promise<DashboardSummary> {
  const sb = getSupabaseClient();
  // getStudyLevel is request-cached, so this runs alongside the batch below.
  const kotobaStatsPromise = getStudyLevel().then(getKotobaStats);
  const [{ passThreshold: pass }, studyLevel, learning, lessonsRes, questionsCnt, flashcardsCnt, passagesCnt] = await Promise.all([
    getAppSettings(),
    getStudyLevel(),
    getLearningSummary(),
    sb.from('lessons').select('id, category, lesson_number, courses(code)'),
    sb.from('questions').select('*', { count: 'exact', head: true }),
    sb.from('flashcards').select('*', { count: 'exact', head: true }),
    sb.from('passages').select('*', { count: 'exact', head: true }),
  ]);

  if (lessonsRes.error) throw new Error(`[getDashboardSummary:lessons] ${lessonsRes.error.message}`);
  if (questionsCnt.error) throw new Error(`[getDashboardSummary:questions] ${questionsCnt.error.message}`);
  if (flashcardsCnt.error) throw new Error(`[getDashboardSummary:flashcards] ${flashcardsCnt.error.message}`);
  if (passagesCnt.error) throw new Error(`[getDashboardSummary:passages] ${passagesCnt.error.message}`);

  type LessonRow = { id: string; category: LearningCategory; lesson_number: number; courses?: { code?: string } | Array<{ code?: string }> | null };
  // Unit mastery counts only the lessons of the user's study level.
  const lessons = ((lessonsRes.data ?? []) as unknown as LessonRow[]).filter((l) => {
    const course = Array.isArray(l.courses) ? l.courses[0] : l.courses;
    return (course?.code ?? LEGACY_LEVEL) === studyLevel;
  });
  const lessonsByCategory = {
    kotoba: lessons.filter((l) => l.category === 'kotoba').length,
    bunpou: lessons.filter((l) => l.category === 'bunpou').length,
    dokkai: lessons.filter((l) => l.category === 'dokkai').length,
  };

  const mastery = {
    kotoba: { mastered: 0, total: lessonsByCategory.kotoba, percent: 0 },
    bunpou: { mastered: 0, total: lessonsByCategory.bunpou, percent: 0 },
    dokkai: { mastered: 0, total: lessonsByCategory.dokkai, percent: 0 },
  } satisfies DashboardSummary['categoryMastery'];

  for (const lesson of lessons) {
    if (lesson.category === 'kotoba') {
      const arti = best(learning, lesson.id, 'arti');
      const reading = best(learning, lesson.id, 'cara_baca');
      const mixed = best(learning, lesson.id, 'mixed');
      const legacyMixedPassed = ['penggunaan', 'yohou', 'ruigigo']
        .every((section) => (best(learning, lesson.id, section) ?? -1) >= pass);
      const mixedPassed = mixed != null ? mixed >= pass : legacyMixedPassed;
      const mastered = (arti ?? -1) >= pass && (reading ?? -1) >= pass && mixedPassed;
      if (mastered) mastery.kotoba.mastered += 1;
    } else if (lesson.category === 'bunpou') {
      const values = BUNPOU_SECTIONS.map((section) => best(learning, lesson.id, section)).filter((v): v is number => v != null);
      const flash = learning.completion.byFlashcardUnit[flashcardUnitKey(lesson.id)]?.bestScore;
      if (flash != null) values.push(Number(flash));
      if (values.length && Math.round(values.reduce((a, b) => a + b, 0) / values.length) >= pass) mastery.bunpou.mastered += 1;
    } else {
      const dokkai = best(learning, lesson.id, 'sesi');
      if (dokkai != null && dokkai >= pass) mastery.dokkai.mastered += 1;
    }
  }

  (Object.keys(mastery) as LearningCategory[]).forEach((cat) => {
    mastery[cat].percent = mastery[cat].total ? Math.round((mastery[cat].mastered / mastery[cat].total) * 100) : 0;
  });

  return {
    ...learning,
    kotobaStats: await kotobaStatsPromise,
    totalLessons: lessons.length,
    totalQuestions: questionsCnt.count ?? 0,
    totalFlashcards: flashcardsCnt.count ?? 0,
    totalPassages: passagesCnt.count ?? 0,
    lessonsByCategory,
    categoryMastery: mastery,
  };
}
