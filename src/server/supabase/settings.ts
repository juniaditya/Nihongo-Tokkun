import 'server-only';

import { cache } from 'react';
import { getSupabaseClient } from './client';
import { getLessonIndex } from './lessonResolve';
import { getRuntimeProfile } from '../runtimeUser';
import { DEFAULT_APP_SETTINGS, isJlptLevel, resolveStudyLevel, type AppSettings } from '@/lib/settings';
import { LEGACY_LEVEL, levelRank, type JlptLevel } from '@/lib/levels';

export { LEGACY_LEVEL };

type AppSettingsRow = {
  exam_level: string;
  exam_date: string;
  exam_label: string | null;
  pass_threshold: number;
};

function fromRow(row: AppSettingsRow | null): AppSettings {
  if (!row) return DEFAULT_APP_SETTINGS;
  return {
    examLevel: isJlptLevel(row.exam_level) ? row.exam_level : DEFAULT_APP_SETTINGS.examLevel,
    examDate: String(row.exam_date || DEFAULT_APP_SETTINGS.examDate).slice(0, 10),
    examLabel: String(row.exam_label ?? ''),
    passThreshold: Number(row.pass_threshold) || DEFAULT_APP_SETTINGS.passThreshold,
  };
}

/**
 * Global settings (single row, id = 1). Deduplicated per request.
 * Falls back to defaults when the table is missing (migration docs/sql/app_settings.sql not run).
 */
export const getAppSettings = cache(async (): Promise<AppSettings> => {
  const { data, error } = await getSupabaseClient()
    .from('app_settings')
    .select('exam_level, exam_date, exam_label, pass_threshold')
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
      updated_at: new Date().toISOString(),
      updated_by: updatedBy,
    })
    .select('exam_level, exam_date, exam_label, pass_threshold')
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
