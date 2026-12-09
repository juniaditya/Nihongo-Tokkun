-- ============================================================
-- Pengaturan aplikasi (admin) + level belajar per user
--
-- Aman dijalankan di production (aditif):
--   * membuat tabel baru public.app_settings (satu baris, id = 1)
--   * menambah kolom nullable public.profiles.study_level
--   * tidak mengubah atau menghapus data lama
-- Web app tetap jalan sebelum file ini dijalankan (memakai nilai default).
-- ============================================================

begin;

create table if not exists public.app_settings (
  id             smallint primary key default 1 check (id = 1),
  exam_level     text     not null default 'N2'
                 check (exam_level in ('N5', 'N4', 'N3', 'N2', 'N1')),
  exam_date      date     not null default date '2026-12-06',
  exam_label     text     not null default '' check (char_length(exam_label) <= 80),
  pass_threshold smallint not null default 90 check (pass_threshold between 50 and 100),
  updated_at     timestamptz not null default now(),
  updated_by     text
);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- Hanya server (service_role) yang membaca/menulis; tidak ada policy untuk anon/authenticated.
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update on public.app_settings to service_role;

alter table public.profiles
  add column if not exists study_level text
  check (study_level is null or study_level in ('N5', 'N4', 'N3', 'N2', 'N1'));

commit;
