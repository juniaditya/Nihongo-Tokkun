-- ============================================================
-- Kotoba Master — Fase 2
--  1. RPC abort_kotoba_push (baru)
--  2. upsert_kotoba_batch: soal Cara Baca boleh memakai Soal/Benar opsional
--     (kolom L–M di Kotoba Master); kosong = Kotoba / Cara Baca seperti sebelumnya.
-- ============================================================
-- Bagian 1: RPC abort_kotoba_push
-- Menutup run push yang gagal, supaya push berikutnya tidak menunggu 30 menit
-- karena PUSH_IN_PROGRESS. Tidak menonaktifkan kotoba apa pun.
-- Aman dijalankan berulang (create or replace).
-- ============================================================
begin;

create or replace function public.abort_kotoba_push(p_run_id uuid, p_reason text default null)
returns boolean
language plpgsql
set search_path = pg_catalog
as $$
begin
  update public.kotoba_push_runs
  set finished_at = now(),
      stats = jsonb_build_object('aborted', true, 'reason', left(coalesce(p_reason, ''), 500))
  where run_id = p_run_id and finished_at is null;
  return found;
end;
$$;

revoke execute on function public.abort_kotoba_push(uuid, text) from public, anon, authenticated;
grant  execute on function public.abort_kotoba_push(uuid, text) to service_role;

-- Bagian 2: upsert_kotoba_batch (isi sama dengan Fase 1 kecuali cabang cara_baca)
create or replace function public.upsert_kotoba_batch(p_run_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_item       record;
  v            jsonb;
  v_rownum     int;
  v_word       text;
  v_reading    text;
  v_meaning    text;
  v_level      text;
  v_lesson_no  int;
  v_course_id  uuid;
  v_lesson_id  uuid;
  v_id         text;
  v_natural_id text;
  v_hash       text;
  v_existing   public.kotoba%rowtype;
  v_owner      record;
  v_section    text;
  q            jsonb;
  v_prompt     text;
  v_correct    text;
  v_active     boolean;
  v_inserted   int := 0;
  v_updated    int := 0;
  v_unchanged  int := 0;
  v_ids        jsonb := '[]'::jsonb;
  v_errors     jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.kotoba_push_runs where run_id = p_run_id and finished_at is null) then
    raise exception 'INVALID_RUN: run % tidak ada atau sudah selesai.', p_run_id;
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'INVALID_PAYLOAD: p_rows harus array.';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'INVALID_PAYLOAD: maksimal 1000 baris per batch.';
  end if;

  for v_item in select value, ordinality from jsonb_array_elements(p_rows) with ordinality loop
    v := v_item.value;
    v_rownum := coalesce((v->>'row')::int, v_item.ordinality::int);
    begin
      v_word      := public.kotoba_norm(v->>'word');
      v_reading   := public.kotoba_norm(v->>'reading');
      v_meaning   := btrim(coalesce(v->>'meaning', ''));
      v_level     := upper(btrim(coalesce(v->>'level', '')));
      v_lesson_no := nullif(btrim(coalesce(v->>'lesson', '')), '')::int;

      if v_word = '' or v_reading = '' or v_meaning = '' then
        raise exception using errcode = 'P0001', message = 'MISSING_FIELD: Kotoba, Cara Baca, dan Arti wajib diisi.';
      end if;
      if v_level not in ('N5', 'N4', 'N3', 'N2', 'N1') then
        raise exception using errcode = 'P0001', message = 'INVALID_LEVEL: Level harus N5–N1.';
      end if;
      if v_lesson_no is null or v_lesson_no < 1 then
        raise exception using errcode = 'P0001', message = 'INVALID_LESSON: Lesson harus angka >= 1.';
      end if;

      v_natural_id := public.make_kotoba_id(v_word, v_reading);
      v_id := coalesce(nullif(btrim(coalesce(v->>'id', '')), ''), v_natural_id);

      select * into v_existing from public.kotoba where id = v_id;
      if found and v_existing.source = 'admin' then
        raise exception using errcode = 'P0001',
          message = 'ID_OWNED_BY_ADMIN: ' || v_id || ' adalah Kotoba Kalimat (admin), bukan baris sheet.';
      end if;
      if found and v_existing.last_push_run = p_run_id then
        raise exception using errcode = 'P0001',
          message = 'DUPLICATE_IN_SHEET: ' || v_id || ' sudah muncul di baris lain pada push ini.';
      end if;
      if not found and v_id <> v_natural_id then
        raise exception using errcode = 'P0001',
          message = 'UNKNOWN_ID: ID ' || v_id || ' tidak ada di database. Kosongkan kolom ID agar dibuat otomatis.';
      end if;

      select k.id, c.code as level, l.lesson_number, k.source into v_owner
      from public.kotoba k
      join public.lessons l on l.id = k.lesson_id
      join public.courses c on c.id = l.course_id
      where k.word = v_word and k.reading = v_reading and k.id <> v_id;
      if found then
        raise exception using errcode = 'P0001',
          message = 'DUPLICATE: ' || v_word || '（' || v_reading || '）sudah ada sebagai ' || v_owner.id
                    || ' di ' || v_owner.level || ' Lesson ' || v_owner.lesson_number
                    || case when v_owner.source = 'admin' then ' (Kotoba Kalimat)' else '' end || '.';
      end if;

      select id into v_course_id from public.courses where code = v_level;
      insert into public.lessons (course_id, category, lesson_number)
      values (v_course_id, 'kotoba', v_lesson_no)
      on conflict (course_id, category, lesson_number) do nothing;
      select id into v_lesson_id from public.lessons
      where course_id = v_course_id and category = 'kotoba' and lesson_number = v_lesson_no;

      -- Hash isi saja; nomor baris & ID tidak ikut supaya geser baris tidak dianggap perubahan.
      v_hash := md5((v - 'row' - 'id')::text);

      if v_existing.id is not null and v_existing.content_hash = v_hash then
        update public.kotoba
        set last_push_run = p_run_id, sort_order = v_rownum, is_active = true
        where id = v_id;
        v_unchanged := v_unchanged + 1;
      else
        insert into public.kotoba as k (
          id, lesson_id, source, sort_order, word, reading, meaning,
          flashcard_meaning, explanation, is_active, content_hash, last_push_run
        ) values (
          v_id, v_lesson_id, 'sheet', v_rownum, v_word, v_reading, v_meaning,
          nullif(btrim(coalesce(v->>'flashcard_meaning', '')), ''),
          nullif(btrim(coalesce(v->>'explanation', '')), ''),
          true, v_hash, p_run_id
        )
        on conflict (id) do update set
          lesson_id = excluded.lesson_id, sort_order = excluded.sort_order,
          word = excluded.word, reading = excluded.reading, meaning = excluded.meaning,
          flashcard_meaning = excluded.flashcard_meaning, explanation = excluded.explanation,
          is_active = true, content_hash = excluded.content_hash,
          last_push_run = excluded.last_push_run, updated_at = now();

        foreach v_section in array array['arti', 'cara_baca', 'penggunaan', 'yohou', 'ruigigo'] loop
          q := coalesce(v->v_section, '{}'::jsonb);
          if v_section = 'arti' then
            v_prompt := v_word;  v_correct := v_meaning;
          elsif v_section = 'cara_baca' then
            -- Soal/Benar opsional: soal boleh menanyakan bagian kata (個性を伸ばす → 伸ばす / のばす).
            v_prompt  := coalesce(nullif(btrim(coalesce(q->>'prompt', '')), ''), v_word);
            v_correct := coalesce(nullif(btrim(coalesce(q->>'correct', '')), ''), v_reading);
          else
            v_prompt := btrim(coalesce(q->>'prompt', ''));
            v_correct := btrim(coalesce(q->>'correct', ''));
          end if;

          v_active := v_prompt <> '' and v_correct <> ''
                  and btrim(coalesce(q->>'wrong1', '')) <> ''
                  and btrim(coalesce(q->>'wrong2', '')) <> ''
                  and btrim(coalesce(q->>'wrong3', '')) <> '';

          if v_active then
            insert into public.kotoba_questions (
              id, kotoba_id, section, prompt, correct, wrong1, wrong2, wrong3,
              expl_correct, expl_wrong1, expl_wrong2, expl_wrong3, is_active
            ) values (
              v_id || ':' || v_section, v_id, v_section, v_prompt, v_correct,
              btrim(q->>'wrong1'), btrim(q->>'wrong2'), btrim(q->>'wrong3'),
              btrim(coalesce(q->>'expl_correct', '')), btrim(coalesce(q->>'expl_wrong1', '')),
              btrim(coalesce(q->>'expl_wrong2', '')), btrim(coalesce(q->>'expl_wrong3', '')),
              true
            )
            on conflict (id) do update set
              prompt = excluded.prompt, correct = excluded.correct,
              wrong1 = excluded.wrong1, wrong2 = excluded.wrong2, wrong3 = excluded.wrong3,
              expl_correct = excluded.expl_correct, expl_wrong1 = excluded.expl_wrong1,
              expl_wrong2 = excluded.expl_wrong2, expl_wrong3 = excluded.expl_wrong3,
              is_active = true, updated_at = now();
          else
            update public.kotoba_questions
            set is_active = false, updated_at = now()
            where id = v_id || ':' || v_section and is_active;
          end if;
        end loop;

        if v_existing.id is null then v_inserted := v_inserted + 1; else v_updated := v_updated + 1; end if;
      end if;

      v_ids := v_ids || jsonb_build_object('row', v_rownum, 'id', v_id);
      v_existing := null;
    exception when others then
      v_existing := null;
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'code', sqlstate, 'message', sqlerrm);
    end;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted, 'updated', v_updated, 'unchanged', v_unchanged,
    'ids', v_ids, 'errors', v_errors
  );
end;
$$;

revoke execute on function public.upsert_kotoba_batch(uuid, jsonb) from public, anon, authenticated;
grant  execute on function public.upsert_kotoba_batch(uuid, jsonb) to service_role;

commit;
