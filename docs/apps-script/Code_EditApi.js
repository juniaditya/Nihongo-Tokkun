/**
 * ============================================================
 * Endpoint edit spreadsheet (Aplikasi web, doPost).
 *
 * Dipanggil dari terminal lewat scripts/sheet.mjs. Kunci rahasia hanya ada
 * di .env.local (SHEETS_EDIT_KEY); di sini hanya hash SHA-256-nya.
 * Ganti kunci: buat kunci baru, perbarui EDIT_API_KEY_SHA256, simpan, deploy ulang.
 *
 * Aksi (body JSON, selalu dengan "key"):
 *   info   {sheet}                                   -> lastRow, lastColumn
 *   read   {sheet, range:"B2950:F2960"}              -> values (teks tampilan)
 *   write  {sheet, range:"B2955:F2955", values:[[…]]}-> menimpa sel
 *   append {sheet, values:[[…]], column?:"D", startColumn?:"B"}
 *          -> tulis di bawah baris terakhir yang terisi di "column"
 *   find   {sheet, column:"D", value:"testing3"}     -> nomor baris yang cocok persis
 *
 * Hanya sheet "Kotoba Master" dan "<n> bunpou" / "<n> dokkai" yang boleh disentuh.
 * ============================================================
 */

var EDIT_API_KEY_SHA256 = 'a97a8ff92281e4bcba0431c57a947a89b05ae665bb32b6a5eb2d2375cb703db1';
var EDIT_API_MAX_CELLS = 20000;

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = editApiHandle_(req);
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function editApiKeyOk_(key) {
  if (typeof key !== 'string' || key.length < 32) return false;
  var hex = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
  var diff = 0;
  for (var i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ EDIT_API_KEY_SHA256.charCodeAt(i);
  return diff === 0 && hex.length === EDIT_API_KEY_SHA256.length;
}

function editApiSheetAllowed_(name) {
  return name === 'Kotoba Master' || /^\d+\s*(bunpou|dokkai)\b/i.test(name);
}

function editApiColIndex_(col) {
  var s = String(col || '').toUpperCase(), n = 0;
  if (!/^[A-Z]{1,3}$/.test(s)) throw new Error('Kolom tidak valid: ' + col);
  for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n;
}

function editApiCheckValues_(values) {
  if (!Array.isArray(values) || !values.length || !Array.isArray(values[0])) throw new Error('values harus array 2D.');
  var w = values[0].length;
  if (!w) throw new Error('values kosong.');
  values.forEach(function (r, i) { if (!Array.isArray(r) || r.length !== w) throw new Error('Baris ' + i + ' lebarnya beda.'); });
  if (values.length * w > EDIT_API_MAX_CELLS) throw new Error('Terlalu banyak sel (maks ' + EDIT_API_MAX_CELLS + ').');
  return values.map(function (r) { return r.map(function (v) { return v === null || v === undefined ? '' : v; }); });
}

function editApiHandle_(req) {
  if (!editApiKeyOk_(req.key)) throw new Error('UNAUTHORIZED');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(String(req.sheet || ''));
  if (!sheet) throw new Error('Sheet tidak ditemukan: ' + req.sheet);
  if (!editApiSheetAllowed_(sheet.getName())) throw new Error('Sheet tidak diizinkan: ' + sheet.getName());

  var action = String(req.action || '');
  if (action === 'info') {
    return { ok: true, sheet: sheet.getName(), lastRow: sheet.getLastRow(), lastColumn: sheet.getLastColumn() };
  }
  if (action === 'read') {
    var rr = sheet.getRange(String(req.range || ''));
    if (rr.getNumRows() * rr.getNumColumns() > EDIT_API_MAX_CELLS) throw new Error('Rentang terlalu besar.');
    return { ok: true, range: rr.getA1Notation(), values: rr.getDisplayValues() };
  }
  if (action === 'find') {
    var c = editApiColIndex_(req.column || 'D');
    var last = sheet.getLastRow();
    var col = last ? sheet.getRange(1, c, last, 1).getDisplayValues() : [];
    var target = String(req.value || '').trim(), rows = [];
    col.forEach(function (v, i) { if (String(v[0]).trim() === target) rows.push(i + 1); });
    return { ok: true, rows: rows };
  }

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) throw new Error('Spreadsheet sedang dipakai proses lain.');
  try {
    if (action === 'write') {
      var values = editApiCheckValues_(req.values);
      var r = sheet.getRange(String(req.range || ''));
      if (r.getNumRows() !== values.length || r.getNumColumns() !== values[0].length) {
        throw new Error('Ukuran range ' + r.getA1Notation() + ' tidak sama dengan values (' + values.length + 'x' + values[0].length + ').');
      }
      r.setValues(values);
      return { ok: true, range: r.getA1Notation() };
    }
    if (action === 'append') {
      var vals = editApiCheckValues_(req.values);
      var keyCol = editApiColIndex_(req.column || 'D');
      var startCol = editApiColIndex_(req.startColumn || 'B');
      var lastRow = sheet.getLastRow();
      var colVals = lastRow ? sheet.getRange(1, keyCol, lastRow, 1).getDisplayValues() : [];
      var n = colVals.length;
      while (n > 0 && String(colVals[n - 1][0]).trim() === '') n--;
      var start = Math.max(n + 1, 3);
      var need = start + vals.length - 1;
      if (need > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
      var ar = sheet.getRange(start, startCol, vals.length, vals[0].length);
      ar.setValues(vals);
      return { ok: true, range: ar.getA1Notation() };
    }
    throw new Error('Aksi tidak dikenal: ' + action);
  } finally {
    lock.releaseLock();
  }
}
