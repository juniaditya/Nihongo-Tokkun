/**
 * ============================================================
 * Kotoba Master — validasi & push ke Supabase
 * Rencana: docs/KOTOBA_MIGRATION_PLAN.md
 *
 * Bergantung pada fungsi di Code.js: supabaseRequest_, requireSupabaseOperator_.
 * Detail kamus, relasi kata, dan contoh kalimat (kolom AR–BF) ada di Code_KotobaDetail.js.
 * Menu dipasang lewat addKotobaMasterMenu_() — panggil dari onOpen() di Code.js.
 * ============================================================
 */

var KM_SHEET_NAME = 'Kotoba Master';
var KM_DATA_START_ROW = 3;
var KM_COLS = 43;               // A..AQ (soal); kolom detail AR..BF ada di Code_KotobaDetail.js
var KM_PUSH_BATCH = 200;
var KM_LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];

// Indeks kolom (0-based) layout Kotoba Master.
var KM_COL = {
  id: 0, level: 1, lesson: 2, word: 3, reading: 4, meaning: 5,
  flashcardMeaning: 6, explanation: 7,
  artiWrong: 8,        // I..K
  caraBacaPrompt: 11,  // L  (opsional; kosong = Kotoba)
  caraBacaCorrect: 12, // M  (opsional; kosong = Cara Baca)
  caraBacaWrong: 13,   // N..P
  penggunaan: 16,      // Q..Y
  yohou: 25,           // Z..AH
  ruigigo: 34          // AI..AQ
};
var KM_CONTEXT_SECTIONS = ['penggunaan', 'yohou', 'ruigigo'];
var KM_SECTION_LABEL = { arti: 'Arti', cara_baca: 'Cara Baca', penggunaan: 'Penggunaan', yohou: '用法', ruigigo: '類義語' };

var KM_COLOR_ERROR = '#f4c7c3';
var KM_COLOR_DECIDE = '#fff2cc';
var KM_COLOR_INFO = '#fce5cd';

/* ---------------- util murni (tanpa SpreadsheetApp) ---------------- */

function kmCell_(v) {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

/** Sama dengan public.kotoba_norm di Postgres: NFKC lalu buang semua spasi. */
function kmNorm_(s) {
  return String(s || '').normalize('NFKC').replace(/\s+/g, '');
}

/** Sama dengan public.make_kotoba_id. ID final tetap ditentukan RPC. */
function kmMakeId_(word, reading) {
  return 'Kotoba_' + kmNorm_(word) + '_' + kmNorm_(reading);
}

/** Pembanding teks opsi quiz (bukan untuk ID). */
function kmOptKey_(s) {
  return String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function kmIsBlankRow_(row) {
  for (var c = 1; c < row.length; c++) {
    var v = kmCell_(row[c]);
    // Checkbox "Biasa Kana" yang tidak dicentang terbaca FALSE di setiap baris.
    if (v !== '' && !(c === KM_DETAIL_COL.usuallyKana && v.toUpperCase() === 'FALSE')) return false;
  }
  return true;
}

/**
 * Ubah nilai sheet (mulai baris data) menjadi payload RPC + daftar masalah.
 * @param {Array<Array>} values  baris data, kolom A..AQ
 * @param {number} firstRowNo    nomor baris sheet untuk values[0]
 * @return {{rows: Array, issues: Array<{rowNo:number, col:number, msg:string}>}}
 */
function kmBuildPushRows_(values, firstRowNo) {
  var rows = [];
  var issues = [];
  var seenKey = {};
  var seenId = {};

  values.forEach(function (row, i) {
    var rowNo = firstRowNo + i;
    var g = function (c) { return kmCell_(row[c]); };
    function issue(col, msg) { issues.push({ rowNo: rowNo, col: col, msg: msg }); }
    if (kmIsBlankRow_(row)) return;

    var id = g(KM_COL.id);
    var level = g(KM_COL.level).toUpperCase();
    var lesson = g(KM_COL.lesson);
    var word = g(KM_COL.word);
    var reading = g(KM_COL.reading);
    var meaning = g(KM_COL.meaning);

    if (KM_LEVELS.indexOf(level) < 0) issue(KM_COL.level, 'Level harus N5, N4, N3, N2, atau N1.');
    if (!/^\d+$/.test(lesson) || Number(lesson) < 1) issue(KM_COL.lesson, 'Lesson harus angka >= 1.');
    if (!word) issue(KM_COL.word, 'Kotoba wajib diisi.');
    if (!reading) issue(KM_COL.reading, 'Cara Baca wajib diisi.');
    if (!meaning) issue(KM_COL.meaning, 'Arti wajib diisi.');

    if (word && reading) {
      var key = kmNorm_(word) + '|' + kmNorm_(reading);
      if (seenKey[key]) issue(KM_COL.word, 'Duplikat: kata yang sama sudah ada di baris ' + seenKey[key] + '.');
      else seenKey[key] = rowNo;
    }
    if (id) {
      if (seenId[id]) issue(KM_COL.id, 'ID yang sama juga ada di baris ' + seenId[id] + '. Jangan menyalin kolom ID.');
      else seenId[id] = rowNo;
    }

    function checkOptions(col, label, correct, wrongs) {
      var keys = [kmOptKey_(correct)].concat(wrongs.map(kmOptKey_));
      for (var a = 0; a < keys.length; a++) {
        for (var b = a + 1; b < keys.length; b++) {
          if (keys[a] && keys[a] === keys[b]) {
            issue(col, label + ': ada dua pilihan jawaban yang sama ("' + (a === 0 ? correct : wrongs[a - 1]) + '").');
            return;
          }
        }
      }
    }

    function simpleSection(col, label, correct) {
      var w = [g(col), g(col + 1), g(col + 2)];
      var filled = w.filter(function (x) { return x !== ''; }).length;
      if (filled > 0 && filled < 3) issue(col, label + ': isi ketiga jawaban salah, atau kosongkan semuanya.');
      if (filled === 3) checkOptions(col, label, correct, w);
      return { wrong1: w[0], wrong2: w[1], wrong3: w[2] };
    }

    // Soal Cara Baca boleh menanyakan bagian kata (個性を伸ばす → 伸ばす / のばす).
    function caraBacaSection() {
      var p = g(KM_COL.caraBacaPrompt), c = g(KM_COL.caraBacaCorrect);
      if ((p === '') !== (c === '')) {
        issue(KM_COL.caraBacaPrompt, 'Cara Baca: isi Soal dan Benar sekaligus, atau kosongkan keduanya (pakai Kotoba / Cara Baca).');
      }
      var sec = simpleSection(KM_COL.caraBacaWrong, 'Cara Baca', c || reading);
      sec.prompt = p;
      sec.correct = c;
      return sec;
    }

    function contextSection(key) {
      var s = KM_COL[key];
      var cells = [];
      for (var c = 0; c < 9; c++) cells.push(g(s + c));
      var core = cells.slice(0, 5);
      var anyFilled = cells.some(function (x) { return x !== ''; });
      var coreFilled = core.filter(function (x) { return x !== ''; }).length;
      if (anyFilled && coreFilled < 5) {
        issue(s, KM_SECTION_LABEL[key] + ': Soal, Benar, dan Salah 1–3 wajib lengkap (atau kosongkan section ini).');
      }
      if (coreFilled === 5) checkOptions(s, KM_SECTION_LABEL[key], core[1], core.slice(2, 5));
      return {
        prompt: cells[0], correct: cells[1], wrong1: cells[2], wrong2: cells[3], wrong3: cells[4],
        expl_correct: cells[5], expl_wrong1: cells[6], expl_wrong2: cells[7], expl_wrong3: cells[8]
      };
    }

    var payload = {
      row: rowNo,
      id: id,
      level: level,
      lesson: lesson,
      word: word,
      reading: reading,
      meaning: meaning,
      flashcard_meaning: g(KM_COL.flashcardMeaning),
      explanation: g(KM_COL.explanation),
      arti: simpleSection(KM_COL.artiWrong, 'Arti', meaning),
      cara_baca: caraBacaSection()
    };
    KM_CONTEXT_SECTIONS.forEach(function (key) { payload[key] = contextSection(key); });
    rows.push(payload);
  });

  return { rows: rows, issues: issues };
}

/* ---------------- akses sheet ---------------- */

function kmGetSheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KM_SHEET_NAME);
  if (!sheet) throw new Error('Sheet "' + KM_SHEET_NAME + '" belum ada.');
  return sheet;
}

function kmReadValues_(sheet) {
  var last = sheet.getLastRow();
  if (last < KM_DATA_START_ROW) return [];
  // getDisplayValues: teks persis seperti tampil (tanpa konversi tanggal/angka).
  // Kolom detail (AR..AX) mungkin belum ada sebelum "Siapkan Detail Kamus" dijalankan.
  var width = kmSheetWidth_(sheet);
  return sheet.getRange(KM_DATA_START_ROW, 1, last - KM_DATA_START_ROW + 1, width).getDisplayValues()
    .map(function (r) { while (r.length < KM_TOTAL_COLS) r.push(''); return r; });
}

function kmSheetWidth_(sheet) {
  return Math.min(KM_TOTAL_COLS, sheet.getMaxColumns());
}

/** Tandai masalah: reset warna/catatan di area data, lalu warnai sel bermasalah (merah menang atas kuning). */
function kmMarkIssues_(sheet, rowCount, issues, color) {
  if (rowCount < 1) return;
  var width = kmSheetWidth_(sheet);
  var range = sheet.getRange(KM_DATA_START_ROW, 1, rowCount, width);
  var bg = [], notes = [];
  for (var r = 0; r < rowCount; r++) {
    bg.push(new Array(width).fill(null));
    notes.push(new Array(width).fill(''));
  }
  issues.forEach(function (it) {
    var r = it.rowNo - KM_DATA_START_ROW;
    if (r < 0 || r >= rowCount || it.col >= width) return;
    var c = it.color || color || KM_COLOR_ERROR;
    if (bg[r][it.col] !== KM_COLOR_ERROR) bg[r][it.col] = c;
    notes[r][it.col] = notes[r][it.col] ? notes[r][it.col] + '\n' + it.msg : it.msg;
  });
  range.setBackgrounds(bg);
  range.setNotes(notes);
}

/* ---------------- validasi ---------------- */

function kmValidateSheet() {
  var sheet = kmGetSheet_();
  var values = kmReadValues_(sheet);
  var built = kmBuildPushRows_(values, KM_DATA_START_ROW);
  var detail = kdCollect_(values, built.rows);
  kmMarkIssues_(sheet, values.length, built.issues.concat(detail.masterIssues));
  var badRows = {};
  built.issues.forEach(function (it) { badRows[it.rowNo] = true; });
  var contoh = 0, relasi = 0;
  Object.keys(detail.byKey).forEach(function (k) {
    contoh += detail.byKey[k].examples.length;
    relasi += detail.byKey[k].relations.length;
  });
  return {
    ok: built.issues.length === 0 && !detail.blocked,
    rows: built.rows.length, issues: built.issues.length, badRows: Object.keys(badRows).length,
    detail: {
      kataDitahan: detail.blocked,
      peringatanRelasi: detail.masterIssues.filter(function (m) { return m.color === KM_COLOR_WARN; }).length,
      contohSiapPush: contoh,
      relasiSiapPush: relasi
    }
  };
}

/* ---------------- push ---------------- */

function kmRpc_(name, payload) {
  return supabaseRequest_('rpc/' + name, { method: 'post', payload: payload || {} });
}

var KM_MIN_VALID_RATIO = 0.5;    // tolak push kalau lebih dari separuh baris bermasalah

/**
 * Push semua baris valid. Baris bermasalah dilewati (ditandai merah), tidak menghentikan push.
 * Web app membaca tabel kotoba_* langsung (Fase 6), jadi tidak ada sinkron setelah push.
 */
function kmPushAll() {
  requireSupabaseOperator_();
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) throw new Error('Push lain sedang berjalan di spreadsheet ini.');
  try {
    var sheet = kmGetSheet_();
    var values = kmReadValues_(sheet);
    var built = kmBuildPushRows_(values, KM_DATA_START_ROW);
    var bad = {};
    built.issues.forEach(function (it) { bad[it.rowNo] = true; });
    var sendRows = built.rows.filter(function (r) { return !bad[r.row]; });
    if (!sendRows.length) throw new Error('Tidak ada baris kotoba valid untuk di-push.');
    if (sendRows.length < built.rows.length * KM_MIN_VALID_RATIO) {
      kmMarkIssues_(sheet, values.length, built.issues);
      throw new Error('Push dibatalkan: ' + (built.rows.length - sendRows.length) + ' dari ' + built.rows.length +
        ' baris bermasalah. Sheet kemungkinan rusak (kolom bergeser?). Cek sel merah.');
    }

    var detail = kdCollect_(values, built.rows);

    var runId = kmRpc_('start_kotoba_push');
    var totals = { inserted: 0, updated: 0, unchanged: 0 };
    var idByRow = {};
    var errors = [];
    try {
      for (var start = 0; start < sendRows.length; start += KM_PUSH_BATCH) {
        var res = kmRpc_('upsert_kotoba_batch', { p_run_id: runId, p_rows: sendRows.slice(start, start + KM_PUSH_BATCH) });
        totals.inserted += res.inserted;
        totals.updated += res.updated;
        totals.unchanged += res.unchanged;
        (res.ids || []).forEach(function (x) { idByRow[x.row] = x.id; });
        Array.prototype.push.apply(errors, res.errors || []);
      }
      var rejected = {};
      errors.forEach(function (e) { rejected[e.row] = true; });
      var sentIds = {};
      sendRows.forEach(function (r) { if (!rejected[r.row] && idByRow[r.row]) sentIds[r.row] = idByRow[r.row]; });
      var detailRes = kdPushDetails_(runId, detail, sentIds);
      var fin = kmRpc_('finalize_kotoba_push', { p_run_id: runId, p_expected_rows: sendRows.length - errors.length });
    } catch (err) {
      try { kmRpc_('abort_kotoba_push', { p_run_id: runId, p_reason: 'push_failed' }); } catch (ignored) { }
      throw err;
    }

    // Tandai baris yang dilewati (validasi lokal + ditolak server).
    var marks = built.issues.concat(errors.map(function (e) {
      return { rowNo: e.row, col: KM_COL.word, msg: e.message };
    }));
    kmMarkIssues_(sheet, values.length, marks.concat(detail.masterIssues));

    // Tulis ID baru ke kolom A (hanya sel kosong).
    var idRange = sheet.getRange(KM_DATA_START_ROW, 1, values.length, 1);
    var idValues = idRange.getValues();
    var newIds = 0;
    for (var r = 0; r < idValues.length; r++) {
      var assigned = idByRow[KM_DATA_START_ROW + r];
      if (assigned && kmCell_(idValues[r][0]) === '') { idValues[r][0] = assigned; newIds++; }
    }
    if (newIds) idRange.setValues(idValues);


    var skipped = {};
    marks.forEach(function (m) { skipped[m.rowNo] = true; });
    return {
      ok: true,
      tersimpan: sendRows.length - errors.length,
      dilewati: Object.keys(skipped).length,
      baru: totals.inserted, berubah: totals.updated, tetap: totals.unchanged,
      dinonaktifkan: fin.deactivated,
      detail: detailRes,
      catatan: Object.keys(skipped).length ? 'Baris merah dilewati; lihat catatan di selnya.' : ''
    };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- menu ---------------- */

function addKotobaMasterMenu_() {
  SpreadsheetApp.getUi().createMenu('Kotoba Master')
    .addItem('Validasi Sheet', 'kmValidateFromMenu')
    .addItem('Push Semua → Supabase', 'kmPushAllFromMenu')
    .addSeparator()
    .addItem('Siapkan Detail Kamus (kolom & sheet)', 'kmSetupDetailFromMenu')
    .addToUi();
}

function kmAlert_(title, fn) {
  var ui = SpreadsheetApp.getUi();
  try {
    var r = fn();
    var lines = [];
    Object.keys(r).forEach(function (k) {
      var v = r[k];
      lines.push(k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v));
    });
    ui.alert(title, lines.join('\n'), ui.ButtonSet.OK);
  } catch (err) {
    ui.alert(title, 'Gagal: ' + (err && err.message ? err.message : String(err)), ui.ButtonSet.OK);
  }
}

function kmValidateFromMenu() { kmAlert_('Validasi Kotoba Master', kmValidateSheet); }
function kmPushAllFromMenu() { kmAlert_('Push Kotoba Master', kmPushAll); }
