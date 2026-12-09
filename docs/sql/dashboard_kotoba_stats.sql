-- Diterapkan sebagai migration dashboard_kotoba_stats. C1 + K1/K3/K7 — satu RPC untuk ringkasan Kotoba di Dashboard.
-- Hanya membaca data; tidak mengubah tabel. Dipanggil dengan service_role.
create or replace function public.dashboard_kotoba_stats(
  p_username text,
  p_level text,
  p_mastery_days float8 default 21,
  p_tz text default 'Asia/Makassar'
) returns jsonb
language sql stable security definer set search_path = public as $$
with lvl_kotoba as (
  select k.id, k.word, k.reading, k.meaning, l.lesson_number, l.id as lesson_id
  from kotoba k join lessons l on l.id = k.lesson_id join courses c on c.id = l.course_id
  where k.is_active and c.code = p_level
),
states as (
  select s.card_id, s.stability, s.due_at from user_card_state s
  where s.username = p_username and s.source_type = 'course_kotoba'
),
vocab as (  -- K7: progres kosakata level ini
  select count(*) as total,
         count(*) filter (where st.stability >= p_mastery_days) as mastered,
         count(*) filter (where st.card_id is not null and st.stability < p_mastery_days) as learning
  from lvl_kotoba k left join states st on st.card_id = k.id || ':card'
),
day_start as (select (date_trunc('day', now() at time zone p_tz)) at time zone p_tz as t),
today as (  -- K1: "Hari ini"
  select
    (select count(*) from states where due_at <= now()) as due_now,
    (select count(*) from flashcard_history h join flashcard_attempts a on a.attempt_id = h.attempt_id
      where a.username = p_username and h.reviewed_at >= (select t from day_start)) as cards_today,
    (select count(*) from answer_history h join attempts a on a.attempt_id = h.attempt_id
      where a.username = p_username and h.answered_at >= (select t from day_start)) as answers_today
),
events as (
  select split_part(h.question_source_id, ':', 1) as kid, (not h.is_correct)::int as wrong
  from answer_history h join attempts a on a.attempt_id = h.attempt_id
  where a.username = p_username and h.question_source_id like 'Kotoba\_%'
  union all
  select split_part(h.card_id, ':', 1), (h.result = 'Again')::int
  from flashcard_history h join flashcard_attempts a on a.attempt_id = h.attempt_id
  where a.username = p_username and h.card_id like 'Kotoba\_%'
),
weak as (  -- K3: kata lemah (>= 2 kali salah), urut rasio salah yang dihaluskan
  select e.kid, sum(e.wrong) as wrong, count(*) as total
  from events e join lvl_kotoba k on k.id = e.kid
  group by e.kid having sum(e.wrong) >= 2
  order by (sum(e.wrong) + 1)::float8 / (count(*) + 2) desc, sum(e.wrong) desc
  limit 10
)
select jsonb_build_object(
  'vocab', (select to_jsonb(v) from vocab v),
  'today', (select to_jsonb(t) from today t),
  'weak', coalesce((select jsonb_agg(jsonb_build_object(
      'id', k.id, 'word', k.word, 'reading', k.reading, 'meaning', k.meaning,
      'lessonId', k.lesson_id, 'lessonNumber', k.lesson_number, 'wrong', w.wrong, 'total', w.total)
      order by (w.wrong + 1)::float8 / (w.total + 2) desc, w.wrong desc)
    from weak w join lvl_kotoba k on k.id = w.kid), '[]'::jsonb)
);
$$;

revoke all on function public.dashboard_kotoba_stats(text, text, float8, text) from public, anon, authenticated;
grant execute on function public.dashboard_kotoba_stats(text, text, float8, text) to service_role;
