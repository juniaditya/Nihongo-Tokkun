-- =====================================================================
-- Fase 5: detail kotoba (seperti kamus) + contoh kalimat + relasi kata.
--
-- Sumber data tetap spreadsheet "Kotoba Master":
--   kolom AR–AX           -> kolom detail di public.kotoba
--   sheet "Kotoba Contoh" -> public.kotoba_examples
--   sheet "Kotoba Relasi" -> public.kotoba_relations
--
-- Push (Apps Script) memanggil push_kotoba_details() SETELAH semua
-- upsert_kotoba_batch dan SEBELUM finalize_kotoba_push, dengan run_id yang
-- sama. Per kotoba dalam batch, contoh & relasi diganti penuh (sheet = sumber
-- kebenaran). Detail TIDAK masuk content_hash, jadi tidak membuat soal
-- terhitung "berubah".
--
-- Kompatibel mundur: semua kolom baru punya default; web app lama tidak
-- terpengaruh. Hanya service_role yang bisa membaca/menulis (RLS tanpa policy).
-- =====================================================================

-- ---------- 1. Kolom detail ----------
alter table public.kotoba
  add column if not exists pos            text[]     not null default '{}',
  add column if not exists verb_group     smallint   check (verb_group in (1, 2, 3)),
  add column if not exists transitivity   text       check (transitivity in ('自', '他', '自他')),
  add column if not exists pitch          smallint[] not null default '{}',
  add column if not exists extra_meanings text[]     not null default '{}',
  add column if not exists usually_kana   boolean    not null default false,
  add column if not exists alt_spellings  text[]     not null default '{}';

-- ---------- 2. Contoh kalimat ----------
-- jp memakai markup ruby: 廊下[ろうか]を走[はし]らないでください。
create table if not exists public.kotoba_examples (
  kotoba_id   text not null references public.kotoba(id) on update cascade on delete cascade,
  sort_order  int  not null,
  jp          text not null check (jp <> ''),
  translation text not null default '',
  updated_at  timestamptz not null default now(),
  primary key (kotoba_id, sort_order)
);

-- ---------- 3. Relasi kata ----------
-- Target disimpan sebagai teks (kata + cara baca opsional) supaya bisa menunjuk
-- kata yang belum ada di database; dicocokkan ke public.kotoba saat dibaca
-- lewat kotoba_norm(word) / kotoba_norm(reading).
create table if not exists public.kotoba_relations (
  kotoba_id      text not null references public.kotoba(id) on update cascade on delete cascade,
  sort_order     int  not null,
  relation       text not null check (relation in ('sinonim', 'antonim', 'tertukar', 'pasangan', 'turunan')),
  target_word    text not null check (target_word <> ''),
  target_reading text not null default '',
  note           text not null default '',
  updated_at     timestamptz not null default now(),
  primary key (kotoba_id, sort_order)
);
create index if not exists kotoba_relations_target_idx
  on public.kotoba_relations (public.kotoba_norm(target_word));
create index if not exists kotoba_word_norm_idx
  on public.kotoba (public.kotoba_norm(word)) where is_active;

alter table public.kotoba_examples  enable row level security;
alter table public.kotoba_relations enable row level security;
-- Sengaja tanpa policy: hanya service_role (server) yang membaca/menulis.

-- ---------- 4. RPC push ----------
-- p_details:   [{id, pos[], verb_group, transitivity, pitch[], extra_meanings[], usually_kana, alt_spellings[]}]
-- p_examples:  [{kotoba_id, jp, translation}]                         (urutan array = urutan tampil)
-- p_relations: [{kotoba_id, relation, target_word, target_reading, note}]
-- Semua kotoba_id di p_examples/p_relations wajib ada di p_details batch yang sama.
create or replace function public.push_kotoba_details(p_run_id uuid, p_details jsonb, p_examples jsonb, p_relations jsonb)
returns jsonb
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_ids        text[];
  v_found      int;
  v_updated    int;
  v_examples   int;
  v_relations  int;
  v_stray      text;
begin
  perform 1 from public.kotoba_push_runs where run_id = p_run_id and finished_at is null;
  if not found then
    raise exception 'INVALID_RUN: run % tidak ada atau sudah selesai.', p_run_id;
  end if;

  select array_agg(d->>'id') into v_ids from jsonb_array_elements(coalesce(p_details, '[]')) d;
  v_ids := coalesce(v_ids, '{}');

  -- Hanya kotoba yang memang tersentuh push ini.
  select count(*) into v_found from public.kotoba where id = any(v_ids) and last_push_run = p_run_id;
  if v_found <> cardinality(v_ids) then
    raise exception 'DETAILS_REFUSED: % dari % kotoba bukan bagian dari push ini.', cardinality(v_ids) - v_found, cardinality(v_ids);
  end if;

  select x into v_stray from (
    select e->>'kotoba_id' x from jsonb_array_elements(coalesce(p_examples, '[]')) e
    union
    select r->>'kotoba_id' from jsonb_array_elements(coalesce(p_relations, '[]')) r
  ) s where not (x = any(v_ids)) limit 1;
  if v_stray is not null then
    raise exception 'DETAILS_REFUSED: contoh/relasi untuk % tidak ada di batch detail.', v_stray;
  end if;

  update public.kotoba k set
    pos            = coalesce(array(select jsonb_array_elements_text(d->'pos')), '{}'),
    verb_group     = nullif(d->>'verb_group', '')::smallint,
    transitivity   = nullif(d->>'transitivity', ''),
    pitch          = coalesce(array(select (jsonb_array_elements_text(d->'pitch'))::smallint), '{}'),
    extra_meanings = coalesce(array(select jsonb_array_elements_text(d->'extra_meanings')), '{}'),
    usually_kana   = coalesce((d->>'usually_kana')::boolean, false),
    alt_spellings  = coalesce(array(select jsonb_array_elements_text(d->'alt_spellings')), '{}'),
    updated_at     = now()
  from jsonb_array_elements(p_details) d
  where k.id = d->>'id'
    and (k.pos, k.verb_group, k.transitivity, k.pitch, k.extra_meanings, k.usually_kana, k.alt_spellings)
        is distinct from (
          coalesce(array(select jsonb_array_elements_text(d->'pos')), '{}'),
          nullif(d->>'verb_group', '')::smallint,
          nullif(d->>'transitivity', ''),
          coalesce(array(select (jsonb_array_elements_text(d->'pitch'))::smallint), '{}'),
          coalesce(array(select jsonb_array_elements_text(d->'extra_meanings')), '{}'),
          coalesce((d->>'usually_kana')::boolean, false),
          coalesce(array(select jsonb_array_elements_text(d->'alt_spellings')), '{}'));
  get diagnostics v_updated = row_count;

  -- Ganti penuh contoh & relasi untuk kotoba di batch ini.
  delete from public.kotoba_examples  where kotoba_id = any(v_ids);
  delete from public.kotoba_relations where kotoba_id = any(v_ids);

  insert into public.kotoba_examples (kotoba_id, sort_order, jp, translation)
  select e->>'kotoba_id',
         (row_number() over (partition by e->>'kotoba_id' order by ord))::int,
         btrim(e->>'jp'), btrim(coalesce(e->>'translation', ''))
  from jsonb_array_elements(coalesce(p_examples, '[]')) with ordinality t(e, ord);
  get diagnostics v_examples = row_count;

  insert into public.kotoba_relations (kotoba_id, sort_order, relation, target_word, target_reading, note)
  select r->>'kotoba_id',
         (row_number() over (partition by r->>'kotoba_id' order by ord))::int,
         r->>'relation', btrim(r->>'target_word'),
         btrim(coalesce(r->>'target_reading', '')), btrim(coalesce(r->>'note', ''))
  from jsonb_array_elements(coalesce(p_relations, '[]')) with ordinality t(r, ord);
  get diagnostics v_relations = row_count;

  return jsonb_build_object('kotoba', cardinality(v_ids), 'detail_berubah', v_updated,
    'contoh', v_examples, 'relasi', v_relations);
end;
$$;

revoke execute on function public.push_kotoba_details(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant  execute on function public.push_kotoba_details(uuid, jsonb, jsonb, jsonb) to service_role;

-- Verifikasi:
-- select column_name from information_schema.columns where table_name = 'kotoba' and column_name in
--   ('pos','verb_group','transitivity','pitch','extra_meanings','usually_kana','alt_spellings');
-- select grantee from information_schema.role_routine_grants where routine_name = 'push_kotoba_details';
