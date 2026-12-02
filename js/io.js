'use strict';
/* Dateien: Teilnehmerliste importieren/exportieren, CSV-Exporte, Backup */

/* Datei teilen (iOS/Android-Teilen-Menü) oder herunterladen */
async function saveFile(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/* Textdatei lesen: UTF-8, sonst Windows-1252 (so speichert das deutsche Excel CSV) */
async function readText(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return null;
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}

const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}`; };
const csvQ = v => { const s = String(v ?? ''); return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = rows => '﻿' + rows.map(r => r.map(csvQ).join(';')).join('\r\n') + '\r\n';
const sec = ms => (ms / 1000).toFixed(1).replace('.', ',');

/* ---------- Teilnehmerliste ---------- */
function splitLine(l, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) { if (c === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(s => s.trim());
}

/* Erkennt Trennzeichen (; Tab ,) oder „Nr Name“ mit Leerzeichen, optionale Kopfzeile,
   getrennte Vor-/Nachname-Spalten. Liefert [[startnr, name], …] */
function parseRiders(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return { list: [], skipped: 0 };
  let d = null, best = 0;
  for (const c of [';', '\t', ',']) { const k = lines.slice(0, 10).filter(l => l.includes(c)).length; if (k > best) { best = k; d = c; } }
  const rows = lines.map(l => {
    if (d) return splitLine(l, d);
    const m = /^\s*(\S+)\s+(.+?)\s*$/.exec(l);
    return m ? [m[1], m[2]] : [l.trim()];
  });
  const h = rows[0].map(s => s.toLowerCase().replace(/[^a-zäöüß:#]/g, ''));
  const find = re => h.findIndex(s => re.test(s));
  let iNr = find(/^(nr|startnr|startnummer|nummer|bib|no|number|#)$/);
  const iVor = find(/^(vorname|firstname|first)$/), iNach = find(/^(nachname|familienname|lastname|last|surname)$/);
  const iName = find(/^(name|fahrer|fahrerin|fahrer:in|teilnehmer|teilnehmerin|teilnehmer:in|rider)$/);
  const header = iNr >= 0 || iVor >= 0 || iNach >= 0 || iName >= 0 || !/\d/.test(rows[0][0] || '');
  if (iNr < 0) iNr = 0;
  const list = []; let skipped = 0;
  for (const r of rows.slice(header ? 1 : 0)) {
    const bib = (r[iNr] || '').replace(/\s+/g, '').replace(/[^\w-]/g, '');
    if (!bib) { skipped++; continue; }
    let name;
    if (iVor >= 0 || iNach >= 0) name = [r[iVor], r[iNach]].filter(Boolean).join(' ');
    else if (iName >= 0) name = r[iName] || '';
    else name = r.filter((_, i) => i !== iNr).filter(Boolean).join(' ');
    list.push([bib, name.trim()]);
  }
  return { list, skipped };
}

function applyRiders(res, replace) {
  if (locked()) { lockMsg(); return; }
  if (!res.list.length) { toast('Keine Fahrer:innen erkannt'); return; }
  if (replace) S.riders = {};
  let neu = 0, chg = 0;
  for (const [b, n] of res.list) { if (!(b in S.riders)) neu++; else if (S.riders[b] !== n) chg++; S.riders[b] = n; }
  save();
  toast(`${res.list.length} übernommen (${neu} neu, ${chg} geändert)${res.skipped ? ` · ${res.skipped} Zeilen ohne Nr. übersprungen` : ''}`);
  render();
}
async function importRidersFile(input) {
  const t = await readText(input);
  if (t != null) applyRiders(parseRiders(t), $('#rrep') && $('#rrep').checked);
}
function exportRiders() {
  const R = Object.keys(S.riders).sort(cmpB);
  if (!R.length) { toast('Liste ist leer'); return; }
  saveFile(`teilnehmer_${stamp()}.csv`, csv([['Startnummer', 'Name'], ...R.map(k => [k, S.riders[k]])]), 'text/csv');
}

/* ---------- Ergebnisse & Einträge ---------- */
const rcmp = by => (a, b) => {
  if (by === 'nr') return cmpB(a.b, b.b);
  if (by === 'tot') return (b.n - a.n) || ((a.tot ?? 1e15) - (b.tot ?? 1e15)) || cmpB(a.b, b.b);
  const x = a.per[by], y = b.per[by];
  return (x == null) - (y == null) || x - y || cmpB(a.b, b.b);
};
function results(by = 'tot') {
  const A = act(), bibs = [...new Set(A.map(x => x.bib).filter(Boolean))].sort(cmpB);
  return bibs.map(b => {
    let tot = 0, ok = 0, conf = false;
    const per = stages().map((_, i) => {
      const s = A.filter(x => x.bib === b && x.stage === i && x.type === 'S'), f = A.filter(x => x.bib === b && x.stage === i && x.type === 'F');
      if (s.length > 1 || f.length > 1) conf = true;
      if (!s.length || !f.length) return null;
      const d = Math.max(...f.map(T)) - Math.max(...s.map(T));
      if (d <= 0) { conf = true; return null; }
      tot += d; ok++; return d;
    });
    return { b, per, tot: ok ? tot : null, n: ok, conf };
  }).sort(rcmp(by));
}
function resultsCsv() {
  const H = stages();
  const rows = [['Rang', 'Startnummer', 'Name', ...H.flatMap(s => [s, s + ' (s)']), 'Gesamt', 'Gesamt (s)', 'Stages gewertet', 'Prüfen']];
  results('tot').forEach((r, i) => rows.push([r.n === H.length ? i + 1 : '', r.b, nm(r.b),
    ...r.per.flatMap(d => d == null ? ['', ''] : [fD(d), sec(d)]),
    r.tot == null ? '' : fD(r.tot), r.tot == null ? '' : sec(r.tot), r.n + '/' + H.length, r.conf ? 'ja' : '']));
  return csv(rows);
}
function exportResults() { saveFile(`ergebnisse_${stamp()}.csv`, resultsCsv(), 'text/csv'); }
function entriesCsv() {
  const rows = [['id', 'typ', 'stage', 'startnr', 'name', 'uhrzeit', 'zeit_iso', 'zeit_ms', 'geraet', 'von_hand', 'version', 'storniert', 'geaendert_von', 'notiz', 'aenderungen']];
  Object.values(S.e).sort((a, b) => T(a) - T(b)).forEach(e => rows.push([e.id, typL(e.type), stages()[e.stage], e.bib, nm(e.bib), fT3(T(e)),
    new Date(T(e)).toISOString(), Math.round(T(e)), nameOf(e.did), e.man ? 1 : 0, e.v, e.void ? 1 : 0, e.ed || '', e.note || '', (e.hist || []).length]));
  return csv(rows);
}
function exportEntries() { saveFile(`eintraege_${stamp()}.csv`, entriesCsv(), 'text/csv'); }

/* ---------- Backup ---------- */
function exportBackup() {
  saveFile(`WATCH-THE-GATE_backup_${S.cfg.dev.replace(/[^\w-]+/g, '_')}_${stamp()}.json`, JSON.stringify(payload('all')), 'application/json');
}
async function importBackupFile(input) {
  const t = await readText(input);
  if (t == null) return;
  try { importPayload(JSON.parse(t)); } catch (e) { toast('Datei nicht lesbar: ' + e.message); }
}
function importPayload(j) {
  const r = merge(j);
  const w = j.app === APP_VERSION ? '' : ` · ⚠ andere App-Version (${j.app || 'unbekannt'} statt ${APP_VERSION})`;
  const hold = r.held ? ' · ⚠ Fahrer & Stages weichen ab und wurden NICHT übernommen (gesperrt)' : '', lk = r.locked ? ' · 🔒 Fahrer & Stages sind jetzt gesperrt' : '';
  toast(`${r.n} neue, ${r.u} aktualisierte Einträge · ${r.r} Fahrer:innen${w}${lk}${hold}`);
  render();
}
