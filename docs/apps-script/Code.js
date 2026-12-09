/**
 * ============================================================
 * 日本語特訓 — Apps Script (authoring saja)
 *
 * Web app belajar sudah pindah ke Next.js + Supabase. File ini hanya:
 *   - push konten Bunpou & Dokkai (sheet "<n> bunpou" / "<n> dokkai") ke Supabase
 *   - membuat sheet Bunpou/Dokkai baru
 * Kotoba ditulis di sheet "Kotoba Master" (Code_KotobaMaster.js).
 *
 * Script Properties yang dibutuhkan: SUPABASE_URL, SUPABASE_SECRET_KEY.
 * Push = upsert per stable ID. Baris yang hanya ada di Supabase tidak dihapus.
 * ============================================================
 */

var CONTENT_COURSE_CODE = 'N2';
var CONTENT_WRITE_BATCH = 100;
var CONTENT_IN_BATCH = 30;
var CONTENT_PAGE_SIZE = 1000;
var CONTENT_TIME_BUDGET_MS = 270000;   // batas aman di bawah limit eksekusi 6 menit

/* ============================================================
 * Supabase
 * ============================================================ */

function requireSupabaseOperator_() {
  // UI spreadsheet hanya tersedia saat dijalankan dari editor/menu, bukan dari endpoint publik.
  try { SpreadsheetApp.getUi(); }
  catch (err) { throw new Error('FORBIDDEN: Jalankan dari menu spreadsheet atau editor Apps Script.'); }
}

function getSupabaseConfig_() {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  var secretKey = String(props.getProperty('SUPABASE_SECRET_KEY') || '').trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) throw new Error('SUPABASE_URL di Script Properties tidak valid.');
  if (!secretKey) throw new Error('SUPABASE_SECRET_KEY belum ada di Script Properties.');
  return { url: url, secretKey: secretKey };
}

/** Sembunyikan kredensial yang mungkin ikut di pesan error server sebelum di-log. */
function sanitizeSupabaseDiagnosticText_(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/sb_secret_[A-Za-z0-9_\-]+/g, '[REDACTED]')
    .replace(/ey[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/g, '[REDACTED]')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [REDACTED]')
    .replace(/(apikey=)[^&\s"']+/gi, '$1[REDACTED]');
}

function extractSupabaseConstraintName_(parsed) {
  var parts = [parsed && parsed.message, parsed && parsed.details, parsed && parsed.hint];
  for (var i = 0; i < parts.length; i++) {
    var match = String(parts[i] || '').match(/constraint\s+["']?([a-z][a-z0-9_]*)["']?/i);
    if (match) return match[1].replace(/[^a-z0-9_]/gi, '').slice(0, 120);
  }
  return '';
}

function supabaseRequest_(path, options) {
  var config = getSupabaseConfig_();
  var request = options || {};
  var method = String(request.method || 'get').toLowerCase();
  var headers = Object.assign({ apikey: config.secretKey, 'Content-Type': 'application/json' }, request.headers || {});
  // Kunci sb_secret_ bukan JWT; kunci service_role lama masih butuh Bearer.
  if (!/^sb_secret_/.test(config.secretKey)) headers.Authorization = 'Bearer ' + config.secretKey;
  var fetchOptions = { method: method, headers: headers, muteHttpExceptions: true, followRedirects: false };
  if (request.payload !== undefined) fetchOptions.payload = JSON.stringify(request.payload);
  var cleanPath = String(path || '').replace(/^\/+/, '');
  var response;
  try { response = UrlFetchApp.fetch(config.url + '/rest/v1/' + cleanPath, fetchOptions); }
  catch (err) {
    var message = String(err && err.message || '');
    if (/permission|authoriz|otorisasi|izin|script\.external_request/i.test(message)) {
      throw new Error('Supabase: izin koneksi eksternal Apps Script belum diberikan.');
    }
    if (/quota|too many|limit exceeded/i.test(message)) throw new Error('Supabase: kuota UrlFetch Apps Script habis.');
    if (/timed?\s*out|timeout/i.test(message)) throw new Error('Supabase: koneksi timeout.');
    throw new Error('Supabase tidak dapat dihubungi.');
  }
  var status = response.getResponseCode();
  var text = response.getContentText();
  var parsed = null;
  if (text) { try { parsed = JSON.parse(text); } catch (e) { parsed = text; } }
  if (status < 200 || status >= 300) {
    var code = parsed && typeof parsed.code === 'string' && /^[A-Z0-9_]+$/.test(parsed.code) ? parsed.code : 'UNKNOWN';
    var table = cleanPath.split('?')[0];
    Logger.log('[Supabase ERROR] ' + method.toUpperCase() + ' ' + table + ' → ' + status + ' ' + code +
      ' | message: ' + sanitizeSupabaseDiagnosticText_(parsed && typeof parsed.message === 'string' ? parsed.message : '-') +
      ' | details: ' + sanitizeSupabaseDiagnosticText_(parsed && typeof parsed.details === 'string' ? parsed.details : '-') +
      ' | hint: ' + sanitizeSupabaseDiagnosticText_(parsed && typeof parsed.hint === 'string' ? parsed.hint : '-'));
    var constraint = extractSupabaseConstraintName_(parsed);
    throw new Error('Supabase gagal (' + status + ', ' + code + ') pada ' + table +
      (constraint ? ' constraint=' + constraint : '') + '. Lihat log eksekusi untuk detail.');
  }
  return parsed;
}

/** GET berhalaman. `query` harus punya urutan stabil (order=...). */
function supabaseFetchAll_(query) {
  var rows = [];
  var previous = null;
  for (var page = 0; page < 100; page++) {
    var batch = supabaseRequest_(query + (query.indexOf('?') >= 0 ? '&' : '?') +
      'limit=' + CONTENT_PAGE_SIZE + '&offset=' + rows.length, { method: 'get' });
    if (!Array.isArray(batch)) throw new Error('Supabase tidak mengembalikan array untuk ' + query.split('?')[0] + '.');
    if (!batch.length) return rows;
    var signature = JSON.stringify([batch[0], batch[batch.length - 1], batch.length]);
    if (signature === previous) throw new Error('Halaman berulang saat membaca ' + query.split('?')[0] + '.');
    previous = signature;
    // Jangan berhenti saat halaman < CONTENT_PAGE_SIZE: batas baris project bisa lebih kecil.
    Array.prototype.push.apply(rows, batch);
  }
  throw new Error('Terlalu banyak halaman saat membaca ' + query.split('?')[0] + '.');
}

function supabaseInList_(values) {
  return encodeURIComponent('(' + values.map(function (v) {
    return '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  }).join(',') + ')');
}

/** GET `table?column=in.(...)` dalam potongan kecil supaya URL tidak terlalu panjang. */
function supabaseFetchIn_(table, column, values, select) {
  var rows = [];
  for (var i = 0; i < values.length; i += CONTENT_IN_BATCH) {
    var chunk = values.slice(i, i + CONTENT_IN_BATCH);
    if (!chunk.length) continue;
    Array.prototype.push.apply(rows, supabaseFetchAll_(table + '?' + column + '=in.' + supabaseInList_(chunk) +
      '&select=' + select + '&order=id.asc'));
  }
  return rows;
}

function supabaseUpsert_(table, rows, conflict, select) {
  var saved = [];
  for (var i = 0; i < rows.length; i += CONTENT_WRITE_BATCH) {
    var res = supabaseRequest_(table + '?on_conflict=' + conflict + (select ? '&select=' + select : ''), {
      method: 'post',
      headers: { Prefer: 'resolution=merge-duplicates,' + (select ? 'return=representation' : 'return=minimal') },
      payload: rows.slice(i, i + CONTENT_WRITE_BATCH)
    });
    if (Array.isArray(res)) Array.prototype.push.apply(saved, res);
  }
  return saved;
}

function testSupabaseConnection() {
  var rows = supabaseRequest_('courses?select=code&order=code.asc', { method: 'get' });
  return { ok: Array.isArray(rows), courses: (rows || []).map(function (r) { return r.code; }).join(', ') };
}

/* ============================================================
 * Layout sheet Bunpou & Dokkai
 * ============================================================ */

var FLASHCARD_FIELDS_BUNPOU = [
  { key: 'depan', label: 'Bunpou' },
  { key: 'fungsi', label: 'Fungsi' },
  { key: 'contohKalimat', label: 'Contoh Kalimat' },
  { key: 'rumus', label: 'Rumus' },
  { key: 'arti', label: 'Bahasa Indonesia' },
  { key: 'perbedaanKunci', label: 'Perbedaan Kunci' }
];

var CATEGORIES = {
  bunpou: {
    sheetRegex: /^(\d+)\s*bunpou\b\s*(.*)$/i,
    dataStartRow: 3,
    subbab: [
      { key: 'arti_fungsi',        type: 'quiz', idCol: 0,  colStart: 1,  explColStart: 24 },
      { key: 'bentuk_koneksi',     type: 'quiz', idCol: 6,  colStart: 7,  explColStart: 28 },
      { key: 'perbedaan_grammar',  type: 'quiz', idCol: 12, colStart: 13, explColStart: 32 },
      { key: 'penggunaan_kalimat', type: 'quiz', idCol: 18, colStart: 19, explColStart: 36 },
      { key: 'latihan', type: 'flashcard', idCol: 40, colStart: 41, extraIdCol: 47, extraColStart: 48, fields: FLASHCARD_FIELDS_BUNPOU }
    ]
  },
  dokkai: {
    sheetRegex: /^(\d+)\s*dokkai\b\s*(.*)$/i,
    dataStartRow: 3,
    subbab: [
      { key: 'tanbun',  type: 'quiz', idCol: 0,  bacaanCol: 1,         colStart: 2,  explColStart: 7  },
      { key: 'chuubun', type: 'quiz', idCol: 11, bacaanCol: 12,        colStart: 13, explColStart: 18 },
      { key: 'tougou',  type: 'quiz', idCol: 22, bacaanCols: [23, 24], colStart: 25, explColStart: 30 },
      { key: 'chobun',  type: 'quiz', idCol: 34, bacaanCol: 35,        colStart: 36, explColStart: 41 },
      { key: 'jouhou',  type: 'quiz', idCol: 45, bacaanCol: 46,        colStart: 47, explColStart: 52 }
    ]
  }
};
var CONTENT_QUIZ_SECTIONS = {
  bunpou: ['arti_fungsi', 'bentuk_koneksi', 'perbedaan_grammar', 'penggunaan_kalimat'],
  dokkai: ['tanbun', 'chuubun', 'tougou', 'chobun', 'jouhou']
};
var ID_HEADER_LABEL = 'ID (jangan diedit manual)';
var KOTOBA_KALIMAT_LABEL = 'Kotoba Kalimat';

function isEmptyCell_(v) { return v === '' || v === null || v === undefined; }

function categoryWidth_(cat) {
  return Math.max.apply(null, cat.subbab.map(function (s) {
    if (s.type === 'flashcard') {
      var n = s.fields.length;
      return Math.max(s.colStart + n, s.extraColStart !== undefined ? s.extraColStart + n : 0);
    }
    return s.explColStart !== null && s.explColStart !== undefined ? s.explColStart + 4 : s.colStart + 5;
  }));
}

/** Nilai data sheet (mulai dataStartRow), dipadatkan ke lebar layout kategori. */
function readContentValues_(sheet, cat) {
  var width = categoryWidth_(cat);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < cat.dataStartRow || lastCol < 1) return [];
  var values = sheet.getRange(cat.dataStartRow, 1, lastRow - cat.dataStartRow + 1, Math.min(lastCol, width)).getValues();
  return values.map(function (row) { while (row.length < width) row.push(''); return row; });
}

function quizRowComplete_(row, colStart) {
  for (var k = 0; k < 5; k++) if (isEmptyCell_(row[colStart + k])) return false;
  return true;
}

function genId_(prefix) { return prefix + '-' + Utilities.getUuid().split('-')[0]; }

/**
 * Isi ID kosong untuk baris yang lengkap (di memori). Kalau `writeToSheet`, tulis kolom ID yang berubah.
 * @return {number} jumlah ID baru
 */
function fillMissingIds_(sheet, cat, values, writeToSheet) {
  var blocks = [];
  cat.subbab.forEach(function (s) {
    if (s.type === 'flashcard') {
      blocks.push({ idCol: s.idCol, prefix: 'latihan', has: function (r) { return !isEmptyCell_(r[s.colStart]); } });
      if (s.extraIdCol !== undefined) {
        blocks.push({ idCol: s.extraIdCol, prefix: 'kotoba_kalimat', has: function (r) { return !isEmptyCell_(r[s.extraColStart]); } });
      }
    } else {
      blocks.push({ idCol: s.idCol, prefix: s.key, has: function (r) { return quizRowComplete_(r, s.colStart); } });
    }
  });
  var filled = 0;
  blocks.forEach(function (b) {
    var changed = false;
    values.forEach(function (row) {
      if (b.has(row) && String(row[b.idCol] || '').trim() === '') { row[b.idCol] = genId_(b.prefix); changed = true; filled++; }
    });
    if (changed && writeToSheet) {
      sheet.getRange(cat.dataStartRow, b.idCol + 1, values.length, 1)
        .setValues(values.map(function (row) { return [row[b.idCol]]; }));
    }
  });
  return filled;
}

function parseCategoryValues_(values, cat) {
  var dayData = {};
  cat.subbab.forEach(function (s) { dayData[s.key] = []; });
  values.forEach(function (row, rowIndex) {
    cat.subbab.forEach(function (s) {
      if (s.type === 'flashcard') {
        pushFlashcardIfValid_(dayData[s.key], row, s.idCol, s.colStart, s.fields, 'latihan');
        if (s.extraColStart !== undefined) pushFlashcardIfValid_(dayData[s.key], row, s.extraIdCol, s.extraColStart, s.fields, 'kotoba_kalimat');
      } else if (s.bacaanCol !== undefined || s.bacaanCols !== undefined) {
        pushQuizIfValid_(dayData[s.key], row, s, null);
      } else {
        pushQuizIfValid_(dayData[s.key], row, s, cat.dataStartRow + rowIndex);
      }
    });
  });
  return dayData;
}

function pushQuizIfValid_(target, row, s, sourceRow) {
  if (!quizRowComplete_(row, s.colStart)) return;
  var clean = function (v) { return isEmptyCell_(v) ? '' : String(v).trim(); };
  var explanation = { correct: '', wrong: ['', '', ''] };
  if (s.explColStart !== null && s.explColStart !== undefined) {
    explanation.correct = clean(row[s.explColStart]);
    explanation.wrong = [clean(row[s.explColStart + 1]), clean(row[s.explColStart + 2]), clean(row[s.explColStart + 3])];
  }
  var entry = {
    id: clean(row[s.idCol]),
    question: clean(row[s.colStart]),
    correct: clean(row[s.colStart + 1]),
    wrong: [clean(row[s.colStart + 2]), clean(row[s.colStart + 3]), clean(row[s.colStart + 4])],
    explanation: explanation,
    _sourceRow: sourceRow
  };
  if (s.bacaanCols) {
    entry.bacaanA = clean(row[s.bacaanCols[0]]);
    entry.bacaanB = clean(row[s.bacaanCols[1]]);
  } else if (s.bacaanCol !== undefined) {
    entry.bacaan = clean(row[s.bacaanCol]);
  }
  target.push(entry);
}

function pushFlashcardIfValid_(target, row, idCol, startCol, fields, sumber) {
  if (isEmptyCell_(row[startCol])) return;
  var card = { id: isEmptyCell_(row[idCol]) ? '' : String(row[idCol]).trim(), question: String(row[startCol]).trim(), _sumber: sumber };
  for (var i = 1; i < fields.length; i++) {
    var v = row[startCol + i];
    card[fields[i].key] = isEmptyCell_(v) ? '' : String(v).trim();
  }
  target.push(card);
}

/* ============================================================
 * Model konten satu lesson (sheet vs Supabase)
 * ============================================================ */

function stableJson_(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return '[' + value.map(stableJson_).join(',') + ']';
  if (typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(function (k) { return JSON.stringify(k) + ':' + stableJson_(value[k]); }).join(',') + '}';
  }
  return JSON.stringify(value);
}

function emptyModel_() {
  return { passages: {}, questions: {}, options: {}, flashcards: {}, errors: [] };
}

function addUnique_(model, map, key, value, label) {
  if (!key) { model.errors.push(label + ' tanpa ID'); return; }
  if (Object.prototype.hasOwnProperty.call(map, key)) { model.errors.push(label + ' ID ganda: ' + key); return; }
  map[key] = value;
}

/** Model dari isi sheet. Passage Dokkai dikelompokkan per teks; ID-nya = QuestionID terkecil + ':passage'. */
function buildSourceModel_(category, lesson) {
  var model = emptyModel_();
  var passageByQuestion = {};
  if (category === 'dokkai') {
    var groups = {}, order = [];
    CONTENT_QUIZ_SECTIONS.dokkai.forEach(function (section) {
      (lesson[section] || []).forEach(function (q) {
        var two = section === 'tougou' || q.bacaanA || q.bacaanB;
        var textA = two ? String(q.bacaanA || '') : String(q.bacaan || '');
        var textB = two ? String(q.bacaanB || '') : '';
        if (!textA && !textB) return;
        var key = (two ? 'two' : 'single') + '|||' + textA + '|||' + textB;
        if (!groups[key]) { groups[key] = { type: two ? 'two' : 'single', textA: textA, textB: textB, ids: [] }; order.push(key); }
        if (q.id) groups[key].ids.push(String(q.id));
      });
    });
    var passages = [];
    order.forEach(function (key) {
      var g = groups[key], ids = g.ids.slice().sort();
      if (!ids.length) return;
      var sourceId = ids[0] + ':passage';
      ids.forEach(function (id) { passageByQuestion[id] = sourceId; });
      passages.push({ source_id: sourceId, passage_type: g.type, text_a: g.textA, text_b: g.textB || null });
    });
    passages.sort(function (a, b) { return a.source_id < b.source_id ? -1 : (a.source_id > b.source_id ? 1 : 0); });
    passages.forEach(function (p, i) { p.order_index = i; addUnique_(model, model.passages, p.source_id, p, 'Bacaan'); });
  }
  CONTENT_QUIZ_SECTIONS[category].forEach(function (section) {
    (lesson[section] || []).forEach(function (q, index) {
      var id = String(q.id || '');
      addUnique_(model, model.questions, id, {
        source_id: id, passage_source_id: passageByQuestion[id] || null, section: section,
        question_index: index, source_row: q._sourceRow || null, prompt: String(q.question || '')
      }, 'Soal ' + section);
      if (!id) return;
      var opts = [{ text: q.correct, is_correct: true, explanation: q.explanation.correct }];
      q.wrong.forEach(function (text, i) { opts.push({ text: text, is_correct: false, explanation: q.explanation.wrong[i] || '' }); });
      opts.forEach(function (o, i) {
        model.options[id + '|' + i] = { question_source_id: id, option_index: i, text: String(o.text || ''),
          is_correct: o.is_correct, explanation: String(o.explanation || '') };
      });
    });
  });
  if (category === 'bunpou') {
    (lesson.latihan || []).forEach(function (card) {
      var id = String(card.id || '');
      addUnique_(model, model.flashcards, id, {
        source_id: id, section: card._sumber, front: { depan: card.question },
        back: { fungsi: card.fungsi || '', contohKalimat: card.contohKalimat || '', rumus: card.rumus || '',
          arti: card.arti || '', perbedaanKunci: card.perbedaanKunci || '' }
      }, 'Kartu');
    });
  }
  return model;
}

/** Model dari Supabase untuk satu lesson, plus peta source_id → UUID. */
function fetchTargetModel_(lessonId) {
  var model = emptyModel_();
  model.passageIdBySource = {};
  model.questionIdBySource = {};
  if (!lessonId) return model;
  var lid = encodeURIComponent(lessonId);
  var passages = supabaseFetchAll_('passages?lesson_id=eq.' + lid + '&select=id,source_id,passage_type,text_a,text_b,order_index&order=id.asc');
  var questions = supabaseFetchAll_('questions?lesson_id=eq.' + lid + '&select=id,source_id,passage_id,section,question_index,source_row,prompt&order=id.asc');
  var flashcards = supabaseFetchAll_('flashcards?lesson_id=eq.' + lid + '&select=id,source_id,section,front,back&order=id.asc');
  var options = supabaseFetchIn_('question_options', 'question_id', questions.map(function (q) { return q.id; }),
    'id,question_id,option_index,text,is_correct,explanation');
  var passageSourceById = {}, questionSourceById = {};
  passages.forEach(function (p) {
    var key = String(p.source_id || '');
    passageSourceById[p.id] = key;
    model.passageIdBySource[key] = p.id;
    addUnique_(model, model.passages, key, { source_id: key, passage_type: String(p.passage_type || ''),
      text_a: String(p.text_a || ''), text_b: p.text_b ? String(p.text_b) : null, order_index: Number(p.order_index) }, 'Bacaan (Supabase)');
  });
  questions.forEach(function (q) {
    var key = String(q.source_id || '');
    questionSourceById[q.id] = key;
    model.questionIdBySource[key] = q.id;
    addUnique_(model, model.questions, key, { source_id: key,
      passage_source_id: q.passage_id ? (passageSourceById[q.passage_id] || '(bacaan hilang)') : null,
      section: String(q.section || ''), question_index: Number(q.question_index), source_row: q.source_row || null,
      prompt: String(q.prompt || '') }, 'Soal (Supabase)');
  });
  options.forEach(function (o) {
    var qid = questionSourceById[o.question_id];
    if (!qid) return;
    model.options[qid + '|' + Number(o.option_index)] = { question_source_id: qid, option_index: Number(o.option_index),
      text: String(o.text || ''), is_correct: o.is_correct === true, explanation: String(o.explanation || '') };
  });
  flashcards.forEach(function (c) {
    var key = String(c.source_id || '');
    addUnique_(model, model.flashcards, key, { source_id: key, section: String(c.section || ''),
      front: c.front || {}, back: c.back || {} }, 'Kartu (Supabase)');
  });
  return model;
}

function diffMap_(source, target) {
  var r = { baru: [], berubah: [], hanyaDiSupabase: 0 };
  Object.keys(source).forEach(function (k) {
    if (!Object.prototype.hasOwnProperty.call(target, k)) r.baru.push(k);
    else if (stableJson_(source[k]) !== stableJson_(target[k])) r.berubah.push(k);
  });
  Object.keys(target).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(source, k)) r.hanyaDiSupabase++; });
  return r;
}

function diffModels_(source, target) {
  var d = {
    bacaan: diffMap_(source.passages, target.passages),
    soal: diffMap_(source.questions, target.questions),
    opsi: diffMap_(source.options, target.options),
    kartu: diffMap_(source.flashcards, target.flashcards)
  };
  d.perluTulis = ['bacaan', 'soal', 'opsi', 'kartu'].some(function (k) { return d[k].baru.length || d[k].berubah.length; });
  return d;
}

function summarizeDiff_(d) {
  var out = {};
  ['bacaan', 'soal', 'opsi', 'kartu'].forEach(function (k) {
    var parts = [];
    if (d[k].baru.length) parts.push(d[k].baru.length + ' baru');
    if (d[k].berubah.length) parts.push(d[k].berubah.length + ' berubah');
    if (d[k].hanyaDiSupabase) parts.push(d[k].hanyaDiSupabase + ' hanya di Supabase');
    if (parts.length) out[k] = parts.join(', ');
  });
  return out;
}

/* ============================================================
 * Dry run & push
 * ============================================================ */

function contentSheetInfo_(name) {
  var value = String(name || '').trim();
  var cats = Object.keys(CATEGORIES);
  for (var i = 0; i < cats.length; i++) {
    var m = value.match(new RegExp('^(\\d+)\\s*' + cats[i] + '\\b\\s*(.*)$', 'i')) ||
      value.match(new RegExp('^' + cats[i] + '\\s+(\\d+)\\b\\s*(.*)$', 'i'));
    if (m) return { category: cats[i], number: Number(m[1]), label: String(m[2] || '').trim() };
  }
  return null;
}

function contentSheets_(onlyActive) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheets = onlyActive ? [ss.getActiveSheet()] : ss.getSheets();
  var list = [], seen = {};
  sheets.forEach(function (sheet) {
    var info = contentSheetInfo_(sheet.getName());
    if (!info) return;
    var key = info.category + '|' + info.number;
    if (seen[key]) throw new Error('Nomor lesson dobel: "' + seen[key] + '" dan "' + sheet.getName() + '".');
    seen[key] = sheet.getName();
    info.sheet = sheet;
    info.key = key;
    list.push(info);
  });
  if (onlyActive && !list.length) {
    throw new Error('Sheet aktif bukan sheet Bunpou/Dokkai (nama harus seperti "3 bunpou" atau "2 dokkai"). Kotoba pakai menu Kotoba Master.');
  }
  list.sort(function (a, b) { return a.category < b.category ? -1 : (a.category > b.category ? 1 : a.number - b.number); });
  return list;
}

function contentCourseAndLessons_() {
  var courses = supabaseRequest_('courses?code=eq.' + CONTENT_COURSE_CODE + '&select=id', { method: 'get' });
  if (!courses || courses.length !== 1) throw new Error('Course ' + CONTENT_COURSE_CODE + ' tidak ditemukan di Supabase.');
  var courseId = courses[0].id;
  var lessons = supabaseFetchAll_('lessons?course_id=eq.' + encodeURIComponent(courseId) +
    '&category=in.(bunpou,dokkai)&select=id,category,lesson_number,label&order=id.asc');
  var byKey = {};
  lessons.forEach(function (l) { byKey[l.category + '|' + Number(l.lesson_number)] = l; });
  return { courseId: courseId, lessonByKey: byKey };
}

/** Siapkan satu lesson: baca sheet, isi ID (opsional tulis), bangun model, bandingkan dengan Supabase. */
function prepareLesson_(info, lessonRow, writeIds) {
  var cat = CATEGORIES[info.category];
  var values = readContentValues_(info.sheet, cat);
  var newIds = fillMissingIds_(info.sheet, cat, values, writeIds);
  var source = buildSourceModel_(info.category, parseCategoryValues_(values, cat));
  if (source.errors.length) {
    throw new Error('Sheet "' + info.sheet.getName() + '": ' + source.errors.slice(0, 5).join('; '));
  }
  var target = fetchTargetModel_(lessonRow ? lessonRow.id : null);
  var label = info.label || (lessonRow ? String(lessonRow.label || '') : '');
  var labelChanged = !lessonRow || String(lessonRow.label || '') !== label;
  var diff = diffModels_(source, target);
  return { source: source, target: target, diff: diff, label: label, newIds: newIds,
    perluTulis: diff.perluTulis || labelChanged || !lessonRow };
}

/** Tolak kalau ID yang mau dibuat ternyata sudah dipakai lesson lain (upsert akan memindahkannya). */
function assertIdsNotOwnedElsewhere_(prep, lessonId) {
  var checks = [['questions', prep.diff.soal.baru], ['flashcards', prep.diff.kartu.baru], ['passages', prep.diff.bacaan.baru]];
  checks.forEach(function (c) {
    if (!c[1].length) return;
    var owned = supabaseFetchIn_(c[0], 'source_id', c[1], 'id,source_id,lesson_id').filter(function (r) { return r.lesson_id !== lessonId; });
    if (owned.length) {
      throw new Error('ID sudah dipakai lesson lain di ' + c[0] + ': ' + owned.slice(0, 5).map(function (r) { return r.source_id; }).join(', ') +
        '. Kosongkan sel ID itu di sheet supaya dibuat ID baru.');
    }
  });
}

function writeLesson_(courseId, info, prep, lessonRow) {
  var saved = supabaseUpsert_('lessons', [{ course_id: courseId, category: info.category, lesson_number: info.number, label: prep.label }],
    'course_id,category,lesson_number', 'id');
  if (!saved.length) throw new Error('Gagal membuat lesson ' + info.key + '.');
  var lessonId = saved[0].id;
  if (lessonRow && lessonRow.id !== lessonId) throw new Error('ID lesson ' + info.key + ' berubah saat push.');
  assertIdsNotOwnedElsewhere_(prep, lessonId);

  var src = prep.source;
  var passageIds = {};
  supabaseUpsert_('passages', Object.keys(src.passages).map(function (k) {
    var p = src.passages[k];
    return { source_id: p.source_id, lesson_id: lessonId, passage_type: p.passage_type, text_a: p.text_a, text_b: p.text_b, order_index: p.order_index };
  }), 'source_id', 'id,source_id').forEach(function (r) { passageIds[r.source_id] = r.id; });

  var questionIds = {};
  supabaseUpsert_('questions', Object.keys(src.questions).map(function (k) {
    var q = src.questions[k];
    return { source_id: q.source_id, lesson_id: lessonId, passage_id: q.passage_source_id ? passageIds[q.passage_source_id] || null : null,
      section: q.section, question_index: q.question_index, source_row: q.source_row, prompt: q.prompt };
  }), 'source_id', 'id,source_id').forEach(function (r) { questionIds[r.source_id] = r.id; });

  supabaseUpsert_('question_options', Object.keys(src.options).map(function (k) {
    var o = src.options[k];
    var qid = questionIds[o.question_source_id];
    if (!qid) throw new Error('Supabase tidak mengembalikan UUID untuk soal ' + o.question_source_id + '.');
    return { question_id: qid, option_index: o.option_index, text: o.text, is_correct: o.is_correct, explanation: o.explanation };
  }), 'question_id,option_index', null);

  supabaseUpsert_('flashcards', Object.keys(src.flashcards).map(function (k) {
    var c = src.flashcards[k];
    return { source_id: c.source_id, lesson_id: lessonId, section: c.section, front: c.front, back: c.back };
  }), 'source_id', null);

  // Baca ulang & pastikan isi sheet sudah sama persis di Supabase.
  var after = diffModels_(src, fetchTargetModel_(lessonId));
  if (after.perluTulis) throw new Error('Verifikasi gagal untuk ' + info.key + ': ' + JSON.stringify(summarizeDiff_(after)));
  return lessonId;
}

function runContent_(onlyActive, write) {
  requireSupabaseOperator_();
  var started = Date.now();
  var lock = null;
  if (write) {
    lock = LockService.getDocumentLock();
    if (!lock.tryLock(10000)) throw new Error('Push lain sedang berjalan di spreadsheet ini.');
  }
  try {
    var sheets = contentSheets_(onlyActive);
    var ctx = contentCourseAndLessons_();
    var result = { mode: write ? 'PUSH' : 'DRY RUN (tidak ada yang ditulis)', diperiksa: 0, sama: 0, perluPush: 0,
      dipush: 0, idBaru: 0, selesai: true, detail: [] };
    for (var i = 0; i < sheets.length; i++) {
      if (Date.now() - started > CONTENT_TIME_BUDGET_MS) {
        result.selesai = false;
        result.catatan = 'Waktu hampir habis setelah ' + result.diperiksa + ' sheet. Jalankan lagi untuk melanjutkan (lesson yang sudah sama dilewati).';
        break;
      }
      var info = sheets[i];
      var lessonRow = ctx.lessonByKey[info.key] || null;
      var prep = prepareLesson_(info, lessonRow, write);
      result.diperiksa++;
      result.idBaru += prep.newIds;
      if (!prep.perluTulis) { result.sama++; continue; }
      result.perluPush++;
      var entry = { sheet: info.sheet.getName() };
      if (!lessonRow) entry.lesson = 'baru';
      if (prep.newIds) entry.idBaru = prep.newIds;
      Object.assign(entry, summarizeDiff_(prep.diff));
      if (write) { writeLesson_(ctx.courseId, info, prep, lessonRow); result.dipush++; }
      if (result.detail.length < 20) result.detail.push(entry);
    }
    return result;
  } finally {
    if (lock) lock.releaseLock();
  }
}

function contentDryRunActive() { return runContent_(true, false); }
function contentPushActive() { return runContent_(true, true); }
function contentDryRunAll() { return runContent_(false, false); }
function contentPushAll() { return runContent_(false, true); }

/* ============================================================
 * Sheet baru
 * ============================================================ */

function setIdCol_(row1, row2, idIdx) { row1[idIdx] = ''; row2[idIdx] = ID_HEADER_LABEL; }
function setQuizBlock_(row1, row2, idIdx, label) {
  setIdCol_(row1, row2, idIdx);
  row1[idIdx + 1] = label;
  ['Soal', 'Jawaban Benar', 'Salah 1', 'Salah 2', 'Salah 3'].forEach(function (c, i) { row2[idIdx + 1 + i] = c; });
}
function setDokkaiBlock_(row1, row2, idIdx, label, bacaanCount) {
  setIdCol_(row1, row2, idIdx);
  var idx = idIdx + 1;
  row1[idx] = label;
  if (bacaanCount === 2) { row2[idx] = 'Bacaan A'; row2[idx + 1] = 'Bacaan B'; idx += 2; }
  else { row2[idx] = 'Bacaan'; idx += 1; }
  ['Soal', 'Jawaban Benar', 'Salah 1', 'Salah 2', 'Salah 3'].forEach(function (c, i) { row2[idx + i] = c; });
}
function setExplBlock_(row1, row2, startIdx, forLabel) {
  row1[startIdx] = 'Penjelasan — ' + forLabel;
  ['Penjelasan Benar', 'Kenapa Salah 1', 'Kenapa Salah 2', 'Kenapa Salah 3'].forEach(function (c, i) { row2[startIdx + i] = c; });
}
function setFlashcardBlock_(row1, row2, idIdx, label, fields) {
  setIdCol_(row1, row2, idIdx);
  row1[idIdx + 1] = label;
  fields.forEach(function (f, i) { row2[idIdx + 1 + i] = f.label; });
}
function writeHeaderArrays_(sheet, totalCols, row1, row2) {
  for (var i = 0; i < totalCols; i++) {
    if (row1[i] === undefined) row1[i] = '';
    if (row2[i] === undefined) row2[i] = '';
  }
  sheet.getRange(1, 1, 1, totalCols).setValues([row1]).setFontWeight('bold');
  sheet.getRange(2, 1, 1, totalCols).setValues([row2]).setFontWeight('bold').setBackground('#f1ecfb');
  sheet.setFrozenRows(2);
}

function writeBunpouHeaders_(sheet) {
  var row1 = [], row2 = [];
  setQuizBlock_(row1, row2, 0, 'Arti & Fungsi');
  setQuizBlock_(row1, row2, 6, 'Bentuk & Koneksi');
  setQuizBlock_(row1, row2, 12, 'Perbedaan Grammar Mirip');
  setQuizBlock_(row1, row2, 18, 'Penggunaan dalam Kalimat');
  setExplBlock_(row1, row2, 24, 'Arti & Fungsi');
  setExplBlock_(row1, row2, 28, 'Bentuk & Koneksi');
  setExplBlock_(row1, row2, 32, 'Perbedaan Grammar Mirip');
  setExplBlock_(row1, row2, 36, 'Penggunaan dalam Kalimat');
  setFlashcardBlock_(row1, row2, 40, 'Latihan (Flashcard)', FLASHCARD_FIELDS_BUNPOU);
  setFlashcardBlock_(row1, row2, 47, KOTOBA_KALIMAT_LABEL, FLASHCARD_FIELDS_BUNPOU);
  writeHeaderArrays_(sheet, 54, row1, row2);
}

function writeDokkaiHeaders_(sheet) {
  var row1 = [], row2 = [];
  setDokkaiBlock_(row1, row2, 0, '内容理解（短文）', 1);
  setExplBlock_(row1, row2, 7, '内容理解（短文）');
  setDokkaiBlock_(row1, row2, 11, '内容理解（中文）', 1);
  setExplBlock_(row1, row2, 18, '内容理解（中文）');
  setDokkaiBlock_(row1, row2, 22, '統合理解', 2);
  setExplBlock_(row1, row2, 30, '統合理解');
  setDokkaiBlock_(row1, row2, 34, '主張理解（長文）', 1);
  setExplBlock_(row1, row2, 41, '主張理解（長文）');
  setDokkaiBlock_(row1, row2, 45, '情報検索', 1);
  setExplBlock_(row1, row2, 52, '情報検索');
  writeHeaderArrays_(sheet, 56, row1, row2);
}

function createNextSheetForCategory_(catKey) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var maxNum = 0;
  ss.getSheets().forEach(function (sheet) {
    var info = contentSheetInfo_(sheet.getName());
    if (info && info.category === catKey) maxNum = Math.max(maxNum, info.number);
  });
  var name = (maxNum + 1) + ' ' + catKey;
  var sheet = ss.insertSheet(name);
  if (catKey === 'bunpou') writeBunpouHeaders_(sheet); else writeDokkaiHeaders_(sheet);
  SpreadsheetApp.getUi().alert('Sheet baru dibuat: "' + name + '"');
  return name;
}
function createNextBunpouSheet() { return createNextSheetForCategory_('bunpou'); }
function createNextDokkaiSheet() { return createNextSheetForCategory_('dokkai'); }

/* ============================================================
 * Menu
 * ============================================================ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Bunpou & Dokkai')
    .addItem('Cek Sheet Aktif (dry run)', 'contentDryRunActiveFromMenu')
    .addItem('Push Sheet Aktif → Supabase', 'contentPushActiveFromMenu')
    .addSeparator()
    .addItem('Cek Semua Sheet (dry run)', 'contentDryRunAllFromMenu')
    .addItem('Push Semua Sheet → Supabase', 'contentPushAllFromMenu')
    .addSeparator()
    .addItem('Tambah Sheet Bunpou', 'createNextBunpouSheet')
    .addItem('Tambah Sheet Dokkai', 'createNextDokkaiSheet')
    .addItem('Tes Koneksi Supabase', 'testConnectionFromMenu')
    .addToUi();
  addKotobaMasterMenu_();
}

function contentAlert_(title, fn) {
  var ui = SpreadsheetApp.getUi();
  var text;
  try { text = JSON.stringify(fn(), null, 1); }
  catch (err) { text = 'Gagal: ' + (err && err.message ? err.message : String(err)); }
  if (text.length > 4000) text = text.slice(0, 3990) + '\n…';
  ui.alert(title, text, ui.ButtonSet.OK);
}

function contentDryRunActiveFromMenu() { contentAlert_('Cek Sheet Aktif', contentDryRunActive); }
function contentPushActiveFromMenu() { contentAlert_('Push Sheet Aktif', contentPushActive); }
function contentDryRunAllFromMenu() { contentAlert_('Cek Semua Sheet', contentDryRunAll); }
function contentPushAllFromMenu() { contentAlert_('Push Semua Sheet', contentPushAll); }
function testConnectionFromMenu() { contentAlert_('Tes Koneksi Supabase', testSupabaseConnection); }
