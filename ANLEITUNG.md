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

## 4. Rezepte automatisch auslesen
Ein kleines Skript in deinem Google-Konto liest Links, Texte und Screenshots.
1. https://aistudio.google.com/apikey > **API-Schlüssel erstellen**, Projekt `kuechenhelfer`. Der Schlüssel ist geheim.
2. https://script.google.com > **Neues Projekt**, Name `Küchenhelfer`. Den Inhalt von `helfer/Code.gs` einfügen.
   Zahnrad > „Manifestdatei appsscript.json anzeigen“ einschalten und dort den Inhalt von `helfer/appsscript.json` einfügen.
3. Zahnrad > **Skripteigenschaften** > Eigenschaft `GEMINI`, Wert ist der Schlüssel aus Punkt 1.
4. Funktion **pruefen** ausführen. Google fragt nach der Erlaubnis und warnt, dass die App nicht überprüft ist. Das ist dein eigenes Skript: Erweitert > weiter. Im Protokoll muss „Alles in Ordnung“ stehen.
5. **Bereitstellen** > Neue Bereitstellung > **Web-App** > Ausführen als **Ich**, Zugriff **Jeder**.
   Die Adresse (`https://script.google.com/macros/s/…/exec`) kommt in `js/config.js` bei `helferUrl`.
   Das Skript antwortet nur angemeldeten Mitgliedern eures Haushalts.

Wird `Code.gs` später geändert: Bereitstellen > Bereitstellungen verwalten > Stift > **Neue Version**. So bleibt die Adresse gleich.

## 5. Erinnerungen
1. Firebase > **Projekteinstellungen** > **Dienstkonten** > **Neuen privaten Schlüssel generieren**. Eine Datei wird geladen.
   **Diese Datei ist geheim.** Nie ins Repository legen, nie verschicken, auch nicht an Claude.
2. Im Skript: Zahnrad > **Skripteigenschaften** > Eigenschaft `SCHLUESSEL`, Wert ist der ganze Inhalt der Datei. Danach die Datei löschen.
3. In `js/config.js` `erinnerungen` auf `true` stellen und hochladen. Auf jedem Handy „Ja, erinnern“ antippen.
4. Im Skript die Funktion **einrichten** ausführen. Jedes Handy bekommt eine Probe.

Die Zeiten stehen ganz oben in `Code.gs` bei `ZEITEN`.

## Rezepte von Instagram und Pinterest
- **Teilen:** In der anderen App auf Teilen, dann auf **Mehr** oder **Teilen über** und **Küchenhelfer** wählen. Die App muss über Chrome installiert sein.
- **Kopieren:** Rezepte > **+** > **Einfügen**.
- **Kamera:** Kochbuch oder Zeitschrift bei **+** mit „Kamera“ fotografieren. Bei mehreren Seiten einfach weitere Fotos machen, höchstens vier.
- **Screenshots:** Aus der Galerie teilen oder bei **+** auf „Screenshots“ tippen. Das klappt auch bei Instagram, das seinen Text meist nicht hergibt.

## Kochen
„Jetzt kochen“ zeigt je Schritt die Zutaten, die dort vorkommen. Steht im Schritt „alle Zutaten“, erscheinen alle. Ein Rezept bearbeiten und ein Foto hinzufügen kann jeder, direkt oben im Rezept.

## Kleine Mengen sind ok
Im Rezept unter der Zutat auf den Hinweis tippen und „Ist ok für …“ anhaken. Das gilt nur für dieses Rezept, diese Person und diese Unverträglichkeit.

## So läuft die Woche
- Ab **Mittwoch** zeigt die App jedem zuerst den Wochen-Check für die nächste Woche. Erst danach geht alles andere auf.
- **Freitag 18 Uhr** ist Schluss, damit Samstag eingekauft werden kann. Wer danach ändert, steht im Kochplan.
- Nur wer tippt, ist eingeplant. Eintragen geht bis vier Wochen voraus: eigenes Bild > **Meine Häkchen**.
- Wer die App einrichtet, ist **Admin**: Feedback, Personen, Farben. Weitergeben geht im Admin-Bereich.
- Wer noch fehlt, wird am Mittwoch und Donnerstag gegen 17 Uhr und am Freitag mehrmals erinnert (braucht Schritt 5).

## Neue Versionen
Dateien im Repository ersetzen, fertig. Die App meldet beim Öffnen „Es gibt eine neue Version“.
Wer am Code etwas ändert, führt vorher `npm run release` aus, sonst merken die Handys nichts davon.
Tests: `npm test`
