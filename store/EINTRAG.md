# MailExtension im Chrome Web Store

## Ablauf

### 1. Entwurf anlegen

1. Im [Entwickler-Dashboard](https://chrome.google.com/webstore/devconsole) mit einem Google-Konto registrieren. Nötig sind die Bestätigung in zwei Schritten und eine einmalige Gebühr. Die Konto-E-Mail lässt sich später nicht mehr ändern, und die Kontakt-E-Mail ist im Store sichtbar.
2. Angeben, ob du Händler bist. Für ein privates, kostenloses Projekt ist das in der Regel „kein Händler“.
3. Paket bauen: `node store/package.mjs`
4. „Neuer Artikel“ wählen und die ZIP-Datei aus `store/` hochladen, **noch nicht einreichen**.
5. Im Tab „Paket“ den öffentlichen Schlüssel kopieren und die Artikel-ID notieren.

### 2. Google-Login einrichten

1. In der [Google Cloud Console](https://console.cloud.google.com/projectcreate) ein Projekt anlegen und die [Gmail-API aktivieren](https://console.cloud.google.com/apis/library/gmail.googleapis.com).
2. Den [Zustimmungsbildschirm](https://console.cloud.google.com/auth/overview) mit der Zielgruppe „Extern“ einrichten und unter [Zielgruppe](https://console.cloud.google.com/auth/audience) die App veröffentlichen („In Produktion“). Im Status „Test“ könnten sich nur eingetragene Testnutzer anmelden, also auch nicht die Prüfer.
3. Einen [OAuth-Client](https://console.cloud.google.com/auth/clients/create) vom Typ „Webanwendung“ anlegen, mit der Weiterleitungs-URI `https://ARTIKEL-ID.chromiumapp.org/` (Artikel-ID aus Schritt 1.5).

### 3. Fertiges Paket bauen

1. Den öffentlichen Schlüssel ohne Kopf-, Fußzeile und Umbrüche als `key` in `extension/manifest.json` eintragen. Dann hat die lokale Version dieselbe ID wie die im Store.
2. Die Client-ID in `extension/config.js` eintragen. Damit entfällt die Einrichtung für alle Nutzer.
3. `version` in `extension/manifest.json` erhöhen, `node store/package.mjs` ausführen und die neue ZIP-Datei im Tab „Paket“ hochladen.

### 4. Ausfüllen und einreichen

Die Texte unten übernehmen, die Bilder aus `bilder/` hochladen und zur Überprüfung einreichen. Laut Google dauert sie meist einige Tage, manchmal einige Wochen.

## Grenzen ohne Prüfung durch Google

`gmail.readonly` gehört zu den „eingeschränkten“ Berechtigungen. Solange Google die App nicht überprüft hat, warnt der Login vor einer nicht überprüften App, und insgesamt können sich höchstens 100 Personen anmelden. Diese Zahl lässt sich nicht zurücksetzen. Für die Sichtbarkeit passt deshalb zuerst „Nicht gelistet“: Installieren kann dann jeder mit dem Link.

Für mehr Nutzer verlangt Google eine [Überprüfung](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) mit Startseite und Datenschutzerklärung auf einer eigenen, bestätigten Domain und einem Demo-Video. Dazu kann eine jährliche Sicherheitsprüfung kommen.

## Texte

### Store-Eintrag

- **Sprache:** Deutsch
- **Kategorie:** Kommunikation
- **Name und Kurzbeschreibung:** kommen aus dem Manifest

**Beschreibung:**

```text
MailExtension zeigt dir deine Mails aus Gmail™ in einem kleinen Popup oben rechts im Browser. Ein Klick auf das Symbol genügt, es öffnet sich kein neuer Tab und kein neues Fenster.

LESEN
• Eingang, Ungelesen, Markiert, Gesendet und alle Mails
• Suche mit den Suchbegriffen von Gmail, zum Beispiel from: oder has:attachment
• Anhänge herunterladen
• Hell und dunkel, passend zu deinem System

GESTALTET WIE LUFTPOST
Jeder Absender bekommt eine eigene Briefmarke, an der du ihn schnell wiedererkennst. Der Poststempel in einer geöffneten Mail zeigt, von welcher Domain sie kommt.

NUR LESEN
MailExtension kann keine Mails senden, ändern oder löschen. „Schreiben“ und „In Gmail antworten“ öffnen die Gmail-Website.

DEINE DATEN
• Es gibt keinen eigenen Server: Deine Mails gehen direkt von Google in deinen Browser.
• Externe Bilder bleiben blockiert, bis du sie anzeigst.
• Keine Werbung, keine Statistik.

Beim ersten Login kann Google darauf hinweisen, dass die App noch nicht überprüft wurde.

Gmail ist eine Marke von Google LLC. MailExtension stammt nicht von Google.
```

**Bilder:** `bilder/1-posteingang.png` bis `bilder/5-nur-lesen.png` als Screenshots, `bilder/kachel.png` als kleine Werbekachel. Das Store-Symbol ist `extension/icons/128.png`.

### Datenschutz

**Alleiniger Zweck:**

```text
MailExtension zeigt die Gmail-Nachrichten des Nutzers in einem Popup zum Lesen an.
```

**Begründung für `identity`:**

```text
Wird für die Anmeldung bei Google gebraucht. chrome.identity.launchWebAuthFlow öffnet das Login-Fenster von Google und liefert das Zugriffstoken für die Gmail-API.
```

**Begründung für `storage`:**

```text
Speichert lokal im Browser, ob der Nutzer angemeldet ist und mit welcher Adresse, sowie das kurzlebige Zugriffstoken für die Dauer der Browser-Sitzung. Mails werden nicht gespeichert.
```

**Begründung für die Host-Berechtigungen:**

```text
gmail.googleapis.com: Hier ruft die Erweiterung die Nachrichten des Nutzers ab, um sie im Popup anzuzeigen (nur lesend, Scope gmail.readonly).
oauth2.googleapis.com: Hier widerruft die Erweiterung beim Abmelden ihr Zugriffstoken.
```

**Remote-Code:** Nein, der gesamte Code liegt im Paket.

**Datennutzung, diese Arten ankreuzen:**

- Personenbezogene Daten (die Gmail-Adresse)
- Authentifizierungsinformationen (das Zugriffstoken)
- Persönliche Kommunikation (die Mails)

Die drei Erklärungen darunter treffen zu: kein Verkauf an Dritte, keine Nutzung für andere Zwecke, keine Nutzung zur Prüfung der Kreditwürdigkeit.

**Datenschutzerklärung:** https://kappelniklas.github.io/mailextension-datenschutz/

Die Seite liegt im öffentlichen Repo [mailextension-datenschutz](https://github.com/KappelNiklas/mailextension-datenschutz). Änderungen an `datenschutz.html` müssen dort als `index.html` hochgeladen werden.

### Vertrieb

- **Sichtbarkeit:** Nicht gelistet
- **Preis:** kostenlos
- **Regionen:** alle

### Testanleitung für die Prüfer

```text
1. Click the extension icon and choose "Mit Google anmelden" (sign in with Google).
2. Sign in with any Gmail account. If Google shows "Google hasn't verified this app", choose "Advanced" and continue.
3. Allow read-only access to Gmail. The popup opens again and shows the inbox. If it does not, click the extension icon once more.
4. Click a message to read it. "Bilder anzeigen" loads remote images, "In Gmail antworten" opens the message on the Gmail website.
5. Sign out: person icon at the top right, then "Abmelden".
The extension is read-only by design (scope gmail.readonly). It has no server of its own.
```
