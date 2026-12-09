-- =====================================================================
-- Fase 4: attempt dan status kartu menyimpan lesson_id (UUID).
--
-- Web app sekarang mengenali lesson lewat lessons.id, bukan
-- kategori + nomor (N1 Lesson 1 dan N2 Lesson 1 punya nomor sama).
-- Server mengirim p_attempt.lesson_id dan p_card_states[].source_lesson_id.
--
-- Perubahan (kompatibel mundur: kalau field tidak dikirim, nilainya NULL):
--   save_quiz_attempt_v3      -> attempts.lesson_id
--   save_flashcard_attempt_v3 -> flashcard_attempts.lesson_id,
--                                user_card_state.source_lesson_id
--
-- Fungsi diubah dengan menyunting definisi yang sedang hidup
-- (pg_get_functiondef + regexp_replace). Setiap pola wajib cocok tepat
-- sekali; kalau tidak, migrasi gagal dan tidak ada yang berubah.
-- Grant tetap (CREATE OR REPLACE mempertahankan ACL).
-- =====================================================================

-- Ganti pola yang harus muncul tepat sekali.
create or replace function pg_temp.patch_once(p_def text, p_pattern text, p_replacement text, p_label text)
returns text language plpgsql as $$
declare
  v_count int;
begin
  select count(*) into v_count from regexp_matches(p_def, p_pattern, 'g');
  if v_count <> 1 then
    raise exception 'PATCH_FAILED [%]: pola cocok % kali (harus 1)', p_label, v_count;
  end if;
  return regexp_replace(p_def, p_pattern, p_replacement);
end
$$;

do $mig$
declare
  v_def text;
begin
  -- ---------- save_quiz_attempt_v3 ----------
  v_def := pg_get_functiondef('public.save_quiz_attempt_v3(jsonb, jsonb)'::regprocedure);
  if position('lesson_id' in v_def) = 0 then
    v_def := pg_temp.patch_once(v_def,
      'skor, client_attempt_key(\s*\)\s*values)',
      'skor, client_attempt_key, lesson_id\1',
      'quiz:columns');
    v_def := pg_temp.patch_once(v_def,
      '(p_attempt->>''client_attempt_key'')(\s*\);)',
      '\1,
    nullif(p_attempt->>''lesson_id'', '''')::uuid\2',
      'quiz:values');
    execute v_def;
  end if;

  -- ---------- save_flashcard_attempt_v3 ----------
  v_def := pg_get_functiondef('public.save_flashcard_attempt_v3(jsonb, jsonb, jsonb)'::regprocedure);
  if position('lesson_id' in v_def) = 0 then
    v_def := pg_temp.patch_once(v_def,
      'skor, client_attempt_key(\s*\)\s*values)',
      'skor, client_attempt_key, lesson_id\1',
      'flash:columns');
    v_def := pg_temp.patch_once(v_def,
      '(p_attempt->>''client_attempt_key'')(\s*\);)',
      '\1,
    nullif(p_attempt->>''lesson_id'', '''')::uuid\2',
      'flash:values');
    v_def := pg_temp.patch_once(v_def,
      'last_rating, state_version, updated_at(\s*\)\s*values)',
      'last_rating, state_version, updated_at, source_lesson_id\1',
      'state:columns');
    v_def := pg_temp.patch_once(v_def,
      '(\(v_elem->>''last_rating''\)::smallint,\s*1,\s*now\(\))(\s*\);)',
      '\1,
            nullif(v_elem->>''source_lesson_id'', '''')::uuid\2',
      'state:values');
    v_def := pg_temp.patch_once(v_def,
      '(updated_at = now\(\))(\s*where username = v_username)',
      '\1,
          source_lesson_id = coalesce(nullif(v_elem->>''source_lesson_id'', '''')::uuid, public.user_card_state.source_lesson_id)\2',
      'state:update');
    execute v_def;
  end if;
end
$mig$;

-- Verifikasi:
-- select proname, position('lesson_id' in pg_get_functiondef(oid)) > 0 as patched
-- from pg_proc where proname in ('save_quiz_attempt_v3','save_flashcard_attempt_v3');
