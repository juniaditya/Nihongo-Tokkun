-- ============================================================
-- Kotoba Master — Fase 3: sinkron ke tabel lama + remap riwayat
--
-- Web app masih membaca questions / question_options / flashcards. Daripada mengubah
-- web app dulu, tabel kotoba baru menjadi sumber kebenaran dan isinya disalin ke tabel
-- lama dengan ID baru (Kotoba_<kata>_<baca>:<section> dan :card). Tidak ada tabel
-- riwayat yang mereferensikan questions.id / flashcards.id (dicek 2026-12-09), jadi
-- baris lama aman diganti.
--
-- 1. sync_kotoba_legacy(from, to)  dipanggil Apps Script per rentang lesson setelah push.
-- 2. remap_kotoba_history()        dipanggil setelah Upload IdMap (idempoten).
-- ============================================================
begin;

-- ------------------------------------------------------------
-- 1. Sinkron tabel kotoba → tabel lama, untuk lesson kotoba bernomor from..to.
--    Lesson yang tidak punya baris di tabel kotoba (mis. Lesson 19) tidak disentuh.
-- ------------------------------------------------------------
create or replace function public.sync_kotoba_legacy(p_from_lesson int default 1, p_to_lesson int default 100000)
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_lessons   uuid[];
  v_q_del     int := 0;
  v_q_up      int := 0;
  v_o_up      int := 0;
  v_c_del     int := 0;
  v_c_up      int := 0;
begin
  select array_agg(l.id) into v_lessons
  from public.lessons l
  where l.category = 'kotoba'
    and l.lesson_number between p_from_lesson and p_to_lesson
    and exists (select 1 from public.kotoba k where k.lesson_id = l.id);
  if v_lessons is null then
    return jsonb_build_object('lessons', 0);
  end if;

  -- Soal: hapus yang tidak ada lagi, lalu upsert berdasarkan source_id.
  delete from public.questions q
  where q.lesson_id = any(v_lessons)
    and not exists (
      select 1 from public.kotoba_questions kq
      join public.kotoba k on k.id = kq.kotoba_id
      where kq.id = q.source_id and kq.is_active and k.is_active and k.lesson_id = q.lesson_id
    );
  get diagnostics v_q_del = row_count;

  insert into public.questions as q (source_id, lesson_id, section, prompt, question_index, source_row)
  select kq.id, k.lesson_id, kq.section, kq.prompt,
         (row_number() over (partition by k.lesson_id, kq.section order by k.sort_order, k.id) - 1)::int,
         greatest(k.sort_order, 3)
  from public.kotoba_questions kq
  join public.kotoba k on k.id = kq.kotoba_id
  where kq.is_active and k.is_active and k.lesson_id = any(v_lessons)
  on conflict (source_id) do update set
    lesson_id = excluded.lesson_id, section = excluded.section, prompt = excluded.prompt,
    question_index = excluded.question_index, source_row = excluded.source_row
  where (q.lesson_id, q.section, q.prompt, q.question_index, q.source_row)
        is distinct from (excluded.lesson_id, excluded.section, excluded.prompt, excluded.question_index, excluded.source_row);
  get diagnostics v_q_up = row_count;

  -- Opsi: indeks 0 = jawaban benar, 1–3 = salah (konvensi lama).
  insert into public.question_options as o (question_id, option_index, text, is_correct, explanation)
  select q.id, x.idx, x.txt, x.idx = 0, x.ex
  from public.kotoba_questions kq
  join public.questions q on q.source_id = kq.id
  cross join lateral (values
    (0, kq.correct, kq.expl_correct),
    (1, kq.wrong1,  kq.expl_wrong1),
    (2, kq.wrong2,  kq.expl_wrong2),
    (3, kq.wrong3,  kq.expl_wrong3)
  ) as x(idx, txt, ex)
  where q.lesson_id = any(v_lessons) and kq.is_active
  on conflict (question_id, option_index) do update set
    text = excluded.text, is_correct = excluded.is_correct, explanation = excluded.explanation
  where (o.text, o.is_correct, o.explanation) is distinct from (excluded.text, excluded.is_correct, excluded.explanation);
  get diagnostics v_o_up = row_count;

  -- Flashcard: latihan (sheet) dan kotoba_kalimat (admin).
  -- Kartu lama kk-… baru dihapus setelah dipetakan di kotoba_id_map (migrasi Kalimat).
  delete from public.flashcards f
  where f.lesson_id = any(v_lessons)
    and (f.section in ('latihan', 'flashcard')
         or f.source_id like 'Kotoba\_%'
         or exists (select 1 from public.kotoba_id_map m where m.old_id = f.source_id))
    and not exists (
      select 1 from public.kotoba k
      where k.id || ':card' = f.source_id and k.is_active and k.lesson_id = f.lesson_id
    );
  get diagnostics v_c_del = row_count;

  insert into public.flashcards as f (source_id, lesson_id, section, front, back)
  select k.id || ':card', k.lesson_id,
         case when k.source = 'admin' then 'kotoba_kalimat' else 'latihan' end,
         jsonb_build_object('depan', k.word),
         jsonb_build_object('arti', coalesce(k.flashcard_meaning, k.meaning),
                            'hiragana', k.reading,
                            'penjelasan', coalesce(k.explanation, ''))
  from public.kotoba k
  where k.is_active and k.lesson_id = any(v_lessons)
  on conflict (source_id) do update set
    lesson_id = excluded.lesson_id, section = excluded.section, front = excluded.front, back = excluded.back
  where (f.lesson_id, f.section, f.front, f.back)
        is distinct from (excluded.lesson_id, excluded.section, excluded.front, excluded.back);
  get diagnostics v_c_up = row_count;

  return jsonb_build_object(
    'lessons', array_length(v_lessons, 1),
    'questions_deleted', v_q_del, 'questions_upserted', v_q_up, 'options_upserted', v_o_up,
    'cards_deleted', v_c_del, 'cards_upserted', v_c_up
  );
end;
$$;

-- ------------------------------------------------------------
-- 2. Remap riwayat ID lama → ID baru (idempoten, aman diulang).
-- ------------------------------------------------------------
create or replace function public.remap_kotoba_history()
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_ans      int := 0;
  v_fc       int := 0;
  v_ucs_del  int := 0;
  v_ucs      int := 0;
  v_ucs_les  int := 0;
  v_att      int := 0;
  v_fatt     int := 0;
begin
  update public.answer_history h set question_source_id = m.new_id
  from public.kotoba_id_map m where h.question_source_id = m.old_id;
  get diagnostics v_ans = row_count;

  update public.flashcard_history h set card_id = m.new_id
  from public.kotoba_id_map m where h.card_id = m.old_id;
  get diagnostics v_fc = row_count;

  -- Beberapa kartu lama bisa jatuh ke kartu baru yang sama (kata ganda yang digabung).
  -- Per (user, kartu baru) simpan status FSRS yang paling baru direview.
  with cand as (
    select s.id, s.username, coalesce(m.new_id, s.card_id) as tgt, s.last_reviewed_at
    from public.user_card_state s
    left join public.kotoba_id_map m on m.old_id = s.card_id
    where s.source_type = 'course_kotoba'
      and (m.old_id is not null or s.card_id like 'Kotoba\_%')
  ), ranked as (
    select id, row_number() over (partition by username, tgt order by last_reviewed_at desc nulls last, id) as rn
    from cand
  )
  delete from public.user_card_state s using ranked r where s.id = r.id and r.rn > 1;
  get diagnostics v_ucs_del = row_count;

  update public.user_card_state s set card_id = m.new_id
  from public.kotoba_id_map m
  where s.card_id = m.old_id and s.source_type = 'course_kotoba';
  get diagnostics v_ucs = row_count;

  update public.user_card_state s
  set source_lesson_id = k.lesson_id, source_nomor = l.lesson_number
  from public.kotoba k join public.lessons l on l.id = k.lesson_id
  where s.source_type = 'course_kotoba' and s.card_id = k.id || ':card'
    and (s.source_lesson_id is distinct from k.lesson_id or s.source_nomor is distinct from l.lesson_number);
  get diagnostics v_ucs_les = row_count;

  -- Semua attempt lama adalah N2 (level lain belum ada sebelum Fase 4).
  update public.attempts a set lesson_id = l.id
  from public.lessons l join public.courses c on c.id = l.course_id
  where a.lesson_id is null and c.code = 'N2' and l.category = a.kategori and l.lesson_number = a.nomor;
  get diagnostics v_att = row_count;

  update public.flashcard_attempts a set lesson_id = l.id
  from public.lessons l join public.courses c on c.id = l.course_id
  where a.lesson_id is null and c.code = 'N2' and l.category = a.kategori and l.lesson_number = a.nomor;
  get diagnostics v_fatt = row_count;

  return jsonb_build_object(
    'answer_history', v_ans, 'flashcard_history', v_fc,
    'card_state_merged', v_ucs_del, 'card_state', v_ucs, 'card_state_lesson', v_ucs_les,
    'attempts_lesson', v_att, 'flashcard_attempts_lesson', v_fatt
  );
end;
$$;

revoke execute on function public.sync_kotoba_legacy(int, int) from public, anon, authenticated;
revoke execute on function public.remap_kotoba_history()        from public, anon, authenticated;
grant  execute on function public.sync_kotoba_legacy(int, int) to service_role;
grant  execute on function public.remap_kotoba_history()        to service_role;

commit;
