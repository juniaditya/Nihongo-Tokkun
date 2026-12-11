-- =====================================================================
-- Fase 5b: relasi kata dua arah.
--
-- Relasi cukup ditulis di salah satu kata (Kotoba Master kolom AY–BB).
-- View ini mengembalikan setiap relasi dari kedua sisi:
--   direction = 'langsung' : ditulis di baris kata ini
--   direction = 'balik'    : ditulis di baris kata lain yang menunjuk kata ini
-- target_id terisi kalau kata tujuan cocok dengan TEPAT SATU kotoba aktif
-- (kata + cara baca kalau diisi). Kalau belum ada / ambigu: NULL, dan
-- tersambung otomatis begitu datanya lengkap.
-- 'turunan' tidak dibalik (tidak simetris). Relasi yang sudah ditulis di
-- kedua kata tidak dobel.
--
-- security_invoker: mengikuti RLS tabel dasar (hanya service_role).
-- =====================================================================

create or replace view public.kotoba_relation_links
with (security_invoker = true) as
with fwd as (
  select r.kotoba_id, r.relation, r.target_word, r.target_reading, r.sort_order, m.target_id
  from public.kotoba_relations r
  left join lateral (
    select case when count(*) = 1 then min(t.id) end as target_id
    from public.kotoba t
    where t.is_active
      and public.kotoba_norm(t.word) = public.kotoba_norm(r.target_word)
      and (r.target_reading = '' or public.kotoba_norm(t.reading) = public.kotoba_norm(r.target_reading))
  ) m on true
)
select f.kotoba_id, f.relation, f.target_id, f.target_word, f.target_reading,
       'langsung'::text as direction, f.sort_order
from fwd f
union all
select f.target_id, f.relation, f.kotoba_id, s.word, s.reading,
       'balik'::text, 1000 + f.sort_order
from fwd f
join public.kotoba s on s.id = f.kotoba_id and s.is_active
where f.target_id is not null
  and f.relation <> 'turunan'
  and not exists (
    select 1 from fwd g
    where g.kotoba_id = f.target_id and g.target_id = f.kotoba_id and g.relation = f.relation);

revoke all on public.kotoba_relation_links from anon, authenticated;
grant select on public.kotoba_relation_links to service_role;

-- Contoh pakai:
-- select * from public.kotoba_relation_links where kotoba_id = 'Kotoba_曇る_くもる' order by sort_order;
