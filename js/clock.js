'use strict';
/* Zeitbasis
   m      = lokale Zeit dieses Geräts: Systemuhr minus erkannter Sprünge (läuft auch im Standby weiter)
   offAt  = Korrektur auf die gemeinsame Zeit, linear interpoliert zwischen den Abgleichpunkten des Geräts.
            Vor dem ersten / nach dem letzten Punkt gilt dessen Wert. Ein zweiter Abgleich nach dem Rennen
            rechnet so die Gangabweichung (Drift) rückwirkend aus allen Einträgen heraus.
   T(e)   = gemeinsame Zeit eines Eintrags (wird immer neu berechnet, nie gespeichert – außer bei Handkorrektur) */

const mNow = () => Date.now() - S.cfg.J;
const clkOf = did => S.clk[did] || { v: 0, p: [] };
function myClk() { return (S.clk[S.cfg.id] ||= { v: 0, p: [] }); }

function offAt(did, m) {
  const p = clkOf(did).p;
  if (!p.length) return 0;
  if (m <= p[0].m) return p[0].off;
  const l = p[p.length - 1];
  if (m >= l.m) return l.off;
  for (let i = 1; i < p.length; i++) {
    if (m <= p[i].m) { const a = p[i - 1], b = p[i]; return a.off + (b.off - a.off) * (m - a.m) / ((b.m - a.m) || 1); }
  }
  return l.off;
}
const now = () => { const m = mNow(); return m + offAt(S.cfg.id, m); };
const T = e => e.man ? e.t : e.m + offAt(e.did, e.m);
const lastPt = () => { const p = myClk().p; return p[p.length - 1]; };
const myRef = () => (lastPt() && lastPt().ref) || S.cfg.id;
const mySrc = () => (lastPt() && lastPt().how === 'qr' && lastPt().src) || '-';

/* Gangabweichung in ppm aus den letzten zwei Punkten mit gleicher Referenz (mind. 10 min auseinander) */
function drift(did) {
  const p = clkOf(did).p;
  for (let i = p.length - 1; i > 0; i--) {
    const a = p[i - 1], b = p[i];
    if (a.ref === b.ref && b.m - a.m > 10 * 60e3) return (b.off - a.off) / (b.m - a.m) * 1e6;
  }
  return null;
}
function addPoint(pt) { const c = myClk(); c.p.push(pt); c.p.sort((a, b) => a.m - b.m); c.v++; save(); }
function delPoint(i) { const c = myClk(); c.p.splice(i, 1); c.v++; save(); }

/* ---------- Systemuhr-Sprünge erkennen ----------
   Solange die App sichtbar ist, laufen Date.now() und performance.now() parallel. Ändert sich ihre Differenz
   sprunghaft, hat das Betriebssystem die Uhr verstellt (z. B. Netz-Zeit nach Empfang). Der Sprung wird
   in S.cfg.J ausgeglichen, damit die eigene Zeitachse stetig bleibt. Nach Hintergrund/Standby wird nur
   neu angesetzt, nicht geprüft (dort sind die Uhren nicht vergleichbar). */
let cw = { d: 0, p: 0, ok: false };
function clockWatch() {
  const p = performance.now(), d = Date.now() - p, vis = document.visibilityState === 'visible';
  if (cw.ok && vis && p - cw.p < 2000) {
    const j = d - cw.d;
    if (Math.abs(j) > 300) {
      S.cfg.J += j;
      S.jumps.push({ at: Date.now(), m: mNow(), j: Math.round(j) });
      save();
      toast(`⚠ Systemuhr sprang um ${fS(j)} – ausgeglichen (siehe „Geräteabgleich“)`);
      if (typeof render === 'function' && tab === 'clock') render();
    }
  }
  cw = { d, p, ok: vis };
}
['visibilitychange', 'freeze', 'resume'].forEach(ev => document.addEventListener(ev, () => { cw.ok = false; }));
['pageshow', 'pagehide', 'focus', 'blur'].forEach(ev => window.addEventListener(ev, () => { cw.ok = false; }));
setInterval(clockWatch, 250);

/* Ausgleich eines Sprungs zurücknehmen (falls er falsch erkannt wurde). Einträge und Abgleichpunkte
   nach dem Sprung werden in die unkorrigierte Zeitachse verschoben; abgeglichene Zeiten bleiben gleich. */
function undoJump(i) {
  const jp = S.jumps[i];
  if (!jp || jp.undone) return;
  S.cfg.J -= jp.j;
  for (const e of Object.values(S.e)) if (e.did === S.cfg.id && !e.man && e.m >= jp.m) e.m += jp.j;
  const c = myClk();
  c.p.forEach(p => { if (p.m >= jp.m) { p.m += jp.j; p.off -= jp.j; } });
  c.v++;
  S.jumps.forEach((k, x) => { if (x > i) k.m += jp.j; });
  jp.undone = true;
  save();
}

/* ---------- Zeitstempel beim Berühren ----------
   Die Zeit wird beim pointerdown genommen (Finger trifft Glas), gespeichert wird erst beim click.
   So zählt nicht das Loslassen, und ein Wisch zum Scrollen erzeugt keinen Eintrag. */
let downM = null;
function pd(ev) {
  let age = 0;
  if (ev && ev.timeStamp > 0 && ev.timeStamp < 1e11) age = performance.now() - ev.timeStamp;
  if (!(age >= 0 && age < 1000)) age = 0;
  downM = { m: mNow() - age, p: performance.now() };
}
function takeStamp() {
  const d = downM; downM = null;
  return d && performance.now() - d.p < 3000 ? d.m : mNow();
}
