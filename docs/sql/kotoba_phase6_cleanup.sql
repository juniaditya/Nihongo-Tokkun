-- =====================================================================
-- Fase 6 cleanup: buang salinan kotoba di tabel lama.
-- JALANKAN HANYA SETELAH:
--   1. web app versi contentRepo (baca kotoba_*) sudah di-deploy & dicek, dan
--   2. Apps Script tidak lagi memanggil sync_kotoba_legacy / remap_kotoba_history
--      (hapus kmSyncWebApp_ & panggilan remap di kmPushAll + menu "Sinkron Ulang").
-- Bunpou/Dokkai di tabel lama TIDAK disentuh.
-- =====================================================================

-- 1. admin_edit_kotoba tidak lagi memanggil sync.
do $mig$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.admin_edit_kotoba'::regproc);
  if position('sync_kotoba_legacy' in v_def) > 0 then
    v_def := replace(v_def,
      'jsonb_build_object(''ok'', true, ''sync'', public.sync_kotoba_legacy(v_lesson_no, v_lesson_no))',
      'jsonb_build_object(''ok'', true)');
    if position('sync_kotoba_legacy' in v_def) > 0 then
      raise exception 'PATCH_FAILED: admin_edit_kotoba masih memanggil sync';
    end if;
    execute v_def;
  end if;
end
$mig$;

-- 2. Hapus salinan kotoba (question_options ikut terhapus lewat ON DELETE CASCADE).
delete from public.questions  q using public.lessons l where l.id = q.lesson_id and l.category = 'kotoba';
delete from public.flashcards f using public.lessons l where l.id = f.lesson_id and l.category = 'kotoba';

-- 3. Fungsi & tabel sync / peta ID lama.
drop function if exists public.sync_kotoba_legacy(int, int);
drop function if exists public.remap_kotoba_history();
drop function if exists public.load_kotoba_id_map(jsonb);
drop table if exists public.kotoba_id_map;
