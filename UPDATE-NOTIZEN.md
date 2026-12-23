# Leselog aktualisieren

## App (Handy / GitHub Pages) aktualisieren
Die App liegt im Ordner `docs/` (ohne Build-Schritt). Nach Änderungen einfach `CACHE` in `docs/sw.js` um 1 erhöhen (z. B. `leselog-v2`) und pushen:

```bash
git add -A && git commit -m "Änderung" && git push
```

Nach 1–2 Minuten ist die neue Version online. Am Handy die App einmal schließen und wieder öffnen – sie holt sich die neue Version selbst.

## Script (Google-Tabelle) aktualisieren
Entweder den Inhalt von `script/Code.gs` im Apps-Script-Editor einfügen und unter **Bereitstellen → Bereitstellungen verwalten → Bearbeiten (Stift) → Neue Version** speichern (so bleibt die Adresse gleich und das Handy muss nicht neu verbunden werden).

Oder per `clasp` im Terminal:

```bash
cd script && npx clasp push --force && npx clasp create-deployment -i "$(cat deployment-id.txt)"
```

## App lokal am Mac testen
Im Ordner `/Users/jenswegner/Dokumente/Leselog`:

```bash
npx serve docs
```

(oder `python3 -m http.server 8080 --directory docs` und dann `http://localhost:8080` im Browser öffnen).
