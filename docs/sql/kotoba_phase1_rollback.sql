-- ============================================================
-- Rollback Kotoba Master — Fase 1
-- Hanya aman SEBELUM Fase 3 (sebelum riwayat di-remap dan web membaca tabel baru).
-- Pencabutan EXECUTE dari anon/authenticated sengaja TIDAK dikembalikan.
-- ============================================================
begin;

drop function if exists public.load_kotoba_id_map(jsonb);
drop function if exists public.finalize_kotoba_push(uuid, int);
drop function if exists public.upsert_kotoba_batch(uuid, jsonb);
drop function if exists public.start_kotoba_push();

drop index if exists public.idx_attempts_user_lesson;
drop index if exists public.idx_fc_attempts_user_lesson;
alter table public.attempts           drop column if exists lesson_id;
alter table public.flashcard_attempts drop column if exists lesson_id;
alter table public.user_card_state    drop column if exists source_lesson_id;

drop table if exists public.kotoba_questions;
drop table if exists public.kotoba_id_map;
drop table if exists public.kotoba;
drop table if exists public.kotoba_push_runs;

drop function if exists public.make_kotoba_id(text, text);
drop function if exists public.kotoba_norm(text);

-- Course N5/N4/N3/N1 hanya dihapus kalau belum punya lesson.
delete from public.courses c
where c.code in ('N5', 'N4', 'N3', 'N1')
  and not exists (select 1 from public.lessons l where l.course_id = c.id);

commit;
