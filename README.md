# Darts Counter

Web-App zum Zählen von Darts-Spielen auf Handy, iPad und PC. Lässt sich installieren und läuft auch offline.
Alle Spielstände bleiben im Browser des jeweiligen Geräts.

- **Normale Spiele:** 501 und 301 mit Double Out, Cricket; Legs und Sätze, 1 bis 4 Spieler
- **Training:** Around the Clock, Doppel-Training, Highscore über 10 Aufnahmen
- **Eingabe:** Summe pro Aufnahme, Rückgängig jederzeit (am PC auch Zifferntasten, Enter und Strg+Z)
- **Statistik:** Average, Checkout-Quote, 180er und Spielverlauf pro Spieler

## Entwicklung

Kein Build-Schritt, keine Abhängigkeiten.

```
npm start   # http://localhost:8080
npm test
```

`js/engine.js` enthält die Regeln, `js/checkout.js` die Checkouts, `js/app.js` die Oberfläche. Neue Dateien
auch in `sw.js` eintragen, sonst fehlen sie offline. Schrift: Barlow (SIL Open Font License, siehe `fonts/LICENSE`).
