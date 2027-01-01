# Küchenhelfer einrichten

Einmalig, am besten am Laptop. Die Namen der Menüpunkte können sich leicht unterscheiden.

## 1. Datenbank bei Firebase (Google)
1. https://console.firebase.google.com öffnen und mit deinem Google-Konto anmelden.
2. **Projekt erstellen**, Name z. B. `kuechenhelfer`. Google Analytics abwählen. Der kostenlose Tarif (Spark) reicht.
3. **Authentication** > Jetzt starten > Anbieter **Google** aktivieren.
4. **Firestore Database** > Datenbank erstellen > Standort in Europa (z. B. `europe-west3`) > **Produktionsmodus**.
5. Im Reiter **Regeln** alles durch den Inhalt der Datei `firestore.rules` ersetzen und **Veröffentlichen**.
6. **Projekteinstellungen** > Meine Apps > Web-App (`</>`) hinzufügen, ohne Hosting.
   Den angezeigten Block `firebaseConfig = { … }` kopieren. Er ist nicht geheim und kommt in `js/config.js`.

## 2. Adresse der App bei GitHub Pages
1. Konto auf https://github.com anlegen und ein Repository `kuechenhelfer` erstellen.
   Für kostenloses Pages muss es öffentlich sein. Darin liegt nur der Programmcode, keine Familiendaten.
2. Alle Dateien dieses Ordners hineinlegen.
3. **Settings** > **Pages** > Branch `main`, Ordner `/ (root)` > Save.
   Danach läuft die App unter `https://DEINNAME.github.io/kuechenhelfer/`.
4. Zurück in Firebase: **Authentication** > Einstellungen > **Autorisierte Domains** > `DEINNAME.github.io` hinzufügen.

## 3. Handys
1. **Du zuerst:** Adresse in Chrome öffnen und anmelden. Das erste Konto legt den Haushalt an.
   Mach das gleich nach dem Einrichten, denn es gibt nur einen Haushalt.
2. Namen eintragen, antippen, wer meistens kocht, und die eigenen Häkchen setzen. Danach auf dein Bild oben rechts, **Admin-Bereich** und **Familie einladen** tippen und den Link verschicken.
   Wer diesen Link hat, kann beitreten. Also nur an die Familie geben.
3. Auf jedem Handy: Chrome-Menü > **Zum Startbildschirm hinzufügen** > **Installieren**.
   Danach erscheint Küchenhelfer auch beim Teilen aus Instagram, Pinterest und Chrome.

## 4. Erinnerungen und Rezepte aus Links (ca. 15 Minuten, empfohlen)
Dafür läuft ein kleines Skript kostenlos in deinem Google-Konto. Ohne diesen Schritt funktioniert alles andere trotzdem.
1. Firebase > **Projekteinstellungen** > **Cloud Messaging** > Web-Push-Zertifikate > **Schlüsselpaar generieren**.
   Der angezeigte Schlüssel ist öffentlich und kommt in `js/config.js` bei `pushKey`.
2. Firebase > **Projekteinstellungen** > **Dienstkonten** > **Neuen privaten Schlüssel generieren**. Eine Datei wird geladen.
   **Diese Datei ist geheim.** Nie ins Repository legen, nie verschicken, auch nicht an Claude.
3. https://script.google.com > **Neues Projekt**. Den Inhalt von `helfer/Code.gs` einfügen.
   Zahnrad > „Manifestdatei appsscript.json anzeigen“ einschalten und dort den Inhalt von `helfer/appsscript.json` einfügen.
4. Zahnrad > **Skripteigenschaften** > Eigenschaft `SCHLUESSEL` anlegen und den ganzen Inhalt der geheimen Datei als Wert einfügen. Danach die Datei vom Laptop löschen.
5. Oben rechts **Bereitstellen** > Neue Bereitstellung > Typ **Web-App** > Ausführen als **Ich**, Zugriff **Jeder** > Bereitstellen.
   Google fragt nach der Erlaubnis und warnt, dass die App nicht überprüft ist. Das ist dein eigenes Skript: Erweitert > weiter.
   Die Adresse (`https://script.google.com/macros/s/…/exec`) kommt in `js/config.js` bei `helferUrl`.
   „Jeder“ ist nötig, damit die App das Skript erreicht. Es antwortet nur, wenn der geheime Haushaltscode stimmt.
6. Geänderte `js/config.js` hochladen. Auf jedem Handy die App öffnen und bei „Soll ich dich an die Häkchen erinnern?“ auf **Ja** tippen.
7. Im Skript oben die Funktion **einrichten** auswählen und auf **Ausführen** tippen. Jedes Handy bekommt eine Probe.

Die Zeiten stehen ganz oben in `Code.gs` bei `ZEITEN`.

## Rezepte von Instagram und Pinterest
- **Teilen:** In der anderen App auf Teilen tippen und **Küchenhelfer** wählen. Das geht erst, wenn die App installiert ist.
- **Kopieren:** Rezepte > **+** > **Einfügen**. Es geht mit Links und mit kopiertem Text.
- Viele Rezeptseiten füllen sich mit Schritt 4 von selbst aus. Instagram gibt den Text oft nicht her. Dann den Beitragstext kopieren und auch einfügen.

## So läuft die Woche
- Ab **Mittwoch** zeigt die App jedem zuerst den Wochen-Check für die nächste Woche. Erst danach geht alles andere auf.
- **Freitag 18 Uhr** ist Schluss, damit Samstag eingekauft werden kann. Wer danach ändert, steht im Kochplan.
- Nur wer tippt, ist eingeplant. Eintragen geht bis vier Wochen voraus: eigenes Bild > **Meine Häkchen**.
- Wer die App einrichtet, ist **Admin**: Feedback, Personen, Farben. Weitergeben geht im Admin-Bereich.
- Wer noch fehlt, wird am Mittwoch und Donnerstag gegen 17 Uhr und am Freitag mehrmals erinnert (braucht Schritt 4).

## Neue Versionen
Dateien im Repository ersetzen, fertig. Die App meldet beim Öffnen „Es gibt eine neue Version“.
Wer am Code etwas ändert, führt vorher `npm run release` aus, sonst merken die Handys nichts davon.
Tests: `npm test`
