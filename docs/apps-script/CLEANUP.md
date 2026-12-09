# Cleanup Apps Script

Web app belajar sudah di Next.js, jadi Apps Script tinggal jadi alat authoring:

| File di Apps Script | Isi |
|---|---|
| `Code.js` | Push Bunpou & Dokkai, buat sheet Bunpou/Dokkai baru, helper Supabase |
| `Code_KotobaMaster.js` | Validasi & push Kotoba Master (semua level N5–N1) |
| `appsscript.json` | Manifest tanpa web app |

## Langkah

1. **Backup**: File → Buat salinan (spreadsheet), dan di editor Apps Script salin isi semua file ke dokumen cadangan.
2. **Ganti file di editor Apps Script**
   - Ganti isi `Code.js` dengan [Code.js](Code.js).
   - Ganti isi `Code_KotobaMaster.js` dengan [Code_KotobaMaster.js](Code_KotobaMaster.js).
   - Hapus file: `Code_KotobaConvert.js`, file Phase 5/6 (berisi `PHASE6_…`, `loginPhase5_`, `phase55…`), dan `Index.html`.
   - Project Settings → centang "Show appsscript.json", lalu ganti isinya dengan [appsscript.json](appsscript.json).
3. **Matikan deployment web app lama**: Deploy → Manage deployments → Archive.
4. **Muat ulang spreadsheet**. Menu yang muncul: "Bunpou & Dokkai" dan "Kotoba Master". Coba "Tes Koneksi Supabase", lalu "Cek Semua Sheet (dry run)". Hasil yang diharapkan: semua lesson `sama`, `perluPush: 0`.
5. **Hapus sheet** yang tidak dibaca lagi oleh kode:
   - semua `N kotoba`
   - `IdMap`, `Konversi Laporan`, `Duplikat Dibuang`, `IdRepairLog`
   - sisa sheet runtime lama kalau masih ada (`MigrationLog`, `Attempts`, `Progress`, dll.)
6. **Script Properties** (opsional): yang dipakai hanya `SUPABASE_URL` dan `SUPABASE_SECRET_KEY`. Flag lama (`CONTENT_READ_SOURCE`, `QUIZ_HISTORY_*`, `FLASHCARD_FSRS_*`, `AUTH_PROVIDER`, `PHASE6_*`, dll.) boleh dihapus.

## Perubahan perilaku

- **ID otomatis**: saat Push, sel ID yang kosong pada baris lengkap di sheet Bunpou/Dokkai diisi sendiri (dulu lewat editor admin web app).
- **Lebih ringan**: cek/push membaca Supabase per lesson, bukan seluruh tabel (`question_options` saja puluhan ribu baris).
- **Hanya lesson yang berubah yang ditulis**, lalu dibaca ulang untuk verifikasi.
- **Kalau waktu hampir habis** (±4,5 menit), push berhenti rapi; jalankan lagi untuk melanjutkan.
- **Tidak ada penghapusan**: baris yang hanya ada di Supabase dibiarkan, dilaporkan sebagai "hanya di Supabase".
- **Push Bunpou/Dokkai tidak lagi menyentuh kotoba**. Kotoba hanya lewat Kotoba Master.
- **Penjaga ID ganda**: push ditolak kalau ID di sheet ternyata milik lesson lain.
