import 'server-only';

import { getRuntimeProfile, type RuntimeProfile } from './runtimeUser';

export function writesEnabled() {
  return String(process.env.ENABLE_PERSONAL_WRITES || '').toLowerCase() === 'true';
}

export function jsonError(error: string, status: number) {
  return Response.json({ ok: false, error }, { status });
}

/** Signed-in profile, or a ready-made 401/503 response. */
export async function requireUser(): Promise<RuntimeProfile | Response> {
  if (!writesEnabled()) return jsonError('WRITE_DISABLED', 503);
  try {
    return await getRuntimeProfile();
  } catch {
    return jsonError('AUTH_REQUIRED', 401);
  }
}

/** Admin profile, or a ready-made 401/403/503 response. */
export async function requireAdmin(): Promise<RuntimeProfile | Response> {
  const profile = await requireUser();
  if (profile instanceof Response) return profile;
  return profile.role === 'admin' ? profile : jsonError('FORBIDDEN', 403);
}
