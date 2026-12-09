# Rencana Migrasi: Master Kotoba Multi-Level

Status (2026-12-09): Fase 1–2 dan fungsi Fase 3 sudah terpasang di Supabase. Web app tetap membaca tabel lama; isinya disinkron dari tabel kotoba (lihat bagian 12).

## 1. Tujuan

- Satu tabel master `kotoba` untuk semua level (N5–N1). Satu baris = satu kata.
- Spreadsheet tetap tempat menulis materi. Push menjadi 1 RPC per batch, tidak lagi membaca seluruh DB.
- Kotoba Kalimat ditambah admin langsung lewat web, tampil untuk semua user.
- Riwayat belajar lama (quiz, flashcard, FSRS) tetap utuh.
- Bunpou dan Dokkai tidak disentuh di migrasi ini.

## 2. Keputusan yang sudah disepakati

| Topik | Keputusan |
|---|---|
| ID kotoba | `Kotoba_<kanji>_<cara baca>`, contoh `Kotoba_晴れる_はれる`. Dibuat otomatis, tidak pernah diubah. |
| ID soal/kartu | Diturunkan dari ID kotoba: `<id>:arti`, `:cara_baca`, `:penggunaan`, `:yohou`, `:ruigigo`, `:card`. Tidak ada kolom ID per section di sheet. |
| Level & lesson | Kolom `Level` dan `Lesson` di sheet. Satu kotoba = satu level + satu lesson. |
| Duplikat | Ditolak. `UNIQUE (word, reading)` lintas sumber (sheet dan admin). |
| Kotoba Kalimat | Konten resmi, semua user. Ditulis admin via web. Hanya flashcard, tanpa 5 soal. Wajib pilih Level + Lesson. |
| Soal Arti / Cara Baca | Prompt dan jawaban benar diturunkan dari kolom Kotoba, Cara Baca, Arti. Hanya Salah 1–3 yang diketik. |
| Baris yang dihapus dari sheet | `is_active = false` (soft delete), bukan hapus fisik. |
| Riwayat lama | Remap sekali dari ID lama (`arti-6b7d1054`) ke ID baru lewat tabel `kotoba_id_map`. |

## 3. Layout sheet baru (`Kotoba Master`)

Satu sheet untuk semua level. Header baris 1–2 (grup + kolom), data mulai baris 3.

```
A  ID (otomatis, jangan diedit)
B  Level            (N5 | N4 | N3 | N2 | N1)
C  Lesson           (angka >= 1)
D  Kotoba           (kanji/tulisan)
E  Cara Baca        (hiragana)
F  Arti             (jawaban quiz Arti, singkat)
G  Arti Flashcard   (boleh lebih panjang; kosong = pakai Arti)
H  Penjelasan Detail
I–K   Arti: Salah 1, Salah 2, Salah 3
L–M   Cara Baca: Soal, Benar (opsional; kosong = Kotoba / Cara Baca)
N–P   Cara Baca: Salah 1, Salah 2, Salah 3
Q–Y   Penggunaan: Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3
Z–AH  用法:       Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3
AI–AQ 類義語:     Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3
```

Total 43 kolom. Soal/Benar Cara Baca opsional dipakai kalau Kotoba berupa frasa tapi soal Cara Baca hanya menanyakan kanji intinya (Kotoba 個性を伸ばす, soal 伸ばす → のばす). Ditambahkan 2026-12-09 setelah konversi menemukan 73 baris seperti ini. Section yang Soal-nya kosong dianggap belum ada (tidak dibuat barisnya).

Validasi di Apps Script sebelum push (baris bermasalah diberi warna merah + catatan):
- Level/Lesson/Kotoba/Cara Baca/Arti wajib.
- Duplikat (Kotoba, Cara Baca) di dalam sheet.
- Section yang diisi sebagian (mis. Soal ada, Salah 2 kosong).
- Jawaban benar sama dengan salah satu jawaban salah (validasi quiz membandingkan teks opsi).

## 4. Schema baru

### 4.1 Level memakai tabel yang sudah ada

`courses` sudah punya `code = 'N2'`. Tambah baris N5, N4, N3, N1. `lessons` tetap dipakai dengan `category = 'kotoba'` dan `course_id` per level. Dengan begitu `lessons.id` lama untuk Kotoba N2 tidak berubah, dan URL `/lessons/[id]`, `/quiz/[lessonId]`, `/flashcards/[lessonId]` tetap jalan.

### 4.2 Tabel baru

```sql
create table kotoba (
  id                text primary key,                 -- 'Kotoba_晴れる_はれる'
  lesson_id         uuid not null references lessons(id),
  source            text not null check (source in ('sheet','admin')),
  sort_order        int  not null default 0,          -- urutan baris di sheet / urutan input admin
  word              text not null,
  reading           text not null,
  meaning           text not null,
  flashcard_meaning text,
  explanation       text,
  is_active         boolean not null default true,
  content_hash      text not null,
  created_by        uuid references profiles(id),     -- hanya untuk source='admin'
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint kotoba_word_reading_uniq unique (word, reading)
);
create index kotoba_lesson_idx on kotoba (lesson_id) where is_active;

create table kotoba_questions (
  id           text primary key,                      -- 'Kotoba_晴れる_はれる:yohou'
  kotoba_id    text not null references kotoba(id) on update cascade,
  section      text not null check (section in ('arti','cara_baca','penggunaan','yohou','ruigigo')),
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
  constraint kotoba_questions_uniq unique (kotoba_id, section)
);
create index kotoba_questions_kotoba_idx on kotoba_questions (kotoba_id) where is_active;

create table kotoba_id_map (            -- dipakai sekali untuk remap, disimpan untuk audit/rollback
  old_id text primary key,              -- 'arti-6b7d1054', 'latihan-98e4097e'
  new_id text not null                  -- 'Kotoba_晴れる_はれる:arti', '...:card'
);

create table kotoba_push_runs (         -- satu baris per push dari sheet
  run_id      uuid primary key default gen_random_uuid(),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  stats       jsonb
);
alter table kotoba add column last_push_run uuid;   -- dipakai finalize untuk soft delete
```

RLS diaktifkan di semua tabel baru tanpa policy untuk `anon`/`authenticated`, sama seperti tabel konten sekarang (server membaca dengan service role).

ID flashcard (`:card`) tidak punya tabel sendiri: kartu dibentuk dari kolom `kotoba` (`word`, `reading`, `flashcard_meaning ?? meaning`, `explanation`). Satu kotoba = 6 baris paling banyak (1 + 5), turun dari ~27.

### 4.3 Kolom tambahan di tabel riwayat

Nomor lesson tidak lagi unik setelah ada beberapa level (N2 Lesson 3 ≠ N3 Lesson 3), jadi attempt perlu menunjuk lesson secara pasti:

```sql
alter table attempts           add column lesson_id uuid references lessons(id);
alter table flashcard_attempts add column lesson_id uuid references lessons(id);
-- backfill: kategori + nomor -> lessons.id di course N2 (semua data lama adalah N2)
```

`kategori`/`nomor`/`bagian` tetap disimpan agar kode lama dan analitik tidak patah.

`user_card_state` punya masalah yang sama (`source_kategori`/`source_nomor`/`source_bagian`), jadi ikut ditambah:

```sql
alter table user_card_state add column source_lesson_id uuid references lessons(id);
```

Kedua RPC write (`save_quiz_attempt_v3`, `save_flashcard_attempt_v3`) diganti di Fase 1 dengan versi yang mengisi `lesson_id` / `source_lesson_id` dari payload kalau ada (nullable, jadi kode lama yang belum mengirimnya tetap jalan). Saat itu juga `save_quiz_attempt_v3` diberi `SET search_path` (lihat bagian 11).

### 4.4 Fungsi ID (satu sumber kebenaran)

```sql
create or replace function make_kotoba_id(p_word text, p_reading text)
returns text language sql immutable as $$
  select 'Kotoba_'
      || regexp_replace(normalize(trim(p_word), NFKC), '\s+', '', 'g')
      || '_'
      || regexp_replace(normalize(trim(p_reading), NFKC), '\s+', '', 'g')
$$;
```

Dipakai oleh RPC push dan route admin. Apps Script tidak membuat ID sendiri; ID baru dikembalikan oleh RPC lalu ditulis ke kolom A. `word`/`reading` juga disimpan dalam bentuk ternormalisasi yang sama supaya `UNIQUE (word, reading)` konsisten dengan ID.

## 5. RPC push

Push dibagi batch (mis. 300 baris) agar aman terhadap batas waktu Apps Script, lalu ditutup dengan finalize.

```
start_kotoba_push()                         -> run_id
upsert_kotoba_batch(p_run_id, p_rows jsonb) -> { inserted, updated, unchanged, ids:[{row, id}], errors:[{row, code, message}] }
finalize_kotoba_push(p_run_id, p_expected_rows) -> { touched, deactivated }
load_kotoba_id_map(p_rows jsonb)            -> { inserted }
```

Perilaku `upsert_kotoba_batch`, per baris, dalam satu transaksi per batch:
1. Resolve `lesson_id` dari (Level, Lesson). Buat `courses`/`lessons` kalau belum ada.
2. `id` = kolom A kalau terisi, kalau kosong `make_kotoba_id(word, reading)`.
3. Tolak kalau `(word, reading)` sudah dimiliki ID lain (termasuk baris `source='admin'`). Error memuat ID pemilik dan Level/Lesson-nya.
4. Tolak kalau ID sudah ada dengan `source='admin'`.
5. `content_hash = md5(p_row::text)` (jsonb sudah menormalkan urutan key). Kalau sama dengan yang tersimpan, hanya set `last_push_run` dan lewati.
6. Kalau beda: upsert `kotoba`, upsert 5 baris `kotoba_questions` (prompt/jawaban Arti dan Cara Baca diturunkan di sini), section kosong → `is_active=false`.
7. Set `is_active=true`, `last_push_run = p_run_id`.

`finalize_kotoba_push`: `update kotoba set is_active=false where source='sheet' and last_push_run is distinct from p_run_id`. Hanya baris sheet yang disentuh; Kotoba Kalimat tidak pernah ikut nonaktif. Finalize hanya boleh dijalankan oleh "Push Semua", bukan push sebagian.

Biaya push 2.500 kotoba: sekitar 10 request HTTP, dibanding ~80+ request baca penuh sekarang. Push ulang tanpa perubahan hanya menulis `last_push_run`.

## 6. Apps Script baru

File baru `Code_KotobaMaster.js`. Menu:
- **Kotoba › Validasi Sheet** — cek lokal, tanpa request.
- **Kotoba › Push Semua** — validasi, start, batch, finalize, tulis ID baru ke kolom A, tampilkan ringkasan.
- **Kotoba › Konversi Sheet Lama → Master** — sekali pakai untuk migrasi (bagian 7).

Kode Phase 5 (auth migration), Phase 6 fingerprint/chunk migration, dan cleanup sheet sudah tidak dipakai dan bisa dihapus setelah migrasi selesai. Push Bunpou/Dokkai (Phase 6C) tetap, dengan filter agar sheet `N kotoba` lama tidak di-push lagi.

## 7. Urutan eksekusi

Setiap fase berhenti di gate; lanjut hanya kalau gate lulus.

### Fase 0 — Persiapan
- Backup: export DB (Supabase backup / `pg_dump`) + salinan spreadsheet.
- Bekukan push Kotoba lama dan edit sheet Kotoba sampai Fase 3 selesai.
- Ambil definisi yang belum ada di repo (lihat bagian 10): DDL tabel riwayat, FK, index, isi `save_quiz_attempt_v3` dan `save_flashcard_attempt_v3`.
- **Gate:** backup terverifikasi; diketahui apakah RPC/FK mengikat `question_source_id`/`card_id` ke tabel `questions`/`flashcards`.

### Fase 1 — Schema aditif
- Migration SQL: [`docs/sql/kotoba_phase1.sql`](sql/kotoba_phase1.sql) — tabel bagian 4.2, kolom 4.3, fungsi 4.4, RPC push bagian 5, baris `courses` N5–N1, dan pengetatan `EXECUTE` pada RPC write lama. Perubahan isi RPC write (`lesson_id`) ikut Fase 4.
- Tidak ada perubahan pada tabel lama selain kolom baru nullable.
- **Gate:** web app production tetap normal (belum membaca tabel baru).

### Fase 2 — Konversi sheet lama
Konverter Apps Script membaca setiap sheet `N kotoba` lama baris per baris. Di sheet lama, satu baris sudah memuat semua ID section berdampingan, jadi pengelompokan soal ke kotoba tidak perlu ditebak.

Untuk setiap baris:
- Isi baris di `Kotoba Master` dengan Level `N2`, Lesson `N`.
- Kotoba = Depan flashcard, Cara Baca = Cara Baca flashcard, Arti = jawaban benar soal Arti, Arti Flashcard = Arti flashcard.
- Tulis pasangan ID lama → ID baru ke sheet `IdMap` (5 soal + 1 kartu).
- Tandai baris kuning kalau prompt Arti/Cara Baca lama ≠ Kotoba, atau jawaban Cara Baca ≠ Cara Baca flashcard. Ini kasus yang harus kamu putuskan manual karena prompt akan diturunkan otomatis.
- Tandai merah kalau terjadi duplikat (Kotoba, Cara Baca) antar lesson.

Kotoba Kalimat yang sudah ada (flashcard section `kotoba_kalimat` di lesson kotoba) dimasukkan sebagai `source='admin'` lewat SQL, bukan lewat sheet. SQL-nya ([`kotoba_phase3_kalimat.sql`](sql/kotoba_phase3_kalimat.sql)) dijalankan **setelah** push pertama di Fase 3, supaya kata yang juga ada di sheet tetap milik sheet dan kk-… cukup dipetakan ke kartu sheet.

File Fase 2:
- [`docs/apps-script/Code_KotobaConvert.js`](apps-script/Code_KotobaConvert.js) — konverter `kmConvertLegacySheets()`. Menghasilkan sheet `Kotoba Master`, `IdMap` (OldID, NewID, Lesson, Section, Sumber, Status), dan `Konversi Laporan`. Menolak berjalan kalau salah satu sheet tujuan sudah berisi data.
- [`docs/apps-script/Code_KotobaMaster.js`](apps-script/Code_KotobaMaster.js) — menu `Kotoba Master`: Validasi Sheet, Push Semua, Konversi, Upload IdMap. Panggil `addKotobaMasterMenu_()` dari `onOpen()` di Code.js.
- [`docs/sql/kotoba_phase2.sql`](sql/kotoba_phase2.sql) — RPC `abort_kotoba_push` (menutup run yang gagal; kalau tidak, push berikutnya tertahan `PUSH_IN_PROGRESS` 30 menit) dan `upsert_kotoba_batch` versi baru yang membaca Soal/Benar Cara Baca opsional.

Aturan konverter (terverifikasi dengan uji lokal):
- Kata = Soal Arti (cadangan Soal Cara Baca, lalu Flashcard Depan). Cara Baca = Benar Cara Baca kalau Soal Cara Baca = kata; selain itu Hiragana flashcard (varian "A / B" dipilih sesuai posisi). Arti = Benar Arti.
- Soal Cara Baca lama yang menanyakan bentuk lain (mis. 伸ばす untuk 個性を伸ばす) masuk ke kolom Soal/Benar Cara Baca opsional. Varian `A／B`, `⇔`, penanda `②`, dan keterangan `（と）` dianggap bentuk kata yang sama. Kata yang seluruhnya kana: cara baca = kata itu.
- Kuning: flashcard milik kata lain, atau hiragana flashcard ≠ Benar Cara Baca.
- Lesson 19 dilewati (`KC_SKIP_LESSONS`): isinya salinan soal Lesson 18 + flashcard Lesson 32, tanpa riwayat. ID lamanya tetap dipetakan ke kata yang sama.
- Kata yang muncul di beberapa lesson (37 kata): kemunculan di lesson terkecil disimpan; sisanya masuk sheet `Duplikat Dibuang` (bisa disalin manual), ID lamanya diarahkan ke kata yang disimpan. Keputusan user 2026-12-09.
- Arti Flashcard hanya diisi kalau berbeda dari Arti.
- `IdRepairLog`: OldID dipetakan ke kotoba yang sekarang memegang NewID. Kalau OldID masih dipakai baris lain (pemilik asli dari ID duplikat Lesson 18/19 dan 19/32), statusnya `AMBIGUOUS` dan tidak di-upload; remap Fase 3 memutuskannya berdasarkan `nomor` lesson attempt.
- Data Kalimat: 104 baris, 9 tanpa hiragana (diisi di SQL, perlu dicek), 1 duplikat (住民 L3/L8), 5 kata juga ada sebagai flashcard latihan.

- **Gate:** tidak ada baris merah; semua baris kuning sudah diputuskan; jumlah baris master = jumlah kotoba unik lama; jumlah `IdMap` = jumlah soal kotoba + flashcard kotoba di DB.

### Fase 3 — Push pertama + remap riwayat
1. Push Semua dari `Kotoba Master`.
2. Jalankan [`kotoba_phase3_kalimat.sql`](sql/kotoba_phase3_kalimat.sql), lalu menu **Upload IdMap** (hanya status `OK`). Baris `AMBIGUOUS` diselesaikan dengan SQL remap per lesson (`attempts.nomor`).
3. Verifikasi read-only: setiap `answer_history.question_source_id` kotoba dan setiap `card_id` kotoba di `flashcard_history`/`user_card_state` punya pasangan di `kotoba_id_map`. Target: 0 ID yatim.
4. Remap dalam satu transaksi:
   ```sql
   update answer_history h  set question_source_id = m.new_id from kotoba_id_map m where h.question_source_id = m.old_id;
   update flashcard_history h set card_id = m.new_id from kotoba_id_map m where h.card_id = m.old_id;
   update user_card_state s  set card_id = m.new_id from kotoba_id_map m where s.card_id = m.old_id and s.source_type = 'course_kotoba';
   update attempts a set lesson_id = l.id from lessons l join courses c on c.id = l.course_id
     where c.code = 'N2' and l.category = a.kategori and l.lesson_number = a.nomor and a.lesson_id is null;
   -- sama untuk flashcard_attempts
   ```
5. Hitung ulang: jumlah baris riwayat sebelum = sesudah; jumlah ID yatim = 0.

Jendela waktu: langkah 3–4 harus berjalan saat `ENABLE_PERSONAL_WRITES=false` (atau maintenance singkat), karena kode lama masih menulis ID lama sampai Fase 4 deploy. Urutan aman: matikan write → remap → deploy Fase 4 → nyalakan write.

- **Gate:** semua hitungan cocok; rollback tersedia (`kotoba_id_map` bisa dibalik).

### Fase 4 — Next.js membaca tabel baru
Modul baru `src/server/supabase/kotobaContent.ts` yang mengembalikan DTO lama (`Question`, `QuestionOption`, `Flashcard`) dari `kotoba` + `kotoba_questions`, sehingga komponen UI tidak berubah. Opsi dibentuk dari `correct` + `wrong1..3` dengan penjelasan masing-masing.

| File | Perubahan |
|---|---|
| `src/server/supabase/content.ts` | Lesson kotoba ambil dari `kotoba`; `getSearchCards` dari `kotoba`; daftar lesson dikelompokkan per level (`courses.code`). |
| `src/server/supabase/quiz.ts` | Kategori kotoba memakai `kotobaContent`; Mixed tetap 10/10/10 dari `kotoba_questions` aktif. |
| `src/app/api/quiz-attempt/route.ts` | Validasi kotoba memakai `kotoba_questions` + `kotoba.lesson_id`; simpan `lesson_id` di attempt. |
| `src/server/supabase/flashcards.ts` | Kartu lesson kotoba dari `kotoba` (termasuk badge "Kalimat" untuk `source='admin'`); lookup kartu review untuk `course_kotoba`. |
| `src/app/api/flashcard-attempt/route.ts` | Validasi `card_id` kotoba (`:card`) ke `kotoba`; simpan `lesson_id`. |
| `src/server/supabase/learning.ts`, `lessonAnalysis.ts` | Lookup teks soal/kartu kotoba untuk hard questions & hard flashcards. |
| `src/server/supabase/dashboard.ts`, `health.ts` | Hitungan konten memasukkan tabel baru. |
| `src/lib/types.ts` | `PRODUCTION_BASELINE` diperbarui; tambah `level` di `LessonSummary`. |
| UI Kursus | Filter/tab level (N5–N1). |

RPC `save_*_v3` tidak memvalidasi ID ke `questions`/`flashcards` (terverifikasi, bagian 11); validasi konten hanya ada di route Next.js.

Tes: tambah unit test untuk pembentukan opsi dari baris `kotoba_questions`, Mixed 10/10/10, dan validasi attempt dengan ID baru.

- **Gate:** semua tes lulus; smoke test di preview: lesson N2, quiz per section, Mixed, flashcard, Review Kotoba, search, dashboard; riwayat lama muncul dengan benar.

### Fase 5 — Kotoba Kalimat (admin)
- Route `POST/PATCH /api/admin/kotoba`: cek `profiles.role = 'admin'` di server, lalu panggil RPC `upsert_admin_kotoba(p_row, p_profile_id)` yang memakai `make_kotoba_id` dan cek duplikat yang sama dengan push.
- Halaman admin: form Level, Lesson, Kotoba, Cara Baca, Arti, Penjelasan; daftar Kotoba Kalimat dengan edit dan nonaktifkan.
- Tidak tergantung `ENABLE_PERSONAL_WRITES`.
- **Gate:** user non-admin mendapat 403; duplikat ditolak dengan pesan lokasi kata yang sudah ada.

### Fase 6 — Bersih-bersih (setelah ±2 minggu stabil)
- Hapus baris kotoba lama dari `question_options`, `questions`, `flashcards` (lesson `category='kotoba'`). Ini satu-satunya langkah destruktif; jalankan setelah backup baru.
- Hapus sheet `N kotoba` lama dari spreadsheet (simpan salinan).
- Hapus kode Apps Script mati.
- `kotoba_id_map` tetap disimpan.

## 8. Rollback

| Sampai fase | Cara kembali |
|---|---|
| 1–2 | Drop tabel/kolom baru. Data lama tidak tersentuh. |
| 3 | Balik remap: `update ... set id = m.old_id from kotoba_id_map m where id = m.new_id`. Tabel konten lama masih utuh. |
| 4 | Revert deploy Next.js + balik remap. |
| 6 | Restore dari backup. Karena itu Fase 6 ditunda sampai stabil. |

## 9. Risiko

| Risiko | Mitigasi |
|---|---|
| Prompt Arti/Cara Baca lama berbeda dari kata (mis. diberi konteks) | Konverter menandai kuning; diputuskan manual sebelum push. |
| Kata yang sama di dua lesson lama | Konverter menandai merah; pilih satu lesson, map ID lama keduanya ke ID yang sama. |
| Write dari user saat remap | Matikan `ENABLE_PERSONAL_WRITES` selama Fase 3–4. |
| Normalisasi ID beda antara sheet dan admin | ID hanya dibuat oleh `make_kotoba_id` di Postgres. |
| Variasi tulisan (綺麗 vs きれい) lolos sebagai kata berbeda | Diterima sebagai batasan; dicek manual. |
| Push sebagian menonaktifkan baris lain | Finalize hanya dijalankan oleh "Push Semua". |

## 10. Yang harus dicek sebelum Fase 1

Schema Supabase tidak tersimpan di repo, jadi jalankan query read-only ini di SQL Editor dan simpan hasilnya:

```sql
-- kolom tabel terkait
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('courses','lessons','questions','question_options','flashcards',
                     'attempts','answer_history','flashcard_attempts','flashcard_history','user_card_state')
order by table_name, ordinal_position;

-- foreign key & constraint
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid)
from pg_constraint where connamespace = 'public'::regnamespace order by 1;

-- index
select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1;

-- isi RPC write
select proname, pg_get_functiondef(oid) from pg_proc
where proname in ('save_quiz_attempt_v3','save_flashcard_attempt_v3');

-- jumlah kotoba Kalimat yang sudah ada
select count(*) from flashcards f join lessons l on l.id = f.lesson_id
where l.category = 'kotoba' and f.section = 'kotoba_kalimat';
```

Fungsi Apps Script yang juga dibutuhkan untuk konverter: `readCategorySheet_`, konstanta `CATEGORIES` (mapping kolom sheet lama), `upsertLessonContent_`, `getOrCreateLesson_`, `supabaseRequest_`.

## 11. Temuan dari query (2026-12-09)

| Temuan | Dampak ke rencana |
|---|---|
| `answer_history.question_source_id`, `flashcard_history.card_id`, `user_card_state.card_id` bertipe `text` **tanpa FK** ke `questions`/`flashcards`. | Tabel baru bisa dibuat tanpa menyentuh FK lama. Remap Fase 3 cukup `UPDATE` teks. Gate Fase 0 bagian FK: lulus. |
| `save_quiz_attempt_v3` dan `save_flashcard_attempt_v3` tidak membaca `questions`/`flashcards` sama sekali. | Tidak perlu mengubah logika validasi di RPC; hanya menambah `lesson_id`. |
| `user_card_state` menyimpan `source_kategori/nomor/bagian`, tidak unik antar level. | Tambah `source_lesson_id` (bagian 4.3). |
| `save_quiz_attempt_v3` adalah `SECURITY DEFINER` **tanpa** `SET search_path` (versi flashcard sudah punya). | Celah search-path hijack. Diperbaiki saat RPC diganti di Fase 1. |
| Index `answer_history(question_source_id)`, `flashcard_history(card_id)`, `user_card_state(username, card_id)` sudah ada. | Remap dan lookup per ID cepat. |
| `profiles.role` dengan CHECK `admin`/`user`. | Dipakai untuk cek admin di Fase 5. |
| Ada 104 flashcard `kotoba_kalimat` di lesson kotoba. | Dimigrasi ke `kotoba` dengan `source='admin'` di Fase 2; card_id lama masuk `kotoba_id_map`. Struktur `front`/`back` perlu dicek dulu. |
| `user_kotoba` (kartu pribadi `uk-...`) dan `user_bunpou` terpisah. | Tidak disentuh. |
| ID lama acak per section (`arti-xxxxxxxx`, `yohou-…`, `kk-…`); `cara_baca` punya dua prefix (`cara_baca-` dan `carabaca-`). | ID tidak bisa diturunkan dari isi; `kotoba_id_map` wajib dibangun dari baris sheet lama (sudah sesuai rencana). Remap memakai pasangan persis, bukan pola prefix. |
| Soal per section ±2.883 (cara_baca 2.880), flashcard `latihan` hanya 2.394. | ±489 baris punya soal tapi tanpa flashcard. Konverter: Kotoba/Cara Baca ambil dari flashcard kalau ada, kalau tidak dari prompt Arti / jawaban benar Cara Baca. 3 baris tanpa soal Cara Baca ditandai kuning. |
| Sheet lama: Arti kol 0–5, Cara Baca 6–11 (tanpa penjelasan), Penggunaan 12–21, 用法 22–31, 類義語 32–41, flashcard id 42 + field 43…, Kalimat id 47 + field 48…. Data mulai baris 3. | Kotoba Kalimat saat ini masih tinggal di sheet lama (satu baris dengan kotobanya). Setelah migrasi, sumbernya hanya Supabase. |
| Kotoba Kalimat berbentuk sama dengan kartu biasa: `front.depan`, `back.hiragana/arti/penjelasan`. | Migrasi langsung: `word=depan`, `reading=hiragana`, `meaning=arti`, `explanation=penjelasan`, `source='admin'`, lesson = lesson asalnya. Kalau (word, reading) sudah ada sebagai kotoba sheet, **tidak dibuat baris baru**: `kk-…` lama di-map ke `<id sheet>:card`, dan dilaporkan. |
| Sheet lama: soal valid hanya kalau 5 sel (Soal, Benar, Salah 1–3) terisi; Arti/Cara Baca tanpa penjelasan; kartu valid kalau Depan terisi (Depan, Cara Baca, Arti, Penjelasan di kolom 43–46). | Aturan validasi yang sama dipakai di `upsert_kotoba_batch`: section dengan sel kurang → `is_active=false`, bukan error. |
| Sheet `IdRepairLog` mencatat ID yang pernah diganti (Lesson 19 soal, Lesson 32 kartu). Riwayat lama Lesson 19 masih memakai ID sebelum perbaikan. | Konverter juga membaca `IdRepairLog`: setiap `OldID` lama di-map ke ID baru yang sama dengan `NewID`-nya. Tanpa ini, riwayat Lesson 19 jadi yatim dan gate "0 ID yatim" gagal. |
| Mixed memakai `_vocabKey = 'row:'+sourceRow` untuk anti-ulang kata. | Di model baru `kotoba.id` adalah vocab key alami; lebih tepat dari nomor baris. |
| `save_quiz_attempt_v3` / `save_flashcard_attempt_v3` adalah `SECURITY DEFINER`. Default Supabase memberi `EXECUTE` ke `anon`/`authenticated`, dan publishable key ada di browser. | Kalau grant default masih ada, siapa pun bisa memanggil RPC itu langsung dan menulis riwayat/FSRS atas nama username mana pun. Next.js memanggilnya dengan secret key, jadi aman untuk `REVOKE` dari `public, anon, authenticated` (masuk SQL Fase 1). |
| Data lama semuanya N2 sampai ada konten level lain. | Perubahan RPC write untuk `lesson_id` digeser ke Fase 4 (bersama Next.js yang mengirimnya). Backfill Fase 3 berdasarkan `nomor` + course N2 sudah benar untuk semua attempt sebelum itu. |

## 12. Jalur cepat: sinkron ke tabel lama (keputusan 2026-12-09)

User ingin sistem langsung dipakai tanpa menunggu perubahan Next.js. Karena itu:

- [`docs/sql/kotoba_phase3.sql`](sql/kotoba_phase3.sql) (terpasang): `sync_kotoba_legacy(from, to)` menyalin `kotoba`/`kotoba_questions` ke `questions`, `question_options` (indeks 0 = benar), dan `flashcards` (`latihan` untuk sheet, `kotoba_kalimat` untuk admin) dengan ID baru. Lesson tanpa baris di `kotoba` (mis. Lesson 19) tidak disentuh. `remap_kotoba_history()` memindah riwayat lewat `kotoba_id_map`, menggabung status FSRS ganda (simpan yang paling baru direview), dan mengisi `lesson_id` attempt N2. Keduanya idempoten.
- Waktu terukur pada data penuh: sync pertama 2,6 dtk, sync ulang 0,7 dtk, remap 0,1 dtk, batch push 200 baris 0,3 dtk (batas PostgREST 8 dtk per panggilan).
- Apps Script `Push Semua`: baris bermasalah dilewati (merah), bukan menghentikan push; push ditolak hanya kalau > 50% baris bermasalah. Setelah finalize: sync per 25 lesson, lalu remap. `Upload IdMap` juga menjalankan sync + remap. Menu `Sinkron Ulang Web App` tersedia.
- Menu lama `Content → Push` untuk sheet `N kotoba` tidak boleh dipakai lagi (akan menulis ulang ID lama).
- Batas: web app masih mengenali lesson lewat `kategori` + `nomor` tanpa level. Selama semua kotoba N2 aman; level lain butuh Fase 4.
