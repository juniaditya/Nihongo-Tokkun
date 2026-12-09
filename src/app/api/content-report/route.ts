import { requireUser, jsonError } from '@/server/apiGuards';
import { createContentReport } from '@/server/supabase/contentAdmin';
import { REPORT_NOTE_MAX, isReportReason, type ReportContext } from '@/lib/contentReports';

const CONTEXTS: ReportContext[] = ['quiz', 'flashcard', 'review'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST { sourceId, lessonId?, context, reason, note? } — any signed-in user. */
export async function POST(request: Request) {
  const profile = await requireUser();
  if (profile instanceof Response) return profile;
  try {
    const body = await request.json() as Record<string, unknown>;
    const sourceId = String(body.sourceId ?? '').trim();
    const lessonId = String(body.lessonId ?? '').trim();
    const context = String(body.context ?? '') as ReportContext;
    const reason = String(body.reason ?? '');
    const note = String(body.note ?? '').trim();
    if (!sourceId || sourceId.length > 300) return jsonError('Soal/kartu tidak dikenal.', 400);
    if (!CONTEXTS.includes(context)) return jsonError('Konteks tidak dikenal.', 400);
    if (!isReportReason(reason)) return jsonError('Pilih alasan laporan.', 400);
    if (note.length > REPORT_NOTE_MAX) return jsonError(`Catatan maksimal ${REPORT_NOTE_MAX} karakter.`, 400);
    if (reason === 'lainnya' && !note) return jsonError('Tulis catatan untuk alasan "Lainnya".', 400);

    const result = await createContentReport({
      username: profile.username,
      sourceId,
      lessonId: UUID.test(lessonId) ? lessonId : null,
      context,
      reason,
      note,
    });
    return Response.json({ ok: true, duplicate: result.duplicate });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : String(error), 500);
  }
}
