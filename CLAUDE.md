# Leselog – Regeln

Nutzer ist kein Programmierer: Schritte, die er selbst machen muss, kurz und auf Deutsch erklären. Immer auf Deutsch antworten.

## Privat / öffentlich
- Das Repo ist öffentlich (GitHub Pages). Keine Tabellen-ID, Script-Adresse, Script-ID oder Schlüssel in `docs/` oder im Repo.
- `.clasp.json` und `script/deployment-id.txt` bleiben in `.gitignore`.
- Schlüssel erzeugt das Script selbst (Menü „Leselog → Einrichten / Verbindung anzeigen“), gespeichert in den Script-Eigenschaften.

## Aufbau
- `script/` – Google Apps Script an der Tabelle „Buch App“ / „Leselog“ (mit `npx clasp push` hochladen).
- `docs/` – App, einfaches HTML/CSS/JS (ES-Module) ohne Build-Schritt, GitHub Pages.
- Speicher-Präfix: `leselog.` in `localStorage` und `leselog-` im Service Worker (teilt sich auf `nurjens.github.io` den Ursprung mit Podboard und Sammlung).
- Tabelle: Spalte `Dauer (Minuten)` enthält eine Formel (`=IF(ISBLANK(L5); ""; ROUND(L5*1440; 0))`) und darf vom Script nie überschrieben werden.

## Neue App-Version
- Bei jeder Änderung in `docs/` `CACHE` in `docs/sw.js` hochzählen. Das Löschen alter `leselog-`-Caches (`activate`) nie entfernen.

## Cover-Suche (Erfahrungswerte)
- **JPC (`https://www.jpc.de/image/w1325/front/0/<ISBN13>.jpg`, alternativ `w600`)**: erste Wahl für deutsche Bücher, Comics und Manga (auch vergriffene Ausgaben). Hohe Auflösung, funktioniert stabil über IPv4 und IPv6.
- **LovelyBooks (`images.lovelybooks.de`)**: meiden – hat IPv6-Ausfälle, wodurch Cover auf dem Handy/im WLAN oft nicht laden.
- **Kulturkaufhaus & DNB-Cover** (`kulturkaufhaus.de/annotstream/...`, `portal.dnb.de/opac/mvb/cover?isbn=...`): bei älteren/vergriffenen Titeln oft 404, 500 oder HTML statt eines Bildes.
- Neue Cover-URLs vor dem Eintragen immer prüfen: echter Bild-`Content-Type`, gute Auflösung und Erreichbarkeit über IPv4 **und** IPv6.
