'use strict';
/* Ergebnisse verschicken, sobald Internet oder Mobilfunk da ist – ohne Konto und ohne eigenen Server:
   – Teilen-Dialog des Handys (WhatsApp, Mail, AirDrop, …) mit Backup-Datei und Ergebnis-CSV im Anhang
   – direkte Textnachricht per WhatsApp, SMS oder E-Mail
   Die Backup-Datei bleibt die verlässliche Sicherung; auf einem anderen Gerät lässt sie sich unter
   „Geräteabgleich → Daten → Datei importieren“ einlesen. Die Daten dürfen öffentlich sein, es wird nichts geheim gehalten. */

S.cfg.send = Object.assign({ phone: '', mail: '', remind: true, sig: '', at: 0 }, S.cfg.send || {});
delete S.cfg.drive;   // Reste der früheren Drive-Anbindung

const dataSig = () => Object.keys(S.e).length + ':' + Object.values(S.e).reduce((a, e) => (a + e.v * 7919 + e.upd) % 1e12, 0) + ':' + Object.keys(S.riders).length;
const unsent = () => Object.keys(S.e).length > 0 && S.cfg.send.sig !== dataSig();

function resultsText(max) {
  const R = results('tot'), H = stages();
  let out = `WATCH THE GATE – Ergebnisse\n${S.cfg.dev} · Stand ${fT(now()).slice(0, 8)}\n\n`, n = 0;
  const lines = [];
  groupRes(R).forEach(g => {
    if (g.label) lines.push({ h: `\n${g.label}:` });
    g.rows.forEach((r, i) => lines.push({ t: `${r.n === H.length ? (i + 1) + '.' : '–'} Nr. ${r.b}${nm(r.b) ? ' ' + nm(r.b) : ''}: ${r.tot == null ? '–' : fD(r.tot)}${r.n < H.length ? ` (${r.n}/${H.length})` : ''}` }));
  });
  const total = lines.filter(l => l.t).length;
  for (const l of lines) { const x = l.t || l.h; if (out.length + x.length + 1 > max) break; out += x + '\n'; if (l.t) n++; }
  if (!total) out += 'Noch keine Ergebnisse.\n';
  else if (n < total) out += `… +${total - n} weitere (siehe Backup-Datei)\n`;
  return out.trim();
}

function sendRead() {
  const s = S.cfg.send, p = $('#snp'), m = $('#snm'), r = $('#snr');
  if (p) s.phone = p.value.replace(/[^\d+]/g, '');
  if (m) s.mail = m.value.replace(/\s/g, '');
  if (r) s.remind = r.checked;
  save();
}
function markSent() { S.cfg.send.sig = dataSig(); S.cfg.send.at = Date.now(); save(); hideNudge(); }
function openLink(url, ext) {
  if (ext) { const w = window.open(url, '_blank', 'noopener'); if (w) return; }
  location.href = url;
}

/* Teilen-Dialog mit Dateianhang */
async function sendShare() {
  sendRead();
  const base = S.cfg.dev.replace(/[^\w-]+/g, '_'), st = stamp();
  const files = [
    new File([JSON.stringify(payload('all'))], `WATCH-THE-GATE_${base}_${st}.json`, { type: 'application/json' }),
    new File([resultsCsv()], `ergebnisse_${base}_${st}.csv`, { type: 'text/csv' })
  ];
  const data = { title: 'WATCH THE GATE – ' + S.cfg.dev, text: resultsText(1500) };
  try {
    if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ ...data, files }); markSent(); render(); return; }
    if (navigator.share) { await navigator.share(data); markSent(); render(); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  exportBackup();
  toast('Teilen wird hier nicht unterstützt – Backup-Datei gespeichert');
}

/* Textnachricht: wa = WhatsApp, sms, mail */
function sendVia(kind) {
  sendRead();
  const s = S.cfg.send, text = resultsText({ wa: 3500, sms: 900, mail: 1800 }[kind]);
  if (kind === 'wa') openLink(`https://wa.me/${s.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, true);
  else if (kind === 'sms') openLink(`sms:${s.phone}?&body=${encodeURIComponent(text)}`);
  else openLink(`mailto:${s.mail}?subject=${encodeURIComponent('WATCH THE GATE – Ergebnisse ' + S.cfg.dev)}&body=${encodeURIComponent(text)}`);
  markSent(); render();
}

/* Erinnerung, sobald Internet da ist und es Neues gibt (Senden selbst braucht immer einen Tipp) */
let nudgeOff = '';
function hideNudge() { const n = $('#nudge'); if (n) n.remove(); document.body.classList.remove('hasnudge'); }
function checkNudge() {
  if (!S.cfg.send.remind || !navigator.onLine || !unsent() || nudgeOff === dataSig() || $('#nudge')) return;
  const n = document.createElement('div'); n.id = 'nudge'; n.className = 'nudge';
  n.innerHTML = '<b>☁ Internet da – Ergebnisse jetzt senden?</b><button class="btn p">Senden</button><button class="btn">✕</button>';
  const [go, no] = n.querySelectorAll('button');
  go.onclick = () => { hideNudge(); tab = 'clock'; dataOpen = true; menu = false; editId = null; render(); };
  no.onclick = () => { nudgeOff = dataSig(); hideNudge(); };
  document.body.appendChild(n); document.body.classList.add('hasnudge');
}
window.addEventListener('online', () => setTimeout(checkNudge, 1500));
setTimeout(checkNudge, 6000);
setInterval(checkNudge, 300000);

function sendCard() {
  const s = S.cfg.send, un = unsent();
  const st = s.at ? `Zuletzt verschickt vor ${ago(Date.now() - s.at)}${un ? ' · <span class="warn">seitdem neue Änderungen</span>' : ' · nichts Neues ✓'}` : 'Noch nichts verschickt.';
  return `<h3>Ergebnisse senden (bei Internet)</h3><div class="card">
  <div class="mut">Ohne Konto und ohne Server: Die Ergebnisse gehen als Nachricht an die Rennleitung oder an dich selbst. Dafür braucht das Gerät kurz Internet oder Mobilfunk – sonst später nachholen. Die Daten dürfen öffentlich sein.</div>
  <div style="margin:6px 0">${st}</div>
  <div class="btnrow"><button class="btn p" onclick="sendShare()">Teilen … (Backup + Ergebnisse)</button></div>
  <div class="mut">Öffnet den Teilen-Dialog (WhatsApp, Mail, AirDrop, …) mit Backup-Datei und Ergebnis-CSV im Anhang.</div>
  <label>Empfänger-Nummer für WhatsApp / SMS (mit Landesvorwahl, z. B. +49170…)</label><input id="snp" value="${esc(s.phone)}" inputmode="tel" placeholder="leer = Kontakt später wählen">
  <label>Empfänger-E-Mail</label><input id="snm" value="${esc(s.mail)}" inputmode="email" placeholder="leer = Kontakt später wählen">
  <div class="btnrow"><button class="btn" onclick="sendVia('wa')">WhatsApp</button><button class="btn" onclick="sendVia('sms')">SMS</button><button class="btn" onclick="sendVia('mail')">E-Mail</button></div>
  <div class="mut">Schickt die Rangliste als Text (bei vielen Fahrer:innen gekürzt, vollständig steht alles in der Backup-Datei).</div>
  <label style="margin-top:8px"><input type="checkbox" id="snr" style="width:auto" ${s.remind ? 'checked' : ''} onchange="sendRead()"> erinnern, sobald Internet da ist und es Neues gibt</label></div>`;
}
