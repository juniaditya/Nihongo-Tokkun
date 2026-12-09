import { getRuntimeProfile } from '@/server/runtimeUser';
import { getAvailableLevels, saveAppSettings, saveStudyLevel } from '@/server/supabase/settings';
import { isJlptLevel, parseAppSettingsInput } from '@/lib/settings';

function writesEnabled() {
  return String(process.env.ENABLE_PERSONAL_WRITES || '').toLowerCase() === 'true';
}

/**
 * POST { scope: 'user', studyLevel }                     — any signed-in user, own profile only
 * POST { scope: 'admin', examLevel, examDate, examLabel, passThreshold } — admins only
 */
export async function POST(request: Request) {
  if (!writesEnabled()) {
    return Response.json({ ok: false, error: 'WRITE_DISABLED' }, { status: 503 });
  }

  let profile;
  try {
    profile = await getRuntimeProfile();
  } catch {
    return Response.json({ ok: false, error: 'AUTH_REQUIRED' }, { status: 401 });
  }

  try {
    const payload = await request.json() as Record<string, unknown>;
    const scope = String(payload?.scope ?? '');

    if (scope === 'user') {
      const level = String(payload.studyLevel ?? '');
      if (!isJlptLevel(level)) throw new Error('Level tidak dikenal.');
      const available = await getAvailableLevels();
      if (!available.includes(level)) throw new Error(`Belum ada materi untuk level ${level}.`);
      await saveStudyLevel(profile.authUserId, level);
      return Response.json({ ok: true, studyLevel: level });
    }

    if (scope === 'admin') {
      if (profile.role !== 'admin') {
        return Response.json({ ok: false, error: 'FORBIDDEN' }, { status: 403 });
      }
      const settings = await saveAppSettings(parseAppSettingsInput(payload), profile.username);
      return Response.json({ ok: true, settings });
    }

    throw new Error('Scope pengaturan tidak dikenal.');
  } catch (error) {
    return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
