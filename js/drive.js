'use strict';
/* Upload nach Google Drive über ein eigenes Apps-Script (Einrichtung: README oder Daten → Drive-Upload).
   Die App schickt Ergebnisse, Einträge und Backup per https an die Web-App-URL des Skripts; das Skript legt im
   verlinkten Drive-Ordner einen Unterordner mit dem Gerätenamen an und speichert die Dateien dort.
   Läuft nur online; ohne Netz wird bei der nächsten Verbindung automatisch nachgeholt. */

const GAS_CODE = String.raw`/* MTB Zeitmessung - Upload nach Google Drive */
const SECRET = 'HIER-EIGENES-GEHEIMNIS-EINTRAGEN';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return out({ ok: false, error: 'secret' });
    const root = DriveApp.getFolderById(d.folder);
    const name = String(d.device || 'Geraet').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
    const it = root.getFoldersByName(name);
    const dir = it.hasNext() ? it.next() : root.createFolder(name);
    d.files.forEach(function (f) {
      const fi = dir.getFilesByName(f.name);
      if (fi.hasNext()) fi.next().setContent(f.content);
      else dir.createFile(f.name, f.content, f.mime || MimeType.PLAIN_TEXT);
    });
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}
function doGet() { return out({ ok: true, info: 'MTB Zeitmessung Upload' }); }
function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}`;

const dv = () => S.cfg.drive;
const driveReady = () => !!(dv().url && dv().secret && dv().folder);
const driveFolderId = s => {
  s = String(s || '').trim();
  const m = /\/folders\/([\w-]+)/.exec(s) || /[?&]id=([\w-]+)/.exec(s);
  return m ? m[1] : /^[\w-]{10,}$/.test(s) ? s : '';
};
/* Kennzahl für „hat sich etwas geändert?“ */
const driveSig = () => Object.keys(S.e).length + ':' + Object.values(S.e).reduce((a, e) => (a + e.v * 7919 + e.upd) % 1e12, 0) + ':' + Object.keys(S.riders).length;

let driveBusy = false;
async function driveUpload(manual) {
  if (driveBusy) return;
  if (!driveReady()) { if (manual) toast('Drive-Upload ist noch nicht eingerichtet'); return; }
  if (!navigator.onLine) { if (manual) toast('Keine Internetverbindung – wird später automatisch hochgeladen'); return; }
  driveBusy = true;
  const sig = driveSig(), prev = dv().last;
  try {
    const body = JSON.stringify({
      secret: dv().secret, folder: dv().folder, device: S.cfg.dev,
      files: [
        { name: 'ergebnisse.csv', mime: 'text/csv', content: resultsCsv() },
        { name: 'eintraege.csv', mime: 'text/csv', content: entriesCsv() },
        { name: 'backup.json', mime: 'application/json', content: JSON.stringify(payload('all')) }
      ]
    });
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 30000);
    let r;
    try { r = await fetch(dv().url, { method: 'POST', body, signal: ctl.signal }); } finally { clearTimeout(to); }
    const j = await r.json();
    if (!j.ok) throw new Error(j.error === 'secret' ? 'Geheimnis stimmt nicht mit dem Skript überein' : (j.error || 'Fehler im Skript'));
    dv().last = Date.now(); dv().sig = sig; dv().err = ''; save();
    if (manual || Date.now() - (prev || 0) > 10 * 60e3) toast(`☁ In Drive gesichert (Ordner „${S.cfg.dev}“)`);
  } catch (e) {
    dv().err = e.name === 'AbortError' ? 'Zeitüberschreitung' : e instanceof TypeError ? 'Server nicht erreichbar (offline, falsche URL oder blockiert)' : String(e.message || e).slice(0, 140);
    save();
    if (manual) toast('Upload fehlgeschlagen: ' + dv().err);
  }
  driveBusy = false;
  if (typeof tab !== 'undefined' && tab === 'data') render();
}
function driveTick() { if (dv().auto && driveReady() && navigator.onLine && dv().sig !== driveSig()) driveUpload(false); }
window.addEventListener('online', () => setTimeout(driveTick, 1500));
setInterval(driveTick, 60000);
setTimeout(driveTick, 4000);

function driveSave() {
  const d = dv(), raw = $('#dvf').value.trim(), id = driveFolderId(raw);
  d.url = $('#dvu').value.trim(); d.secret = $('#dvs').value.trim(); d.folder = id; d.folderRaw = raw; d.auto = $('#dva').checked;
  d.sig = ''; save();
  toast(raw && !id ? 'Ordner-Link nicht erkannt' : 'Gespeichert');
  render();
}
function driveCard() {
  const d = dv(), ready = driveReady(), pend = ready && d.sig !== driveSig();
  const st = !ready ? 'Noch nicht eingerichtet.'
    : d.err ? `<span class="warn">Letzter Versuch fehlgeschlagen: ${esc(d.err)}</span>${pend ? ' · Änderungen warten' : ''}`
    : d.last ? `Zuletzt hochgeladen vor ${ago(Date.now() - d.last)}${pend ? ' · <span class="warn">neue Änderungen warten</span>' : ' · alles gesichert ✓'}`
    : 'Noch nichts hochgeladen.';
  return `<h3>Drive-Upload (bei Internet)</h3><div class="card">
  <div class="mut">Lädt Ergebnisse, Einträge und Backup automatisch hoch, sobald dieses Gerät online ist und sich etwas geändert hat. Im verlinkten Drive-Ordner entsteht ein Unterordner mit dem Gerätenamen („${esc(S.cfg.dev)}“); die Dateien darin werden bei jedem Upload aktualisiert (Drive hält frühere Versionen).</div>
  <div style="margin-top:6px">${st}</div>
  <label>Web-App-URL (Apps Script)</label><input id="dvu" value="${esc(d.url)}" placeholder="https://script.google.com/macros/s/…/exec">
  <label>Geheimnis (wie im Skript)</label><input id="dvs" value="${esc(d.secret)}" autocomplete="off">
  <label>Drive-Ordner (Link oder ID)</label><input id="dvf" value="${esc(d.folderRaw || d.folder)}" placeholder="https://drive.google.com/drive/folders/…">
  <label><input type="checkbox" id="dva" style="width:auto" ${d.auto ? 'checked' : ''}> automatisch hochladen, sobald Internet da ist</label>
  <div class="btnrow"><button class="btn p" onclick="driveSave()">Speichern</button><button class="btn" onclick="driveSave();driveUpload(true)">Speichern & jetzt hochladen</button></div>
  <details style="margin-top:10px"><summary><b>Einrichtung (einmalig, ca. 5 Minuten)</b></summary>
  <ol class="steps"><li>Auf <b>script.google.com</b> „Neues Projekt“ anlegen, den vorhandenen Code ersetzen durch das Skript unten und <b>SECRET</b> in ein eigenes Geheimnis ändern.</li>
  <li><b>Bereitstellen → Neue Bereitstellung → Web-App</b>, „Ausführen als: Ich“, „Zugriff: Jeder“. Berechtigungen bestätigen, die Web-App-URL kopieren.</li>
  <li>Hier URL, dasselbe Geheimnis und den Link zum Drive-Ordner eintragen, speichern und „jetzt hochladen“ testen.</li></ol>
  <textarea readonly id="gas">${esc(GAS_CODE)}</textarea><button class="btn" style="margin-top:8px" onclick="$('#gas').select();document.execCommand('copy');toast('Skript kopiert')">Skript kopieren</button>
  <div class="mut" style="margin-top:6px">Nach Änderungen am Skript muss eine neue Bereitstellung erstellt werden. Wer URL und Geheimnis kennt, kann in den Ordner schreiben – beides nicht weitergeben.</div></details></div>`;
}
