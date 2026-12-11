#!/usr/bin/env node
/**
 * Edit spreadsheet "Nihongo Tokkun" lewat endpoint Apps Script (docs/apps-script/Code_EditApi.js).
 *
 * Butuh di .env.local: SHEETS_EDIT_URL (URL Aplikasi web .../exec) dan SHEETS_EDIT_KEY.
 *
 *   node scripts/sheet.mjs '{"action":"read","sheet":"Kotoba Master","range":"B2954:F2956"}'
 *   echo '{"action":"append","sheet":"Kotoba Master","values":[["N5",1,"a","a","a"]]}' | node scripts/sheet.mjs
 *
 * Kunci tidak pernah dicetak.
 */
import { readFileSync } from 'node:fs';

function loadEnv() {
  const env = {};
  try {
    for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim();
    }
  } catch { /* fall back to process.env */ }
  return { ...env, ...process.env };
}

async function readInput() {
  if (process.argv[2]) return process.argv[2];
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

const env = loadEnv();
const url = env.SHEETS_EDIT_URL;
const key = env.SHEETS_EDIT_KEY;
if (!url || !key) {
  console.error('SHEETS_EDIT_URL / SHEETS_EDIT_KEY belum diisi di .env.local');
  process.exit(1);
}

let req;
try {
  req = JSON.parse(await readInput());
} catch {
  console.error('Input harus JSON.');
  process.exit(1);
}

// Apps Script menjawab POST dengan redirect 302; fetch mengikutinya sebagai GET (perilaku yang dibutuhkan).
const res = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ...req, key }),
  redirect: 'follow',
});
const text = await res.text();
try {
  console.log(JSON.stringify(JSON.parse(text)));
} catch {
  console.error(`Respons bukan JSON (HTTP ${res.status}). Cek URL deploy dan aksesnya.`);
  console.error(text.slice(0, 300));
  process.exit(1);
}
