-- ============================================================
-- Kotoba Master — migrasi 104 Kotoba Kalimat (flashcards.section = 'kotoba_kalimat')
--
-- JALANKAN SETELAH push pertama Kotoba Master berhasil (Fase 3).
-- Kalau dijalankan sebelumnya, kata yang juga ada di sheet akan jadi milik admin
-- dan push sheet menolaknya sebagai DUPLICATE.
--
-- Aturan:
--  - (kata, cara baca) sudah ada di tabel kotoba → tidak dibuat baris baru;
--    kk-… dipetakan ke <id yang ada>:card.
--  - Duplikat di antara Kalimat sendiri (住民: L3 dan L8) → satu baris (lesson terkecil),
--    kedua kk-… dipetakan ke baris itu.
--  - 9 Kalimat tanpa hiragana diisi dari tabel v_reading_fix di bawah. Periksa dulu.
--  - Tabel lama (flashcards) tidak diubah.
-- Idempoten: aman dijalankan ulang.
-- ============================================================
begin;

do $$
begin
  if not exists (select 1 from public.kotoba where source = 'sheet') then
    raise exception 'ABORT: tabel kotoba belum berisi kotoba sheet. Push Kotoba Master dulu.';
  end if;
end $$;

create temporary table tmp_kalimat on commit drop as
with v_reading_fix(source_id, reading) as (
  values
    ('kk-95870d09', 'ちゅうしん'),     -- 中心
    ('kk-488252cf', 'じゅうじつ'),     -- 充実
    ('kk-9603926c', 'ふくさよう'),     -- 副作用
    ('kk-daedbb48', 'いりょうたいせい'), -- 医療体制
    ('kk-70b43286', 'ちほう'),         -- 地方
    ('kk-6a330118', 'こんらん'),       -- 混乱
    ('kk-bce45a40', 'さいばん'),       -- 裁判
    ('kk-fddab298', 'しきん'),         -- 資金
    ('kk-5a4293e8', 'こうれいか')      -- 高齢化
)
select
  f.source_id,
  f.lesson_id,
  l.lesson_number,
  f.created_at,
  public.kotoba_norm(f.front->>'depan') as word,
  public.kotoba_norm(coalesce(nullif(btrim(f.back->>'hiragana'), ''), fx.reading)) as reading,
  btrim(coalesce(f.back->>'arti', '')) as meaning,
  nullif(btrim(coalesce(f.back->>'penjelasan', '')), '') as explanation
from public.flashcards f
join public.lessons l on l.id = f.lesson_id
left join v_reading_fix fx on fx.source_id = f.source_id
where f.section = 'kotoba_kalimat';

do $$
declare v_bad text;
begin
  select string_agg(source_id, ', ') into v_bad
  from tmp_kalimat where word = '' or reading = '' or meaning = '';
  if v_bad is not null then
    raise exception 'ABORT: Kalimat tanpa kata/cara baca/arti: %', v_bad;
  end if;
end $$;

-- Satu baris per (kata, cara baca): lesson terkecil, lalu yang paling awal dibuat.
create temporary table tmp_kalimat_pick on commit drop as
select distinct on (word, reading) *
from tmp_kalimat
order by word, reading, lesson_number, created_at, source_id;

insert into public.kotoba (
  id, lesson_id, source, sort_order, word, reading, meaning,
  flashcard_meaning, explanation, is_active, content_hash
)
select
  public.make_kotoba_id(p.word, p.reading),
  p.lesson_id,
  'admin',
  1000000 + row_number() over (order by p.lesson_number, p.created_at, p.source_id),
  p.word, p.reading, p.meaning,
  null, p.explanation, true,
  md5(jsonb_build_object('word', p.word, 'reading', p.reading, 'meaning', p.meaning,
                         'explanation', p.explanation)::text)
from tmp_kalimat_pick p
where not exists (select 1 from public.kotoba k where k.word = p.word and k.reading = p.reading)
on conflict do nothing;

-- Peta kk-… → <id kotoba>:card (untuk remap riwayat Fase 3).
insert into public.kotoba_id_map (old_id, new_id)
select t.source_id, k.id || ':card'
from tmp_kalimat t
join public.kotoba k on k.word = t.word and k.reading = t.reading
on conflict (old_id) do nothing;

-- Laporan: Kalimat yang digabung ke kotoba yang sudah ada (sheet, atau duplikat Kalimat).
select t.source_id, t.word, t.reading, t.lesson_number as kalimat_lesson,
       k.id as mapped_to, k.source as owner_source
from tmp_kalimat t
join public.kotoba k on k.word = t.word and k.reading = t.reading
where k.source = 'sheet'
   or t.source_id not in (select source_id from tmp_kalimat_pick)
order by t.word;

-- Tampilkan di web app: kartu kk-… lama diganti kartu baru, riwayat dipindah.
select public.sync_kotoba_legacy() as sync, public.remap_kotoba_history() as remap;

commit;

-- Verifikasi:
-- select count(*) from kotoba where source = 'admin';                   -- ≈ 104 − (gabung)
-- select count(*) from kotoba_id_map where old_id like 'kk-%';           -- 104
