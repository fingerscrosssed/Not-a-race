'use strict';
/* WATCH THE GATE – Oberfläche */
let tab = 'cap', editId = null, menu = false, lastNew = '', cur = 0, rsort = 'tot', listOpen = false;
let swArm = false, swT, dupK = '', dupT, dupM = 0, persisted = null, updReg = null, wantReload = false;
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* Gefährliche Aktionen brauchen einen zweiten Tipp innerhalb von 4 s */
const arm = {};
function armed(k, msg) {
  if (arm[k]) { clearTimeout(arm[k]); delete arm[k]; return true; }
  arm[k] = setTimeout(() => delete arm[k], 4000);
  toast(msg); return false;
}
function toast(t) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), Math.max(2200, t.length * 60));
}

/* ---------- Overlay (QR, Kamera, Dialoge) ---------- */
let ovKind = null;
function openOverlay(kind, html) {
  stopScan(); clearTimeout(sendTimer);
  ovKind = kind;
  const o = $('#ov'); o.innerHTML = html; o.classList.add('on'); o.scrollTop = 0;
  updateWake();
}
function closeOverlay() {
  stopScan(); clearTimeout(sendTimer);
  ovKind = null;
  const o = $('#ov'); o.classList.remove('on'); o.innerHTML = '';
  updateWake();
}
const dialog = html => openOverlay('dlg', `<div class="card dlg">${html}</div>`);

/* ---------- Rückmeldung beim Erfassen ---------- */
let AC = null;
/* iOS: Audio muss durch eine Berührung freigeschaltet werden und läuft sonst im Stumm-Modus (Schalter) nicht. */
function audioUnlock() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    AC ||= new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state !== 'running') AC.resume();
    const b = AC.createBuffer(1, 1, 22050), n = AC.createBufferSource(); n.buffer = b; n.connect(AC.destination); n.start(0);
  } catch (e) { /* kein Ton */ }
}
['pointerdown', 'touchend', 'click'].forEach(ev => document.addEventListener(ev, audioUnlock, { passive: true }));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && AC && AC.state !== 'running') AC.resume(); });
function beep(type) {
  try {
    audioUnlock();
    const go = () => {
      const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = 'square'; o.frequency.value = type === 'S' ? 1000 : 1400;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + 0.15);
    };
    if (AC.state === 'running') go(); else AC.resume().then(go).catch(() => {});
  } catch (e) { /* kein Ton */ }
}
function feedback(type) {
  const f = document.createElement('div'); f.className = 'flash ' + type;
  document.body.appendChild(f); setTimeout(() => f.remove(), 400);
  if (navigator.vibrate) navigator.vibrate(40);
  if (S.cfg.sound) beep(type);
}

/* ---------- Bildschirm anlassen (Erfassen-Tab und QR-Ansichten) ---------- */
let wl = null, wlOk = null, wlBusy = false;
async function updateWake() {
  const want = S.cfg.wake && document.visibilityState === 'visible' && (tab === 'cap' || !!ovKind);
  if (!wlBusy) {
    wlBusy = true;
    try {
      if (want && !wl) {
        if ('wakeLock' in navigator) { wl = await navigator.wakeLock.request('screen'); wlOk = true; wl.addEventListener('release', () => { wl = null; }); }
        else wlOk = false;
      } else if (!want && wl) { const w = wl; wl = null; await w.release(); }
    } catch (e) { wlOk = false; }
    wlBusy = false;
  }
  const el = $('#wk'); if (el) el.innerHTML = wakeBadge();
}
function wakeBadge() {
  if (!S.cfg.wake) return '';
  return wlOk === false ? ' · <span class="warn">⚠ Bildschirm kann ausgehen</span>' : '';
}
document.addEventListener('visibilitychange', updateWake);

/* ---------- Erfassen ---------- */
function again(bib) { record(bib, true); }
function record(bib, force) {
  let m = takeStamp();
  const type = curRole(), st = S.cfg.stage;
  if (!type) { toast('Erst Start oder Ziel für diese Stage wählen'); return; }
  if (!force && bib && act().some(x => x.bib === bib && x.type === type && x.stage === st)) {
    const k = bib + '|' + type + '|' + st;
    if (dupK !== k) {
      dupK = k; dupM = m; clearTimeout(dupT); dupT = setTimeout(() => dupK = '', 4000);
      toast(`Nr. ${bib} hat schon einen ${type === 'S' ? 'Start' : 'Zieleintrag'} – nochmal tippen zum Speichern`);
      return;
    }
    dupK = ''; m = dupM;   // es zählt der erste Tipp
  }
  const id = rid(10);
  S.e[id] = { id, type, stage: st, bib, m, did: S.cfg.id, v: 1, upd: now(), void: false, hist: [] };
  if (type === 'S') S.cfg.ivAt = Date.now();   // Startabstand zählt neu
  save(); lastNew = id; feedback(type);
  toast(`${typL(type)} ${bib ? 'Nr. ' + bib + ' ' + nm(bib) : 'ohne Nr.'} · ${fT(T(S.e[id]))}`);
  render();
}
function mutate(id, ch, note) {
  const e = S.e[id];
  e.hist.push({ v: e.v, upd: e.upd, bib: e.bib, t: T(e), stage: e.stage, void: e.void, by: e.ed || nameOf(e.did), note: e.note || '' });
  Object.assign(e, ch); e.v++; e.upd = now(); e.ed = S.cfg.dev; e.note = note || '';
  save();
}
const par = k => /^\d+$/.test(k) ? (+k % 2 ? ' odd' : ' even') : '';
function pending() {
  const c = S.cfg, d = new Set(act().filter(x => x.type === curRole() && x.stage === c.stage && x.bib).map(x => x.bib));
  return Object.keys(S.riders).filter(k => !d.has(k)).sort(cmpB);
}
function nav(d) { const n = pending().length; if (n) { cur = (cur + d + n) % n; render(); } }
function front(k) { cur = Math.max(0, pending().indexOf(k)); render(); }
function setMode(m) { S.cfg.roles[S.cfg.stage] = m; S.cfg.role = m; S.cfg.modeSet = true; save(); render(); }
function switchMode() {
  if (!swArm) { swArm = true; clearTimeout(swT); swT = setTimeout(() => { swArm = false; render(); }, 4000); render(); return; }
  swArm = false; clearTimeout(swT); S.cfg.roles[S.cfg.stage] = curRole() === 'S' ? 'F' : 'S'; save(); render();
}
function cancelE(id) { mutate(id, { void: true }, 'storniert'); toast('Storniert'); render(); }
function keepOnly(id) {
  const e = S.e[id]; let n = 0;
  act().forEach(o => { if (o.id !== id && o.bib === e.bib && o.type === e.type && o.stage === e.stage) { mutate(o.id, { void: true }, 'ersetzt nach Prüfung'); n++; } });
  toast(n + ' andere(r) storniert'); render();
}
function undo() {
  const e = Object.values(S.e).filter(x => x.did === S.cfg.id && !x.void).sort((a, b) => b.m - a.m)[0];
  if (e) { mutate(e.id, { void: true }, 'rückgängig'); toast('Rückgängig'); render(); }
}

function clockBadge() {
  const l = lastPt();
  if (!l) return S.cfg.giver ? 'Zeitgeber' : '<span class="warn">⚠ Uhr nicht abgeglichen</span>';
  return l.how === 'manual' ? '<span class="warn">Uhr manuell</span>' : 'Uhr ✓ ' + esc(nameOf(l.src));
}
function installHint() {
  if (isStandalone || S.cfg.hideHint) return '';
  return `<div class="card hint"><b>Als App installieren</b> – dann läuft sie offline und die Daten sind sicher.
    <div class="mut">${isIOS ? 'In Safari: Teilen-Symbol □↑ → „Zum Home-Bildschirm“.' : 'Im Browser-Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.'}
    Danach nur noch über das neue Symbol öffnen.</div>
    <button class="btn" style="margin-top:6px" onclick="S.cfg.hideHint=true;save();render()">Ausblenden</button></div>`;
}

/* ---------- Funktionserklärung (vor der Einrichtung) ---------- */
const IC = {
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M12 7v7M9 11.5l3 3 3-3M10.5 18.5h3"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 10h7M8.5 14h7M8.5 17.5h4"/>',
  clock: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9v4.5l3 2M9.5 2.5h5"/>',
  flag: '<path d="M6 21V3"/><path d="M6 4h13v9H6zM10.3 4v9M14.7 4v9M6 8.5h13"/>',
  swap: '<path d="M4 8h15l-3.5-3.5M20 16H5l3.5 3.5"/>',
  nowifi: '<path d="M2.5 9a15 15 0 0 1 19 0M5.5 12.5a10.5 10.5 0 0 1 13 0M8.5 16a6 6 0 0 1 7 0"/><path d="M12 19.5h.01M3 3l18 18"/>'
};
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
function howTo() {
  const st = [
    ['phone', 'Als App installieren', 'Einmalig mit Internet öffnen und zum Home-Bildschirm hinzufügen – danach läuft alles offline.'],
    ['user', 'Rolle wählen: Rennleitung oder Zeitstopper', 'Jedes Gerät ist entweder die Rennleitung (genau eine) oder ein Zeitstopper (beliebig viele).'],
    ['list', 'Rennleitung: Fahrer &amp; Stages festlegen', 'Nur die Rennleitung legt Startnummern mit Namen und die Stages fest. Es gibt genau eine Rennleitung, alle anderen Geräte sind Zeitstopper.'],
    ['clock', 'Uhren &amp; Renndaten abgleichen', 'Jeder Zeitstopper gleicht sich per QR-Code mit der Rennleitung ab: gleiche Uhrzeit, gleiche Fahrer &amp; Stages. Danach sind die Renndaten gesperrt.'],
    ['flag', 'Racen &amp; timen', 'Eine Person timed die Starts, eine Person das Ziel – einfach die Startnummer antippen. Die Personen können untereinander wechseln, und auch die Rennleitung kann Start oder Ziel stoppen. Die Wahl gilt pro Stage.'],
    ['swap', 'Nochmal abgleichen &amp; Daten austauschen', 'Uhren erneut abgleichen, dann die Zeiten aller Zeitstopper bei der Rennleitung zusammenführen und die Ergebnisse ansehen. Das geht am Ende des Rennens oder schon nach einzelnen Stages.']
  ];
  return `<div class="card guide"><div class="seclabel">ANLEITUNG</div><b>So funktioniert WATCH THE GATE</b>${st.map(([i, t, d], k) => `<div class="how"><div class="ic">${ico(i)}</div><div><span class="n">SCHRITT ${k + 1}</span><b>${t}</b><span class="mut">${d}</span></div></div>`).join('')}
  <div class="offline"><div class="ic">${ico('nowifi')}</div><div><b>Alles läuft ohne Internet.</b><span class="mut">Die App arbeitet komplett offline, die Daten bleiben auf dem Gerät. Netz brauchst du nur einmal vorab zum Laden der App – und optional, um Ergebnisse zu verschicken.</span></div></div></div>`;
}

/* ---------- Einrichtung (erscheint, solange noch keine Einträge existieren) ---------- */
function setupSteps() {
  const c = S.cfg, nR = Object.keys(S.riders).length, host = isHost();
  return [
    { ok: !!c.ok.dev && !!c.dr },
    { ok: host ? (!!c.ok.stages || !!c.lock) : !!c.lock },
    { ok: host ? (nR > 0 || !!c.ok.noRiders) : (!!c.lock || !!c.ok.noRiders) },
    { ok: !!lastPt() || !!c.giver }
  ];
}
const setupDone = () => S.cfg.ok.skip || setupSteps().every(s => s.ok);
const devVal = d => /^Gerät \d\d$/.test(d) ? '' : esc(d);
function readDev() { const el = $('#wdev'), v = el ? el.value.trim() : ''; if (v) { S.cfg.dev = v; S.names[S.cfg.id] = v; } }
function setDr(r) { readDev(); S.cfg.dr = r; save(); render(); }
function wizDev() {
  readDev();
  if (!S.cfg.dr) { toast('Bitte noch die Rolle wählen: Rennleitung oder Zeitstopper'); save(); render(); return; }
  S.cfg.ok.dev = true; save(); render();
}
function changeDr() {
  const to = isHost() ? 'timer' : 'host';
  S.cfg.dr = to; if (to === 'host') S.cfg.lock = null;
  save(); render(); toast(to === 'host' ? 'Jetzt Rennleitung – es darf nur eine geben' : 'Jetzt Zeitstopper');
}
function roleCard() {
  const h = isHost();
  return `<h3>Rolle dieses Geräts</h3><div class="card"><div>${S.cfg.dr ? 'Dieses Gerät ist <b>' + (h ? '<span class="rl">Rennleitung</span>' : 'Zeitstopper') + '</b>.' : '<span class="warn">Noch keine Rolle gewählt.</span>'}</div>
  <div class="mut">Es gibt genau eine <b>Rennleitung</b>: Sie gibt Stages und Fahrerliste vor und ist die Zeitbasis. Alle anderen Geräte sind <b>Zeitstopper</b> und erfassen je Stage Start oder Ziel.</div>
  <div class="btnrow">${S.cfg.dr ? `<button class="btn d" onclick="if(armed('chdr','Nochmal tippen: Rolle wechseln')){changeDr()}">${h ? 'Zu Zeitstopper' : 'Zur Rennleitung'} wechseln</button>` : `<button class="btn p" style="background:var(--lt)" onclick="setDr('host')">Rennleitung</button><button class="btn p" onclick="setDr('timer')">Zeitstopper</button>`}</div></div>`;
}
function viewWizard() {
  const c = S.cfg, st = setupSteps(), nR = Object.keys(S.riders).length, l = lastPt(), left = st.filter(s => !s.ok).length, host = isHost();
  const card = (i, title, body) => `<div class="card step${st[i].ok ? ' ok' : ''}"><div class="stepn">${i + 1}</div><div style="flex:1;min-width:0"><b>${title}</b>${body}</div></div>`;
  const lk = `<div class="mut">🔒 von der Rennleitung übernommen und gesperrt</div>`;
  const pickBtn = (r, l2, bg) => `<button style="background:${bg};opacity:${!c.dr || c.dr === r ? 1 : .4}" onclick="setDr('${r}')">${l2}</button>`;
  return `${howTo()}<div class="setuphead"><div class="seclabel">JETZT DRAN</div><b>Einrichtung</b><div>Vor dem ersten Eintrag alle Punkte einmal durchgehen, damit nichts vergessen wird. Noch offen: ${left} von ${st.length}.</div></div>
  ${card(0, 'Gerät', `<div class="mut">Name und Rolle dieses Geräts. Es gibt genau eine <b>Rennleitung</b> (gibt Stages und Fahrerliste vor), alle anderen Geräte sind <b>Zeitstopper</b>.</div><input id="wdev" value="${devVal(c.dev)}" placeholder="Maxi Mustermensch" style="margin-top:6px"><div class="pick">${pickBtn('host', 'RENNLEITUNG', 'var(--lt)')}${pickBtn('timer', 'ZEITSTOPPER', 'var(--ac2)')}</div><div class="btnrow"><button class="btn p" onclick="wizDev()">Übernehmen</button></div>`)}
  ${card(1, 'Stages', `<div class="mut">${stages().map(esc).join(' · ')}</div>${S.cfg.lock ? (host ? `<div class="mut">🔒 abgeglichen und gesperrt</div>` : lk) : host ? `<div class="mut" style="margin-top:4px">Stages hier eintragen. Sie gehen beim Abgleich an die Zeitstopper.</div><div class="btnrow"><button class="btn" onclick="tab='race';render()">Stages bearbeiten</button><button class="btn p" onclick="S.cfg.ok.stages=true;save();render()">Passt so</button></div>` : `<div class="mut" style="margin-top:4px">${c.dr ? 'Die Stages gibt die Rennleitung vor. Übernimm sie im letzten Punkt per QR.' : 'Zuerst oben die Rolle wählen.'}</div>`}`)}
  ${card(2, 'Fahrer:innen', `<div class="mut">${nR ? nR + ' eingetragen' : host ? 'Noch keine eingetragen.' : 'Die Fahrerliste gibt die Rennleitung vor. Übernimm sie im letzten Punkt per QR.'}</div>${S.cfg.lock ? (host ? `<div class="mut">🔒 abgeglichen und gesperrt</div>` : lk) : ''}<div class="btnrow">${host && !S.cfg.lock ? `<button class="btn p" onclick="tab='race';render()">Eintragen / importieren</button>` : ''}${nR ? '' : `<button class="btn" onclick="if(armed('norid','Nochmal tippen: ohne Fahrerliste weiter')){S.cfg.ok.noRiders=true;save();render()}">Ohne Liste</button>`}</div>`)}
  ${card(3, 'Uhren &amp; Renndaten abgleichen', `<div class="mut">${l ? 'Abgeglichen mit ' + esc(nameOf(l.src)) : c.giver ? 'Dieses Gerät ist Zeitgeber.' : host ? 'Noch nicht abgeglichen: Die Rennleitung zeigt den Zeit-QR, jeder Zeitstopper scannt ihn.' : 'Noch nicht abgeglichen: den Zeit-QR der Rennleitung scannen.'}</div>${c.dr ? `<div class="mut" style="margin-top:4px">${host ? 'Gib hier Uhrzeit, Stages und Fahrerliste an jeden Zeitstopper weiter.' : 'Hier übernimmst du Uhrzeit, Stages und Fahrerliste von der Rennleitung.'}</div><div class="btnrow"><button class="btn p" ${host ? 'style="background:var(--lt)"' : ''} onclick="pairStart('${host ? 'H' : 'Z'}')">Alles abgleichen als ${host ? 'Rennleitung' : 'Zeitstopper'}</button></div>` : ''}<div class="btnrow"><button class="btn" onclick="tab='clock';render()">Zum Geräteabgleich</button></div>`)}
  <div class="btnrow"><button class="btn d" onclick="if(armed('skipsetup','Nochmal tippen: Einrichtung überspringen')){S.cfg.ok.skip=true;save();render()}">Einrichtung überspringen</button></div>`;
}

function viewCap() {
  const m = viewCapMain();
  if ((!setupDone() && !Object.keys(S.e).length) || !curRole()) return m;
  return m + viewListBox();
}
function viewListBox() {
  return `<details class="listbox" ${listOpen ? 'open' : ''} ontoggle="listOpen=this.open"><summary><b>Alle Einträge (${Object.keys(S.e).length})</b></summary>${viewList()}</details>`;
}
function viewRace() { return `${lockBanner()}<h3>Stages</h3>${viewStages()}<h3>Fahrer:innen</h3>${viewRiders()}`; }
function viewCapMain() {
  const c = S.cfg, r = curRole(), st = c.stage, sl = lastNew; lastNew = '';
  if (!setupDone() && !Object.keys(S.e).length) return viewWizard();
  if (!r) return `${installHint()}<div class="card"><b>Was erfasst dieses Gerät bei ${esc(stages()[st])}?</b><div class="mut">Start oder Ziel, das gilt nur für diese Stage. Bei einer anderen Stage wählst du neu.</div>
    <select style="margin-top:8px" onchange="S.cfg.stage=+this.value;cur=0;save();render()">${stages().map((x, i) => `<option value="${i}" ${i === st ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
    <div class="pick"><button style="background:var(--ac)" onclick="setMode('S')">START</button><button style="background:var(--ac2)" onclick="setMode('F')">ZIEL</button></div></div>`;
  const P = pending(); if (cur >= P.length) cur = Math.max(0, P.length - 1);
  const k = P[cur], lab = typL(r);
  const cnt = {}; act().filter(x => x.type === r && x.stage === st && x.bib).forEach(x => cnt[x.bib] = (cnt[x.bib] || 0) + 1);
  const D = act().filter(x => x.type === r && x.stage === st).sort((a, b) => T(b) - T(a));
  const tapAttr = `onpointerdown="pd(event)" onpointercancel="downM=null"`;
  return `${installHint()}<div class="frame ${r}"><div class="banner ${r}"><span>${r === 'S' ? 'START' : 'ZIEL'}MODUS</span><button onclick="switchMode()">${swArm ? 'Wirklich zu ' + (r === 'S' ? 'ZIEL' : 'START') + '?' : 'Modus dieser Stage wechseln'}</button></div>
  <div class="caph"><div class="clock" id="clk"></div><select onchange="S.cfg.stage=+this.value;cur=0;save();render()">${stages().map((s, i) => `<option value="${i}" ${i === st ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
  <div class="sub">${esc(c.dev)}${isHost() ? ' <span class="pill">Rennleitung</span>' : ''} · ${clockBadge()}<span id="wk">${wakeBadge()}</span></div>${sd(st) ? `<div class="sdesc">${esc(sd(st))}</div>` : ''}
  ${r === 'S' ? ivBox() : ''}
  ${k != null ? `<div class="duo">${[P[cur], P[cur + 1]].map((q, j) => q == null ? '<div></div>' : `<div><div class="mut c">${j ? 'Danach' : 'Nächster'}</div><button class="rb rbd ${r}${par(q)}" ${tapAttr} onclick="record(${ja(q)})"><b>${esc(q)}</b><small>${esc(S.riders[q]) || '&nbsp;'}</small></button></div>`).join('')}</div>
  <div class="btnrow navr" style="justify-content:center"><button class="btn" onclick="nav(-1)" ${P.length < 3 ? 'disabled' : ''}>◀ zurück</button><button class="btn" onclick="nav(1)" ${P.length < 3 ? 'disabled' : ''}>weiter ▶</button></div>
  <div class="mut hint">antippen = ${lab} erfassen · ${cur + 1}${P.length > 1 ? '–' + Math.min(cur + 2, P.length) : ''} von ${P.length} offen</div>
  <h3>Noch nicht ${r === 'S' ? 'gestartet' : 'im Ziel'} · ${P.length}</h3><div class="chips">${P.map((q, i) => `<button class="chip${par(q)}${i === cur || i === cur + 1 ? ' sel' : ''}" onclick="front(${ja(q)})">${esc(q)}</button>`).join('')}</div>`
    : `<div class="card mut" style="text-align:center;margin-top:10px">${Object.keys(S.riders).length ? 'Alle Nummern erfasst ✓' : 'Noch keine Fahrer:innen – unter „Mehr → Fahrer &amp; Stages“ anlegen oder importieren, oder unten eine Nummer eintippen.'}</div>`}
  <details style="margin-top:10px"><summary class="mut">Nummer nicht in der Liste?</summary><div style="display:flex;gap:8px;margin-top:8px"><input id="mb" placeholder="Nr." inputmode="numeric"><button class="btn p" ${tapAttr} onclick="record($('#mb').value.trim())">Erfassen</button><button class="btn" ${tapAttr} onclick="record('')">Ohne Nr.</button></div></details>
  <div style="margin-top:10px"><button class="btn d" onclick="undo()">Letzten Eintrag rückgängig</button></div>
  <h3>${lab} erfasst · ${esc(stages()[st])} · ${D.length}</h3><div class="card">${D.map(e => `<div class="row${e.id === sl ? ' slide' : ''}"><span class="plate${par(e.bib)}">${esc(e.bib) || '?'}</span><span style="flex:1;min-width:0">${esc(nm(e.bib))}${cnt[e.bib] > 1 ? ' <b class="warn">⚠ ' + cnt[e.bib] + '×</b>' : ''}</span><span class="m">${fT(T(e))}</span>${e.bib ? `<button class="again" ${tapAttr} onclick="again(${ja(e.bib)})">Nochmal erfassen</button>` : ''}</div>`).join('') || '<span class="mut">Noch nichts.</span>'}</div></div>`;
}

/* ---------- Liste & Bearbeiten ---------- */
function viewList() {
  const E = Object.values(S.e).sort((a, b) => T(b) - T(a)), open = E.filter(e => !e.void && !e.bib).length, dg = {};
  E.filter(e => !e.void && e.bib).sort((a, b) => T(a) - T(b)).forEach(e => { const k = e.bib + '|' + e.type + '|' + e.stage; (dg[k] = dg[k] || []).push(e.id); });
  const dn = e => { const g = e.void ? null : dg[e.bib + '|' + e.type + '|' + e.stage]; return g && g.length > 1 ? [g.indexOf(e.id) + 1, g.length] : null; };
  return `<div class="mut">${E.length} Einträge${open ? ` · <span class="warn">${open} ohne Startnummer</span>` : ''}</div><div class="card">${E.map(e => {
    const x = dn(e);
    return `<div class="row ${e.void ? 'void' : ''}${x ? ' dup' : ''}" onclick="editId=${ja(e.id)};render()"><span><b>${typL(e.type)}</b> ${e.bib ? 'Nr. ' + esc(e.bib) + ' ' + esc(nm(e.bib)) : '<span class="warn">?</span>'} <span class="mut">${esc(stages()[e.stage])} · ${esc(nameOf(e.did))}${e.hist.length ? ' · geändert' : ''}${e.man ? ' · Zeit von Hand' : ''}</span></span><span class="m">${fT(T(e))}</span>${x ? `<div class="dupbar" onclick="event.stopPropagation()"><b class="warn">⚠ ${x[0]}. ${typL(e.type)} von ${x[1]} – bitte prüfen: soll er den ersten ersetzen?</b><span style="display:flex;gap:6px"><button class="btn" onclick="keepOnly(${ja(e.id)})">Nur diesen behalten</button><button class="btn d" onclick="cancelE(${ja(e.id)})">Stornieren</button></span></div>` : ''}</div>`;
  }).join('') || '<span class="mut">Keine Einträge.</span>'}</div>`;
}
function viewEdit() {
  const e = S.e[editId];
  return `<div class="card"><b>${typL(e.type)}-Eintrag bearbeiten</b>
  <label>Startnummer</label><input id="eb" value="${esc(e.bib)}" inputmode="numeric">
  <label>Stage</label><select id="es">${stages().map((s, i) => `<option value="${i}" ${i === e.stage ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>${sd(e.stage) ? `<div class="sdesc">${esc(sd(e.stage))}</div>` : ''}
  <label>Uhrzeit (HH:MM:SS.t)</label><input id="et" class="m" value="${fT(T(e))}">
  <div class="mut">${e.man ? 'Zeit wurde von Hand gesetzt.' : `Erfasst auf ${esc(nameOf(e.did))}, Zeit folgt dem Uhrabgleich.`}</div>
  <label>Notiz / Grund</label><input id="en" placeholder="z. B. Nummer vertauscht">
  <label><input type="checkbox" id="ev" ${e.void ? 'checked' : ''} style="width:auto"> storniert</label>
  <div style="display:flex;gap:8px;margin-top:12px"><button class="btn p" onclick="saveEdit()">Speichern</button><button class="btn" onclick="editId=null;render()">Abbrechen</button></div></div>
  <h3>Verlauf (Originaldaten bleiben erhalten)</h3><div class="card"><div class="row"><span>Aktuell v${e.v} · ${esc(e.ed || nameOf(e.did))}</span><span class="m">${fT(T(e))}</span></div>
  ${e.hist.slice().reverse().map(h => `<div class="row mut"><span>v${h.v} · Nr. ${esc(h.bib) || '–'} · ${esc(stages()[h.stage])} · ${esc(h.by)}${h.void ? ' · storniert' : ''}${h.note ? ' · ' + esc(h.note) : ''}</span><span class="m">${fT(h.t)}</span></div>`).join('') || '<span class="mut">Unverändert seit Erfassung.</span>'}</div>`;
}
function saveEdit() {
  const e = S.e[editId], tv = $('#et').value.trim(), note = $('#en').value.trim();
  const ch = { bib: $('#eb').value.trim(), stage: +$('#es').value, void: $('#ev').checked };
  if (tv !== fT(T(e))) {
    const m = /^(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(tv);
    if (!m) { toast('Uhrzeit bitte als HH:MM:SS.t'); return; }
    const d = new Date(T(e)); d.setHours(+m[1], +m[2], +m[3], m[4] ? Math.round(+('0.' + m[4]) * 1000) : 0);
    ch.man = true; ch.t = d.getTime();
  }
  if (!ch.man && ch.bib === e.bib && ch.stage === e.stage && ch.void === e.void && !note) { editId = null; render(); return; }
  mutate(editId, ch, note); editId = null; render();
}

/* ---------- Ergebnisse ---------- */
function viewRes() {
  const R = results(rsort), H = stages(), th = (k, l) => `<th onclick="rsort=${ja(k)};render()">${l}${rsort === k ? ' ▲' : ''}</th>`;
  const G = groupRes(R);
  const top = (rows, i) => rows.filter(r => r.per[i] != null).sort((a, b) => a.per[i] - b.per[i]).slice(0, 3)
    .map((r, j) => `<div class="row"><span>${['🥇', '🥈', '🥉'][j]} <b>${esc(r.b)}</b> ${esc(nm(r.b))}</span><span class="m">${fD(r.per[i])}</span></div>`).join('') || '<span class="mut">Noch keine Zeiten.</span>';
  const tbl = rows => `<div class="card tw" style="padding:6px"><table class="rt"><tr>${th('nr', 'Nr.')}${H.map((s, i) => th(i, esc(s))).join('')}${th('tot', 'Gesamt')}</tr>
  ${rows.map(r => `<tr><td><b>${esc(r.b)}</b>${r.conf ? ' <span class="warn" title="Konflikt">⚠</span>' : ''}<div class="mut">${esc(nm(r.b))}</div></td>${r.per.map(d => `<td class="m">${d == null ? '–' : fD(d)}</td>`).join('')}<td class="m"><b>${r.tot == null ? '–' : fD(r.tot)}</b>${r.tot != null && r.n < H.length ? `<div class="mut">${r.n}/${H.length}</div>` : ''}</td></tr>`).join('')}</table></div>`;
  return `<div class="mut" style="margin-bottom:6px">Spaltenüberschrift antippen = sortieren. Standard ist die Gesamtzeit.</div>
  ${G.map(g => (g.label ? `<h3>${g.label}</h3>` : '') + tbl(g.rows)).join('')}
  <div class="btnrow"><button class="btn p" onclick="exportResults()">Ergebnisse als CSV</button></div>
  <div class="mut" style="margin-top:8px">Die Gesamtzeit zählt alle bereits gewerteten Stages, „x/y“ darunter zeigt wie viele. Beim Sortieren nach Gesamt stehen Fahrer:innen mit mehr gewerteten Stages vorn, danach entscheidet die Zeit.<br>
  ⚠ = mehrfache Starts/Ziele oder Zeit ≤ 0 bei dieser Nummer – bitte in „Alle Einträge“ unter Erfassen prüfen. Bis zur Prüfung zählt der jeweils letzte Eintrag.
  Die Zeiten stimmen nur, wenn die Daten aller Geräte zusammengeführt und die Uhren abgeglichen sind.</div>
  ${H.map((s, i) => `<h3>Top 3 · ${esc(s)}</h3>${sd(i) ? `<div class="sdesc">${esc(sd(i))}</div>` : ''}` + G.map(g => (g.label ? `<div class="mut" style="margin:4px 0">${g.label}</div>` : '') + `<div class="card">${top(g.rows, i)}</div>`).join('')).join('')}`;
}

/* ---------- Uhr ---------- */
let dataOpen = false, clockOpen = false, clockHelp = false, sendOpen = false;
function viewClock() {
  const c = myClk(), l = lastPt(), dr = drift(S.cfg.id);
  const lat = Object.entries(S.lat).filter(([, v]) => Date.now() - v.at < LAT_TTL);
  let basis;
  if (!l) basis = S.cfg.giver ? '<b>Dieses Gerät ist Zeitgeber.</b> Die Zeitstopper gleichen sich an dieses an.'
    : '<span class="warn"><b>⚠ Noch nicht abgeglichen.</b></span> ' + (isHost() ? 'Als Rennleitung zeigt dieses Gerät den Zeit-QR („QR zeigen“).' : 'Dieses Gerät scannt den Zeit-QR der Rennleitung („QR scannen“).');
  else if (l.how === 'manual') basis = `<span class="warn">Manuell abgeglichen</span> vor ${ago(Date.now() - l.at)} (ungenau, ca. ±0,3 s)`;
  else basis = `Folgt <b>${esc(nameOf(l.src))}</b> · abgeglichen vor ${ago(Date.now() - l.at)}`;
  return `<div class="card c"><div class="clock big" id="clk2"></div><div class="sub">${esc(S.cfg.dev)} · ID ${S.cfg.id} · v${APP_VERSION}</div></div>
  <h3>Alles abgleichen</h3><div class="card"><div class="mut">Geführter Ablauf zwischen der Rennleitung und einem Zeitstopper: Uhr abgleichen, dann Daten in beide Richtungen austauschen. Beide starten gleichzeitig, die Rennleitung gibt Uhrzeit, Stages und Fahrerliste vor. Bei mehreren Zeitstoppern machst du den Ablauf nacheinander mit jedem. Die genaue Uhrzeit ist egal, wichtig ist nur, dass alle Geräte dieselbe Zeit haben. Dann sind die Zeitunterschiede zwischen den Fahrer:innen korrekt.</div>
  ${S.cfg.dr ? `<div class="btnrow"><button class="btn p" ${isHost() ? 'style="background:var(--lt)"' : ''} onclick="pairStart('${isHost() ? 'H' : 'Z'}')">Alles abgleichen als ${isHost() ? 'Rennleitung' : 'Zeitstopper'}</button></div><div class="mut">Dieses Gerät ist ${isHost() ? '<b class="rl">Rennleitung</b>' : '<b>Zeitstopper</b>'}${isHost() ? '' : S.cfg.hostId ? ' · Rennleitung: ' + esc(nameOf(S.cfg.hostId)) : ''}.</div>` : '<div class="warn">Zuerst die Rolle dieses Geräts wählen (Einrichtung oder Mehr → Setup).</div>'}
  <div class="mut" style="margin-top:6px">Einzelne Schritte (nur Uhr, nur Daten) findest du unten in den Untermenüs, z. B. für den schnellen Uhrcheck oder einen Zeitgeber ohne Renndaten.</div></div>
  <details class="card" ${sendOpen ? 'open' : ''} ontoggle="sendOpen=this.open"><summary><b>Daten einzeln übertragen</b> – Senden und Empfangen per QR</summary>
  <div class="card"><div class="mut">Ein Gerät sendet, das andere empfängt mit der Kamera. Einträge werden per ID zusammengeführt, nichts wird doppelt. <b>Fahrer &amp; Stages sind danach auf dem sendenden und dem empfangenden Gerät gesperrt.</b> Tipp: <b>nach dem Rennen zuerst die Uhren abgleichen, dann die Daten übertragen.</b></div>
  <div class="btnrow"><button class="btn p" onclick="sendData('all')">Alle Daten senden</button><button class="btn" onclick="sendData('riders')">Nur Fahrer & Stages senden</button></div>
  <div class="btnrow"><button class="btn p" onclick="receiveData()">QR-Daten empfangen</button></div></div></details>
  <details class="card" ${clockOpen ? 'open' : ''} ontoggle="clockOpen=this.open"><summary><b>Uhren einzeln abgleichen</b> – ${l ? '✓ abgeglichen vor ' + ago(Date.now() - l.at) : '<span class="warn">⚠ noch nicht abgeglichen</span>'}</summary>
  <div class="card"><div>${basis}</div>
    <div class="mut" style="margin-top:4px">Korrektur gegenüber Systemuhr: ${fS(offAt(S.cfg.id, mNow()) - S.cfg.J)}${dr != null ? ` · Gangabweichung ${dr.toFixed(1)} ppm (≈ ${Math.abs(dr * 3.6).toFixed(0)} ms/h)` : ''}</div>
    ${Object.keys(S.ver).length ? `<div class="mut">Softwareversionen: ${Object.entries(S.ver).map(([k, v]) => esc(nameOf(k)) + ' ' + (v ? (v === APP_VERSION ? '✓ ' : '<span class="warn">⚠ </span>') + esc(v) : '<span class="warn">⚠ unbekannt</span>')).join(' · ')}</div>` : ''}
    <div class="btnrow"><button class="btn p" onclick="showTimeQR()">QR zeigen</button><button class="btn p" onclick="scanTime()">QR scannen</button></div></div>
  <details class="card" ${clockHelp ? 'open' : ''} ontoggle="clockHelp=this.open"><summary><b>Anleitung</b></summary><ol class="steps">
    <li>Der <b>Rennleitung</b> ist Zeitgeber und tippt „QR zeigen“.</li>
    <li>Jeder <b>Zeitstopper</b> tippt „QR scannen“ und hält die Kamera ca. 2 s auf den Code.</li>
    <li><b>Nach dem Rennen wiederholen.</b> Dann wird die Gangabweichung der Uhren aus allen Einträgen herausgerechnet.</li>
  </ol><div class="mut">Während des Rennens Flugmodus einschalten. Dann verstellt das Netz die Uhr nicht.</div></details>
  ${c.p.length ? `<h3>Abgleichpunkte dieses Geräts</h3><div class="card">${c.p.map((p, i) => `<div class="row"><span>${fT(p.at)} · ${p.how === 'manual' ? 'manuell' : esc(nameOf(p.src))}${p.lat ? ` · ${p.lat} ms Verz.` : ''}</span><span class="m">${fS(p.off - S.cfg.J)}</span><button class="btn d" onclick="if(armed('dp${i}','Nochmal tippen zum Löschen')){delPoint(${i});render()}">✕</button></div>`).join('')}</div>` : ''}
  ${S.jumps.length ? `<h3>Erkannte Uhrsprünge</h3><div class="card">${S.jumps.map((j, i) => `<div class="row${j.undone ? ' void' : ''}"><span>${fT(j.at)} · Systemuhr ${fS(j.j)}</span>${j.undone ? '<span class="mut">zurückgenommen</span>' : `<button class="btn" onclick="if(armed('uj${i}','Nur wenn der Sprung falsch erkannt wurde! Nochmal tippen')){undoJump(${i});render()}">Ausgleich zurücknehmen</button>`}</div>`).join('')}
    <div class="mut">Die Sprünge wurden automatisch ausgeglichen. Zurücknehmen nur, wenn sicher ist, dass die Uhr nicht verstellt wurde.</div></div>` : ''}
  <details class="card"><summary><b>Manueller Abgleich (Notlösung)</b></summary><div class="mut">Referenzuhr (z. B. Uhr der Rennleitung) eintragen und genau beim Sekundenwechsel „Jetzt abgleichen“ tippen. Ungenau (±0,3 s).</div>
  <label>Referenzzeit (HH:MM:SS)</label><input id="ref" class="m" placeholder="${fT(now()).slice(0, 8)}">
  <div class="btnrow"><button class="btn p" onclick="syncManual()">Jetzt abgleichen</button></div></details></details>
  <details class="card" ${dataOpen ? 'open' : ''} ontoggle="dataOpen=this.open"><summary><b>Daten</b> – Senden, Backup, Export, Papierliste</summary>${viewData()}</details>`;
}
function syncManual() {
  const mm = mNow(), m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec($('#ref').value.trim());
  if (!m) { toast('Format HH:MM:SS'); return; }
  const d = new Date(); d.setHours(+m[1], +m[2], +m[3], 0);
  addPoint({ m: mm, off: d.getTime() - mm, ref: 'MANUELL', src: '-', how: 'manual', lat: 0, at: Date.now() });
  toast('Abgeglichen: ' + fS(d.getTime() - mm - S.cfg.J)); render();
}

/* ---------- Fahrer ---------- */
function lockMsg() { toast(isHost() ? '🔒 Gesperrt: Fahrer & Stages wurden mit einem anderen Gerät abgeglichen' : 'Nur die Rennleitung kann Fahrer & Stages ändern'); }
function lockBanner() {
  const l = S.cfg.lock;
  if (!l) return isHost() ? '' : `<div class="card lockcard"><b>Fahrer &amp; Stages gibt die Rennleitung vor</b><div class="mut">${S.cfg.dr ? 'Übernimm sie im Geräteabgleich per QR von der Rennleitung.' : 'Wähle zuerst die Rolle dieses Geräts (Einrichtung oder Mehr → Setup).'}</div></div>`;
  return `<div class="card lockcard"><b>🔒 Fahrer &amp; Stages sind gesperrt</b><div class="mut">Sie wurden ${l.how === 'send' ? 'an ein anderes Gerät gesendet' : 'von ' + (l.who ? esc(l.who) : 'einem anderen Gerät') + ' empfangen'} (${fT(l.at).slice(0, 5)} Uhr) und lassen sich nicht mehr ändern. So bleiben alle Geräte garantiert identisch.</div></div>`;
}
function viewRiders() {
  const R = Object.keys(S.riders).sort(cmpB), L = roRace();
  const list = `<div class="mut">${R.length} Fahrer:innen</div><div class="card">${R.map(k => `<div class="row"><span><b class="m">${esc(k)}</b> ${esc(S.riders[k])}</span>${L ? `<span class="gtag">${S.rg[k] || '–'}</span>` : `<span style="display:flex;gap:6px"><select class="gsel" onchange="setG(${ja(k)},this.value)">${[['', '–'], ['M', 'M'], ['W', 'W']].map(([v, l]) => `<option value="${v}" ${(S.rg[k] || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn d" onclick="delR(${ja(k)})">✕</button></span>`}</div>`).join('') || '<span class="mut">Noch leer.</span>'}</div>`;
  if (L) return `<div class="card"><div class="btnrow"><button class="btn" onclick="exportRiders()">Als CSV exportieren</button><button class="btn" onclick="tab='clock';render()">Zum Geräteabgleich</button></div></div>${list}`;
  return `<div class="card"><b>Import / Export</b>
  <div class="mut">CSV- oder Textdatei, eine Zeile pro Fahrer:in, z. B. „Startnummer;Name“ oder „Nr;Vorname;Nachname;Geschlecht“ (Kopfzeile wird erkannt, Geschlecht als m/w, männlich/weiblich oder Herren/Damen). Aus Excel: „Speichern unter → CSV (Trennzeichen-getrennt)“.</div>
  <label><input type="checkbox" id="rrep" style="width:auto"> bestehende Liste ersetzen (statt ergänzen)</label>
  <div class="btnrow"><label class="btn p">Datei importieren<input type="file" accept=".csv,.txt,text/csv,text/plain" onchange="importRidersFile(this)" hidden></label>
  <button class="btn" onclick="exportRiders()">Als CSV exportieren</button><button class="btn" onclick="tab='clock';render()">Per QR senden → Geräteabgleich</button></div></div>
  <div class="card"><b>Fahrer:in hinzufügen</b><div style="display:flex;gap:8px;margin-top:8px"><input id="rn" placeholder="Nr." inputmode="numeric" style="width:80px"><input id="rm" placeholder="Name"><select id="rgn" style="width:72px"><option value="">–</option><option value="M">M</option><option value="W">W</option></select><button class="btn p" onclick="addR()">+</button></div></div>
  <details class="card"><summary><b>Liste einfügen</b></summary><div class="mut">Eine Zeile pro Fahrer:in, z. B. „12 Max Muster“ oder „12;Max Muster;m“ (aus Excel kopieren geht auch).</div><textarea id="rb" placeholder="12 Max Muster"></textarea><button class="btn" style="margin-top:8px" onclick="applyRiders(parseRiders($('#rb').value), $('#rrep').checked)">Übernehmen</button></details>
  ${list}
  ${R.length ? `<button class="btn d" onclick="if(armed('rall','Nochmal tippen: ALLE Fahrer:innen löschen')){delAllR()}">Alle Fahrer:innen löschen</button>` : ''}`;
}
function addR() {
  if (roRace()) { lockMsg(); return; }
  const k = $('#rn').value.trim().replace(/[^\w-]/g, ''), n = $('#rm').value.trim();
  if (!k) return; S.riders[k] = n; const g = $('#rgn') ? $('#rgn').value : ''; if (g) S.rg[k] = g; else delete S.rg[k]; save(); render();
}
function delR(k) { if (roRace()) { lockMsg(); return; } delete S.riders[k]; delete S.rg[k]; save(); render(); }
function setG(k, v) { if (roRace()) { lockMsg(); return; } if (v) S.rg[k] = v; else delete S.rg[k]; save(); render(); }
function delAllR() { if (roRace()) { lockMsg(); return; } S.riders = {}; S.rg = {}; save(); render(); }

/* ---------- Stages ---------- */
function viewStages() {
  const L = roRace();
  return (L ? '' : `<div class="mut">Jede Stage hat einen Namen und eine Beschreibung, z. B. Länge, Höhenmeter oder Besonderheiten. Als Rennleitung gibst du Stages und Fahrerliste vor; die Zeitstopper übernehmen sie beim Abgleich per QR („Alles abgleichen“). Danach sind Fahrer &amp; Stages gesperrt.</div>`)
    + stages().map((s, i) => L
      ? `<div class="card"><b>Stage ${i + 1} – ${esc(s)}</b>${sd(i) ? `<div class="sdesc">${esc(sd(i))}</div>` : ''}</div>`
      : `<div class="card"><label>Stage ${i + 1} – Name</label><input value="${esc(s)}" onchange="setStage(${i}, this.value)"><label>Beschreibung</label><textarea onchange="setStageDesc(${i}, this.value)">${esc(sd(i))}</textarea></div>`).join('')
    + (L ? '' : `<div style="display:flex;gap:8px"><button class="btn p" onclick="addStage()">+ Stage hinzufügen</button><button class="btn d" onclick="delStage()">Letzte Stage entfernen</button></div>`);
}
function setStage(i, v) { if (roRace()) { lockMsg(); return; } S.cfg.stages[i] = v.trim() || S.cfg.stages[i]; save(); }
function setStageDesc(i, v) { if (roRace()) { lockMsg(); return; } S.cfg.sdesc[i] = v.trim(); save(); }
function addStage() { if (roRace()) { lockMsg(); return; } S.cfg.stages.push('Stage ' + (S.cfg.stages.length + 1)); save(); render(); }
function delStage() {
  if (roRace()) { lockMsg(); return; }
  const n = S.cfg.stages.length - 1;
  if (n < 1) { toast('Mindestens eine Stage nötig'); return; }
  if (Object.values(S.e).some(e => e.stage === n)) { toast('Es gibt schon Einträge in dieser Stage'); return; }
  S.cfg.stages.pop(); S.cfg.sdesc.length = Math.min(S.cfg.sdesc.length, S.cfg.stages.length);
  if (S.cfg.stage >= S.cfg.stages.length) S.cfg.stage = 0;
  save(); render();
}

/* ---------- Daten ---------- */
function viewData() {
  return `${sendCard()}<h3>Backup-Datei</h3><div class="card"><div class="mut">Sichert alles (Einträge, Fahrer, Uhrabgleich) als Datei, z. B. per Messenger oder AirDrop. Eine Backup-Datei eines anderen Geräts wird beim Import zusammengeführt.</div>
  <div class="btnrow"><button class="btn" onclick="exportBackup()">Backup teilen / speichern</button><label class="btn">Datei importieren<input type="file" accept=".json,application/json" onchange="importBackupFile(this)" hidden></label></div></div>
  <h3>Export</h3><div class="card"><div class="btnrow"><button class="btn" onclick="exportResults()">Ergebnisse (CSV)</button><button class="btn" onclick="exportEntries()">Alle Einträge (CSV)</button><button class="btn" onclick="exportRiders()">Teilnehmer (CSV)</button></div></div>
  <h3>Papier-Rückfall</h3><div class="card"><button class="btn" onclick="window.print()">Papierliste drucken</button></div>
  <details class="card"><summary><b>JSON einfügen (Notlösung)</b></summary><textarea id="imp" placeholder="JSON einfügen"></textarea><button class="btn p" style="margin-top:8px" onclick="try{importPayload(JSON.parse($('#imp').value))}catch(e){toast('Kein gültiges JSON: '+e.message)}">Importieren & zusammenführen</button></details>`;
}
function viewSheet() {
  return `<div class="sheet"><h2>WATCH THE GATE – Papierliste</h2><table style="width:100%"><tr><th>Typ (S/Z)</th><th>Stage</th><th>Startnr.</th><th>Uhrzeit</th></tr>${'<tr><td></td><td></td><td></td><td></td></tr>'.repeat(30)}</table></div>`;
}

/* ---------- Setup ---------- */
/* ---------- Simulationsmodus ---------- */
const SIM_NAMES = ['Anna Berger', 'Ben Keller', 'Clara Vogt', 'David Roth', 'Eva Lang', 'Felix Bauer', 'Greta Wolf', 'Hannes Maier', 'Ida Fuchs', 'Jonas Beck', 'Klara Sommer', 'Lukas Engel', 'Mia Horn', 'Noah Brandt', 'Olivia Haas', 'Paul Winter', 'Quirin Graf', 'Rosa Lehner', 'Simon Pohl', 'Tina Ernst', 'Uwe Kraus', 'Vera Lutz', 'Willi Arnold', 'Xenia Voigt'];
function startSim() {
  const c = S.cfg;
  S.sim = { bak: { roles: c.roles, rg: S.rg, riders: S.riders, e: S.e, stages: c.stages, sdesc: c.sdesc, ok: c.ok, lock: c.lock || null, stage: c.stage } };
  S.riders = {}; S.rg = {}; SIM_NAMES.forEach((n, i) => { S.riders[String(i + 1)] = n; S.rg[String(i + 1)] = 'WMWMWMWMWMWMWMWMMWMWMWMW'[i]; });
  S.e = {}; c.lock = null; c.stage = 0; c.roles = {}; c.ok = Object.assign({}, c.ok, { stages: true });
  c.stages = ['Stage 1 – Waldautobahn', 'Stage 2 – Wurzelpfad', 'Stage 3 – Steinfeld'];
  c.sdesc = ['2,1 km · 180 Hm bergab · schnell und flowig', '1,4 km · 120 Hm · eng, viele Wurzeln', '1,8 km · 150 Hm · technisch, Felsplatten'];
  save(); tab = 'cap'; render(); toast('Simulation gestartet – Echtdaten sind gesichert');
}
function endSim() {
  const b = S.sim && S.sim.bak; if (!b) return;
  const c = S.cfg;
  S.riders = b.riders; c.roles = b.roles || {}; S.rg = b.rg || {}; S.e = b.e; c.stages = b.stages; c.sdesc = b.sdesc; c.ok = b.ok; c.lock = b.lock; c.stage = b.stage;
  S.sim = null; save(); tab = 'set'; render(); toast('Simulation beendet – Echtdaten wiederhergestellt');
}
function simBanner() {
  return S.sim ? `<div class="simbar"><span><b>SIMULATION</b> · Testdaten, werden beim Beenden verworfen. Nur mit Geräten im Simulationsmodus abgleichen.</span><button onclick="if(armed('endsim','Nochmal tippen: Simulation beenden und alle Testeinträge verwerfen')){endSim()}">Beenden</button></div>` : '';
}
function simCard() {
  if (S.sim) return `<h3>Simulationsmodus</h3><div class="card"><div class="mut">Die Simulation läuft. Alles, was du jetzt erfasst, sind Testdaten.</div><div class="btnrow"><button class="btn d" onclick="if(armed('endsim2','Nochmal tippen: Simulation beenden und Testeinträge verwerfen')){endSim()}">Simulation beenden</button></div></div>`;
  const has = Object.keys(S.riders).length || Object.keys(S.e).length;
  return `<h3>Simulationsmodus</h3><div class="card"><div class="mut">Legt 24 Fake-Fahrer:innen (Männer und Frauen) und 3 Stages an, damit du alles gefahrlos ausprobieren kannst, auch den Abgleich zwischen Geräten (dafür auf allen Geräten die Simulation starten). Deine echten Daten werden gesichert und beim Beenden wiederhergestellt. Testdaten lassen sich nicht mit Echtdaten mischen.</div><div class="btnrow"><button class="btn" onclick="${has ? "if(armed('startsim','Nochmal tippen: Simulation starten – Echtdaten werden gesichert')){startSim()}" : 'startSim()'}">Simulation starten</button></div></div>`;
}

function viewSet() {
  const c = S.cfg;
  return `<div class="card"><label>Gerätename</label><input value="${devVal(c.dev)}" placeholder="Maxi Mustermensch" onchange="S.cfg.dev=this.value.trim()||S.cfg.dev;S.names[S.cfg.id]=S.cfg.dev;save();render()">
  <label><input type="checkbox" style="width:auto" ${c.wake ? 'checked' : ''} onchange="S.cfg.wake=this.checked;save();updateWake()"> Bildschirm beim Erfassen anlassen</label>
  <label><input type="checkbox" style="width:auto" ${c.sound ? 'checked' : ''} onchange="S.cfg.sound=this.checked;save()"> Ton beim Erfassen</label>
  <div class="btnrow"><button class="btn" onclick="beep('S');setTimeout(()=>beep('F'),350)">Ton testen</button></div>
  <div class="mut">iPhone: Kein Ton? Seitenschalter auf „Klingeln“ stellen (nicht stumm) und Lautstärke prüfen. Vibration gibt es auf dem iPhone im Browser nicht.</div></div>
  <div class="card"><b>Zustand</b>
  <div class="row"><span>Als App installiert</span><span>${isStandalone ? '✓' : '<span class="warn">nein</span>'}</span></div>
  <div class="row"><span>Speicher dauerhaft</span><span>${persisted == null ? '?' : persisted ? '✓' : '<span class="warn">nicht garantiert</span>'}</span></div>
  <div class="row"><span>Bildschirm anlassen möglich</span><span>${'wakeLock' in navigator ? '✓' : `<span class="warn">nein${isIOS ? ' – iOS: Einstellungen → Anzeige → Automatische Sperre → Nie' : ''}</span>`}</span></div>
  <div class="row"><span>Einträge / Fahrer:innen</span><span>${Object.keys(S.e).length} / ${Object.keys(S.riders).length}</span></div>
  <div class="row"><span>Version</span><span class="m">${APP_VERSION}</span></div></div>
  ${S.cfg.lock ? `<h3>Fahrer &amp; Stages entsperren</h3><div class="card"><div class="mut">${isHost() ? 'Nur im Notfall, z. B. bei einem Tippfehler im Namen. Danach Fahrer &amp; Stages an ALLE Zeitstopper neu übergeben, sonst weichen die Daten ab.' : 'Hat die Rennleitung Fahrer &amp; Stages geändert? Dann Sperre aufheben und im Geräteabgleich erneut von der Rennleitung übernehmen.'}</div><div class="btnrow"><button class="btn d" onclick="if(armed('unlock','Nochmal tippen: Sperre aufheben')){S.cfg.lock=null;save();render()}">Sperre aufheben</button></div></div>` : ''}${roleCard()}${simCard()}<h3>Zurücksetzen</h3><div class="card"><div class="mut">Vorher ein Backup machen („Daten“).</div><div class="btnrow">
  <button class="btn d" onclick="if(armed('wipe','Nochmal tippen: ALLE Einträge löschen')){S.e={};save();render()}">Alle Einträge löschen</button>
  <button class="btn d" onclick="if(armed('reset','Nochmal tippen: ALLES löschen (Einträge, Fahrer, Uhr)')){localStorage.removeItem(KEY);location.reload()}">Alles zurücksetzen</button></div></div>`;
}

/* ---------- Rahmen ---------- */
function render() {
  const tabs = [['cap', 'Erfassen'], ['res', 'Ergebnisse'], ['clock', 'Geräteabgleich']],
    more = [['race', 'Fahrer &amp; Stages'], ['set', 'Setup']];
  const bt = ([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="tab='${k}';editId=null;menu=false;render()">${l}</button>`, mo = more.find(m => m[0] === tab);
  $('#nav').innerHTML = (updReg ? `<button class="upd" onclick="applyUpdate()">Neue Version verfügbar – jetzt laden</button>` : '')
    + tabs.map(bt).join('') + `<button class="${mo ? 'on' : ''}" onclick="menu=!menu;render()">${menu ? '✕' : '⋯'} ${mo ? mo[1] : 'Mehr'}</button>`
    + (menu ? `<div class="menu">${more.map(bt).join('')}</div>` : '');
  const A = $('#app');
  if (editId && S.e[editId]) A.innerHTML = simBanner() + viewEdit();
  else A.innerHTML = simBanner() + { cap: viewCap, res: viewRes, clock: viewClock, race: viewRace, set: viewSet }[tab]() + (tab === 'clock' ? viewSheet() : '');
  tick(); updateWake();
}
const IVS = [0, 15, 20, 30, 45, 60, 90, 120, 180];
const fIv = n => IVS.length && (n >= 60 ? Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') + ' min' : n + ' s');
let ivBeep = 0;
function ivBox() {
  const iv = S.cfg.iv | 0;
  return `<div class="ivbox${iv ? ' on' : ''}"><div class="ivh"><select onchange="S.cfg.iv=+this.value;save();render()">${IVS.map(n => `<option value="${n}" ${n === iv ? 'selected' : ''}>${n ? 'Abstand ' + fIv(n) : 'Startabstand aus'}</option>`).join('')}</select>${iv ? '<div class="ivc" id="ivc"></div>' : ''}</div>${iv ? '<div class="ivbar"><i id="ivi"></i></div>' : ''}</div>`;
}
function ivTick() {
  const el = $('#ivc'); if (!el) return;
  const iv = (S.cfg.iv | 0) * 1000, at = S.cfg.ivAt || 0, bar = $('#ivi');
  if (!at || curRole() !== 'S') { el.textContent = 'Wartet auf 1. Start'; el.className = 'ivc'; bar.style.transform = 'scaleX(0)'; return; }
  const left = iv - (Date.now() - at);
  if (left > 0) {
    const sec = Math.ceil(left / 1000);
    el.textContent = 'Nächster in ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); el.className = 'ivc';
    bar.className = '';
  } else {
    const over = Math.floor(-left / 1000);
    el.textContent = over < 1 ? 'JETZT LOS!' : 'Überfällig +' + Math.floor(over / 60) + ':' + String(over % 60).padStart(2, '0'); el.className = 'ivc go';
    bar.className = 'go';
    if (ivBeep !== at) { ivBeep = at; if (S.cfg.sound) beep('F'); if (navigator.vibrate) navigator.vibrate([80, 60, 80]); }
  }
}
function ivFrame() {
  const bar = $('#ivi');
  if (bar && curRole() === 'S') {
    const iv = (S.cfg.iv | 0) * 1000, at = S.cfg.ivAt || 0;
    bar.style.transform = 'scaleX(' + (!at || !iv ? 0 : Math.min(1, (Date.now() - at) / iv)).toFixed(4) + ')';
  }
  requestAnimationFrame(ivFrame);
}
requestAnimationFrame(ivFrame);
function tick() {
  ivTick();
  const t = now();
  const a = $('#clk'); if (a) a.textContent = fT(t);
  const b = $('#clk2'); if (b) b.textContent = fT3(t).slice(0, 10);
}
setInterval(tick, 100);

/* ---------- Service Worker (offline) & Updates ---------- */
function applyUpdate() {
  if (!updReg || !updReg.waiting) { location.reload(); return; }
  wantReload = true; updReg.waiting.postMessage('skip');
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const ready = () => { updReg = reg; render(); };
    if (reg.waiting && navigator.serviceWorker.controller) ready();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(); });
    });
  }).catch(() => { /* ohne Offline-Cache weiter */ });
}
if (navigator.storage && navigator.storage.persisted) {
  navigator.storage.persisted().then(p => p || !navigator.storage.persist ? p : navigator.storage.persist()).then(p => { persisted = p; }).catch(() => {});
}

render();
