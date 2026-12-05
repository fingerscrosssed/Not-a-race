'use strict';
/* QR-Codes: Base45, Kompression, Zeichnen, Kamera-Scanner, Uhrabgleich, Datenübertragung.
   Alle Codes nutzen den alphanumerischen QR-Modus (0-9 A-Z Leerzeichen $%*+-./:) – den lesen
   jsQR und der native BarcodeDetector gleich zuverlässig. Binärdaten werden dafür Base45-kodiert. */

const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
function b45enc(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 2) {
    if (i + 1 < u8.length) {
      let x = u8[i] * 256 + u8[i + 1];
      const c = x % 45; x = (x - c) / 45; const d = x % 45; const e = (x - d) / 45;
      s += B45[c] + B45[d] + B45[e];
    } else s += B45[u8[i] % 45] + B45[Math.floor(u8[i] / 45)];
  }
  return s;
}
function b45dec(s) {
  const out = [];
  for (let i = 0; i < s.length; i += 3) {
    const c = B45.indexOf(s[i]), d = B45.indexOf(s[i + 1]);
    if (c < 0 || d < 0) throw new Error('Base45');
    if (i + 2 < s.length) {
      const e = B45.indexOf(s[i + 2]), x = c + d * 45 + e * 2025;
      if (e < 0 || x > 65535) throw new Error('Base45');
      out.push(x >> 8, x & 255);
    } else {
      const x = c + d * 45;
      if (x > 255) throw new Error('Base45');
      out.push(x);
    }
  }
  return new Uint8Array(out);
}
async function zip(u8, inflate) {
  const s = new Blob([u8]).stream().pipeThrough(inflate ? new DecompressionStream('deflate') : new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function drawQR(cv, text, ecl) {
  const q = qrcode(0, ecl || 'M');
  q.addData(text, 'Alphanumeric');
  q.make();
  const n = q.getModuleCount(), Z = 4, tot = n + 2 * Z, k = Math.max(2, Math.floor(900 / tot));
  if (cv.width !== tot * k) cv.width = cv.height = tot * k;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) c.fillRect((col + Z) * k, (r + Z) * k, k, k);
  return n;
}

/* ---------- Kamera-Scanner ----------
   onCode(text, mGrab) wird für jeden erkannten Code aufgerufen; mGrab ist die lokale Zeit, zu der das
   Kamerabild abgegriffen wurde (vor der Auswertung, damit deren Dauer nicht in die Messung eingeht).
   Gibt onCode true zurück, wird die Kamera gestoppt. */
let scanSt = null;
function stopScan() { if (scanSt) { scanSt.run = false; if (scanSt.stream) scanSt.stream.getTracks().forEach(t => t.stop()); scanSt = null; } }
const scanStatus = t => { const el = $('#scs'); if (el) el.innerHTML = t; };

/* ---------- Alles abgleichen (geführter Ablauf) ----------
   Die Rennleitung (H) und ein Zeitstopper (Z) gehen dieselben drei Schritte durch; die Rennleitung beginnt und gibt die Zeit vor.
   Jeder Schritt nutzt die bestehenden QR-Funktionen. Bei mehreren Zeitstoppern läuft der Ablauf nacheinander mit jedem. */
let pair = null;
const PAIR = [
  { t: 'Uhr abgleichen', H: ['Zeigt den Zeit-QR, der Zeitstopper scannt ihn.', 'QR zeigen', 'showTimeQR()'], Z: ['Scannt den Zeit-QR der Rennleitung. Die Uhr wird automatisch angeglichen.', 'QR scannen', 'scanTime()'] },
  { t: 'Daten von der Rennleitung zum Zeitstopper', H: ['Sendet alle Daten, der Zeitstopper empfängt sie (Stages und Fahrerliste kommen nur von der Rennleitung).', 'Daten senden', "sendData('all')"], Z: ['Empfängt Stages, Fahrerliste und Daten von der Rennleitung.', 'Daten empfangen', 'receiveData()'] },
  { t: 'Daten vom Zeitstopper zur Rennleitung', H: ['Empfängt die Zeiten des Zeitstoppers.', 'Daten empfangen', 'receiveData()'], Z: ['Sendet die erfassten Zeiten an die Rennleitung.', 'Daten senden', "sendData('all')"] }
];
function pairStart(role) { if (role === 'H' && !isHost()) { toast('Nur die Rennleitung kann hier starten'); return; } if (role === 'Z' && isHost()) { toast('Die Rennleitung startet als Rennleitung'); return; } pair = { role, step: 0 }; pairIntro(); }
function pairIntro() {
  const st = PAIR[pair.step], a = st[pair.role];
  dialog(`<b>Alles abgleichen · Schritt ${pair.step + 1} von ${PAIR.length}</b>
    <p><b>${st.t}</b></p><p>Dieses Gerät ist <b>${pair.role === 'H' ? 'Rennleitung' : 'Zeitstopper'}</b>. ${a[0]}</p>
    <p class="mut">Erst auf „Los“ tippen, wenn ${pair.role === 'H' ? 'der Zeitstopper' : 'die Rennleitung'} beim selben Schritt bereit ist.</p>
    <div class="btnrow"><button class="btn p" onclick="closeOverlay();${a[2]}">Los: ${a[1]}</button><button class="btn" onclick="pairSkip()">Überspringen</button><button class="btn" onclick="pairEnd()">Beenden</button></div>`);
}
function pairDone() {
  if (!pair) return;
  if (++pair.step >= PAIR.length) { pair = null; closeOverlay(); toast('✓ Alles abgeglichen'); render(); return; }
  pairIntro();
}
function pairSkip() { closeOverlay(); pairDone(); }
function pairEnd() { pair = null; closeOverlay(); render(); }

async function openScanner(title, onCode) {
  openOverlay('scan', `<div class="ovh"><b>${esc(title)}</b><button class="btn" onclick="closeOverlay();if(pair)pairIntro()">Abbrechen</button></div>
    <div class="vwrap"><video id="vid" playsinline muted autoplay></video><div class="aim"></div></div>
    <div class="c" id="scs" style="margin-top:10px">Kamera wird gestartet …</div>`);
  const st = scanSt = { run: true, stream: null };
  try {
    st.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    scanStatus(`<span class="warn">Kamera nicht verfügbar (${esc(e.name || e.message)}).</span><br>Kamera-Zugriff in den Einstellungen erlauben. Die App muss über https geöffnet sein.`);
    return;
  }
  if (!st.run) { st.stream.getTracks().forEach(t => t.stop()); return; }
  const v = $('#vid');
  v.srcObject = st.stream;
  try { await v.play(); } catch (e) { /* autoplay */ }
  let det = null;
  if ('BarcodeDetector' in window) {
    try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) det = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { det = null; }
  }
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  scanStatus('Code ins Bild halten …');
  const step = async () => {
    if (!st.run) return;
    if (v.readyState >= 2 && v.videoWidth) {
      const mG = mNow();
      let txt = null;
      try {
        if (det) { const r = await det.detect(v); if (r.length) txt = r[0].rawValue; }
        else {
          const w = v.videoWidth, h = v.videoHeight, s = Math.min(1, 1000 / Math.max(w, h));
          cv.width = Math.round(w * s); cv.height = Math.round(h * s);
          cx.drawImage(v, 0, 0, cv.width, cv.height);
          const c = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
          if (c) txt = c.data;
        }
      } catch (e) { /* Bild verwerfen */ }
      if (txt && st.run && onCode(txt, mG) === true) { stopScan(); return; }
    }
    if (st.run) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Uhrabgleich ----------
   Zeit-QR:  MT/<id>/<ref>/<src>/<zeit36>/<la>/<latenzen>/<name45>/X
     id   = Gerät, ref = Wurzel seiner Zeitachse, src = Gerät, von dem es zuletzt abgeglichen wurde,
     zeit = gemeinsame Zeit beim Zeichnen, la = bei dessen letztem Abgleich angewandte Latenzkorrektur,
     latenzen = für andere Geräte gemessene Kameraverzögerungen (ID*ms+ID*ms), X = Endmarke.
   Scannt B den Code von A, übernimmt B die Zeit von A (Abgleich).
   Scannt A den Code von B und B hat zuletzt von A abgeglichen (src = A), misst A die Hin-und-zurück-
   Verzögerung und gibt beim nächsten Scan durch B die halbe Verzögerung als Korrektur mit. */
const LAT_TTL = 15 * 60e3;
function timeQRText(t) {
  const lat = Object.entries(S.lat).filter(([, v]) => Date.now() - v.at < LAT_TTL).map(([k, v]) => k + '*' + v.v).join('+');
  const name = b45enc(new TextEncoder().encode(S.cfg.dev.slice(0, 24).replace(/\t/g, ' ') + '\t' + APP_VERSION));
  return ['MT', S.cfg.id, myRef(), mySrc(), Math.round(t).toString(36).toUpperCase(), Math.round(S.cfg.la || 0), lat, name, 'X'].join('/');
}
function parseTimeQR(s) {
  const p = s.split('/');
  if (p[0] !== 'MT' || p.length < 9 || p[p.length - 1] !== 'X') return null;
  let name = p[1];
  try { name = new TextDecoder().decode(b45dec(p.slice(7, -1).join('/'))); } catch (e) { /* ID statt Name */ }
  const nv = name.split('\t'); name = nv[0]; const ver = nv[1] || '';
  const lat = {};
  (p[6] || '').split('+').filter(Boolean).forEach(x => { const [k, v] = x.split('*'); if (k && v) lat[k] = +v; });
  const t = parseInt(p[4], 36);
  return isFinite(t) ? { id: p[1], ref: p[2], src: p[3], t, la: +p[5] || 0, lat, name, ver } : null;
}

function showTimeQR() {
  if (!lastPt()) { S.cfg.giver = true; save(); }
  const l = lastPt();
  openOverlay('tqr', `<div class="ovh"><b>Zeit-QR · ${esc(S.cfg.dev)}</b>${pair ? '<button class="btn p" onclick="closeOverlay();pairDone()">Weiter ▶</button>' : '<button class="btn" onclick="closeOverlay();render()">Schließen</button>'}</div>
    <canvas id="qrc" class="qr"></canvas><div class="clock big c" id="qrt"></div>
    <div class="mut c">${l ? 'folgt ' + esc(nameOf(l.src)) : 'Dieses Gerät ist Zeitgeber'}</div>
    <div class="sdesc">Anderes Gerät: „Geräteabgleich → QR scannen“ und die Kamera ca. 2 s ruhig auf diesen Code halten. Bildschirm hell stellen.</div>
    ${pair ? '' : '<div class="c"><button class="btn" onclick="closeOverlay();scanTime()">Stattdessen scannen</button></div>'}`);
  const cv = $('#qrc');
  const loop = () => {
    if (ovKind !== 'tqr') return;
    const t = now();
    drawQR(cv, timeQRText(t), 'M');
    const el = $('#qrt'); if (el) el.textContent = fT3(t);
    requestAnimationFrame(loop);
  };
  loop();
}

function scanTime() {
  let q0 = null, best = null, n = 0, first = 0;
  openScanner('Zeit-QR scannen', (txt, mG) => {
    const q = parseTimeQR(txt);
    if (!q || q.id === S.cfg.id || (q0 && q.id !== q0.id)) return;
    q0 = q;
    const measure = q.src === S.cfg.id;
    if (measure) { const d = (mG + offAt(S.cfg.id, mG)) - q.t; if (!best || d < best.d) best = { d, m: mG }; }
    else { const o = q.t - mG; if (!best || o > best.o) best = { o, m: mG }; }
    n++; if (!first) first = performance.now();
    scanStatus(`${esc(q.name)}: ${n} Messungen …`);
    if (n >= 15 || performance.now() - first > 2500) {
      closeOverlay();
      measure ? finishMeasure(q, best) : confirmSync(q, best);
      return true;
    }
  });
}

function verWarn(q) {
  if (q.ver === APP_VERSION) return '';
  return `<p class="warn">⚠ <b>Softwareversionen passen nicht zusammen:</b> dieses Gerät ${APP_VERSION}, ${esc(q.name)} ${q.ver ? esc(q.ver) : '(ältere App ohne Versionsangabe)'}. Beide Geräte vor dem Rennen auf dieselbe Version bringen (App aktualisieren).</p>`;
}
function finishMeasure(q, best) {
  const rt = best.d + q.la;
  S.names[q.id] = q.name; S.ver[q.id] = q.ver;
  if (rt < 0 || rt > 2000) {
    save();
    if (pair) { dialog(`<b>Messung unplausibel</b><p>${esc(q.name)} scheint noch nicht mit diesem Gerät abgeglichen zu sein (Abweichung ${fS(rt)}). Ohne Messung geht es mit Schritt 3 weiter, der Abgleich ist dann etwas ungenauer.</p><div class="btnrow"><button class="btn p" onclick="pairDone()">Weiter</button><button class="btn" onclick="pairIntro()">Schritt wiederholen</button></div>`); return; }
    dialog(`<b>Messung unplausibel</b><p>${esc(q.name)} scheint nicht (mehr) mit diesem Gerät abgeglichen zu sein (Abweichung ${fS(rt)}).</p>
      <p>Bitte zuerst <b>${esc(q.name)}</b> den QR-Code dieses Geräts scannen lassen.</p>
      <div class="btnrow"><button class="btn p" onclick="closeOverlay();showTimeQR()">QR zeigen</button><button class="btn" onclick="closeOverlay();render()">Schließen</button></div>`);
    return;
  }
  const lat = Math.round(rt / 2);
  S.lat[q.id] = { v: lat, at: Date.now() };
  save();
  if (pair) { toast('Kameraverzögerung ca. ' + lat + ' ms'); pairDone(); return; }
  dialog(`<b>Kameraverzögerung gemessen</b><p>Zu <b>${esc(q.name)}</b>: ca. <b>${lat} ms</b>.</p>${verWarn(q)}
    <p>Jetzt <b>${esc(q.name)}</b> diesen QR-Code noch einmal scannen lassen. Dabei wird die Verzögerung herausgerechnet.</p>
    <div class="btnrow"><button class="btn p" onclick="closeOverlay();showTimeQR()">QR zeigen</button><button class="btn" onclick="closeOverlay();render()">Später</button></div>`);
}

let pendSync = null;
function confirmSync(q, best) {
  S.ver[q.id] = q.ver; save();
  const lat = q.lat[S.cfg.id] || 0, off = best.o + lat, diff = off - offAt(S.cfg.id, best.m);
  const l = lastPt(), refChange = l && l.ref !== q.ref;
  const hasOwn = Object.values(S.e).some(e => e.did === S.cfg.id);
  pendSync = { m: best.m, off, ref: q.ref, src: q.id, how: 'qr', lat, at: Date.now(), name: q.name };
  if (pair) { applySync(); return; }
  dialog(`<b>Uhr an ${esc(q.name)} anpassen?</b>${verWarn(q)}
    <p>Abweichung zur bisherigen Zeit: <b>${fS(diff)}</b><br>
    ${lat ? `inkl. Korrektur der Kameraverzögerung (${lat} ms)` : '<span class="mut">ohne Korrektur der Kameraverzögerung</span>'}</p>
    ${refChange ? `<p class="warn">⚠ Dieses Gerät folgte bisher einer anderen Zeitbasis (${esc(nameOf(l.src))}). Alle Geräte sollten demselben Zeitgeber folgen.</p>` : ''}
    ${hasOwn && !l ? '<p class="mut">Bereits erfasste Einträge dieses Geräts werden mit korrigiert.</p>' : ''}
    ${l && !refChange ? '<p class="mut">Zweiter Abgleich mit demselben Zeitgeber: Die Gangabweichung dazwischen wird aus allen Einträgen herausgerechnet.</p>' : ''}
    <div class="btnrow"><button class="btn p" onclick="applySync()">Übernehmen</button><button class="btn" onclick="pendSync=null;closeOverlay();render();if(pair)pairIntro()">Verwerfen</button></div>`);
}
function applySync() {
  const p = pendSync; pendSync = null;
  if (!p) return;
  S.names[p.src] = p.name; delete p.name;
  addPoint(p);
  S.cfg.la = p.lat; S.cfg.giver = false;
  save(); closeOverlay();
  toast('Uhr abgeglichen'); render();
  if (pair) pairDone();
}

/* ---------- Datenübertragung per QR-Serie ----------
   Bild: MD/<übertragung>/<index>/<anzahl>/<Z|P>/<daten45>/X   (Z = deflate-komprimiert, P = roh) */
let sendTimer = null;
async function sendData(what) {
  if (isHost() && lockRace('send')) toast('🔒 Fahrer & Stages sind jetzt gesperrt');
  let bytes = new TextEncoder().encode(JSON.stringify(payload(what))), f = 'P';
  try { if ('CompressionStream' in window) { const z = await zip(bytes); if (z.length < bytes.length) { bytes = z; f = 'Z'; } } } catch (e) { f = 'P'; }
  const x = rid(4), cs = S.cfg.chunk, n = Math.max(1, Math.ceil(bytes.length / cs)), frames = [];
  for (let i = 0; i < n; i++) frames.push(['MD', x, i, n, f, b45enc(bytes.subarray(i * cs, (i + 1) * cs)), 'X'].join('/'));
  openOverlay('send', `<div class="ovh"><b>${what === 'riders' ? 'Fahrer & Stages senden' : 'Alle Daten senden'}</b><button class="btn${pair ? ' p' : ''}" onclick="closeOverlay();${pair ? 'pairDone()' : 'render()'}">${pair ? 'Weiter ▶' : 'Fertig'}</button></div>
    <canvas id="qrc" class="qr"></canvas><div class="c big m" id="sfr"></div>
    <div class="sdesc">Anderes Gerät: „Geräteabgleich → QR-Daten empfangen“ und die Kamera ruhig auf die wechselnden Codes halten, bis alle ${n} empfangen sind.</div>
    <div class="btnrow" style="justify-content:center">
      <button class="btn" onclick="setSend('speed',${ja(what)})">Tempo: ${{ 600: 'langsam', 350: 'normal', 200: 'schnell' }[S.cfg.speed] || S.cfg.speed}</button>
      <button class="btn" onclick="setSend('chunk',${ja(what)})">Codes: ${{ 150: 'grob', 300: 'mittel', 500: 'fein' }[S.cfg.chunk] || S.cfg.chunk}</button>
    </div><div class="mut c">Klappt das Scannen nicht, „grob“ oder „langsam“ wählen.</div>`);
  const cv = $('#qrc');
  let i = 0;
  const show = () => {
    if (ovKind !== 'send') return;
    drawQR(cv, frames[i], 'L');
    $('#sfr').textContent = `${i + 1} / ${n}`;
    i = (i + 1) % n;
    sendTimer = setTimeout(show, S.cfg.speed);
  };
  show();
}
function setSend(k, what) {
  const opt = k === 'speed' ? [600, 350, 200] : [150, 300, 500];
  S.cfg[k] = opt[(opt.indexOf(S.cfg[k]) + 1) % opt.length];
  save(); closeOverlay(); sendData(what);
}

function receiveData() {
  const rx = {};
  openScanner('QR-Daten empfangen', txt => {
    const p = txt.split('/');
    if (p[0] !== 'MD' || p.length < 7 || p[p.length - 1] !== 'X') return;
    const [, x, si, sn, f] = p, i = +si, n = +sn;
    if (!(n > 0 && i >= 0 && i < n)) return;
    const r = rx[x] ||= { n, f, parts: new Array(n) };
    if (r.parts[i]) return;
    try { r.parts[i] = b45dec(p.slice(5, -1).join('/')); } catch (e) { return; }
    const got = r.parts.filter(Boolean).length;
    const miss = [...r.parts.keys()].filter(k => !r.parts[k]).map(k => k + 1);
    scanStatus(`<b class="big">${got} / ${n}</b>${miss.length && miss.length <= 8 ? `<div class="mut">fehlt: ${miss.join(', ')}</div>` : ''}`);
    if (got === n) { finishReceive(r); return true; }
  });
}
async function finishReceive(r) {
  try {
    const len = r.parts.reduce((s, a) => s + a.length, 0), all = new Uint8Array(len);
    let o = 0; r.parts.forEach(a => { all.set(a, o); o += a.length; });
    const bytes = r.f === 'Z' ? await zip(all, true) : all;
    closeOverlay();
    importPayload(JSON.parse(new TextDecoder().decode(bytes)));
    if (pair) pairDone();
  } catch (e) {
    closeOverlay();
    toast('Empfang fehlgeschlagen: ' + e.message);
    if (pair) pairIntro();
  }
}
