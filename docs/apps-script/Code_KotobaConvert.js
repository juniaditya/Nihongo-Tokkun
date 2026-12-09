/**
 * ============================================================
 * Konverter sekali pakai: sheet "<n> kotoba …" (layout lama) → "Kotoba Master" + "IdMap".
 *
 * - Hanya MEMBACA sheet lama dan IdRepairLog. Tidak menulis ke Supabase.
 * - Satu baris sheet lama = satu kotoba. Semua jadi Level N2, Lesson = nomor sheet.
 * - Kata = Soal Arti (cadangan: Soal Cara Baca, Flashcard Depan). Lesson di KC_SKIP_LESSONS
 *   tidak dikonversi. Kata ganda: kemunculan pertama disimpan, sisanya ke sheet
 *   "Duplikat Dibuang"; ID lamanya diarahkan ke kata yang disimpan.
 * - Kolom Kotoba Kalimat lama (AV..AZ) dilewati; Kalimat dimigrasi lewat SQL
 *   (docs/sql/kotoba_phase3_kalimat.sql).
 * - Kolom ID di Kotoba Master dibiarkan kosong; ID dibuat oleh RPC saat push pertama.
 *   IdMap memakai ID natural yang sama (Kotoba_<kata>_<cara baca>).
 *
 * Warna di Kotoba Master:
 *   merah  = tidak bisa di-push sampai diperbaiki (data wajib kosong, duplikat)
 *   kuning = perlu dicek manual (nilai diambil dari kolom cadangan / tidak cocok)
 * Ringkasan semua temuan ada di sheet "Konversi Laporan".
 * ============================================================
 */

var KC_LEGACY_REGEX = /^(\d+)\s*kotoba\b\s*(.*)$/i;
var KC_LEGACY_START_ROW = 3;
var KC_LEGACY_COLS = 47;          // A..AU (kolom Kalimat AV.. dilewati)
var KC_REPORT_SHEET = 'Konversi Laporan';
var KC_REPAIR_SHEET = 'IdRepairLog';

// Layout lama (0-based).
var KC_OLD = {
  arti:       { id: 0,  q: 1 },
  cara_baca:  { id: 6,  q: 7 },
  penggunaan: { id: 12, q: 13, expl: 18 },
  yohou:      { id: 22, q: 23, expl: 28 },
  ruigigo:    { id: 32, q: 33, expl: 38 },
  card:       { id: 42, depan: 43, hiragana: 44, arti: 45, penjelasan: 46 }
};

// Dibuat saat dipanggil: urutan load file Apps Script tidak dijamin, jadi KM_COLS
// (dari Code_KotobaMaster.js) belum tentu ada saat file ini dimuat.
function kcHeaderGroup_() {
  var g = new Array(KM_COLS).fill('');
  g[0] = 'Sistem'; g[1] = 'Kotoba'; g[8] = 'Arti (salah)'; g[11] = 'Cara Baca';
  g[16] = 'Penggunaan'; g[25] = '用法'; g[34] = '類義語';
  return g;
}
function kcHeaderCols_() {
  var ctx = ['Soal', 'Benar', 'Salah 1', 'Salah 2', 'Salah 3', 'Penjelasan Benar', 'Kenapa Salah 1', 'Kenapa Salah 2', 'Kenapa Salah 3'];
  return ['ID (otomatis)', 'Level', 'Lesson', 'Kotoba', 'Cara Baca', 'Arti', 'Arti Flashcard', 'Penjelasan Detail',
    'Salah 1', 'Salah 2', 'Salah 3',
    'Soal (opsional)', 'Benar (opsional)', 'Salah 1', 'Salah 2', 'Salah 3']
    .concat(ctx, ctx, ctx);
}

/* ---------------- logika murni (bisa diuji tanpa SpreadsheetApp) ---------------- */

// Lesson yang tidak dikonversi. Lesson 19 lama = salinan soal Lesson 18 + flashcard Lesson 32
// (dicek di DB 2026-12-09, tanpa riwayat). ID lamanya tetap dipetakan ke kata yang sama.
var KC_SKIP_LESSONS = [19];
var KC_DROPPED_SHEET = 'Duplikat Dibuang';

function kcVariants_(s) {
  return String(s || '').split(/\s*[\/／⇔]\s*/).map(kmNorm_).filter(function (x) { return x !== ''; });
}

/** Buang penanda homonim di akhir (やる② → やる) dan keterangan dalam kurung (ぼんやり（と） → ぼんやり). */
function kcStripMarker_(s) {
  return kmNorm_(s).replace(/\([^)]*\)/g, '').replace(/(?:[①-⑳]|\d+)$/, '');
}

/** Bentuk-bentuk sebuah kata untuk pencocokan: varian "A／B" + tanpa penanda. */
function kcForms_(s) {
  var out = [];
  kcVariants_(s).forEach(function (v) {
    if (out.indexOf(v) < 0) out.push(v);
    var bare = kcStripMarker_(v);
    if (bare && out.indexOf(bare) < 0) out.push(bare);
  });
  return out;
}

function kcIntersects_(a, b) {
  for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true;
  return false;
}

/** Katakana → hiragana (untuk membandingkan cara baca ブーム vs ぶーむ). */
function kcKanaFold_(s) {
  return kmNorm_(s).replace(/[ァ-ヶ]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0x60); });
}

/** Seluruhnya kana (boleh ー・／ dan penanda homonim). */
function kcIsKana_(s) {
  var n = kcVariants_(s).map(kcStripMarker_).join('');
  return n !== '' && /^[ぁ-ゖァ-ヺー・〜~]+$/.test(n);
}

/**
 * @param {Array<{lesson:number, sheetName:string, values:Array<Array<string>>}>} lessons
 *        values = display values mulai baris KC_LEGACY_START_ROW, minimal 47 kolom
 * @param {Array<Array<string>>} repairRows  baris IdRepairLog (tanpa header), kolom A..J
 */
function kcConvert_(lessons, repairRows) {
  var master = [], marks = [], idMap = [], report = [], dropped = [];
  var stats = { rows: 0, skippedEmpty: 0, skippedLessonRows: 0, droppedDuplicates: 0, red: 0, yellow: 0,
    idMap: 0, idConflicts: 0, repairMapped: 0, repairAmbiguous: 0 };
  var pairIdx = {};           // norm pair → master row index (kemunculan pertama)
  var oldIdOwner = {};        // old id → {newId, where}
  var oldIdCurrent = {};

  function where(l, rowNo) { return l.sheetName + ' baris ' + rowNo; }
  function pairKey(w, r) { return kmNorm_(w) + '|' + kcKanaFold_(r); }

  function addMap(oldId, target, lesson, section, src) {
    if (!oldId || !target) return;
    oldIdCurrent[oldId] = true;
    var prev = oldIdOwner[oldId];
    if (prev && prev.newId !== target) {
      idMap.push([oldId, target, String(lesson), section, src, 'CONFLICT: juga dipakai di ' + prev.where]);
      stats.idConflicts++;
      return;
    }
    if (prev) return;
    oldIdOwner[oldId] = { newId: target, where: src };
    idMap.push([oldId, target, String(lesson), section, src, 'OK']);
  }

  /** Tentukan kata/cara baca/arti dari satu baris lama + catatan pengecekan. */
  function resolveRow(g) {
    var cardDepan = g(KC_OLD.card.depan), cardHira = g(KC_OLD.card.hiragana);
    var cardArti = g(KC_OLD.card.arti), cardExpl = g(KC_OLD.card.penjelasan);
    var artiQ = g(KC_OLD.arti.q), artiCorrect = g(KC_OLD.arti.q + 1);
    var cbQ = g(KC_OLD.cara_baca.q), cbCorrect = g(KC_OLD.cara_baca.q + 1);
    var notes = [];   // {col, level, msg}

    // Kata: soal quiz dulu (5 soal terikat ke kata ini), flashcard hanya cadangan.
    var word = artiQ || cbQ || cardDepan;
    // Soal Arti ditulis kana, Soal Cara Baca kanji dengan jawaban = Soal Arti (せいぜい / 精々) → pakai kanji.
    if (artiQ && cbQ && kcIsKana_(artiQ) && !kcIsKana_(cbQ) && kcKanaFold_(cbCorrect) === kcKanaFold_(artiQ)) word = cbQ;
    var wordForms = kcForms_(word);
    var nWord = kmNorm_(word);
    var depanVariants = kcVariants_(cardDepan);
    var hiraVariants = kcVariants_(cardHira);
    var flashExact = cardDepan !== '' && kmNorm_(cardDepan) === nWord;
    var flashVariantIdx = depanVariants.indexOf(nWord);
    var cbMatch = cbQ !== '' && wordForms.indexOf(kmNorm_(cbQ)) >= 0;
    // Flashcard cocok kalau berbagi salah satu bentuk, atau ditulis dalam cara baca kata ini.
    var flashIsReading = cardDepan !== '' && cbMatch && kcKanaFold_(cardDepan) === kcKanaFold_(cbCorrect);
    var flashRelated = cardDepan !== '' && (flashExact || kcIntersects_(kcForms_(cardDepan), wordForms) || flashIsReading);

    // Cara baca.
    var reading = '';
    if (kcIsKana_(word)) {
      reading = kcVariants_(word).map(kcStripMarker_).join('／');   // kata kana: cara baca = kata itu sendiri (tanpa ②)
    } else if (cbMatch && cbCorrect) {
      reading = cbCorrect;
      if (flashExact && cardHira && kcKanaFold_(cardHira) !== kcKanaFold_(cbCorrect)) {
        notes.push({ col: KM_COL.reading, level: 'yellow',
          msg: 'Benar Cara Baca "' + cbCorrect + '" ≠ Hiragana flashcard "' + cardHira + '". Dipakai Benar Cara Baca.' });
      }
    } else if (flashExact && cardHira) {
      reading = cardHira;
    } else if (flashVariantIdx >= 0 && hiraVariants.length === depanVariants.length) {
      reading = hiraVariants[flashVariantIdx];
    } else if (cardHira && flashRelated) {
      reading = cardHira;
      notes.push({ col: KM_COL.reading, level: 'yellow', msg: 'Cara baca diambil dari Hiragana flashcard "' + cardHira + '". Cek.' });
    }
    if (!reading) {
      notes.push({ col: KM_COL.reading, level: 'red', msg: 'Cara baca untuk "' + word + '" tidak ditemukan. Isi Hiragana flashcard atau Benar Cara Baca di sheet lama.' });
    }

    // Soal Cara Baca lama menanyakan bagian lain dari kata → simpan di kolom Soal/Benar Cara Baca (opsional).
    var cbOverride = cbQ && !cbMatch ? { prompt: cbQ, correct: cbCorrect } : null;

    // Flashcard milik kata lain (baris tidak sejajar).
    if (cardDepan && !flashRelated) {
      notes.push({ col: KM_COL.word, level: 'yellow',
        msg: 'Flashcard Depan "' + cardDepan + '" bukan kata ini ("' + word + '"). Arti/penjelasan flashcard tidak dipakai.' });
    }

    var meaning = artiCorrect || (flashRelated ? cardArti : '');
    if (!meaning) notes.push({ col: KM_COL.meaning, level: 'red', msg: 'Arti tidak ditemukan (Benar Arti kosong).' });
    if (!word) notes.push({ col: KM_COL.word, level: 'red', msg: 'Kata tidak ditemukan (Soal Arti, Soal Cara Baca, Flashcard Depan kosong).' });

    return {
      word: word, reading: reading, meaning: meaning,
      flashcardMeaning: flashRelated && cardArti && kmOptKey_(cardArti) !== kmOptKey_(meaning) ? cardArti : '',
      explanation: flashRelated ? cardExpl : '',
      cardPair: cardDepan && cardHira ? pairKey(cardDepan, cardHira) : '',
      cbOverride: cbOverride,
      notes: notes
    };
  }

  function buildOut(l, g, r) {
    var out = new Array(KM_COLS).fill('');
    out[KM_COL.level] = 'N2';
    out[KM_COL.lesson] = String(l.lesson);
    out[KM_COL.word] = r.word;
    out[KM_COL.reading] = r.reading;
    out[KM_COL.meaning] = r.meaning;
    out[KM_COL.flashcardMeaning] = r.flashcardMeaning;
    out[KM_COL.explanation] = r.explanation;
    for (var w = 0; w < 3; w++) {
      out[KM_COL.artiWrong + w] = g(KC_OLD.arti.q + 2 + w);
      out[KM_COL.caraBacaWrong + w] = g(KC_OLD.cara_baca.q + 2 + w);
    }
    if (r.cbOverride) {
      out[KM_COL.caraBacaPrompt] = r.cbOverride.prompt;
      out[KM_COL.caraBacaCorrect] = r.cbOverride.correct;
    }
    KM_CONTEXT_SECTIONS.forEach(function (key) {
      var o = KC_OLD[key], s = KM_COL[key];
      for (var k = 0; k < 5; k++) out[s + k] = g(o.q + k);
      for (var e = 0; e < 4; e++) out[s + 5 + e] = g(o.expl + e);
    });
    return out;
  }

  function mapRowIds(l, g, rowNo, kotobaId, cardKotobaId) {
    var src = where(l, rowNo);
    ['arti', 'cara_baca', 'penggunaan', 'yohou', 'ruigigo'].forEach(function (sec) {
      addMap(g(KC_OLD[sec].id), kotobaId ? kotobaId + ':' + sec : '', l.lesson, sec, src);
    });
    addMap(g(KC_OLD.card.id), (cardKotobaId || kotobaId) ? (cardKotobaId || kotobaId) + ':card' : '', l.lesson, 'card', src);
  }

  function isSkip(l) { return KC_SKIP_LESSONS.indexOf(l.lesson) >= 0; }
  // Lesson yang dilewati diproses terakhir, supaya ID-nya bisa diarahkan ke kata yang sudah ada.
  var ordered = lessons.slice().sort(function (a, b) {
    return (isSkip(a) - isSkip(b)) || (a.lesson - b.lesson);
  });
  var deferredCards = [];   // kartu yang pasangannya baru diketahui setelah semua baris diproses

  ordered.forEach(function (l) {
    l.values.forEach(function (raw, i) {
      var rowNo = KC_LEGACY_START_ROW + i;
      var g = function (c) { return kmCell_(raw[c]); };
      var any = false;
      for (var c = 0; c < KC_LEGACY_COLS; c++) if (g(c) !== '') { any = true; break; }
      if (!any) { stats.skippedEmpty++; return; }

      var r = resolveRow(g);
      var key = r.word && r.reading ? pairKey(r.word, r.reading) : '';
      var kotobaId = key ? kmMakeId_(r.word, r.reading) : '';
      var firstIdx = key ? pairIdx[key] : undefined;

      if (isSkip(l)) {
        stats.skippedLessonRows++;
        var existing = firstIdx !== undefined ? kotobaId : '';
        deferredCards.push({ l: l, g: g, rowNo: rowNo, kotobaId: existing, cardPair: r.cardPair });
        return;
      }

      if (firstIdx !== undefined) {
        // Duplikat: simpan yang pertama, ID lama diarahkan ke sana, isi dicatat untuk disalin manual.
        stats.droppedDuplicates++;
        dropped.push([where(l, rowNo), String(KM_DATA_START_ROW + firstIdx)].concat(buildOut(l, g, r)));
        mapRowIds(l, g, rowNo, kotobaId, null);
        return;
      }

      var masterIdx = master.length;
      if (key) pairIdx[key] = masterIdx;
      var hasRed = false;
      r.notes.forEach(function (n) {
        marks.push({ idx: masterIdx, col: n.col, level: n.level, msg: n.msg });
        report.push([n.level === 'red' ? 'MERAH' : 'KUNING', String(KM_DATA_START_ROW + masterIdx), where(l, rowNo), kcHeaderCols_()[n.col], n.msg]);
        if (n.level === 'red') hasRed = true;
      });
      if (hasRed) stats.red++; else if (r.notes.length) stats.yellow++;
      master.push(buildOut(l, g, r));
      stats.rows++;
      mapRowIds(l, g, rowNo, kotobaId, null);
    });
  });

  // Baris lesson yang dilewati: soal → kata yang sama; kartu → kata milik flashcard itu sendiri.
  deferredCards.forEach(function (d) {
    var cardIdx = d.cardPair ? pairIdx[d.cardPair] : undefined;
    var cardKotobaId = cardIdx !== undefined ? kmMakeId_(master[cardIdx][KM_COL.word], master[cardIdx][KM_COL.reading]) : '';
    var src = where(d.l, d.rowNo);
    ['arti', 'cara_baca', 'penggunaan', 'yohou', 'ruigigo'].forEach(function (sec) {
      var oldId = d.g(KC_OLD[sec].id);
      if (!oldId) return;
      if (d.kotobaId) addMap(oldId, d.kotobaId + ':' + sec, d.l.lesson, sec, src);
      else idMap.push([oldId, '', String(d.l.lesson), sec, src, 'UNMAPPED: lesson dilewati, kata tidak ada di lesson lain']);
    });
    var cardOld = d.g(KC_OLD.card.id);
    if (cardOld) {
      var t = cardKotobaId || d.kotobaId;
      if (t) addMap(cardOld, t + ':card', d.l.lesson, 'card', src);
      else idMap.push([cardOld, '', String(d.l.lesson), 'card', src, 'UNMAPPED: lesson dilewati, kata tidak ada di lesson lain']);
    }
  });

  // IdRepairLog: ID lama (sebelum diperbaiki) → ID baru dari baris yang sekarang memegang NewID.
  (repairRows || []).forEach(function (rr) {
    var oldId = kmCell_(rr[7]), repairedId = kmCell_(rr[8]);
    if (!oldId || !repairedId) return;
    var target = oldIdOwner[repairedId];
    if (!target) {
      idMap.push([oldId, '', kmCell_(rr[4]), kmCell_(rr[5]), 'IdRepairLog', 'UNRESOLVED: NewID ' + repairedId + ' tidak ditemukan di sheet']);
      stats.repairAmbiguous++;
      return;
    }
    if (oldIdCurrent[oldId] || oldIdOwner[oldId]) {
      idMap.push([oldId, target.newId, kmCell_(rr[4]), kmCell_(rr[5]), 'IdRepairLog',
        'AMBIGUOUS: ID ini juga milik ' + (oldIdOwner[oldId] ? oldIdOwner[oldId].where : '?') + '; diputuskan per lesson saat remap']);
      stats.repairAmbiguous++;
      return;
    }
    oldIdOwner[oldId] = { newId: target.newId, where: 'IdRepairLog' };
    idMap.push([oldId, target.newId, kmCell_(rr[4]), kmCell_(rr[5]), 'IdRepairLog', 'OK']);
    stats.repairMapped++;
  });

  stats.idMap = idMap.filter(function (x) { return x[5] === 'OK'; }).length;
  return { master: master, marks: marks, idMap: idMap, report: report, dropped: dropped, stats: stats };
}

/* ---------------- akses sheet ---------------- */

function kcReadLegacyLessons_(ss) {
  var lessons = [];
  ss.getSheets().forEach(function (sh) {
    var m = sh.getName().match(KC_LEGACY_REGEX);
    if (!m) return;
    var last = sh.getLastRow();
    var values = [];
    if (last >= KC_LEGACY_START_ROW) {
      var cols = Math.min(Math.max(sh.getLastColumn(), 1), KC_LEGACY_COLS);
      values = sh.getRange(KC_LEGACY_START_ROW, 1, last - KC_LEGACY_START_ROW + 1, cols).getDisplayValues();
      values = values.map(function (r) { while (r.length < KC_LEGACY_COLS) r.push(''); return r; });
    }
    lessons.push({ lesson: Number(m[1]), sheetName: sh.getName(), values: values });
  });
  var nums = {};
  lessons.forEach(function (l) {
    if (nums[l.lesson]) throw new Error('Dua sheet dengan nomor lesson ' + l.lesson + ': "' + nums[l.lesson] + '" dan "' + l.sheetName + '".');
    nums[l.lesson] = l.sheetName;
  });
  return lessons;
}

function kcReadRepairLog_(ss) {
  var sh = ss.getSheetByName(KC_REPAIR_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 10).getDisplayValues();
}

function kcPrepareSheet_(ss, name, headerRows) {
  var sh = ss.getSheetByName(name);
  if (sh && sh.getLastRow() > headerRows) {
    throw new Error('Sheet "' + name + '" sudah berisi data. Hapus atau ganti nama sheet itu dulu kalau ingin konversi ulang.');
  }
  if (!sh) sh = ss.insertSheet(name);
  sh.clear();
  return sh;
}

function kmConvertLegacySheets() {
  requireSupabaseOperator_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lessons = kcReadLegacyLessons_(ss);
  if (!lessons.length) throw new Error('Tidak ada sheet "<n> kotoba" yang ditemukan.');

  // Cek semua sheet tujuan sebelum menulis apa pun.
  [[KM_SHEET_NAME, 2], [KM_IDMAP_SHEET_NAME, 1], [KC_REPORT_SHEET, 1], [KC_DROPPED_SHEET, 1]].forEach(function (t) {
    var sh = ss.getSheetByName(t[0]);
    if (sh && sh.getLastRow() > t[1]) {
      throw new Error('Sheet "' + t[0] + '" sudah berisi data. Hapus atau ganti nama sheet itu dulu kalau ingin konversi ulang.');
    }
  });

  var res = kcConvert_(lessons, kcReadRepairLog_(ss));

  // Kotoba Master.
  var km = kcPrepareSheet_(ss, KM_SHEET_NAME, 2);
  if (km.getMaxColumns() < KM_COLS) km.insertColumnsAfter(km.getMaxColumns(), KM_COLS - km.getMaxColumns());
  km.getRange(1, 1, 2, KM_COLS).setValues([kcHeaderGroup_(), kcHeaderCols_()]).setFontWeight('bold');
  km.setFrozenRows(2);
  km.setFrozenColumns(5);
  if (res.master.length) {
    var need = KM_DATA_START_ROW + res.master.length - 1;
    if (km.getMaxRows() < need) km.insertRowsAfter(km.getMaxRows(), need - km.getMaxRows());
    var dataRange = km.getRange(KM_DATA_START_ROW, 1, res.master.length, KM_COLS);
    dataRange.setNumberFormat('@');               // teks polos, tanpa konversi tanggal/angka
    dataRange.setValues(res.master);
    var bg = res.master.map(function () { return new Array(KM_COLS).fill(null); });
    var notes = res.master.map(function () { return new Array(KM_COLS).fill(''); });
    res.marks.forEach(function (m) {
      if (m.level === 'red' || bg[m.idx][m.col] === null) bg[m.idx][m.col] = m.level === 'red' ? KM_COLOR_ERROR : KM_COLOR_DECIDE;
      notes[m.idx][m.col] = notes[m.idx][m.col] ? notes[m.idx][m.col] + '\n' + m.msg : m.msg;
    });
    dataRange.setBackgrounds(bg);
    dataRange.setNotes(notes);
  }
  km.getRange(1, 1, km.getMaxRows(), 1).setBackground('#eeeeee');

  // IdMap.
  var im = kcPrepareSheet_(ss, KM_IDMAP_SHEET_NAME, 1);
  im.getRange(1, 1, 1, 6).setValues([['OldID', 'NewID', 'Lesson', 'Section', 'Sumber', 'Status']]).setFontWeight('bold');
  im.setFrozenRows(1);
  if (res.idMap.length) {
    im.getRange(2, 1, res.idMap.length, 6).setNumberFormat('@').setValues(res.idMap);
  }

  // Laporan.
  var rp = kcPrepareSheet_(ss, KC_REPORT_SHEET, 1);
  rp.getRange(1, 1, 1, 5).setValues([['Tingkat', 'Baris Kotoba Master', 'Asal', 'Kolom', 'Masalah']]).setFontWeight('bold');
  rp.setFrozenRows(1);
  if (res.report.length) rp.getRange(2, 1, res.report.length, 5).setNumberFormat('@').setValues(res.report);

  // Duplikat yang dibuang (isinya bisa disalin manual ke baris yang dipertahankan).
  var dp = kcPrepareSheet_(ss, KC_DROPPED_SHEET, 1);
  var dpCols = 2 + KM_COLS;
  if (dp.getMaxColumns() < dpCols) dp.insertColumnsAfter(dp.getMaxColumns(), dpCols - dp.getMaxColumns());
  dp.getRange(1, 1, 1, dpCols).setValues([['Asal', 'Dipertahankan di baris Kotoba Master'].concat(kcHeaderCols_())]).setFontWeight('bold');
  dp.setFrozenRows(1);
  if (res.dropped.length) dp.getRange(2, 1, res.dropped.length, dpCols).setNumberFormat('@').setValues(res.dropped);

  var s = res.stats;
  return {
    lessonSheets: lessons.length,
    kotobaRows: s.rows,
    barisLessonDilewati: s.skippedLessonRows,
    duplikatDibuang: s.droppedDuplicates,
    barisMerah: s.red,
    barisKuning: s.yellow,
    idMapOk: s.idMap,
    idMapConflict: s.idConflicts,
    idRepairMapped: s.repairMapped,
    idRepairPerluKeputusan: s.repairAmbiguous,
    next: 'Perbaiki sel merah, cek sel kuning (lihat "' + KC_REPORT_SHEET + '"), lalu Kotoba Master → Validasi Sheet.'
  };
}

/* ---------------- ringkasan laporan ---------------- */

/** Kelompokkan "Konversi Laporan" per jenis masalah: jumlah + 3 contoh. */
function kmSummarizeReport() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KC_REPORT_SHEET);
  if (!sh || sh.getLastRow() < 2) throw new Error('Sheet "' + KC_REPORT_SHEET + '" kosong.');
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getDisplayValues();
  var groups = {};
  rows.forEach(function (r) {
    var kind = r[0] + ' · ' + r[4].replace(/"[^"]*"/g, '"…"').replace(/baris \d+/g, 'baris N');
    var grp = groups[kind] || (groups[kind] = { n: 0, ex: [] });
    grp.n++;
    if (grp.ex.length < 3) grp.ex.push(r[2] + ' → ' + r[4]);
  });
  var lines = Object.keys(groups).sort(function (a, b) { return groups[b].n - groups[a].n; }).map(function (k) {
    return groups[k].n + ' × ' + k + '\n   ' + groups[k].ex.join('\n   ');
  });
  var text = lines.join('\n\n');
  Logger.log(text);
  return text;
}

function kmSummarizeFromMenu() {
  var ui = SpreadsheetApp.getUi();
  try { ui.alert('Ringkasan Konversi Laporan', kmSummarizeReport(), ui.ButtonSet.OK); }
  catch (err) { ui.alert('Ringkasan Konversi Laporan', 'Gagal: ' + err.message, ui.ButtonSet.OK); }
}
