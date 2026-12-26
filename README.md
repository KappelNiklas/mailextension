<img src="assets/icon.svg" width="64" height="64" alt="">

# MailExtension

Extension für Chromium-Browser (Chrome, Edge, Brave, Vivaldi …), mit der du deine Gmail-Nachrichten in einem kleinen Popup oben rechts im Browser liest.

- Posteingang, Ungelesen, Markiert, Gesendet und alle Nachrichten, mit Gmail-Suche (`from:`, `has:attachment` …)
- HTML-Mails mit eingebetteten Bildern, Anhänge zum Herunterladen
- Externe Bilder bleiben blockiert, bis du sie anzeigst (kein Tracking beim Öffnen)
- „Schreiben“ öffnet eine neue Mail auf der Gmail-Website
- Nur Lesezugriff (`gmail.readonly`), kein eigener Server: Die Daten gehen direkt von Google in deinen Browser

Weil die Extension nur lesen darf, bleiben geöffnete Mails in Gmail ungelesen.

## Installation

**[Neueste Version herunterladen](https://github.com/KappelNiklas/mailextension/releases/latest)** und das ZIP entpacken.

1. `chrome://extensions` öffnen (Edge: `edge://extensions`) und den Entwicklermodus einschalten.
2. „Entpackte Erweiterung laden“ wählen und den Ordner `MailExtension` aus dem ZIP angeben (aus dem Quellcode: `extension`).
3. Über das Puzzle-Symbol die Extension anheften und auf ihr Symbol klicken.
4. „Einrichtung öffnen“ wählen. Die Seite erklärt, wie du die nötige Google-Client-ID anlegst.
5. Wieder auf das Symbol klicken und bei Google anmelden.

Solange dein Google-Projekt im Status „Test“ ist, warnt Google beim Login vor einer nicht überprüften App, und die Freigabe läuft nach sieben Tagen ab. Dann meldest du dich einfach neu an.

[Datenschutzerklärung](https://kappelniklas.github.io/mailextension/)

## Entwicklung

Kein Build-Schritt, keine Abhängigkeiten. Tests: `node --test`

Paket zum Weitergeben: `node store/package.mjs --download`

Paket für den Chrome Web Store: `node store/package.mjs`. Ablauf und Texte für den Eintrag stehen in [store/EINTRAG.md](store/EINTRAG.md).

Die mitgelieferte Schrift Barlow steht unter der SIL Open Font License (`extension/fonts/LICENSE.txt`).
