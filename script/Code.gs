// Leselog – Backend an der Google-Tabelle („Buch App“ / „Leselog“).
// Liest und schreibt alle Jahres-Blätter (4-stellige Namen wie „2027“, „2028“).
// Spalte „Dauer (Minuten)“ enthält Formeln und wird niemals überschrieben.

const FORMEL_SPALTEN = ['Dauer (Minuten)'];
const GEMERKTE_SYNC_IDS = 200;
const APP_URL_STANDARD = 'https://nurjens.github.io/leselog/';
const URL_MUSTER = /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/;
const ZEITZONE = 'Europe/Berlin';

// ---------- Menü & Einrichtung ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Leselog')
    .addItem('Einrichten / Verbindung anzeigen', 'einrichten')
    .addItem('Schlüssel neu erzeugen', 'schluesselNeu')
    .addToUi();
}

function eigenschaften_() {
  return PropertiesService.getScriptProperties();
}

function schluesselHolen_() {
  const p = eigenschaften_();
  let key = p.getProperty('API_KEY');
  if (!key) {
    key = erzeugeSchluessel_();
    p.setProperty('API_KEY', key);
  }
  return key;
}

function erzeugeSchluessel_() {
  const zeichen = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 32; i++) {
    out += zeichen.charAt(Math.floor(Math.random() * zeichen.length));
  }
  return out;
}

function schluesselNeu() {
  const ui = SpreadsheetApp.getUi();
  const antwort = ui.alert(
    'Neuen Schlüssel erzeugen?',
    'Bisher verbundene Handys müssen danach einmal neu verbunden werden.',
    ui.ButtonSet.YES_NO
  );
  if (antwort !== ui.Button.YES) return;
  eigenschaften_().setProperty('API_KEY', erzeugeSchluessel_());
  einrichten();
}

function speichereUrl(url) {
  url = String(url || '').trim();
  if (!URL_MUSTER.test(url)) {
    throw new Error('Die Adresse muss mit https://script.google.com/macros/s/ beginnen und auf /exec enden.');
  }
  eigenschaften_().setProperty('WEBAPP_URL', url);
  return url;
}

function einrichten() {
  const key = schluesselHolen_();
  const url = eigenschaften_().getProperty('WEBAPP_URL') || '';
  const daten = JSON.stringify({ url: url, key: key, app: APP_URL_STANDARD }).replace(/</g, '\\u003c');

  const html = HtmlService.createHtmlOutput(
    '<!doctype html><meta charset="utf-8"><style>' +
    'body{font:14px/1.45 -apple-system,BlinkMacSystemFont,sans-serif;margin:16px;color:#111}' +
    'h2{margin:0 0 8px;font-size:18px}p{margin:8px 0}' +
    '.box{border:2px solid #111;padding:10px;margin:10px 0;word-break:break-all;font:12px/1.4 ui-monospace,monospace;background:#f7f7f7}' +
    '.qr{display:block;margin:14px auto;border:2px solid #111;padding:6px;background:#fff}' +
    'input{width:100%;box-sizing:border-box;border:2px solid #111;padding:8px;font:12px/1.4 ui-monospace,monospace}' +
    'button{border:2px solid #111;background:#111;color:#fff;padding:8px 14px;font:600 13px sans-serif;cursor:pointer;margin-right:6px}' +
    '.err{color:#D7372B;font-weight:600}' +
    '</style>' +
    '<h2>Leselog verbinden</h2>' +
    '<div id="mit" hidden>' +
      '<p>QR-Code mit dem Handy scannen (oder Link öffnen), dann ist Leselog sofort verbunden:</p>' +
      '<img id="qr" class="qr" width="220" height="220" alt="QR-Code">' +
      '<p><strong>Manuelle Eingabe:</strong></p>' +
      '<div class="box"><strong>Script-Adresse:</strong><br><span id="u"></span></div>' +
      '<div class="box"><strong>Schlüssel:</strong><br><span id="k"></span></div>' +
      '<button id="kopieren">Verbindungslink kopieren</button>' +
      '<p><a href="#" id="aendern">Script-Adresse ändern</a></p>' +
    '</div>' +
    '<div id="ohne" hidden>' +
      '<p><strong>Füge einmalig die Web-App-URL ein.</strong></p>' +
      '<p>Du findest sie unter <em>Erweiterungen → Apps Script → Bereitstellen → Bereitstellungen verwalten</em> (endet auf <code>/exec</code>). Achte darauf, dass <strong>Zugriff: Jeder</strong> eingestellt ist.</p>' +
      '<p><input id="neu" placeholder="https://script.google.com/macros/s/…/exec"></p>' +
      '<p><button id="speichern">Speichern &amp; QR-Code anzeigen</button></p>' +
      '<p id="fehler" class="err"></p>' +
      '<div class="box"><strong>Schlüssel (schon bereit):</strong><br><span id="k2"></span></div>' +
    '</div>' +
    '<script>' +
      'const D=' + daten + ';const $=i=>document.getElementById(i);' +
      'function link(){return D.app+"#url="+encodeURIComponent(D.url)+"&key="+encodeURIComponent(D.key);}' +
      'function zeige(){' +
        'const ok=/\\/exec$/.test(D.url);' +
        '$("mit").hidden=!ok;$("ohne").hidden=ok;' +
        '$("k").textContent=D.key;$("k2").textContent=D.key;' +
        'if(!ok)return;' +
        '$("u").textContent=D.url;' +
        '$("qr").src="https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data="+encodeURIComponent(link());' +
      '}' +
      '$("speichern").onclick=()=>{' +
        'const v=$("neu").value.trim();$("fehler").textContent="Speichere …";' +
        'google.script.run.withSuccessHandler(()=>{D.url=v;$("fehler").textContent="";zeige();})' +
          '.withFailureHandler(e=>{$("fehler").textContent=e.message;}).speichereUrl(v);' +
      '};' +
      '$("aendern").onclick=e=>{e.preventDefault();$("neu").value=D.url;D.url="";zeige();};' +
      '$("kopieren").onclick=function(){navigator.clipboard.writeText(link());this.textContent="Link kopiert ✓";};' +
      'zeige();' +
    '</script>'
  ).setWidth(440).setHeight(600);

  SpreadsheetApp.getUi().showModalDialog(html, 'Leselog – Einrichtung');
}

// ---------- HTTP API ----------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function pruefeKey_(key) {
  const erwartet = eigenschaften_().getProperty('API_KEY');
  if (!erwartet) return 'Noch nicht eingerichtet: In Google Sheets „Leselog → Einrichten“ öffnen.';
  if (!key || String(key).trim() !== erwartet) return 'Falscher Schlüssel.';
  return null;
}

function doGet(e) {
  const fehler = pruefeKey_(e && e.parameter && e.parameter.key);
  if (fehler) return json_({ ok: false, error: fehler });

  // Nur als laufende Web-App liefert Google die echte /exec-Adresse; im Tabellen-Menü liefert es eine falsche.
  const eigeneUrl = ScriptApp.getService().getUrl();
  if (URL_MUSTER.test(eigeneUrl || '')) eigenschaften_().setProperty('WEBAPP_URL', eigeneUrl);

  try {
    const ss = SpreadsheetApp.getActive();
    const jahresBlaetter = ss.getSheets()
      .filter(s => /^\d{4}$/.test(s.getName().trim()))
      .sort((a, b) => Number(b.getName()) - Number(a.getName()));

    const jahre = jahresBlaetter.map(s => s.getName().trim());
    const buecher = [];

    jahresBlaetter.forEach(blatt => {
      const jahr = blatt.getName().trim();
      const info = findeKopf_(blatt);
      if (!info) return;
      const lastRow = blatt.getLastRow();
      if (lastRow <= info.kopfZeile) return;

      const anzahl = lastRow - info.kopfZeile;
      const breite = blatt.getLastColumn();
      const werte = blatt.getRange(info.kopfZeile + 1, 1, anzahl, breite).getValues();
      const anzeige = blatt.getRange(info.kopfZeile + 1, 1, anzahl, breite).getDisplayValues();
      const idx = info.spalten;

      for (let i = 0; i < anzahl; i++) {
        const row = werte[i];
        const disp = anzeige[i];
        const titel = getDisp_(disp, idx, 'Titel');
        if (!titel) continue;

        const dauerText = normalisiereDauer_(getDisp_(disp, idx, 'Dauer (HH:MM:SS)'));
        const dauerMin = leseZahl_(getVal_(row, idx, 'Dauer (Minuten)')) || dauerZuMinuten_(dauerText);

        buecher.push({
          jahr: jahr,
          zeile: info.kopfZeile + 1 + i,
          titel: titel,
          autor: getDisp_(disp, idx, 'Autor'),
          sprecher: getDisp_(disp, idx, 'Sprecher/Übersetzer'),
          reihe: getDisp_(disp, idx, 'Reihe'),
          band: getDisp_(disp, idx, 'Band'),
          format: getDisp_(disp, idx, 'Format') || 'Buch Analog',
          status: getDisp_(disp, idx, 'Status') || 'Beendet',
          genre: getDisp_(disp, idx, 'Genre'),
          sprache: getDisp_(disp, idx, 'Sprache'),
          seiten: leseZahl_(getVal_(row, idx, 'Seitenanzahl')),
          dauer: dauerText,
          dauerMinuten: dauerMin,
          laufzeitHinweis: getDisp_(disp, idx, 'Gesamtminuten/Laufzeit-Hinweis'),
          startdatum: leseDatum_(getVal_(row, idx, 'Startdatum'), getDisp_(disp, idx, 'Startdatum')),
          enddatum: leseDatum_(getVal_(row, idx, 'Enddatum'), getDisp_(disp, idx, 'Enddatum')),
          bewertung: leseBewertung_(getVal_(row, idx, 'Bewertung')),
          notizen: getDisp_(disp, idx, 'Notizen'),
          cover: getDisp_(disp, idx, 'Cover'),
          releasedatum: leseDatum_(getVal_(row, idx, 'Releasedatum'), getDisp_(disp, idx, 'Releasedatum')),
          fortschritt: getDisp_(disp, idx, 'Fortschritt'),
        });
      }
    });

    const einzig = arr => Array.from(new Set(arr.map(s => String(s || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'de'));

    return json_({
      ok: true,
      jahre: jahre,
      buecher: buecher,
      vorschlaege: {
        autoren: einzig(buecher.map(b => b.autor)),
        sprecher: einzig(buecher.map(b => b.sprecher)),
        reihen: einzig(buecher.map(b => b.reihe)),
        genres: einzig(buecher.map(b => b.genre)),
        sprachen: einzig(buecher.map(b => b.sprache).concat(['Deutsch', 'Englisch'])),
      },
    });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Ungültige Anfrage (JSON).' });
  }

  const fehler = pruefeKey_(body.key);
  if (fehler) return json_({ ok: false, error: fehler });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const syncId = body.syncId ? String(body.syncId) : '';
    const p = eigenschaften_();
    const gemerkt = JSON.parse(p.getProperty('SYNC_IDS') || '[]');
    if (syncId && gemerkt.indexOf(syncId) >= 0) {
      return json_({ ok: true, doppelt: true });
    }

    const aktion = body.action || 'save';
    let ergebnis;
    if (aktion === 'save') {
      ergebnis = speichereBuch_(body.buch || {});
    } else if (aktion === 'updateFields') {
      ergebnis = aktualisiereFelder_(body.jahr, body.zeile, body.felder || {});
    } else if (aktion === 'delete') {
      ergebnis = loescheBuch_(body.jahr, body.zeile, body.titel);
    } else if (aktion === 'kapitelSuchen') {
      ergebnis = sucheHoerbuchKapitel_(body);
    } else {
      return json_({ ok: false, error: 'Unbekannte Aktion: ' + aktion });
    }

    if (syncId && ergebnis.ok) {
      p.setProperty('SYNC_IDS', JSON.stringify(gemerkt.concat(syncId).slice(-GEMERKTE_SYNC_IDS)));
    }
    return json_(ergebnis);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- Schreiben & Löschen ----------

function speichereBuch_(buch) {
  const titel = String(buch.titel || '').trim();
  if (!titel) return { ok: false, error: 'Titel darf nicht leer sein.' };

  const jahr = String(buch.jahr || new Date().getFullYear()).trim();
  const ss = SpreadsheetApp.getActive();
  const blatt = ss.getSheetByName(jahr);
  if (!blatt) return { ok: false, error: 'Tabellenblatt „' + jahr + '“ nicht gefunden.' };

  const info = findeKopf_(blatt);
  if (!info) return { ok: false, error: 'Spaltenüberschrift „Titel“ im Blatt „' + jahr + '“ nicht gefunden.' };

  // Falls Cover oder Releasedatum gespeichert werden und die Spalte noch fehlt, rechts anhängen
  if (buch.cover && !info.spalten['Cover']) {
    const neueSp = info.letzteSpalte + 1;
    const quellSp = info.letzteSpalte;
    const kopfZelle = blatt.getRange(info.kopfZeile, neueSp);
    blatt.getRange(info.kopfZeile, quellSp).copyFormatToRange(blatt, neueSp, neueSp, info.kopfZeile, info.kopfZeile);
    kopfZelle.setValue('Cover');
    info.spalten['Cover'] = neueSp;
    info.letzteSpalte = neueSp;
  }
  if (buch.releasedatum && !info.spalten['Releasedatum']) {
    const neueSp = info.letzteSpalte + 1;
    const quellSp = info.letzteSpalte;
    const kopfZelle = blatt.getRange(info.kopfZeile, neueSp);
    blatt.getRange(info.kopfZeile, quellSp).copyFormatToRange(blatt, neueSp, neueSp, info.kopfZeile, info.kopfZeile);
    kopfZelle.setValue('Releasedatum');
    info.spalten['Releasedatum'] = neueSp;
    info.letzteSpalte = neueSp;
  }
  if (buch.fortschritt && !info.spalten['Fortschritt']) {
    stelleSpalteSicher_(blatt, info, 'Fortschritt');
  }
  if ((buch.gehoerteMinuten || buch.fortschritt) && !info.spalten['Gehörte Minuten']) {
    stelleSpalteSicher_(blatt, info, 'Gehörte Minuten');
  }
  if ((buch.geleseneSeiten || buch.fortschritt) && !info.spalten['Gelesene Seiten']) {
    stelleSpalteSicher_(blatt, info, 'Gelesene Seiten');
  }

  let zeile = Number(buch.zeile);
  if (!zeile || zeile <= info.kopfZeile) {
    zeile = naechsteFreieZeile_(blatt, info);
  }

  const felder = {
    'Titel': titel,
    'Autor': buch.autor || '',
    'Sprecher/Übersetzer': buch.sprecher || '',
    'Reihe': buch.reihe || '',
    'Band': buch.band !== undefined && buch.band !== null ? buch.band : '',
    'Format': buch.format || 'Buch Analog',
    'Status': buch.status || 'Beendet',
    'Genre': buch.genre || '',
    'Sprache': buch.sprache || '',
    'Seitenanzahl': buch.seiten ? Number(buch.seiten) : '',
    'Dauer (HH:MM:SS)': buch.dauer || '',
    'Gesamtminuten/Laufzeit-Hinweis': buch.laufzeitHinweis || '',
    'Startdatum': buch.startdatum || '',
    'Enddatum': buch.enddatum || '',
    'Bewertung': buch.bewertung ? Number(buch.bewertung) : '',
    'Notizen': buch.notizen || '',
  };
  if (info.spalten['Cover']) {
    felder['Cover'] = buch.cover || '';
  }
  if (info.spalten['Releasedatum']) {
    felder['Releasedatum'] = buch.releasedatum || '';
  }
  if (info.spalten['Fortschritt']) {
    felder['Fortschritt'] = buch.fortschritt || '';
  }
  if (info.spalten['Gehörte Minuten'] || info.spalten['Gelesene Seiten']) {
    const ber = berechneFortschrittZahlen_(
      felder['Format'],
      felder['Status'],
      Number(buch.seiten) || 0,
      Number(buch.dauerMinuten) || dauerZuMinuten_(buch.dauer || ''),
      buch.fortschritt || ''
    );
    if (info.spalten['Gehörte Minuten']) {
      felder['Gehörte Minuten'] = buch.gehoerteMinuten !== undefined ? Number(buch.gehoerteMinuten) : ber.gehoerteMinuten;
    }
    if (info.spalten['Gelesene Seiten']) {
      felder['Gelesene Seiten'] = buch.geleseneSeiten !== undefined ? Number(buch.geleseneSeiten) : ber.geleseneSeiten;
    }
  }

  schreibeFelder_(blatt, info, zeile, felder);
  return { ok: true, jahr: jahr, zeile: zeile };
}

function aktualisiereFelder_(jahr, zeile, felder) {
  const ss = SpreadsheetApp.getActive();
  const blatt = ss.getSheetByName(String(jahr || '').trim());
  if (!blatt) return { ok: false, error: 'Tabellenblatt „' + jahr + '“ nicht gefunden.' };
  const info = findeKopf_(blatt);
  if (!info) return { ok: false, error: 'Kopfzeile nicht gefunden.' };
  const r = Number(zeile);
  if (!r || r <= info.kopfZeile) return { ok: false, error: 'Ungültige Zeilennummer.' };

  const mapping = {
    status: 'Status',
    bewertung: 'Bewertung',
    enddatum: 'Enddatum',
    startdatum: 'Startdatum',
    releasedatum: 'Releasedatum',
    notizen: 'Notizen',
    cover: 'Cover',
    fortschritt: 'Fortschritt',
    gehoerteMinuten: 'Gehörte Minuten',
    geleseneSeiten: 'Gelesene Seiten',
    seiten: 'Seitenanzahl',
    dauer: 'Dauer (HH:MM:SS)',
  };
  const autoSpalten = ['Cover', 'Releasedatum', 'Fortschritt', 'Gehörte Minuten', 'Gelesene Seiten'];
  const zuSchreiben = {};
  Object.keys(felder).forEach(k => {
    const spName = mapping[k] || k;
    if (autoSpalten.indexOf(spName) >= 0 && felder[k] !== '' && felder[k] !== null && felder[k] !== undefined && !info.spalten[spName]) {
      stelleSpalteSicher_(blatt, info, spName);
    }
    if (info.spalten[spName]) zuSchreiben[spName] = felder[k];
  });

  if (
    (zuSchreiben['Fortschritt'] !== undefined || zuSchreiben['Status'] !== undefined) &&
    zuSchreiben['Gehörte Minuten'] === undefined &&
    zuSchreiben['Gelesene Seiten'] === undefined
  ) {
    const breite = blatt.getLastColumn();
    const row = blatt.getRange(r, 1, 1, breite).getValues()[0];
    const disp = blatt.getRange(r, 1, 1, breite).getDisplayValues()[0];
    const fmt = zuSchreiben['Format'] || getDisp_(disp, info.spalten, 'Format') || 'Buch Analog';
    const st = zuSchreiben['Status'] || getDisp_(disp, info.spalten, 'Status') || 'Beendet';
    const seiten = zuSchreiben['Seitenanzahl'] !== undefined ? Number(zuSchreiben['Seitenanzahl']) : leseZahl_(getVal_(row, info.spalten, 'Seitenanzahl'));
    const dauerMin = leseZahl_(getVal_(row, info.spalten, 'Dauer (Minuten)')) || dauerZuMinuten_(zuSchreiben['Dauer (HH:MM:SS)'] || getDisp_(disp, info.spalten, 'Dauer (HH:MM:SS)'));
    const fRaw = zuSchreiben['Fortschritt'] !== undefined ? zuSchreiben['Fortschritt'] : getDisp_(disp, info.spalten, 'Fortschritt');
    const ber = berechneFortschrittZahlen_(fmt, st, seiten, dauerMin, fRaw);
    if (ber.gehoerteMinuten > 0 || info.spalten['Gehörte Minuten']) {
      stelleSpalteSicher_(blatt, info, 'Gehörte Minuten');
      zuSchreiben['Gehörte Minuten'] = ber.gehoerteMinuten;
    }
    if (ber.geleseneSeiten > 0 || info.spalten['Gelesene Seiten']) {
      stelleSpalteSicher_(blatt, info, 'Gelesene Seiten');
      zuSchreiben['Gelesene Seiten'] = ber.geleseneSeiten;
    }
  }

  schreibeFelder_(blatt, info, r, zuSchreiben);
  return { ok: true, jahr: String(jahr), zeile: r };
}

function loescheBuch_(jahr, zeile, erwarteterTitel) {
  const ss = SpreadsheetApp.getActive();
  const blatt = ss.getSheetByName(String(jahr || '').trim());
  if (!blatt) return { ok: false, error: 'Tabellenblatt „' + jahr + '“ nicht gefunden.' };
  const info = findeKopf_(blatt);
  if (!info) return { ok: false, error: 'Kopfzeile nicht gefunden.' };
  const r = Number(zeile);
  if (!r || r <= info.kopfZeile) return { ok: false, error: 'Ungültige Zeilennummer.' };

  if (erwarteterTitel) {
    const aktuell = String(blatt.getRange(r, info.spalten['Titel']).getDisplayValue()).trim();
    if (aktuell && aktuell !== String(erwarteterTitel).trim()) {
      return { ok: false, error: 'Zeile wurde inzwischen geändert – bitte zuerst neu laden.' };
    }
  }

  // Nur Nicht-Formel-Spalten leeren, damit die Formel in „Dauer (Minuten)“ erhalten bleibt.
  Object.keys(info.spalten).forEach(name => {
    if (FORMEL_SPALTEN.indexOf(name) >= 0) return;
    blatt.getRange(r, info.spalten[name]).clearContent();
  });
  return { ok: true };
}

function schreibeFelder_(blatt, info, zeile, felder) {
  Object.keys(felder).forEach(name => {
    if (FORMEL_SPALTEN.indexOf(name) >= 0) return;
    const sp = info.spalten[name];
    if (!sp) return;
    const zelle = blatt.getRange(zeile, sp);
    const wert = felder[name];

    if (wert === '' || wert === null || wert === undefined) {
      zelle.clearContent();
      return;
    }

    if (name === 'Startdatum' || name === 'Enddatum' || name === 'Releasedatum') {
      const d = parseIsoDatum_(wert);
      if (d) {
        zelle.setValue(d);
        zelle.setNumberFormat('dd.mm.yyyy');
      } else {
        zelle.setValue(sicher_(wert));
      }
      return;
    }

    if (name === 'Dauer (HH:MM:SS)') {
      const bruch = dauerZuTagesbruch_(wert);
      if (bruch !== null) {
        zelle.setValue(bruch);
        zelle.setNumberFormat('[h]:mm:ss');
      } else {
        zelle.clearContent();
      }
      return;
    }

    if (name === 'Seitenanzahl' || name === 'Bewertung' || name === 'Gehörte Minuten' || name === 'Gelesene Seiten') {
      const num = Number(wert);
      if (isFinite(num) && num > 0) zelle.setValue(Math.round(num));
      else zelle.clearContent();
      return;
    }

    if (name === 'Band') {
      const str = String(wert).trim();
      if (/^\d+$/.test(str)) zelle.setValue(Number(str));
      else zelle.setValue(sicher_(str));
      return;
    }

    zelle.setValue(sicher_(wert));
  });
}

// ---------- Hilfsfunktionen ----------

function stelleSpalteSicher_(blatt, info, name) {
  if (info.spalten[name]) return info.spalten[name];
  const neueSp = info.letzteSpalte + 1;
  blatt.getRange(info.kopfZeile, info.letzteSpalte).copyFormatToRange(blatt, neueSp, neueSp, info.kopfZeile, info.kopfZeile);
  blatt.getRange(info.kopfZeile, neueSp).setValue(name);
  info.spalten[name] = neueSp;
  info.letzteSpalte = neueSp;
  return neueSp;
}

function berechneFortschrittZahlen_(format, status, seiten, dauerMin, fortschrittRaw) {
  let obj = null;
  if (fortschrittRaw) {
    try {
      obj = typeof fortschrittRaw === 'object' ? fortschrittRaw : JSON.parse(String(fortschrittRaw));
    } catch (e) {}
  }

  let gehoerteMinuten = 0;
  let geleseneSeiten = 0;

  if (format === 'Hörbuch') {
    if (status === 'Beendet') {
      gehoerteMinuten = dauerMin || 0;
    } else if (obj) {
      const e = obj.einheit || 'kapitel';
      const w = Math.max(0, Number(obj.wert) || 0);
      const kap = Array.isArray(obj.kapitel) ? obj.kapitel : [];
      if (e === 'kapitel') {
        if (kap.length > 0) {
          const n = Math.min(kap.length, Math.round(w));
          let sek = 0;
          for (let i = 0; i < n; i++) sek += Math.max(0, Number(kap[i] && kap[i].s) || 0);
          gehoerteMinuten = Math.round(sek / 60);
        } else {
          const ges = Math.max(0, Number(obj.gesamtKapitel) || 0);
          gehoerteMinuten = ges > 0 && dauerMin > 0 ? Math.round((w / ges) * dauerMin) : 0;
        }
      } else if (e === 'zeit') {
        gehoerteMinuten = Math.round(w);
      } else if (e === 'rest') {
        gehoerteMinuten = dauerMin > 0 ? Math.max(0, Math.round(dauerMin - w)) : 0;
      } else if (e === 'prozent') {
        gehoerteMinuten = dauerMin > 0 ? Math.round((Math.min(100, w) / 100) * dauerMin) : 0;
      }
      if (dauerMin > 0) gehoerteMinuten = Math.min(dauerMin, Math.max(0, gehoerteMinuten));
    }
  } else {
    if (status === 'Beendet') {
      geleseneSeiten = seiten || 0;
    } else if (obj) {
      const e = obj.einheit || 'seite';
      const w = Math.max(0, Number(obj.wert) || 0);
      if (e === 'seite') {
        geleseneSeiten = seiten > 0 ? Math.min(seiten, Math.round(w)) : Math.round(w);
      } else {
        const pct = Math.max(0, Math.min(100, Number(obj.prozent) || 0));
        geleseneSeiten = seiten > 0 ? Math.round((pct / 100) * seiten) : 0;
      }
    }
  }
  return { gehoerteMinuten: gehoerteMinuten, geleseneSeiten: geleseneSeiten };
}

function sucheHoerbuchKapitel_(anfrage) {
  const titel = String(anfrage.titel || '').replace(/\s*\(unabridged\)/ig, '').trim();
  const autor = String(anfrage.autor || '').trim();
  const reihe = String(anfrage.reihe || '').split('/')[0].trim();
  const band = String(anfrage.band || '').trim();
  const sprache = String(anfrage.sprache || '').toLowerCase();
  const dauerMin = Number(anfrage.dauerMinuten) || 0;
  const istEn = sprache.indexOf('engl') >= 0;
  const region = istEn ? 'us' : 'de';
  const host = istEn ? 'api.audible.com' : 'api.audible.de';
  const zielSprache = istEn ? 'english' : 'german';

  const queries = [];
  if (titel) queries.push((titel + ' ' + autor).trim());
  if (reihe && band) queries.push((reihe + ' ' + band + ' ' + autor).trim());
  if (reihe) queries.push((reihe + ' ' + autor).trim());

  const kandidaten = [];
  const gesehen = {};

  for (let q = 0; q < queries.length; q++) {
    const url = 'https://' + host + '/1.0/catalog/products?keywords=' +
      encodeURIComponent(queries[q]) + '&num_results=10&response_groups=media,product_attrs,contributors,series';
    try {
      const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (resp.getResponseCode() !== 200) continue;
      const data = JSON.parse(resp.getContentText());
      const prods = Array.isArray(data.products) ? data.products : [];
      for (let i = 0; i < prods.length; i++) {
        const p = prods[i];
        if (!p || !p.asin || gesehen[p.asin]) continue;
        gesehen[p.asin] = true;
        let punkte = 0;
        const pLang = String(p.language || '').toLowerCase();
        if (pLang === zielSprache) punkte += 50;
        else if (pLang && pLang !== zielSprache) punkte -= 30;

        const pMin = Number(p.runtime_length_min) || 0;
        if (dauerMin > 0 && pMin > 0) {
          const diff = Math.abs(pMin - dauerMin);
          if (diff <= 3) punkte += 120;
          else if (diff <= 10) punkte += 80;
          else if (diff <= 25) punkte += 30;
          else punkte -= 40;
        }

        if (band && Array.isArray(p.series)) {
          for (let s = 0; s < p.series.length; s++) {
            if (String(p.series[s].sequence || '').trim() === band) punkte += 40;
          }
        }
        if (autor && Array.isArray(p.authors)) {
          const autorLow = autor.toLowerCase();
          for (let a = 0; a < p.authors.length; a++) {
            if (String(p.authors[a].name || '').toLowerCase().indexOf(autorLow) >= 0) punkte += 25;
          }
        }
        const imgs = p.product_images || {};
        const imgRoh = imgs['1000'] || imgs['500'] || '';
        const coverUrl = imgRoh ? String(imgRoh).replace('._SL500_.', '._SL1000_.') : '';
        kandidaten.push({ asin: p.asin, punkte: punkte, dauer: pMin, cover: coverUrl });
      }
    } catch (e) {}
    if (kandidaten.some(k => k.punkte >= 140)) break;
  }

  kandidaten.sort((a, b) => b.punkte - a.punkte);
  const versuche = kandidaten.slice(0, 3);
  for (let i = 0; i < versuche.length; i++) {
    const asin = versuche[i].asin;
    try {
      const chapUrl = 'https://api.audnex.us/books/' + encodeURIComponent(asin) + '/chapters?region=' + region;
      const r = UrlFetchApp.fetch(chapUrl, { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) continue;
      const ch = JSON.parse(r.getContentText());
      if (Array.isArray(ch.chapters) && ch.chapters.length > 0) {
        return {
          ok: true,
          asin: asin,
          cover: versuche[i].cover || '',
          runtimeSec: Number(ch.runtimeLengthSec) || 0,
          kapitel: ch.chapters.map(c => ({
            t: String(c.title || '').trim() || 'Kapitel',
            s: Math.max(0, Math.round((Number(c.lengthMs) || 0) / 1000)),
          })),
        };
      }
    } catch (e) {}
  }

  return { ok: true, kapitel: [], hinweis: 'Für dieses Hörbuch wurden bei Audible keine Kapitelzeiten gefunden.' };
}

function findeKopf_(blatt) {
  const maxZeilen = Math.min(10, Math.max(1, blatt.getLastRow()));
  const breite = Math.max(1, blatt.getLastColumn());
  const kopfBereich = blatt.getRange(1, 1, maxZeilen, breite).getDisplayValues();

  for (let r = 0; r < kopfBereich.length; r++) {
    const zeile = kopfBereich[r].map(v => String(v || '').trim());
    if (zeile.indexOf('Titel') >= 0) {
      const spalten = {};
      let letzteSpalte = 0;
      zeile.forEach((name, i) => {
        if (name) {
          spalten[name] = i + 1;
          letzteSpalte = i + 1;
        }
      });
      return { kopfZeile: r + 1, spalten: spalten, letzteSpalte: letzteSpalte };
    }
  }
  return null;
}

function naechsteFreieZeile_(blatt, info) {
  const titelSp = info.spalten['Titel'];
  const start = info.kopfZeile + 1;
  const maxR = Math.max(start, blatt.getLastRow());
  const werte = blatt.getRange(start, titelSp, maxR - start + 1, 1).getDisplayValues();
  for (let i = 0; i < werte.length; i++) {
    if (!String(werte[i][0] || '').trim()) return start + i;
  }
  return maxR + 1;
}

function getVal_(row, idx, name) {
  const sp = idx[name];
  return sp ? row[sp - 1] : '';
}

function getDisp_(disp, idx, name) {
  const sp = idx[name];
  return sp ? String(disp[sp - 1] || '').trim() : '';
}

function leseZahl_(v) {
  if (typeof v === 'number' && isFinite(v) && v > 0) return Math.round(v);
  const n = Number(String(v || '').replace(',', '.').trim());
  return isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function leseBewertung_(v) {
  const n = leseZahl_(v);
  return n >= 1 && n <= 5 ? n : 0;
}

function leseDatum_(val, disp) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, ZEITZONE, 'yyyy-MM-dd');
  }
  const s = String(disp || '').trim();
  const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (de) {
    return de[3] + '-' + ('0' + de[2]).slice(-2) + '-' + ('0' + de[1]).slice(-2);
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return iso ? s : '';
}

function parseIsoDatum_(s) {
  const m = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function normalisiereDauer_(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  const m = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sek = Number(m[3] || 0);
  if (h === 0 && min === 0 && sek === 0) return '';
  return String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0') + ':' + String(sek).padStart(2, '0');
}

function dauerZuTagesbruch_(s) {
  const norm = normalisiereDauer_(s);
  if (!norm) return null;
  const teile = norm.split(':').map(Number);
  return (teile[0] * 3600 + teile[1] * 60 + teile[2]) / 86400;
}

function dauerZuMinuten_(s) {
  const norm = normalisiereDauer_(s);
  if (!norm) return 0;
  const teile = norm.split(':').map(Number);
  return Math.round(teile[0] * 60 + teile[1] + teile[2] / 60);
}

// Schutz vor Formel-Injektion in Google Sheets
function sicher_(v) {
  const s = String(v == null ? '' : v).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function escHtml_(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function escJs_(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
