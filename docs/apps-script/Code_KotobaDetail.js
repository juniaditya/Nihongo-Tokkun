/**
 * ============================================================
 * Kotoba Master — detail kamus, relasi kata, contoh kalimat (satu sheet)
 * Migrasi: docs/sql/kotoba_phase5_details.sql, kotoba_phase5b_relation_links.sql
 *
 *   AR–AX  detail kamus      -> kolom detail public.kotoba
 *   AY–BB  relasi kata       -> public.kotoba_relations
 *   BC–BF  2 contoh kalimat  -> public.kotoba_examples
 *
 * Relasi cukup ditulis di salah satu kata; view kotoba_relation_links
 * menampilkannya dua arah.
 *
 * Kesalahan di bagian ini TIDAK membuat kotoba dilewati (kotoba yang dilewati
 * akan dinonaktifkan). Sel ditandai kuning dan detail kata itu ditahan, jadi
 * isi lamanya di database tetap.
 *
 * Bergantung pada Code_KotobaMaster.js (kmCell_, kmNorm_, kmOptKey_, kmRpc_, KM_*).
 * ============================================================
 */

// Literal, bukan turunan KM_COLS: urutan load file Apps Script tidak dijamin.
var KM_TOTAL_COLS = 58;   // A..BF
var KM_DETAIL_COL = {
  pos: 43,            // AR  Jenis Kata
  verbGroup: 44,      // AS  Golongan
  transitivity: 45,   // AT  自/他
  pitch: 46,          // AU  Pitch
  extraMeanings: 47,  // AV  Arti Tambahan
  usuallyKana: 48,    // AW  Biasa Kana
  altSpellings: 49,   // AX  Penulisan Lain
  synonym: 50,        // AY  Sinonim
  antonym: 51,        // AZ  Antonim
  confused: 52,       // BA  Sering Tertukar
  pair: 53,           // BB  Pasangan 自/他
  example1: 54,       // BC  Contoh 1
  example1Tr: 55,     // BD  Arti Contoh 1
  example2: 56,       // BE  Contoh 2
  example2Tr: 57      // BF  Arti Contoh 2
};
var KM_DETAIL_HEADERS = ['Jenis Kata', 'Golongan', '自/他', 'Pitch', 'Arti Tambahan', 'Biasa Kana', 'Penulisan Lain',
  'Sinonim', 'Antonim', 'Sering Tertukar', 'Pasangan 自/他', 'Contoh 1', 'Arti Contoh 1', 'Contoh 2', 'Arti Contoh 2'];
var KD_RELATION_NOTE = 'Daftar kata dipisah titik koma. Tambahkan cara baca dalam kurung kalau kata punya lebih dari satu bacaan: ' +
  '湿る(しめる); 温める. Cukup ditulis di salah satu kata; web menampilkannya di kedua kata.';
var KD_EXAMPLE_NOTE = 'Kalimat dengan furigana: 廊下[ろうか]を走[はし]らないで。 Kurung [ ] langsung setelah kanji, isinya kana.';
var KM_DETAIL_NOTES = [
  'Kode dipisah koma: kb, kk, ki-i, ki-na, kket, kgn, kbil, ksmb, kseru, prefiks, sufiks, ungkapan',
  'Hanya untuk kata kerja (kk): 1, 2, atau 3',
  'Hanya untuk kata kerja (kk): 自 (intransitif), 他 (transitif), 自他 (keduanya)',
  'Angka aksen (0 = heiban). Lebih dari satu: 0,3',
  'Arti selain kolom F, dipisah titik koma: lorong; gang',
  'Centang kalau kata ini biasanya ditulis kana',
  'Penulisan lain, dipisah titik koma: 有る; 在る',
  KD_RELATION_NOTE, KD_RELATION_NOTE, KD_RELATION_NOTE,
  'Pasangan transitif/intransitif (開ける ↔ 開く). ' + KD_RELATION_NOTE,
  KD_EXAMPLE_NOTE, 'Terjemahan Contoh 1', KD_EXAMPLE_NOTE, 'Terjemahan Contoh 2'
];

var KD_POS_CODES = {
  'kb': 'kata benda', 'kk': 'kata kerja', 'ki-i': 'kata sifat -i', 'ki-na': 'kata sifat -na',
  'kket': 'kata keterangan', 'kgn': 'kata ganti', 'kbil': 'kata bilangan', 'ksmb': 'kata sambung',
  'kseru': 'kata seru', 'prefiks': 'awalan', 'sufiks': 'akhiran', 'ungkapan': 'ungkapan'
};
var KD_TRANSITIVITY = ['自', '他', '自他'];
var KD_RELATION_COLS = [
  { col: 50, relation: 'sinonim' }, { col: 51, relation: 'antonim' },
  { col: 52, relation: 'tertukar' }, { col: 53, relation: 'pasangan' }
];
var KD_EXAMPLE_COLS = [{ jp: 54, tr: 55 }, { jp: 56, tr: 57 }];
var KD_DETAIL_BATCH = 200;
var KM_COLOR_WARN = '#fce5cd';   // info saja, tidak menahan detail

/* ---------------- util murni ---------------- */

function kdKey_(word, reading) { return kmNorm_(word) + '|' + kmNorm_(reading); }

/** Pisah daftar dengan ; ； , 、 — buang kosong & duplikat. */
function kdList_(s) {
  var out = [];
  String(s || '').split(/[;；,，、]/).forEach(function (x) {
    x = x.trim();
    if (x && out.indexOf(x) < 0) out.push(x);
  });
  return out;
}

/** Daftar relasi: "湿る(しめる); 温める" -> [{word, reading}] (+ error format). */
function kdRelationList_(s) {
  var items = [], errors = [];
  String(s || '').split(/[;；、]/).forEach(function (raw) {
    raw = raw.trim();
    if (!raw) return;
    var m = raw.match(/^([^()（）]+?)\s*(?:[(（]\s*([^()（）]+?)\s*[)）])?$/);
    if (!m) { errors.push('"' + raw + '" tidak bisa dibaca. Format: kata atau kata(cara baca)'); return; }
    var reading = m[2] || '';
    if (reading && !/^[ぁ-ゖァ-ヺー・]+$/.test(reading)) { errors.push('Cara baca "' + reading + '" harus kana.'); return; }
    items.push({ word: m[1].trim(), reading: reading });
  });
  return { items: items, errors: errors };
}

/** Cek markup ruby 漢字[かんじ]. Kosong = valid. */
function kdRubyIssue_(s) {
  var depth = 0;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (ch === '[') {
      if (depth) return 'kurung [ bersarang';
      if (i === 0 || s.charAt(i - 1) === ']' || /\s/.test(s.charAt(i - 1))) return '[ harus langsung setelah kanji';
      depth = 1;
    } else if (ch === ']') {
      if (!depth) return '] tanpa pasangan [';
      depth = 0;
    }
  }
  if (depth) return '[ tanpa pasangan ]';
  var bad = null;
  s.replace(/\[([^\]]*)\]/g, function (m, inner) {
    if (!bad && !/^[ぁ-ゖァ-ヺー・]+$/.test(inner)) bad = 'isi [ ] harus kana: [' + inner + ']';
    return m;
  });
  return bad || '';
}

/**
 * Detail, relasi, dan contoh dari satu baris Kotoba Master.
 * @param {Object} wordIndex  kmNorm_(kata) -> daftar kmNorm_(cara baca) yang ada di sheet
 * @return {{detail, relations, examples, issues: Array<{col,msg}>, warnings: Array<{col,msg}>, hasAny}}
 */
function kdParseDetailRow_(row, wordIndex) {
  var g = function (c) { return kmCell_(row[c]); };
  var issues = [], warnings = [];
  function issue(col, msg) { issues.push({ col: col, msg: msg }); }

  var pos = kdList_(g(KM_DETAIL_COL.pos).toLowerCase());
  pos.forEach(function (p) {
    if (!KD_POS_CODES[p]) issue(KM_DETAIL_COL.pos, 'Jenis kata "' + p + '" tidak dikenal. Pakai: ' + Object.keys(KD_POS_CODES).join(', '));
  });
  var isVerb = pos.indexOf('kk') >= 0;

  var vg = g(KM_DETAIL_COL.verbGroup);
  if (vg && !/^[123]$/.test(vg)) issue(KM_DETAIL_COL.verbGroup, 'Golongan harus 1, 2, atau 3.');
  else if (vg && !isVerb) issue(KM_DETAIL_COL.verbGroup, 'Golongan hanya untuk kata kerja (isi "kk" di Jenis Kata).');

  var tr = g(KM_DETAIL_COL.transitivity);
  if (tr && KD_TRANSITIVITY.indexOf(tr) < 0) issue(KM_DETAIL_COL.transitivity, '自/他 harus 自, 他, atau 自他.');
  else if (tr && !isVerb) issue(KM_DETAIL_COL.transitivity, '自/他 hanya untuk kata kerja (isi "kk" di Jenis Kata).');

  var pitch = kdList_(g(KM_DETAIL_COL.pitch));
  pitch.forEach(function (p) {
    if (!/^\d{1,2}$/.test(p) || Number(p) > 20) issue(KM_DETAIL_COL.pitch, 'Pitch harus angka 0–20, dipisah koma.');
  });

  var kanaRaw = g(KM_DETAIL_COL.usuallyKana).toLowerCase();
  var kana = ['true', 'ya', 'y', '1', '✓', 'v'].indexOf(kanaRaw) >= 0;
  if (kanaRaw && !kana && ['false', 'tidak', 'n', '0'].indexOf(kanaRaw) < 0) {
    issue(KM_DETAIL_COL.usuallyKana, 'Biasa Kana: centang, atau isi "ya" / kosong.');
  }

  var meaning = kmOptKey_(g(KM_COL.meaning));
  var extra = kdList_(g(KM_DETAIL_COL.extraMeanings)).filter(function (m) { return kmOptKey_(m) !== meaning; });

  // Relasi
  var selfWord = kmNorm_(g(KM_COL.word)), selfReading = kmNorm_(g(KM_COL.reading));
  var relations = [], seenRel = {};
  KD_RELATION_COLS.forEach(function (rc) {
    var parsed = kdRelationList_(g(rc.col));
    parsed.errors.forEach(function (e) { issue(rc.col, e); });
    parsed.items.forEach(function (it) {
      var w = kmNorm_(it.word), rd = kmNorm_(it.reading);
      if (w === selfWord && (!rd || rd === selfReading)) { issue(rc.col, '"' + it.word + '" adalah kata ini sendiri.'); return; }
      var k = rc.relation + '|' + w + '|' + rd;
      if (seenRel[k]) return;
      seenRel[k] = true;
      var readings = wordIndex[w] || [];
      if (!readings.length) {
        warnings.push({ col: rc.col, msg: '"' + it.word + '" belum ada di Kotoba Master. Relasi tetap disimpan dan tersambung otomatis setelah kata itu ditambahkan.' });
      } else if (rd && readings.indexOf(rd) < 0) {
        warnings.push({ col: rc.col, msg: '"' + it.word + '(' + it.reading + ')" tidak ditemukan; di Kotoba Master cara bacanya: ' + readings.join(', ') + '.' });
      } else if (!rd && readings.length > 1) {
        warnings.push({ col: rc.col, msg: '"' + it.word + '" punya beberapa cara baca (' + readings.join(', ') + '). Tulis seperti ' + it.word + '(' + readings[0] + ') supaya tersambung.' });
      }
      relations.push({ relation: rc.relation, target_word: it.word, target_reading: it.reading, note: '' });
    });
  });

  // Contoh kalimat
  var examples = [];
  KD_EXAMPLE_COLS.forEach(function (ec, i) {
    var jp = g(ec.jp), trn = g(ec.tr);
    if (!jp && trn) { issue(ec.jp, 'Contoh ' + (i + 1) + ' kosong, tapi artinya terisi.'); return; }
    if (!jp) return;
    var ruby = kdRubyIssue_(jp);
    if (ruby) { issue(ec.jp, 'Furigana: ' + ruby + '. Format: 漢字[かんじ]'); return; }
    examples.push({ jp: jp, translation: trn });
  });

  var hasAny = kana;
  for (var c = KM_DETAIL_COL.pos; c < KM_TOTAL_COLS; c++) {
    if (c !== KM_DETAIL_COL.usuallyKana && g(c) !== '') { hasAny = true; break; }
  }
  return {
    detail: {
      pos: pos, verb_group: vg ? Number(vg) : null, transitivity: tr,
      pitch: pitch.map(Number), extra_meanings: extra, usually_kana: kana,
      alt_spellings: kdList_(g(KM_DETAIL_COL.altSpellings))
    },
    relations: relations, examples: examples, issues: issues, warnings: warnings, hasAny: hasAny
  };
}

/**
 * Detail semua baris Kotoba Master yang sudah dibangun kmBuildPushRows_.
 * @return {{byKey:Object, masterIssues:Array, blocked:number, hasAny:boolean}}
 */
function kdBuildAll_(values, firstRowNo, builtRows) {
  var keyToRow = {}, rowByNo = {}, wordIndex = {};
  builtRows.forEach(function (r) {
    rowByNo[r.row] = r;
    if (!r.word || !r.reading) return;
    // Kemunculan pertama yang dipakai; baris dobel (merah, tidak di-push) diabaikan.
    var k = kdKey_(r.word, r.reading);
    if (!keyToRow[k]) keyToRow[k] = r.row;
    var w = kmNorm_(r.word), rd = kmNorm_(r.reading);
    (wordIndex[w] = wordIndex[w] || []);
    if (wordIndex[w].indexOf(rd) < 0) wordIndex[w].push(rd);
  });

  var byKey = {}, masterIssues = [], blocked = 0, hasAny = false;
  values.forEach(function (row, i) {
    var rowNo = firstRowNo + i;
    var built = rowByNo[rowNo];
    if (!built || !built.word || !built.reading) return;
    var key = kdKey_(built.word, built.reading);
    if (keyToRow[key] !== rowNo) return;
    var parsed = kdParseDetailRow_(row, wordIndex);
    if (parsed.hasAny) hasAny = true;
    parsed.warnings.forEach(function (w) {
      masterIssues.push({ rowNo: rowNo, col: w.col, msg: w.msg, color: KM_COLOR_WARN });
    });
    parsed.issues.forEach(function (it) {
      masterIssues.push({ rowNo: rowNo, col: it.col, msg: it.msg + ' (detail kata ini tidak di-push)', color: KM_COLOR_DECIDE });
    });
    if (parsed.issues.length) { blocked++; return; }
    byKey[key] = { row: rowNo, detail: parsed.detail, examples: parsed.examples, relations: parsed.relations };
  });
  return { byKey: byKey, masterIssues: masterIssues, blocked: blocked, hasAny: hasAny };
}

/** Dipanggil dari kmValidateSheet / kmPushAll. */
function kdCollect_(values, builtRows) {
  return kdBuildAll_(values, KM_DATA_START_ROW, builtRows);
}

/* ---------------- push ---------------- */

/**
 * Kirim detail untuk kotoba yang tersentuh push ini. Dipanggil sebelum finalize.
 * @param {Object} sentIds  nomor baris -> ID kotoba (hanya baris yang diterima server)
 */
function kdPushDetails_(runId, all, sentIds) {
  var total = { kotoba: 0, detail_berubah: 0, contoh: 0, relasi: 0, ditahan: all.blocked };
  if (!all.hasAny) return total;   // belum ada data detail sama sekali: jangan panggil RPC
  var items = [];
  Object.keys(all.byKey).forEach(function (key) {
    var it = all.byKey[key];
    var id = sentIds[it.row];
    if (id) items.push({ id: id, item: it });
  });
  for (var i = 0; i < items.length; i += KD_DETAIL_BATCH) {
    var chunk = items.slice(i, i + KD_DETAIL_BATCH);
    var details = [], examples = [], relations = [];
    chunk.forEach(function (x) {
      details.push(Object.assign({ id: x.id }, x.item.detail));
      x.item.examples.forEach(function (e) { examples.push(Object.assign({ kotoba_id: x.id }, e)); });
      x.item.relations.forEach(function (r) { relations.push(Object.assign({ kotoba_id: x.id }, r)); });
    });
    var res = kmRpc_('push_kotoba_details', { p_run_id: runId, p_details: details, p_examples: examples, p_relations: relations });
    total.kotoba += res.kotoba || 0;
    total.detail_berubah += res.detail_berubah || 0;
    total.contoh += res.contoh || 0;
    total.relasi += res.relasi || 0;
  }
  return total;
}

/* ---------------- setup kolom ---------------- */

function kmSetupDetailColumns() {
  requireSupabaseOperator_();
  var km = kmGetSheet_();
  if (km.getMaxColumns() < KM_TOTAL_COLS) km.insertColumnsAfter(km.getMaxColumns(), KM_TOTAL_COLS - km.getMaxColumns());

  var first = KM_DETAIL_COL.pos + 1;   // 1-based
  km.getRange(1, first).setValue('Detail Kamus').setFontWeight('bold');
  km.getRange(1, KM_DETAIL_COL.synonym + 1).setValue('Relasi Kata').setFontWeight('bold');
  km.getRange(1, KM_DETAIL_COL.example1 + 1).setValue('Contoh Kalimat').setFontWeight('bold');
  km.getRange(2, first, 1, KM_DETAIL_HEADERS.length).setValues([KM_DETAIL_HEADERS]).setFontWeight('bold')
    .setNotes([KM_DETAIL_NOTES]);
  var dataRows = Math.max(1, km.getMaxRows() - KM_DATA_START_ROW + 1);
  km.getRange(KM_DATA_START_ROW, first, dataRows, KM_DETAIL_HEADERS.length).setNumberFormat('@');
  km.getRange(KM_DATA_START_ROW, KM_DETAIL_COL.verbGroup + 1, dataRows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['1', '2', '3'], true).setAllowInvalid(false).build());
  km.getRange(KM_DATA_START_ROW, KM_DETAIL_COL.transitivity + 1, dataRows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(KD_TRANSITIVITY, true).setAllowInvalid(false).build());
  var kanaRange = km.getRange(KM_DATA_START_ROW, KM_DETAIL_COL.usuallyKana + 1, dataRows, 1);
  kanaRange.setNumberFormat('General');
  kanaRange.insertCheckboxes();
  [KM_DETAIL_COL.example1, KM_DETAIL_COL.example2].forEach(function (c) { km.setColumnWidth(c + 1, 320); });
  [KM_DETAIL_COL.example1Tr, KM_DETAIL_COL.example2Tr].forEach(function (c) { km.setColumnWidth(c + 1, 260); });

  var moved = kdMoveFromOldSheets_(km);
  return {
    kolom: 'AR–AX detail, AY–BB relasi, BC–BF contoh kalimat',
    dariSheetLama: moved,
    catatan: 'Aman dijalankan ulang. Isi data lama tidak diubah.'
  };
}

/**
 * Pindahkan isi sheet "Kotoba Contoh" / "Kotoba Relasi" (versi sebelumnya) ke kolom baru.
 * Hanya mengisi sel yang masih kosong; sheet lama tidak dihapus.
 */
function kdMoveFromOldSheets_(km) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var oldEx = ss.getSheetByName('Kotoba Contoh'), oldRel = ss.getSheetByName('Kotoba Relasi');
  if (!oldEx && !oldRel) return 'tidak ada sheet lama';
  var last = km.getLastRow();
  if (last < KM_DATA_START_ROW) return 'Kotoba Master kosong';
  var n = last - KM_DATA_START_ROW + 1;
  var core = km.getRange(KM_DATA_START_ROW, 1, n, 5).getDisplayValues();
  var block = km.getRange(KM_DATA_START_ROW, KM_DETAIL_COL.synonym + 1, n, 8).getDisplayValues();
  var rowByKey = {};
  core.forEach(function (r, i) {
    var k = r[3] && r[4] ? kdKey_(r[3], r[4]) : '';
    if (k && rowByKey[k] === undefined) rowByKey[k] = i;
  });
  var res = { contohDipindah: 0, relasiDipindah: 0, dilewati: [] };
  var relOffset = { sinonim: 0, antonim: 1, tertukar: 2, pasangan: 3 };

  if (oldRel && oldRel.getLastRow() >= 2) {
    oldRel.getRange(2, 1, oldRel.getLastRow() - 1, 6).getDisplayValues().forEach(function (r) {
      if (!r[0] && !r[3]) return;
      var i = rowByKey[kdKey_(r[0], r[1])];
      var off = relOffset[String(r[2]).toLowerCase()];
      if (i === undefined || off === undefined || !r[3]) { res.dilewati.push('relasi ' + r[0] + ' → ' + r[3]); return; }
      var item = r[3] + (r[4] ? '(' + r[4] + ')' : '');
      var cur = kmCell_(block[i][off]);
      if (cur.split(/[;；、]/).map(function (x) { return x.trim(); }).indexOf(item) >= 0) return;
      block[i][off] = cur ? cur + '; ' + item : item;
      res.relasiDipindah++;
    });
  }
  if (oldEx && oldEx.getLastRow() >= 2) {
    oldEx.getRange(2, 1, oldEx.getLastRow() - 1, 4).getDisplayValues().forEach(function (r) {
      if (!r[0] && !r[2]) return;
      var i = rowByKey[kdKey_(r[0], r[1])];
      if (i === undefined || !r[2]) { res.dilewati.push('contoh ' + r[0]); return; }
      if (kmCell_(block[i][4]) === r[2] || kmCell_(block[i][6]) === r[2]) return;
      var slot = !kmCell_(block[i][4]) ? 4 : (!kmCell_(block[i][6]) ? 6 : -1);
      if (slot < 0) { res.dilewati.push('contoh ' + r[0] + ' (slot penuh)'); return; }
      block[i][slot] = r[2];
      block[i][slot + 1] = r[3];
      res.contohDipindah++;
    });
  }
  km.getRange(KM_DATA_START_ROW, KM_DETAIL_COL.synonym + 1, n, 8).setValues(block);
  res.catatan = 'Catatan per relasi di sheet lama tidak ikut (tidak ada kolomnya). Setelah dicek, sheet "Kotoba Contoh" dan "Kotoba Relasi" boleh dihapus.';
  return res;
}

function kmSetupDetailFromMenu() { kmAlert_('Siapkan Detail Kamus', kmSetupDetailColumns); }
