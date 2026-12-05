'use strict';
/* WATCH THE GATE – Zustand, Persistenz, Formatierung, Zusammenführen */
const APP_VERSION = '0.9.8';
const KEY = 'mtbzeit2';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ja = v => esc(JSON.stringify(v));          // sicheres Argument für onclick="f(…)"
const p2 = n => String(n).padStart(2, '0');
const ID_ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function rid(n) { let s = ''; for (const b of crypto.getRandomValues(new Uint8Array(n))) s += ID_ABC[b % 36]; return s; }

function freshState() {
  return {
    cfg: {
      id: rid(6), dev: 'Gerät ' + (10 + Math.floor(Math.random() * 90)), role: 'S', modeSet: false, dr: null, roles: {},
      stages: ['Stage 1', 'Stage 2', 'Stage 3'], sdesc: [], stage: 0,
      J: 0,          // Summe erkannter Systemuhr-Sprünge (ms)
      la: 0,         // beim letzten Abgleich angewandte Latenzkorrektur (ms)
      giver: false,  // hat schon als Zeitgeber QR gezeigt
      ok: {},        // Einrichtung: bestätigte Schritte
      wake: true, sound: true, chunk: 300, speed: 350, hideHint: false
    },
    riders: {},  // Startnummer -> Name
    rg: {},      // Startnummer -> Geschlecht ('M' | 'W')
    e: {},       // Einträge nach ID
    clk: {},     // Geräte-ID -> { v, p: [Abgleichpunkte] }
    names: {},   // Geräte-ID -> Gerätename
    lat: {},     // Geräte-ID -> { v: gemessene Latenz ms, at }
    ver: {},     // Geräte-ID -> Softwareversion (aus Zeit-QR)
    jumps: [],   // erkannte Systemuhr-Sprünge
    sim: null    // Simulationsmodus: { bak } = gesicherte Echtdaten
  };
}

let S = (() => {
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.cfg && j.e) return j; } catch (e) { /* leer */ }
  return freshState();
})();
(() => {
  const d = freshState();
  for (const k in d) if (S[k] == null) S[k] = d[k];
  for (const k in d.cfg) if (S.cfg[k] == null) S.cfg[k] = d.cfg[k];
  S.names[S.cfg.id] = S.cfg.dev;
  /* Migration: Geräte aus älteren Versionen mit Daten werden Rennleitung, der alte Gerätemodus gilt für alle Stages. */
  if (!S.cfg.dr && (Object.keys(S.riders).length || Object.keys(S.e).length)) S.cfg.dr = 'host';
  if (S.cfg.modeSet && S.cfg.role && !Object.keys(S.cfg.roles).length) S.cfg.stages.forEach((_, i) => S.cfg.roles[i] = S.cfg.role);
})();

let saveFailed = false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; }
  catch (e) { if (!saveFailed) toast('⚠ Speichern fehlgeschlagen – Speicher voll?'); saveFailed = true; }
}

const stages = () => S.cfg.stages;
const sd = i => S.cfg.sdesc[i] || '';
const nm = b => S.riders[b] || '';
const nameOf = did => S.names[did] || did || '?';
const act = () => Object.values(S.e).filter(x => !x.void);
const typL = t => t === 'S' ? 'Start' : 'Ziel';
const cmpB = (a, b) => (a - b) || String(a).localeCompare(String(b));

/* ---------- Formatierung ---------- */
function fT(ms) { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.${Math.floor(d.getMilliseconds() / 100)}`; }
function fT3(ms) { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`; }
function fD(ms) { const t = Math.floor(ms / 100), h = Math.floor(t / 36000), m = Math.floor(t / 600) % 60, s = Math.floor(t / 10) % 60; return (h ? h + ':' + p2(m) : m) + ':' + p2(s) + '.' + t % 10; }
const fS = ms => (ms >= 0 ? '+' : '−') + (Math.abs(ms) / 1000).toFixed(3) + ' s';
function ago(ms) {
  const s = Math.round(ms / 1000); if (s < 60) return s + ' s';
  const m = Math.round(s / 60); if (m < 60) return m + ' min';
  const h = Math.floor(m / 60); if (h < 48) return h + ' h ' + (m % 60) + ' min';
  return Math.round(h / 24) + ' Tagen';
}

/* ---------- Übertragungsformat ---------- */
function payload(what) {
  const base = { k: 'mtb', v: 2, sim: !!S.sim, host: isHost(), app: APP_VERSION, what, from: S.cfg.id, stages: S.cfg.stages, sdesc: S.cfg.sdesc, riders: S.riders, rg: S.rg, names: S.names };
  return what === 'riders' ? base : Object.assign(base, { e: S.e, clk: S.clk });
}

/* Führt Daten eines anderen Geräts ein. Einträge per ID; höhere Version gewinnt, bei gleicher die jüngere Änderung.
   Abgleichpunkte gehören dem jeweiligen Gerät, deshalb gewinnt dort die höhere Versionsnummer. */
const locked = () => !!S.cfg.lock;
/* Rollen: Es gibt genau eine Rennleitung (gibt Stages und Fahrerliste vor); alle anderen Geräte sind Zeitstopper.
   Start oder Ziel wird pro Stage gewählt (cfg.roles[stage]). */
const isHost = () => S.cfg.dr === 'host';
const curRole = () => S.cfg.roles[S.cfg.stage] || null;
const roRace = () => !isHost() || locked();
/* Sobald Fahrer & Stages mit einem anderen Gerät abgeglichen sind (gesendet oder empfangen), sind sie gesperrt. */
function lockRace(how, who) {
  if (S.cfg.lock || !Object.keys(S.riders).length) return false;
  S.cfg.lock = { at: Date.now(), how, who: who || '' }; save(); return true;
}
function raceDiffers(inc) {
  const st = inc.stages || [], sd = inc.sdesc || [], rd = inc.riders || {};
  if (st.length && JSON.stringify(st) !== JSON.stringify(S.cfg.stages)) return true;
  if (sd.some((d, i) => d && d !== (S.cfg.sdesc[i] || ''))) return true;
  if (Object.keys(rd).some(k => !(k in S.riders) || (rd[k] && rd[k] !== S.riders[k]))) return true;
  const g = inc.rg || {};
  return Object.keys(g).some(k => g[k] && g[k] !== (S.rg[k] || ''));
}
function merge(inc) {
  if (!inc || inc.k !== 'mtb') throw new Error('Keine Daten von WATCH THE GATE');
  if (!!inc.sim !== !!S.sim) throw new Error(S.sim ? 'Simulationsmodus: Echtdaten werden nicht übernommen' : 'Diese Daten stammen aus dem Simulationsmodus und werden nicht übernommen');
  let n = 0, u = 0, r = 0;
  const fromHost = !!inc.host && inc.from !== S.cfg.id;
  if (isHost() && fromHost) throw new Error('Es kann nur eine Rennleitung geben – das andere Gerät ist ebenfalls die Rennleitung');
  const wasLocked = locked(), hasRace = Object.keys(inc.riders || {}).length > 0;
  const held = wasLocked && fromHost && raceDiffers(inc);
  /* Stages und Fahrerliste kommen ausschließlich von der Rennleitung und ersetzen die lokalen Daten komplett. */
  const applyRace = !wasLocked && fromHost && !isHost();
  if (fromHost) S.cfg.hostId = inc.from;
  if (applyRace) {
    if ((inc.stages || []).length) {
      S.cfg.stages = inc.stages.slice(); S.cfg.sdesc = (inc.sdesc || []).slice(); S.cfg.ok.stages = true;
      if (S.cfg.stage >= S.cfg.stages.length) S.cfg.stage = 0;
    }
    if (hasRace) { S.riders = Object.assign({}, inc.riders); S.rg = Object.assign({}, inc.rg || {}); r = Object.keys(S.riders).length; }
  }
  for (const k in inc.names || {}) if (k !== S.cfg.id) S.names[k] = inc.names[k];
  for (const did in inc.clk || {}) {
    if (did === S.cfg.id) continue;
    const a = inc.clk[did], b = S.clk[did];
    if (a && Array.isArray(a.p) && (!b || a.v > b.v)) S.clk[did] = a;
  }
  for (const id in inc.e || {}) {
    const a = inc.e[id], b = S.e[id];
    if (!a || !a.id) continue;
    if (!b) { S.e[id] = a; n++; continue; }
    const key = h => [h.v, h.upd, h.bib, h.t, h.stage, h.void].join('|'), m = new Map();
    [...(b.hist || []), ...(a.hist || [])].forEach(h => m.set(key(h), h));
    const w = (a.v > b.v || (a.v === b.v && a.upd > b.upd)) ? a : b;
    if (w === a) u++;
    S.e[id] = Object.assign({}, w, { hist: [...m.values()].sort((x, y) => x.v - y.v) });
  }
  const nowLocked = applyRace && hasRace && lockRace('recv', nameOf(inc.from));
  save();
  return { n, u, r, held, locked: nowLocked, skipRace: !isHost() && !fromHost && hasRace };
}
