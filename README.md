# Darts Counter

Web-App zum Zählen von Darts-Spielen auf Handy, iPad und PC. Sie läuft im Browser, lässt sich als App
installieren und funktioniert nach dem ersten Laden auch offline.

**App öffnen: https://felixmichelba.github.io/DartsCounterClaude/**

## Installation

Ein App Store ist nicht nötig. Öffne den Link oben auf dem Gerät und folge den Schritten:

| Gerät | Browser | Schritte |
| --- | --- | --- |
| Android | Chrome | Auf der Startseite „App installieren“ antippen. Fehlt der Knopf: Menü ⋮, dann „Zum Startbildschirm hinzufügen“ |
| iPhone, iPad | Safari | Teilen-Symbol antippen, dann „Zum Home-Bildschirm“ |
| PC | Chrome, Edge | Auf der Startseite „App installieren“ anklicken oder das Installieren-Symbol in der Adressleiste |

Danach startet der Darts Counter über sein Icon wie jede andere App.

- **Vor dem ersten Spiel installieren:** Auf iPhone und iPad kann die installierte App einen eigenen Speicher haben.
  Spiele aus Safari sind darin dann nicht zu sehen.
- **Updates:** Kommen automatisch, wenn die App mit Internetverbindung geöffnet wird.
- **Deinstallieren:** Wie bei jeder anderen App. Dabei können die Spielstände verloren gehen, also vorher sichern.

## Spiele

| Spiel | Regeln | Eingabe |
| --- | --- | --- |
| 501, 301 | Double Out, Legs und Sätze | Summe pro Aufnahme |
| Cricket | 15 bis 20 und Bull, Legs und Sätze | Getroffene Zahl antippen: Single 1×, Double 2×, Triple 3× |
| Around the Clock | 1 bis 20, dann Bull | Geschaffte Felder pro Aufnahme |
| Doppel-Training | D1 bis D20, dann Bull, je 3 Darts | Treffer pro Aufnahme |
| Highscore | 10 Aufnahmen, höchste Summe gewinnt | Summe pro Aufnahme |

Alle Spiele gehen mit 1 bis 4 Spielern.

## Bedienung

1. Spiel auf der Startseite wählen.
2. Spieler hinzufügen oder antippen. Die Nummer zeigt die Reihenfolge.
3. Bei 501, 301 und Cricket Legs und Sätze einstellen. Ab zwei Spielern dort auch wählen, wer beginnt: Ausbullen,
   Münzwurf oder selbst setzen.
4. „Spiel starten“. Der Anwurf wechselt mit jedem Leg. Bei „Nochmal spielen“ wird neu ausgebullt oder geworfen, beim
   Setzen beginnt der Nächste.

- **Rückgängig** nimmt die letzte Aufnahme zurück, auch noch nach dem Spielende.
- **Überworfen** gibt es bei 501 und 301 als Taste. Zu hohe Summen erkennt die App selbst.
- **Checkout-Vorschläge** erscheinen, sobald der Rest mit drei Darts auszumachen ist.
- **Checkout-Quote:** Bei Doppel-Chancen fragt die App, wie viele Darts auf ein Doppel gingen. Das lässt sich vor dem
  Spiel abschalten.
- **Caller:** Sagt „Game on“ und wer zuerst wirft, die geworfenen Punkte, den Rest zum Checkout und wer Leg, Satz oder
  Spiel gewinnt. Vor dem Spiel lässt sich die Stimme wählen, im Spiel schaltet ihn das Lautsprecher-Symbol oben rechts
  aus und ein.
  - **Arena:** Eigene, künstlich erzeugte englische Stimme, klingt überall gleich. Sie kennt rund 350 Vornamen, alle
    anderen nennt sie „Player one“, „Player two“ und so weiter.
  - **System Englisch, System Deutsch:** Stimmen des Geräts, sprechen jeden Namen. Fehlt eine Sprache auf dem Gerät,
    spricht der Caller die andere.
- **Pause:** Ein laufendes Spiel bleibt gespeichert und lässt sich auf der Startseite fortsetzen.
- **Tastatur am PC:** Zifferntasten, Enter für OK, Rücktaste zum Löschen, Strg+Z für Rückgängig.
  Fragen nach Darts und Doppeln gehen auch mit Zifferntasten: beim Checkout erst die gebrauchten Darts, dann die Darts
  auf Doppel, zum Beispiel 3 und 2. Esc geht zurück.

## Statistik und Daten

Unter „Statistik und Spielverlauf“ stehen pro Spieler Average, Checkout-Quote, 180er, Bestwerte und alle beendeten Spiele.

Alle Daten liegen nur im Browser des jeweiligen Geräts und werden nicht zwischen Geräten abgeglichen. Zum Sichern oder
Übertragen gibt es dort „Datei sichern“ und „Datei einlesen“. Beim Einlesen bleiben vorhandene Spiele erhalten.

## Entwicklung

Reines HTML, CSS und JavaScript ohne Build-Schritt und ohne Abhängigkeiten. Für den lokalen Start wird Python 3 gebraucht,
für die Tests Node.js.

```
git clone https://github.com/FelixMichelBA/DartsCounterClaude.git
cd DartsCounterClaude
npm start   # http://localhost:8080
npm test
```

| Datei | Inhalt |
| --- | --- |
| `js/engine.js` | Spielregeln und Statistik |
| `js/checkout.js` | Checkouts und mögliche Aufnahmen |
| `js/app.js` | Oberfläche und Eingabe |
| `js/caller.js` | Texte und Sprachausgabe des Callers |
| `js/clips.js`, `audio/` | Aufgenommene englische Ansagen und ihr Abspielen |
| `tools/caller/` | Erzeugt die Aufnahmen, siehe unten |
| `js/store.js` | Speichern und Sicherung |
| `sw.js` | Offline-Betrieb; neue Dateien hier eintragen, sonst fehlen sie offline (`audio/` speichert `js/clips.js`) |

GitHub Pages veröffentlicht den Branch `claude/project-thread-fpqveg`. Jeder Push dorthin geht direkt online.

### Caller-Stimme neu erzeugen

Die Stimme ist eine Mischung aus synthetischen Stimmen des Modells [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)
(Apache 2.0), kein Nachbau einer echten Person. `names.txt` enthält die Vornamen. Gebraucht werden ffmpeg, Python mit
`kokoro-onnx`, `pyworld`, `scipy`, `soundfile` und `setuptools<75` sowie `kokoro-v1.0.onnx` und `voices-v1.0.bin` von
[kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0).

```
cd tools/caller
export KOKORO_DIR=/pfad/zum/modell
for i in 0 1 2 3; do python gen.py $i out & done; wait   # vorhandene Aufnahmen werden übersprungen
python pack.py out
```

Schrift: Barlow, SIL Open Font License, siehe [fonts/LICENSE](fonts/LICENSE).
