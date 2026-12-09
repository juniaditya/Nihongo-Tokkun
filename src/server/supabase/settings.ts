import 'server-only';

import { cache } from 'react';
import { getSupabaseClient } from './client';
import { getLessonIndex } from './lessonResolve';
import { getRuntimeProfile } from '../runtimeUser';
import { DEFAULT_APP_SETTINGS, STUDY_CATEGORIES, isJlptLevel, isStudyCategory, resolveStudyLevel, type AppSettings, type StudyCategory } from '@/lib/settings';
import { LEGACY_LEVEL, levelRank, type JlptLevel } from '@/lib/levels';

export { LEGACY_LEVEL };

type AppSettingsRow = {
  exam_level: string;
  exam_date: string;
  exam_label: string | null;
  pass_threshold: number;
  enabled_categories?: string[] | null;
};

function fromRow(row: AppSettingsRow | null): AppSettings {
  if (!row) return DEFAULT_APP_SETTINGS;
  return {
    examLevel: isJlptLevel(row.exam_level) ? row.exam_level : DEFAULT_APP_SETTINGS.examLevel,
    examDate: String(row.exam_date || DEFAULT_APP_SETTINGS.examDate).slice(0, 10),
    examLabel: String(row.exam_label ?? ''),
    passThreshold: Number(row.pass_threshold) || DEFAULT_APP_SETTINGS.passThreshold,
    enabledCategories: (row.enabled_categories ?? []).filter(isStudyCategory).length
      ? STUDY_CATEGORIES.filter((c) => (row.enabled_categories ?? []).includes(c))
      : DEFAULT_APP_SETTINGS.enabledCategories,
  };
}

/**
 * Global settings (single row, id = 1). Deduplicated per request.
 * Falls back to defaults when the table is missing (migration docs/sql/app_settings.sql not run).
 */
export const getAppSettings = cache(async (): Promise<AppSettings> => {
  const { data, error } = await getSupabaseClient()
    .from('app_settings')
    .select('exam_level, exam_date, exam_label, pass_threshold, enabled_categories')
    .eq('id', 1)
    .maybeSingle();
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return DEFAULT_APP_SETTINGS;
    throw new Error(`[getAppSettings] ${error.message}`);
  }
  return fromRow(data as AppSettingsRow | null);
});

export async function saveAppSettings(settings: AppSettings, updatedBy: string): Promise<AppSettings> {
  const { data, error } = await getSupabaseClient()
    .from('app_settings')
    .upsert({
      id: 1,
      exam_level: settings.examLevel,
      exam_date: settings.examDate,
      exam_label: settings.examLabel,
      pass_threshold: settings.passThreshold,
      enabled_categories: settings.enabledCategories,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    })
    .select('exam_level, exam_date, exam_label, pass_threshold, enabled_categories')
    .single();
  if (error) throw new Error(`[saveAppSettings] ${error.message}`);
  return fromRow(data as AppSettingsRow);
}

/** JLPT levels that have at least one lesson, easiest first. Deduplicated per request. */
export const getAvailableLevels = cache(async (): Promise<string[]> => {
  const index = await getLessonIndex();
  const levels = new Set<string>();
  for (const lesson of index.values()) if (lesson.level) levels.add(lesson.level);
  return [...levels].sort((a, b) => levelRank(a) - levelRank(b));
});

export async function saveStudyLevel(authUserId: string, level: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('profiles')
    .update({ study_level: level, updated_at: new Date().toISOString() })
    .eq('auth_user_id', authUserId);
  if (error) throw new Error(`[saveStudyLevel] ${error.message}`);
}

/** The signed-in user's active study level (saved choice, or a level that has content). */
export const getStudyLevel = cache(async (): Promise<JlptLevel> => {
  const [profile, available] = await Promise.all([getRuntimeProfile(), getAvailableLevels()]);
  return resolveStudyLevel(profile.studyLevel, available);
});

/** Whether a lesson category is visible to users (admin setting). */
export async function isCategoryEnabled(category: string): Promise<boolean> {
  const { enabledCategories } = await getAppSettings();
  return isStudyCategory(category) && enabledCategories.includes(category as StudyCategory);
}
