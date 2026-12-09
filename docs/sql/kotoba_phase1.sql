-- ============================================================
-- Kotoba Master — Fase 1 (aditif)
-- Lihat docs/KOTOBA_MIGRATION_PLAN.md
--
-- Aman dijalankan di production:
--   * hanya membuat tabel/fungsi/kolom baru (kolom baru nullable)
--   * tidak mengubah atau menghapus data lama
--   * web app belum membaca tabel baru sampai Fase 4
-- Pengecualian yang disengaja: bagian 0 mengencangkan keamanan dua RPC write lama.
--
-- Jalankan sekali di Supabase SQL Editor. Seluruh file berjalan dalam satu transaksi.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 0. Keamanan RPC write lama
--    Next.js dan Apps Script memanggil keduanya dengan secret key (service_role),
--    jadi anon/authenticated tidak butuh EXECUTE.
-- ------------------------------------------------------------
alter function public.save_quiz_attempt_v3(jsonb, jsonb) set search_path = pg_catalog;

revoke execute on function public.save_quiz_attempt_v3(jsonb, jsonb)             from public, anon, authenticated;
revoke execute on function public.save_flashcard_attempt_v3(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant  execute on function public.save_quiz_attempt_v3(jsonb, jsonb)             to service_role;
grant  execute on function public.save_flashcard_attempt_v3(jsonb, jsonb, jsonb) to service_role;

-- ------------------------------------------------------------
-- 1. Level
-- ------------------------------------------------------------
insert into public.courses (code, name, is_active) values
  ('N5', 'JLPT N5', true),
  ('N4', 'JLPT N4', true),
  ('N3', 'JLPT N3', true),
  ('N1', 'JLPT N1', true)
on conflict (code) do nothing;

-- ------------------------------------------------------------
-- 2. Normalisasi & ID (satu-satunya sumber ID kotoba)
-- ------------------------------------------------------------
create or replace function public.kotoba_norm(p text)
returns text
language sql immutable parallel safe
set search_path = pg_catalog
as $$
  select regexp_replace(normalize(coalesce(p, ''), NFKC), '\s+', '', 'g')
$$;

create or replace function public.make_kotoba_id(p_word text, p_reading text)
returns text
language sql immutable parallel safe
set search_path = pg_catalog
as $$
  select 'Kotoba_' || public.kotoba_norm(p_word) || '_' || public.kotoba_norm(p_reading)
$$;

-- ------------------------------------------------------------
-- 3. Tabel baru
-- ------------------------------------------------------------
create table public.kotoba_push_runs (
  run_id          uuid primary key default gen_random_uuid(),
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  stats           jsonb
);

create table public.kotoba (
  id                text primary key,                       -- 'Kotoba_晴れる_はれる'
  lesson_id         uuid not null references public.lessons(id),
  source            text not null check (source in ('sheet', 'admin')),
  sort_order        int  not null default 0,
  word              text not null check (word <> ''),
  reading           text not null check (reading <> ''),
  meaning           text not null check (meaning <> ''),
  flashcard_meaning text,
  explanation       text,
  is_active         boolean not null default true,
  content_hash      text not null,
  last_push_run     uuid references public.kotoba_push_runs(run_id),
  created_by        uuid references public.profiles(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint kotoba_word_reading_uniq unique (word, reading)
);
create index kotoba_lesson_idx on public.kotoba (lesson_id, sort_order) where is_active;

create table public.kotoba_questions (
  id           text primary key,                            -- 'Kotoba_晴れる_はれる:yohou'
  kotoba_id    text not null references public.kotoba(id) on update cascade on delete cascade,
  section      text not null check (section in ('arti', 'cara_baca', 'penggunaan', 'yohou', 'ruigigo')),
  prompt       text not null,
  correct      text not null,
  wrong1       text not null,
  wrong2       text not null,
  wrong3       text not null,
  expl_correct text not null default '',
  expl_wrong1  text not null default '',
  expl_wrong2  text not null default '',
  expl_wrong3  text not null default '',
  is_active    boolean not null default true,
  updated_at   timestamptz not null default now(),
  constraint kotoba_questions_uniq unique (kotoba_id, section),
  constraint kotoba_questions_id_shape check (id = kotoba_id || ':' || section)
);
create index kotoba_questions_kotoba_idx on public.kotoba_questions (kotoba_id) where is_active;

create table public.kotoba_id_map (
  old_id     text primary key,                              -- 'arti-6b7d1054', 'latihan-…', 'kk-…'
  new_id     text not null,                                 -- 'Kotoba_…:arti', 'Kotoba_…:card'
  created_at timestamptz not null default now()
);
create index kotoba_id_map_new_idx on public.kotoba_id_map (new_id);

alter table public.kotoba           enable row level security;
alter table public.kotoba_questions enable row level security;
alter table public.kotoba_id_map    enable row level security;
alter table public.kotoba_push_runs enable row level security;
-- Sengaja tanpa policy: hanya service_role (server) yang membaca/menulis.

-- ------------------------------------------------------------
-- 4. Kolom lesson di tabel riwayat (nullable; diisi Fase 3/4)
-- ------------------------------------------------------------
alter table public.attempts           add column lesson_id        uuid references public.lessons(id);
alter table public.flashcard_attempts add column lesson_id        uuid references public.lessons(id);
alter table public.user_card_state    add column source_lesson_id uuid references public.lessons(id);

create index idx_attempts_user_lesson    on public.attempts (username, lesson_id);
create index idx_fc_attempts_user_lesson on public.flashcard_attempts (username, lesson_id);

-- ------------------------------------------------------------
-- 5. RPC push
-- ------------------------------------------------------------

-- 5a. start: tolak kalau masih ada push lain yang belum selesai (< 30 menit).
create or replace function public.start_kotoba_push()
returns uuid
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_run uuid;
begin
  perform pg_advisory_xact_lock(hashtext('kotoba_push'));
  if exists (
    select 1 from public.kotoba_push_runs
    where finished_at is null and started_at > now() - interval '30 minutes'
  ) then
    raise exception 'PUSH_IN_PROGRESS: masih ada push kotoba lain yang berjalan.';
  end if;
  insert into public.kotoba_push_runs default values returning run_id into v_run;
  return v_run;
end;
$$;

-- 5b. batch upsert.
-- p_rows: array objek, satu per baris sheet:
-- {
--   "row": 5, "id": "" | "Kotoba_…", "level": "N2", "lesson": 3,
--   "word": "…", "reading": "…", "meaning": "…", "flashcard_meaning": "…", "explanation": "…",
--   "arti":       { "wrong1": "", "wrong2": "", "wrong3": "" },
--   "cara_baca":  { "wrong1": "", "wrong2": "", "wrong3": "" },
--   "penggunaan": { "prompt": "", "correct": "", "wrong1": "", "wrong2": "", "wrong3": "",
--                   "expl_correct": "", "expl_wrong1": "", "expl_wrong2": "", "expl_wrong3": "" },
--   "yohou":      { …sama dengan penggunaan… },
--   "ruigigo":    { …sama dengan penggunaan… }
-- }
-- Per baris berjalan di subtransaksi: baris yang error tidak menggagalkan baris lain.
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
            v_prompt := v_word;  v_correct := v_reading;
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

-- 5c. finalize: nonaktifkan baris sheet yang tidak ikut di push ini.
-- p_expected_rows = jumlah baris valid yang dikirim Apps Script. Kalau jumlah baris yang
-- tersentuh run ini tidak sama, finalize menolak (melindungi dari push setengah jalan).
create or replace function public.finalize_kotoba_push(p_run_id uuid, p_expected_rows int)
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_touched     int;
  v_deactivated int;
  v_stats       jsonb;
begin
  perform 1 from public.kotoba_push_runs where run_id = p_run_id and finished_at is null for update;
  if not found then
    raise exception 'INVALID_RUN: run % tidak ada atau sudah selesai.', p_run_id;
  end if;

  select count(*) into v_touched from public.kotoba where last_push_run = p_run_id;
  if v_touched = 0 or v_touched <> p_expected_rows then
    raise exception 'FINALIZE_REFUSED: baris tersentuh % ≠ baris dikirim %. Tidak ada yang dinonaktifkan.',
      v_touched, p_expected_rows;
  end if;

  update public.kotoba
  set is_active = false, updated_at = now()
  where source = 'sheet' and is_active and last_push_run is distinct from p_run_id;
  get diagnostics v_deactivated = row_count;

  v_stats := jsonb_build_object('touched', v_touched, 'deactivated', v_deactivated);
  update public.kotoba_push_runs set finished_at = now(), stats = v_stats where run_id = p_run_id;
  return v_stats;
end;
$$;

-- 5d. upload peta ID lama → baru (Fase 3). Idempoten; konflik isi ditolak.
create or replace function public.load_kotoba_id_map(p_rows jsonb)
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_inserted int;
  v_conflict text;
begin
  select m.old_id into v_conflict
  from jsonb_to_recordset(p_rows) as r(old_id text, new_id text)
  join public.kotoba_id_map m on m.old_id = r.old_id and m.new_id <> r.new_id
  limit 1;
  if v_conflict is not null then
    raise exception 'ID_MAP_CONFLICT: % sudah dipetakan ke ID lain.', v_conflict;
  end if;

  insert into public.kotoba_id_map (old_id, new_id)
  select btrim(r.old_id), btrim(r.new_id)
  from jsonb_to_recordset(p_rows) as r(old_id text, new_id text)
  where coalesce(btrim(r.old_id), '') <> '' and coalesce(btrim(r.new_id), '') <> ''
  on conflict (old_id) do nothing;
  get diagnostics v_inserted = row_count;
  return jsonb_build_object('inserted', v_inserted);
end;
$$;

revoke execute on function public.start_kotoba_push()                  from public, anon, authenticated;
revoke execute on function public.upsert_kotoba_batch(uuid, jsonb)     from public, anon, authenticated;
revoke execute on function public.finalize_kotoba_push(uuid, int)      from public, anon, authenticated;
revoke execute on function public.load_kotoba_id_map(jsonb)            from public, anon, authenticated;
grant  execute on function public.start_kotoba_push()                  to service_role;
grant  execute on function public.upsert_kotoba_batch(uuid, jsonb)     to service_role;
grant  execute on function public.finalize_kotoba_push(uuid, int)      to service_role;
grant  execute on function public.load_kotoba_id_map(jsonb)            to service_role;

commit;

-- ============================================================
-- Verifikasi setelah dijalankan (read-only)
-- ============================================================
-- select code from courses order by code;                                  -- N1..N5
-- select public.make_kotoba_id(' 晴れる ', 'はれる');                       -- Kotoba_晴れる_はれる
-- select public.make_kotoba_id('ｳｯｶﾘ', 'ｳｯｶﾘ');                            -- Kotoba_ウッカリ_ウッカリ (NFKC)
-- select count(*) from kotoba;                                             -- 0
-- select grantee, routine_name from information_schema.role_routine_grants
--  where routine_name like 'save_%_v3' or routine_name like '%kotoba%' order by 2, 1;
--   -- harus hanya postgres / service_role
