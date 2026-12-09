import { requireAdmin, jsonError } from '@/server/apiGuards';
import { resolveReports, saveKotobaEdit, unlockKotoba } from '@/server/supabase/contentAdmin';
import { KOTOBA_SECTIONS } from '@/lib/contentReports';

const SECTION_KEYS = KOTOBA_SECTIONS.map((s) => s.key) as string[];

function text(value: unknown, label: string, max: number, required = false) {
  const out = String(value ?? '').trim();
  if (required && !out) throw new Error(`${label} wajib diisi.`);
  if (out.length > max) throw new Error(`${label} maksimal ${max} karakter.`);
  return out;
}

/**
 * POST { action: 'edit', id, word, reading, meaning, flashcardMeaning, explanation, questions[], resolveReports? }
 * POST { action: 'unlock', id }
 * Admins only.
 */
export async function POST(request: Request) {
  const profile = await requireAdmin();
  if (profile instanceof Response) return profile;
  try {
    const body = await request.json() as Record<string, unknown>;
    const id = text(body.id, 'ID', 300, true);

    if (body.action === 'unlock') {
      await unlockKotoba(id);
      return Response.json({ ok: true });
    }
    if (body.action !== 'edit') return jsonError('Aksi tidak dikenal.', 400);

    const word = text(body.word, 'Kotoba', 200, true);
    const reading = text(body.reading, 'Cara baca', 200, true);
    const meaning = text(body.meaning, 'Arti', 1000, true);
    const rawQuestions = Array.isArray(body.questions) ? body.questions as Array<Record<string, unknown>> : [];
    const questions = rawQuestions
      .filter((q) => SECTION_KEYS.includes(String(q.section)))
      .map((q) => {
        const section = String(q.section);
        const label = KOTOBA_SECTIONS.find((s) => s.key === section)?.label ?? section;
        // Same derivation as the sheet push: Arti always asks the word and expects the meaning.
        const prompt = section === 'arti' ? word : text(q.prompt, `${label}: soal`, 2000, true);
        const correct = section === 'arti' ? meaning : text(q.correct, `${label}: jawaban benar`, 1000, true);
        return {
          section,
          prompt,
          correct,
          wrong1: text(q.wrong1, `${label}: salah 1`, 1000, true),
          wrong2: text(q.wrong2, `${label}: salah 2`, 1000, true),
          wrong3: text(q.wrong3, `${label}: salah 3`, 1000, true),
          explCorrect: text(q.explCorrect, `${label}: penjelasan`, 3000),
          explWrong1: text(q.explWrong1, `${label}: penjelasan salah 1`, 3000),
          explWrong2: text(q.explWrong2, `${label}: penjelasan salah 2`, 3000),
          explWrong3: text(q.explWrong3, `${label}: penjelasan salah 3`, 3000),
        };
      });

    await saveKotobaEdit({
      id,
      word,
      reading,
      meaning,
      flashcardMeaning: text(body.flashcardMeaning, 'Arti flashcard', 1000),
      explanation: text(body.explanation, 'Penjelasan', 3000),
      questions,
      by: profile.username,
    });
    const closed = body.resolveReports === true
      ? await resolveReports({ kotobaId: id, status: 'resolved', by: profile.username, note: 'Diperbaiki di Editor Kotoba' })
      : 0;
    return Response.json({ ok: true, closedReports: closed });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonError(message.replace(/^(MISSING_FIELD|DUPLICATE|NOT_FOUND): /, ''), 400);
  }
}
