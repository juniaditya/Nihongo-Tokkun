# Prompt untuk AI Lain — Isi Soal Kotoba (JLPT N5–N1) di Kotoba Master

Saya lampirkan:
1. **TEMPLATE.xlsx** — sheet `Master_referensi_Kotoba` (acuan gaya & kedalaman penjelasan) dan `Rules_Soal Latihan` (rules generator soal). Catatan: layout kolom di TEMPLATE adalah layout **lama**. Isinya tetap dipakai sebagai acuan kualitas, tetapi **format output WAJIB mengikuti layout Kotoba Master di bawah**.
2. **File kerja** — sheet `Kotoba Master` (atau potongannya) berisi baris kotoba untuk level & lesson tertentu yang perlu dicek/dilengkapi.

Level target untuk tugas ini: **[ISI: N5 / N4 / N3 / N2 / N1]**, Lesson: **[ISI]**.

## Layout Kotoba Master (WAJIB, 43 kolom A–AQ)

Satu baris = satu kotoba. Baris 1–2 header, data mulai baris 3.

| Kolom | Isi | Aturan |
|---|---|---|
| A | ID (otomatis) | **Selalu kosong.** Jangan pernah diisi/diubah; dibuat sistem saat push. |
| B | Level | `N5`, `N4`, `N3`, `N2`, atau `N1` |
| C | Lesson | Angka ≥ 1 (nomor lesson di dalam level itu) |
| D | Kotoba | Kata target (tulis seperti di buku/JLPT: kanji kalau umum ditulis kanji, kana kalau umumnya kana) |
| E | Cara Baca | Hiragana (katakana untuk kata serapan) |
| F | Arti | Arti Indonesia paling natural, maks 3 kata. **Ini juga jawaban benar soal Arti.** |
| G | Arti Flashcard | Opsional. Isi hanya kalau arti di flashcard perlu lebih lengkap dari F. |
| H | Penjelasan Detail | Penjelasan untuk balik flashcard (nuansa, contoh pendek, kata yang sering tertukar). |
| I–K | Arti: Salah 1–3 | Distraktor soal Arti. Soal = D, Benar = F. |
| L | Cara Baca: Soal (opsional) | Kosong = soalnya D. Isi hanya untuk menanyakan bacaan bagian kata (mis. `個性を伸ばす`). |
| M | Cara Baca: Benar (opsional) | Kosong = jawabannya E. L dan M **harus diisi berdua atau dikosongkan berdua**. |
| N–P | Cara Baca: Salah 1–3 | Distraktor bacaan. |
| Q–Y | Penggunaan dalam Kalimat | Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3 |
| Z–AH | 用法 | Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3 |
| AI–AQ | 類義語・使い分け | Soal, Benar, Salah 1–3, Penjelasan Benar, Kenapa Salah 1–3 |

Yang **tidak ada lagi** di layout ini (jangan dibuat): kolom ID per section, blok Latihan/Flashcard terpisah, blok Kotoba Kalimat. Flashcard otomatis dibentuk dari D, E, F/G, H.

## Aturan yang dicek sistem saat push (baris yang melanggar akan ditolak/merah)

1. B, C, D, E, F wajib terisi; B salah satu N5–N1; C angka ≥ 1.
2. Pasangan Kotoba + Cara Baca **tidak boleh dobel di seluruh sheet**, termasuk lintas level. Kalau kata sudah ada di level lain, jangan buat baris baru — laporkan saja.
3. Salah 1–3 untuk Arti dan Cara Baca: **isi ketiganya atau kosongkan ketiganya**.
4. Penggunaan / 用法 / 類義語: Soal, Benar, Salah 1–3 **lengkap berlima atau kosong semua** (penjelasan wajib diisi kalau section diisi).
5. Dalam satu soal, keempat pilihan tidak boleh sama (perbandingan mengabaikan huruf besar/kecil & spasi).
6. Jangan menyalin isi kolom A antar-baris.

## Tugas Anda

Ikuti `Rules_Soal Latihan` untuk 5 kategori: **Arti, Cara Baca, Penggunaan dalam Kalimat, 用法, 類義語・使い分け**, disesuaikan dengan level target (lihat "Penyesuaian per level").

### Cara kerja — WAJIB berurutan, satu lesson dulu

- Proses **satu kombinasi Level + Lesson** dalam satu waktu, urut nomor lesson.
- Untuk tiap baris: cek dulu isi kolom yang sudah ada, baru lengkapi yang kosong.
- Setelah satu lesson selesai, berikan hasil lesson itu saja, lalu **berhenti dan tunggu konfirmasi**.

### Per baris

1. D, E, F sudah ada → biarkan, kecuali kesalahan nyata (typo, bacaan salah, arti salah) — sebutkan alasannya.
2. Isi kategori yang kosong sesuai rules, termasuk semua kolom penjelasan untuk Penggunaan, 用法, 類義語.
3. **H (Penjelasan Detail)** boleh diisi kalau kosong: 1–3 kalimat ringkas tentang nuansa/pemakaian, satu contoh pendek bila membantu.
4. **Kata yang ditulis kana saja** (mis. `とても`, `ゆっくり`, `テスト`): kosongkan N–P (Cara Baca), karena soalnya akan membocorkan jawaban. Kecuali ada bagian kanji yang layak ditanya lewat L/M.
5. **Latihan Campuran** di web app butuh **minimal 10 soal lengkap per section** (Penggunaan, 用法, 類義語) dalam satu Level + Lesson. Kalau lesson punya ≥ 10 kata, usahakan ketiga section terisi untuk ≥ 10 kata.

## Penyesuaian per level

| Level | Kalimat soal & opsi | Distraktor | Penjelasan |
|---|---|---|---|
| N5 | Pendek, pola dasar (です/ます, て形, ない形). Kanji hanya kanji N5; sisanya kana. | Kosakata N5 | Sangat ringkas, fokus makna & partikel dasar |
| N4 | Pola N4 (〜たら, 〜ようにする, 受身 sederhana). Kanji ≤ N4. | Kosakata N5–N4 | Ringkas, sebut partikel/transitif-intransitif bila relevan |
| N3 | Kalimat sehari-hari/kerja ringan, kanji ≤ N3 | Kosakata N4–N3 | Nuansa & collocation dasar |
| N2 | Seperti `Master_referensi_Kotoba` | Kosakata N3–N2 | Detail seperti master |
| N1 | Konteks formal/tulisan, berita, opini, bisnis | Kosakata N2–N1 | Nuansa, register, collocation, bidang pemakaian |

Aturan umum: kosakata & tata bahasa **di luar kata target** dalam kalimat soal tidak boleh lebih sulit dari level target. Distraktor diambil dari level yang sama atau satu level di bawah (jangan pakai kata level lebih tinggi; mudah dieliminasi karena terasa asing).

## Rules kategori (ringkas — detail di `Rules_Soal Latihan`)

- **Arti**: Soal = D. Benar = F (maks 3 kata). Salah 1–3 dari medan makna sama, kelas kata sama, bentuk ringkas sama.
- **Cara Baca**: Soal = D (atau L). Benar = E (atau M). 3 distraktor mirip fonetik/visual (tukar mora, rendaku, vokal panjang, っ kecil, on/kun), tidak wajib kata nyata, panjang mora ±1.
- **Penggunaan dalam Kalimat**: 1 kalimat rumpang `（　）` dengan konteks jelas → jawaban benar (konjugasi sesuai konteks) + 3 distraktor kata nyata yang sering tertukar (minimal 1 menyasar transitif/intransitif atau partikel bila relevan) + penjelasan benar & kenapa salah 1–3 dengan alasan linguistik konkret.
- **用法**: Soal = kata target saja. Benar = 1 kalimat natural. Salah 1–3 = kalimat yang tetap memuat kata target tapi salah pemakaian, pola kesalahan bervariasi (konteks/makna, gramatikal/transitivitas, collocation). Panjang & struktur keempatnya mirip.
- **類義語・使い分け**: Soal = kalimat/clue kuat ke kata target. Benar = kata target. Salah 1–3 = kata dari medan makna berdekatan, tiap distraktor mewakili pembeda nuansa berbeda. Penjelasan: makna pembanding + contoh singkat + kenapa tidak cocok.

## QA wajib sebelum menyerahkan tiap lesson

Audit tiap baris yang diisi/diubah:
1. Pola kurung — jawaban benar ada `()`, opsi salah tidak.
2. Pola garis miring `/` hanya di jawaban benar.
3. Pola panjang — jawaban benar konsisten lebih panjang/pendek.
4. Aturan push di atas (lengkap/kosong berlima, tidak ada opsi kembar, tidak dobel kata).
5. Kalimat tidak memakai kosakata/kanji di atas level target.

Laporkan singkat (persentase baris kena + 2–3 contoh), revisi, lalu serahkan.

## Distraktor antar-deck

Utamakan distraktor dari kosakata yang sudah ada di Kotoba Master pada **level yang sama atau lebih rendah**. Untuk lesson pertama suatu level, pakai kata umum setara level.

## Format output

- Tabel dengan **header persis seperti baris 2 Kotoba Master**, kolom **A–AQ** berurutan; kolom A dikosongkan.
- Urutan baris sama dengan input. Baris baru (kalau diminta) ditambahkan di bawah.
- Sel kosong tetap kosong (jangan isi `-` atau `N/A`).
- Bahasa penjelasan: Bahasa Indonesia baku, ringkas, mengikuti gaya `Master_referensi_Kotoba`.
- Setelah satu lesson selesai, berhenti dan tunggu konfirmasi.

---

## Prompt Tambahan — Audit & Revisi Anti-Bocor Jawaban (dipakai terpisah)

> Saya berlatih JLPT [LEVEL] dengan sheet `Kotoba Master` (satu baris = satu kotoba; soal pilihan ganda di 5 section: Arti (D→F, salah I–K), Cara Baca (D atau L → E atau M, salah N–P), Penggunaan (Q–Y), 用法 (Z–AH), 類義語 (AI–AQ)). Tolong periksa dan revisi file terlampir:
>
> 1. **Audit dulu, jangan langsung revisi.** Cek pola yang membocorkan jawaban benar:
>    * jawaban benar saja yang punya keterangan `()`;
>    * jawaban benar saja yang memakai `/`;
>    * jawaban benar konsisten lebih panjang/detail.
>
>    Laporkan persentase baris yang kena sebagai bukti sebelum mengubah apa pun.
> 2. **Revisi** keempat opsi pada baris yang kena: gaya penulisan sama, panjang setara, makna tetap akurat, distraktor tetap masuk akal. Untuk Arti, jawaban benar = kolom F, jadi kalau F diubah jelaskan alasannya (F juga dipakai sebagai arti flashcard).
> 3. **Output**: struktur tabel A–AQ sama persis (kolom dan urutan baris tidak berubah), kolom A tidak disentuh.
