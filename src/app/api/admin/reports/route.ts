import { requireAdmin, jsonError } from '@/server/apiGuards';
import { resolveReports } from '@/server/supabase/contentAdmin';

/** POST { sourceIds: string[], status: 'resolved' | 'dismissed', note? } — admins only. */
export async function POST(request: Request) {
  const profile = await requireAdmin();
  if (profile instanceof Response) return profile;
  try {
    const body = await request.json() as Record<string, unknown>;
    const sourceIds = Array.isArray(body.sourceIds) ? body.sourceIds.map(String).filter(Boolean).slice(0, 200) : [];
    const status = body.status === 'dismissed' ? 'dismissed' : body.status === 'resolved' ? 'resolved' : null;
    if (!sourceIds.length || !status) return jsonError('Permintaan tidak lengkap.', 400);
    const closed = await resolveReports({ sourceIds, status, by: profile.username, note: String(body.note ?? '').slice(0, 500) });
    return Response.json({ ok: true, closed });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : String(error), 500);
  }
}
