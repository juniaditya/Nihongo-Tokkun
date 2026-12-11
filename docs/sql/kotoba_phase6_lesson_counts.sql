-- Fase 6: jumlah kartu & soal Kotoba aktif per lesson (dipakai halaman Kursus / detail lesson).
-- Sudah diterapkan (migration kotoba_phase6_lesson_counts).
create or replace view public.kotoba_lesson_counts
with (security_invoker = true) as
select k.lesson_id,
       count(*)::int as cards,
       coalesce(sum(q.n), 0)::int as questions
from public.kotoba k
left join lateral (
  select count(*) as n from public.kotoba_questions kq where kq.kotoba_id = k.id and kq.is_active
) q on true
where k.is_active
group by k.lesson_id;

revoke all on public.kotoba_lesson_counts from anon, authenticated;
grant select on public.kotoba_lesson_counts to service_role;
