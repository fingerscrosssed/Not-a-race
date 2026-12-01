# MTB Zeitmessung (PWA)

Zeitmessung für MTB-Rennen mit getrennten Start- und Zielgeräten. Läuft als Web-App ohne App Store
auf Android und iOS, nach der Installation komplett offline.

## Veröffentlichen (einmalig, kostenlos)

Die App muss über **https** erreichbar sein (sonst gehen Kamera und Offline-Modus nicht).

**Variante A – Netlify Drop (am einfachsten):**
1. <https://app.netlify.com/drop> öffnen (kostenloses Konto).
2. Den Ordner `app` in das Fenster ziehen. Fertig, man bekommt eine Adresse wie `https://xyz.netlify.app`.

**Variante B – GitHub Pages:** Inhalt von `app` in ein Repository legen, unter
*Settings → Pages* den Branch auswählen.

Auf dem Server liegt nur der Programmcode. Fahrernamen und Zeiten bleiben auf den Geräten.

## Installieren (auf jedem Gerät, ein paar Tage vor dem Event)

- **iPhone:** Adresse in **Safari** öffnen → Teilen-Symbol → „Zum Home-Bildschirm“.
- **Android:** Adresse in **Chrome** öffnen → Menü ⋮ → „App installieren“.

Danach nur noch über das neue Symbol starten. Wichtig: Die installierte App hat **eigene Daten**,
getrennt vom Browser-Tab.

## Ablauf am Renntag

1. **Fahrerliste:** auf einem Gerät importieren (*Mehr → Fahrer → Datei importieren*, CSV aus Excel)
   und per *„Per QR senden“* an die anderen Geräte verteilen.
2. **Uhren abgleichen:** Ein Gerät (am besten ein drittes der Rennleitung) ist Zeitgeber:
   *Uhr → QR zeigen*. Die anderen: *Uhr → QR scannen*. Optional die Kameraverzögerung messen
   (Schritt 3 in der App).
3. **Flugmodus an**, Bildschirm-Helligkeit hoch, Powerbank dabei.
4. Erfassen: Gerät auf START bzw. ZIEL stellen, Stage wählen, Startnummer antippen.
5. **Nach dem Rennen:** zuerst die **Uhren noch einmal abgleichen** (rechnet die Drift heraus),
   dann *Daten → Alle Daten senden / QR-Daten empfangen*. Danach *Ergebnisse → CSV*.

Rückfallebenen: Backup-Datei (*Daten → Backup teilen*), manueller Uhrabgleich, gedruckte Papierliste.

## Vor dem Event testen (Checkliste)

- [ ] Auf allen Geräten installiert, App startet im **Flugmodus**
- [ ] Kamera-Zugriff erlaubt, Zeit-QR wird gescannt (iPhone ↔ Android in beide Richtungen)
- [ ] Datenübertragung per QR klappt (sonst bei der Übertragung „grob“ / „langsam“ wählen)
- [ ] Bildschirm bleibt im Erfassen-Tab an (iOS sonst: Einstellungen → Anzeige → Automatische Sperre → Nie)
- [ ] Probelauf: 3 Fahrer:innen Start → Ziel, Ergebnis prüfen

## Genauigkeit

- Erfasst wird beim **Berühren** des Buttons, nicht beim Loslassen.
- QR-Abgleich: grob ±50–100 ms; mit Messung der Kameraverzögerung (Hin und zurück) deutlich besser.
  Die Reaktionszeit der Person, die tippt (±0,1–0,2 s), bleibt die größte Fehlerquelle.
- Ein konstanter Versatz zwischen Start- und Zielgerät verschiebt alle Fahrer:innen gleich. Die
  **Reihenfolge** bleibt also auch bei kleinem Sync-Fehler fair.
- Springt die Systemuhr (z. B. Netzzeit bei Empfang), wird das erkannt und ausgeglichen (*Uhr*-Tab).

## Updates

Nach jeder Änderung **`VERSION` in `sw.js` und `APP_VERSION` in `js/store.js` erhöhen** und neu
hochladen. Die Geräte zeigen beim nächsten Start mit Netz „Neue Version verfügbar“; aktiv wird sie
erst nach Tipp darauf, nie von selbst mitten im Rennen.

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/store.js` | Zustand, Speichern (localStorage), Formatierung, Zusammenführen |
| `js/clock.js` | Zeitbasis, Abgleichpunkte mit Drift-Interpolation, Erkennung von Uhrsprüngen, Zeitstempel beim Berühren |
| `js/qr.js` | Base45, QR zeichnen/scannen, Uhrabgleich, Datenübertragung als QR-Serie |
| `js/io.js` | Teilnehmer-Import/-Export, CSV-Exporte, Backup |
| `js/app.js` | Oberfläche |
| `sw.js` | Offline-Cache |
| `lib/` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) |
