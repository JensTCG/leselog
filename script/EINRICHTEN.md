# Leselog – Einmalige Einrichtung

## 1. Script mit deiner Google-Tabelle verbinden
1. Öffne deine Google-Tabelle **Leselog** (bzw. **Buch App**) im Browser.
2. Klicke oben im Menü auf **Erweiterungen → Apps Script**.
3. Lösche den Beispielcode in `Code.gs` und füge den gesamten Inhalt von `script/Code.gs` ein.
4. *(Optional, für eigene Berechtigungen)*: Links auf das Zahnrad (**Projekteinstellungen**) → „Manifestdatei `appsscript.json` im Editor anzeigen“ aktivieren und den Inhalt von `script/appsscript.json` übernehmen.
5. Oben auf **Speichern** (Diskette) klicken.

## 2. Als Web-App bereitstellen
1. Im Apps-Script-Editor oben rechts auf **Bereitstellen → Neue Bereitstellung** klicken.
2. Typ auswählen (Zahnrad): **Web-App**.
3. **Ausführen als:** *Ich* (dein Google-Konto).
4. **Zugriff:** *Jeder* (die App schützt sich selbst über den geheimen Schlüssel).
5. Auf **Bereitstellen** klicken und den Zugriff einmalig erlauben (bei der Google-Warnung: *Erweitert → Weiter zu …*).

## 3. Handy verbinden (QR-Code)
1. Zurück in deiner Google-Tabelle einmal die Seite neu laden (**⌘R** / **F5**).
2. Oben erscheint das neue Menü **Leselog → Einrichten / Verbindung anzeigen**.
3. Den angezeigten **QR-Code** mit dem Handy scannen (oder Script-Adresse + Schlüssel manuell in der App eintragen).
4. Am Handy über „Teilen → Zum Home-Bildschirm“ (iOS) bzw. „App installieren“ (Android) auf den Homescreen legen.

## 4. App online stellen (GitHub Pages)
1. Neues öffentliches Repository `leselog` auf GitHub anlegen (z. B. unter `JensTCG/leselog`).
2. Diesen Ordner dorthin pushen.
3. In den GitHub-Repository-Einstellungen unter **Pages** als Quelle den Branch `main` und den Ordner **`/docs`** wählen.
4. Nach 1–2 Minuten ist die App unter `https://jenstcg.github.io/leselog/` erreichbar.
