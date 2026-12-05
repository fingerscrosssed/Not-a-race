# WATCH THE GATE

Race-Zeitmessung mit getrennten Start- und Zielgeräten – der Name stammt vom Startkommando im BMX-Rennen.
Läuft als Web-App (PWA) ohne App Store auf Android und iOS und nach der Installation komplett offline.

## Veröffentlichen (einmalig, kostenlos)

Die App muss über **https** erreichbar sein (sonst gehen Kamera und Offline-Modus nicht). Der Inhalt dieses
Ordners (`index.html`, `js/`, `css/`, `lib/`, `icons/`, `sw.js`, `manifest.webmanifest`) gehört direkt in die oberste Ebene.

**GitHub Pages:** Inhalt in ein Repository hochladen, unter *Settings → Pages* den Branch `main` und den Ordner
`/ (root)` auswählen. **Netlify Drop:** <https://app.netlify.com/drop>, den Ordner ins Fenster ziehen.

Auf dem Server liegt nur der Programmcode. Fahrernamen und Zeiten bleiben auf den Geräten.

## Installieren (auf jedem Gerät, ein paar Tage vor dem Event)

- **iPhone:** Adresse in **Safari** öffnen → Teilen-Symbol → „Zum Home-Bildschirm“ (Name „WATCH THE GATE“ wird vorgeschlagen).
- **Android:** Adresse in **Chrome** öffnen → Menü ⋮ → „App installieren“.

Danach nur noch über das neue Symbol starten. Wichtig: Die installierte App hat **eigene Daten**, getrennt vom
Browser-Tab. Eine früher installierte Version behält ihren alten Namen und ihr altes Symbol: vorher ein Backup
machen (*Geräteabgleich → Daten → Backup teilen*), Symbol löschen und neu hinzufügen.

## Ablauf am Renntag

0. **Rollen:** Es gibt genau eine **Rennleitung** (gibt Stages und Fahrerliste vor, ist Zeitbasis und sammelt die Ergebnisse). Alle anderen Geräte sind **Zeitstopper**. Die Rolle wird in der Einrichtung gewählt (später unter *Mehr → Setup*).
1. **Fahrer & Stages** (mit Geschlecht M/W pro Fahrer:in; die Ergebnisse werden dann getrennt nach Frauen und Männern angezeigt, auch in CSV und Ergebnistext; in der Import-CSV z. B. Spalte „Geschlecht“ mit m/w): nur der **Rennleitung** legt sie unter *Mehr → Fahrer & Stages* an (oder importiert die CSV aus Excel) und gibt sie beim Abgleich an die Zeitstopper weiter. **Danach sind Fahrer & Stages auf der Rennleitung und den Zeitstoppern gesperrt**, damit alle Geräte garantiert dieselben Daten haben. Nur im Notfall
   lässt sich das unter *Mehr → Setup → Sperre aufheben* lösen; danach auf allen Geräten neu abgleichen.
**Kurzweg:** *Geräteabgleich → Alles abgleichen* führt die Rennleitung und einen Zeitstopper in einem Durchgang durch Uhrabgleich und Datenaustausch in beide Richtungen (die Rennleitung beginnt). Bei mehreren Zeitstoppern nacheinander mit jedem wiederholen. Die genaue Uhrzeit ist egal: Ein gemeinsamer Fehler beider Geräte verschiebt alle Fahrzeiten gleich und ändert die Abstände zwischen den Fahrer:innen nicht. Wichtig ist der zweite Abgleich nach dem Rennen, damit die Gangabweichung der Uhren herausgerechnet wird. Die Einzelschritte gibt es weiterhin separat.

2. **Uhren und Renndaten abgleichen:** Die Rennleitung ist Zeitgeber:
   *Geräteabgleich → QR zeigen*. Die Zeitstopper: *QR scannen*.
3. **Flugmodus an**, Bildschirm-Helligkeit hoch, Powerbank dabei.
4. Erfassen: Stage wählen, dann START oder ZIEL für diese Stage wählen (pro Stage frei wählbar), Startnummer antippen.
5. **Nach dem Rennen:** zuerst die **Uhren noch einmal abgleichen** (rechnet die Drift heraus), dann
   *Geräteabgleich → Alle Daten senden / QR-Daten empfangen*. Danach *Ergebnisse → CSV*.

Rückfallebenen: Backup-Datei (*Geräteabgleich → Daten → Backup teilen*), manueller Uhrabgleich, gedruckte Papierliste.

## Ergebnisse verschicken (bei Internet)

Unter *Geräteabgleich → Daten → Ergebnisse senden*, ohne Konto und ohne Server:

- **Teilen …** öffnet den Teilen-Dialog des Handys (WhatsApp, Mail, AirDrop, …) mit Backup-Datei und Ergebnis-CSV im Anhang.
- **WhatsApp / SMS / E-Mail** schicken die Rangliste direkt als Textnachricht. Empfänger-Nummer bzw. -Adresse lassen
  sich hinterlegen, sonst wählst du den Kontakt beim Senden.
- Sobald das Gerät wieder Internet hat und es Neues gibt, erscheint eine Erinnerung. Gesendet wird immer mit einem Tipp.
- Die Backup-Datei lässt sich auf jedem Gerät unter *Geräteabgleich → Daten → Datei importieren* einlesen und wird zusammengeführt.

Die Daten dürfen öffentlich sein, es wird nichts geheim gehalten.

## Vor dem Event testen (Checkliste)

- [ ] Auf allen Geräten installiert, App startet im **Flugmodus**
- [ ] Beim Uhrabgleich erscheint keine Warnung „Softwareversionen passen nicht zusammen“
- [ ] Kamera-Zugriff erlaubt, Zeit-QR wird gescannt (iPhone ↔ Android in beide Richtungen)
- [ ] Datenübertragung per QR klappt (sonst bei der Übertragung „grob“ / „langsam“ wählen)
- [ ] Bildschirm bleibt im Erfassen-Tab an (iOS sonst: Einstellungen → Anzeige → Automatische Sperre → Nie)
- [ ] „Teilen …“ testen: Backup + CSV kommen im gewünschten Messenger an
- [ ] Probelauf: 3 Fahrer:innen Start → Ziel, Ergebnis prüfen

## Genauigkeit

- Erfasst wird beim **Berühren** des Buttons, nicht beim Loslassen.
- QR-Abgleich: grob ±50–100 ms. Ein konstanter Fehler verschiebt alle Fahrzeiten gleich und verfälscht die Abstände zwischen den Fahrer:innen nicht.
  Die Reaktionszeit der Person, die tippt (±0,1–0,2 s), bleibt die größte Fehlerquelle.
- Ein konstanter Versatz zwischen Start- und Zielgerät verschiebt alle Fahrer:innen gleich. Die
  **Reihenfolge** bleibt also auch bei kleinem Sync-Fehler fair.
- Springt die Systemuhr (z. B. Netzzeit bei Empfang), wird das erkannt und ausgeglichen (*Geräteabgleich*).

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
| `js/send.js` | Ergebnisse verschicken (Teilen, WhatsApp, SMS, E-Mail) |
| `js/app.js` | Oberfläche |
| `sw.js` | Offline-Cache |
| `lib/` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) |
