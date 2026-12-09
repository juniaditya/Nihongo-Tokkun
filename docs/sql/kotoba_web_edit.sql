-- ============================================================
-- Kategori aktif + Red flag (laporan kesalahan) + Edit kotoba dari web
--
-- Aditif dan aman di production:
--   * kolom baru (default = perilaku sekarang), tabel baru, fungsi baru, 2 trigger
--   * TIDAK mengubah upsert_kotoba_batch / finalize_kotoba_push / sync_kotoba_legacy
--   * tidak mengubah data yang ada
--
-- Kunci baris: kotoba yang diedit dari web (web_edited_at terisi) tidak ditimpa
-- oleh "Push Semua" dari sheet. Push tetap menandai baris itu tersentuh
-- (last_push_run, sort_order, is_active) sehingga finalize tidak menonaktifkannya.
-- Setelah admin menyamakan sheet lalu "Lepas kunci", push berikutnya kembali
-- menulis isi dari sheet (content_hash diganti penanda 'web-edited' saat edit web).
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Kategori aktif (Bunpou/Dokkai bisa disembunyikan tanpa menghapus data)
-- ------------------------------------------------------------
alter table public.app_settings
  add column if not exists enabled_categories text[] not null
    default array['kotoba', 'bunpou', 'dokkai']
    check (enabled_categories <@ array['kotoba', 'bunpou', 'dokkai'] and cardinality(enabled_categories) >= 1);

-- ------------------------------------------------------------
-- 2. Red flag: laporan kesalahan konten dari user
-- ------------------------------------------------------------
create table if not exists public.content_reports (
  id              uuid primary key default gen_random_uuid(),
  username        text not null,
  source_id       text not null,                -- questions.source_id atau flashcards.source_id
  kotoba_id       text,                         -- kotoba.id bila sumbernya Kotoba Master
  lesson_id       uuid references public.lessons(id) on delete set null,
  context         text not null check (context in ('quiz', 'flashcard', 'review')),
  reason          text not null check (reason in ('arti', 'cara_baca', 'pilihan', 'penjelasan', 'typo', 'lainnya')),
  note            text not null default '' check (char_length(note) <= 500),
  status          text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  resolved_by     text,
  resolution_note text not null default '' check (char_length(resolution_note) <= 500)
);
create index if not exists content_reports_status_idx on public.content_reports (status, created_at desc);
create index if not exists content_reports_kotoba_idx on public.content_reports (kotoba_id);
-- Satu laporan terbuka per user per soal/kartu (klik ganda tidak menggandakan laporan).
create unique index if not exists content_reports_open_once
  on public.content_reports (username, source_id) where status = 'open';

alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;
grant select, insert, update on public.content_reports to service_role;

-- ------------------------------------------------------------
-- 3. Kunci baris untuk edit dari web
-- ------------------------------------------------------------
alter table public.kotoba
  add column if not exists web_edited_at timestamptz,
  add column if not exists web_edited_by text;

create or replace function public.kotoba_keep_web_edit()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if old.web_edited_at is not null
     and coalesce(current_setting('app.kotoba_web_edit', true), '') <> 'on' then
    -- Push dari sheet: isi tetap versi web; penanda push tetap boleh berubah.
    new.lesson_id         := old.lesson_id;
    new.word              := old.word;
    new.reading           := old.reading;
    new.meaning           := old.meaning;
    new.flashcard_meaning := old.flashcard_meaning;
    new.explanation       := old.explanation;
    new.content_hash      := old.content_hash;
    new.web_edited_at     := old.web_edited_at;
    new.web_edited_by     := old.web_edited_by;
  end if;
  return new;
end;
$$;

drop trigger if exists kotoba_keep_web_edit on public.kotoba;
create trigger kotoba_keep_web_edit
  before update on public.kotoba
  for each row execute function public.kotoba_keep_web_edit();

create or replace function public.kotoba_question_keep_web_edit()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if coalesce(current_setting('app.kotoba_web_edit', true), '') <> 'on'
     and exists (
       select 1 from public.kotoba k
       where k.id = case when tg_op = 'INSERT' then new.kotoba_id else old.kotoba_id end
         and k.web_edited_at is not null
     ) then
    if tg_op = 'INSERT' then return null; end if;  -- section baru dari sheet: lewati
    return old;                                     -- section yang ada: biarkan versi web
  end if;
  return new;
end;
$$;

drop trigger if exists kotoba_question_keep_web_edit on public.kotoba_questions;
create trigger kotoba_question_keep_web_edit
  before insert or update on public.kotoba_questions
  for each row execute function public.kotoba_question_keep_web_edit();

-- ------------------------------------------------------------
-- 4. RPC edit & lepas kunci (dipanggil server Next.js dengan service_role)
--    p_kotoba    : {word, reading, meaning, flashcard_meaning, explanation}
--    p_questions : [{section, prompt, correct, wrong1, wrong2, wrong3,
--                    expl_correct, expl_wrong1, expl_wrong2, expl_wrong3}]
--    Setelah tulis, lesson terkait disinkronkan ke questions/question_options/flashcards
--    (id baris tetap, jadi riwayat jawaban & FSRS tidak berubah).
-- ------------------------------------------------------------
create or replace function public.admin_edit_kotoba(p_id text, p_kotoba jsonb, p_questions jsonb, p_by text)
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_lesson_no int;
  q           jsonb;
  v_word      text := public.kotoba_norm(p_kotoba->>'word');
  v_reading   text := public.kotoba_norm(p_kotoba->>'reading');
  v_meaning   text := btrim(coalesce(p_kotoba->>'meaning', ''));
begin
  if v_word = '' or v_reading = '' or v_meaning = '' then
    raise exception using errcode = 'P0001', message = 'MISSING_FIELD: Kotoba, Cara Baca, dan Arti wajib diisi.';
  end if;
  if exists (select 1 from public.kotoba where word = v_word and reading = v_reading and id <> p_id) then
    raise exception using errcode = 'P0001', message = 'DUPLICATE: ' || v_word || '（' || v_reading || '）sudah dipakai kotoba lain.';
  end if;

  perform set_config('app.kotoba_web_edit', 'on', true);

  update public.kotoba set
    word = v_word,
    reading = v_reading,
    meaning = v_meaning,
    flashcard_meaning = nullif(btrim(coalesce(p_kotoba->>'flashcard_meaning', '')), ''),
    explanation = nullif(btrim(coalesce(p_kotoba->>'explanation', '')), ''),
    content_hash = 'web-edited',  -- bukan md5 sheet: setelah lepas kunci, push berikutnya menulis ulang dari sheet
    web_edited_at = now(),
    web_edited_by = p_by,
    updated_at = now()
  where id = p_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'NOT_FOUND: kotoba ' || p_id || ' tidak ada.';
  end if;

  for q in select value from jsonb_array_elements(coalesce(p_questions, '[]'::jsonb)) loop
    update public.kotoba_questions set
      prompt = btrim(coalesce(q->>'prompt', '')),
      correct = btrim(coalesce(q->>'correct', '')),
      wrong1 = btrim(coalesce(q->>'wrong1', '')),
      wrong2 = btrim(coalesce(q->>'wrong2', '')),
      wrong3 = btrim(coalesce(q->>'wrong3', '')),
      expl_correct = btrim(coalesce(q->>'expl_correct', '')),
      expl_wrong1 = btrim(coalesce(q->>'expl_wrong1', '')),
      expl_wrong2 = btrim(coalesce(q->>'expl_wrong2', '')),
      expl_wrong3 = btrim(coalesce(q->>'expl_wrong3', '')),
      updated_at = now()
    where id = p_id || ':' || (q->>'section') and kotoba_id = p_id;
  end loop;

  -- Matikan lagi penanda supaya sisa transaksi (mis. push) tetap terkunci.
  perform set_config('app.kotoba_web_edit', '', true);

  select l.lesson_number into v_lesson_no
  from public.kotoba k join public.lessons l on l.id = k.lesson_id
  where k.id = p_id;

  return jsonb_build_object('ok', true, 'sync', public.sync_kotoba_legacy(v_lesson_no, v_lesson_no));
end;
$$;

create or replace function public.admin_unlock_kotoba(p_id text)
returns void
language plpgsql
set search_path = pg_catalog
as $$
begin
  perform set_config('app.kotoba_web_edit', 'on', true);
  update public.kotoba set web_edited_at = null, web_edited_by = null, updated_at = now() where id = p_id;
  perform set_config('app.kotoba_web_edit', '', true);
end;
$$;

revoke execute on function public.admin_edit_kotoba(text, jsonb, jsonb, text) from public, anon, authenticated;
revoke execute on function public.admin_unlock_kotoba(text) from public, anon, authenticated;
grant execute on function public.admin_edit_kotoba(text, jsonb, jsonb, text) to service_role;
grant execute on function public.admin_unlock_kotoba(text) to service_role;

commit;
