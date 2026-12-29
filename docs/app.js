// Leselog – Hauptanwendung (zero-build ES-Modul).
// Enthält absichtlich keine Tabellen-ID, Script-Adresse oder Schlüssel:
// beides kommt per QR-Code aus der Tabelle („Leselog → Einrichten“) und bleibt nur auf diesem Gerät.

import { URL_MUSTER, ladeDaten, sendeAktion, sucheHoerbuchKapitel, sucheBuecher, sucheCover, sucheCoverAuswahl, ergaenzeBuchinfos, normalisiereCoverUrl } from './api.js';
import { renderStatistik } from './stats.js';
import {
  buchFortschrittSchluessel,
  holeFortschritt,
  standardEinheit,
  berechneProzent,
  berechneGehoerteMinuten,
  berechneGeleseneSeiten,
  konvertiereWertBeiEinheitWechsel,
  formatiereFortschrittKurz,
  formatiereLogEintrag,
  erstelleAktualisiertenFortschritt,
  renderFortschrittOverlayHtml,
  sliderKonfig,
  unterZeileText,
  hmZuMin,
  minZuHm,
} from './fortschritt.js';
import { oeffneWrapped } from './wrapped.js';

const VERSION = '1.1';
const FORMATE = ['Buch Analog', 'Buch Digital', 'Hörbuch', 'Comic', 'Manga'];
const STATI = ['Am Lesen', 'Beendet', 'Geplant', 'Abgebrochen'];
const STATUS_LABEL = {
  'Am Lesen': 'Am Lesen / Am Hören',
};
const statusLabel = st => STATUS_LABEL[st] || st;
const FORMAT_KURZ = {
  'Buch Analog': 'Analog',
  'Buch Digital': 'Digital',
  'Hörbuch': 'Hörbuch',
  'Comic': 'Comic',
  'Manga': 'Manga',
};

const $ = q => document.querySelector(q);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const lese = k => { try { return JSON.parse(localStorage.getItem('leselog.' + k)); } catch { return null; } };
const merke = (k, v) => { try { localStorage.setItem('leselog.' + k, JSON.stringify(v)); } catch {} };
const entferne = k => { try { localStorage.removeItem('leselog.' + k); } catch {} };

const heuteIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const deDatum = iso => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
const dauerZuMin = s => {
  const m = String(s || '').trim().match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return 0;
  return Math.round(Number(m[1]) * 60 + Number(m[2]) + Number(m[3] || 0) / 60);
};
const sterneText = n => (n > 0 ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
const titelHatBand = (titel, band) => {
  const b = String(band || '').trim();
  if (!b) return false;
  const e = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[\\s.\\-_#(])0*${e}(?:$|[\\s)\\]:,\\-–—])`, 'i').test(String(titel || ''));
};
const neueSyncId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

// Demo-Daten (basierend auf deinem ersten Eintrag in der Tabelle)
const DEMO_DATEN = {
  jahre: ['2027'],
  buecher: [{
    jahr: '2027',
    zeile: 5,
    titel: 'Dungeon Crawler Carl',
    autor: 'Matt Dinniman',
    sprecher: 'Stefan Kaminski / Ruggero Leò',
    reihe: 'Dungeon Crawler Carl',
    band: '1',
    format: 'Hörbuch',
    status: 'Beendet',
    genre: 'LitRPG / Fantasy',
    sprache: 'Deutsch',
    seiten: 512,
    dauer: '14:24:00',
    dauerMinuten: 864,
    laufzeitHinweis: '14 Std. 24 Min. (864 Min.)',
    startdatum: '2027-01-02',
    enddatum: '2027-01-04',
    releasedatum: '2026-02-01',
    bewertung: 5,
    notizen: 'Ungekürztes Hörbuch (Audible Studios / S. Fischer Verlag / FISCHER TOR)',
    cover: '',
  }],
  vorschlaege: {
    autoren: ['Matt Dinniman'],
    sprecher: ['Stefan Kaminski / Ruggero Leò'],
    reihen: ['Dungeon Crawler Carl'],
    genres: ['LitRPG / Fantasy'],
    sprachen: ['Deutsch', 'Englisch'],
  },
};

// ---------- Zustand ----------
let cfg = lese('cfg'); // { url, key } oder null
let demo = Boolean(lese('demo')) && !cfg;
let daten = lese('daten') || (demo ? structuredClone(DEMO_DATEN) : null);
let warte = lese('warte') || [];
let entwurf = lese('entwurf'); // ungespeichertes neues Buch
let design = lese('design') || ''; // '', 'light', 'dark'
let darstellung = lese('darstellung') || 'grid2'; // 'grid2', 'grid3', 'liste'
let ziele = lese('ziele') || {}; // { '2027': 30, ... }
let zielEditOffen = false;
let lokalFortschritt = lese('fortschritt') || {}; // { 'jahr:titel': { einheit, wert, ... } }

let tab = 'buecher'; // 'buecher' | 'statistik'
let filterJahr = (daten?.jahre && daten.jahre[0]) || '2027';
let filterStatMonat = 'alle';
let filterStatAnsicht = 'kw'; // 'kw' | 'kalender'
let filterStatus = 'alle';
let filterFormat = 'alle';
let sortierung = 'neueste';
let suchtext = '';
let filterOffen = false;

let overlay = null; // null | { typ: 'detail'|'editor'|'einst'|'setup', buch?, neu?, suchTreffer?, suchStatus? }
let syncLaeuft = false;
let suchTimer = null;
const coverVersucht = new Set();
let coverLadenLaeuft = false;

// ---------- Fehleranzeige ----------
function zeigeMeldung(text, istFehler = false) {
  const el = $('#meldung');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('fehler', Boolean(istFehler));
}
addEventListener('error', e => zeigeMeldung(`Fehler: ${e.message}`, true));
addEventListener('unhandledrejection', e => zeigeMeldung(`Fehler: ${e.reason?.message || e.reason}`, true));

function wendeDesignAn(d) {
  design = d || '';
  merke('design', design);
  if (design) document.documentElement.dataset.theme = design;
  else delete document.documentElement.dataset.theme;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.body).backgroundColor;
}

function setzeDesign(d, knopf) {
  const anwenden = () => { wendeDesignAn(d); if (overlay) renderOverlay(); };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches || !knopf) {
    return anwenden();
  }
  const r = knopf.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(anwenden);
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
      { duration: 360, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' }
    );
  }).catch(() => {});
}

// ---------- Funken-Animation beim Speichern ----------
function funken(x = window.innerWidth / 2, y = window.innerHeight / 2) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const farben = ['var(--accent)', 'var(--line)'];
  for (let i = 0; i < 12; i++) {
    const f = document.createElement('i');
    f.className = 'funke';
    const winkel = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.4;
    const dist = 26 + Math.random() * 44;
    f.style.left = x + 'px';
    f.style.top = y + 'px';
    f.style.background = farben[i % 2];
    f.style.setProperty('--dx', Math.round(Math.cos(winkel) * dist) + 'px');
    f.style.setProperty('--dy', Math.round(Math.sin(winkel) * dist) + 'px');
    f.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 260) + 'deg');
    document.body.append(f);
    setTimeout(() => f.remove(), 520);
  }
}

// ---------- QR-Link aus Hash übernehmen ----------
async function pruefeLinkHash() {
  if (!location.hash || !location.hash.includes('url=')) return false;
  const params = new URLSearchParams(location.hash.slice(1));
  const url = (params.get('url') || '').trim();
  const key = (params.get('key') || '').trim();
  // Hash sofort aus der Adresszeile entfernen
  history.replaceState(null, '', location.pathname + location.search);
  if (!URL_MUSTER.test(url) || !key) return false;
  return await verbinden({ url, key });
}

// ---------- Synchronisation & Warteschlange ----------
function zeigeSync() {
  const el = $('#sync');
  if (!el) return;
  if (demo) {
    el.hidden = false;
    el.textContent = 'DEMO-MODUS (nicht mit Google Sheets verbunden)';
    return;
  }
  if (warte.length) {
    el.hidden = false;
    el.textContent = navigator.onLine
      ? `Speichere ${warte.length} ausstehende Änderung${warte.length > 1 ? 'en' : ''} …`
      : `Offline – ${warte.length} Änderung${warte.length > 1 ? 'en' : ''} warten auf Verbindung`;
  } else {
    el.hidden = true;
  }
}

async function verbinden(neueCfg) {
  zeigeMeldung('Verbinde mit Tabelle …');
  try {
    const d = await ladeDaten(neueCfg);
    cfg = neueCfg;
    demo = false;
    entferne('demo');
    merke('cfg', cfg);
    daten = d;
    merke('daten', daten);
    if (!daten.jahre.includes(filterJahr)) filterJahr = daten.jahre[0] || 'alle';
    schliesseOverlay(true);
    zeigeMeldung(`Verbunden ✓ ${daten.buecher.length} ${daten.buecher.length === 1 ? 'Eintrag' : 'Einträge'} geladen.`);
    funken();
    render();
    return true;
  } catch (err) {
    zeigeMeldung('Verbindung fehlgeschlagen: ' + err.message, true);
    return false;
  }
}

async function auffrischen(mitMeldung = false) {
  if (!cfg) return;
  if (mitMeldung) zeigeMeldung('Lade …');
  try {
    await syncWarteschlange();
    const d = await ladeDaten(cfg);
    daten = d;
    merke('daten', daten);
    if (filterJahr !== 'alle' && !daten.jahre.includes(filterJahr)) {
      filterJahr = daten.jahre[0] || 'alle';
    }
    if (mitMeldung) zeigeMeldung('Aktualisiert ✓');
    render();
  } catch (err) {
    if (mitMeldung) zeigeMeldung('Fehler: ' + err.message, true);
  }
}

function bereinigeWarteschlange() {
  if (!warte.length) return;
  const speicherTmpIds = new Set();
  const neu = [];
  let geaendert = false;

  for (const job of warte) {
    if (job.action === 'save') {
      const tmpId = job._tmpId || job.buch?._tmpId;
      if (tmpId) speicherTmpIds.add(tmpId);
      neu.push(job);
      continue;
    }

    if ((job.action === 'updateFields' || job.action === 'delete') && (!job.zeile || Number(job.zeile) <= 0)) {
      if (job._tmpId && speicherTmpIds.has(job._tmpId)) {
        // Zeilennummer wird vom vorangehenden save-Job nachgetragen
        neu.push(job);
        continue;
      }
      // Versuch, die Zeilennummer aus den geladenen Büchern zu reparieren
      const treffer = (daten?.buecher || []).find(b =>
        Number(b.zeile) > 0 && (
          (job._tmpId && b._tmpId === job._tmpId) ||
          (job.titel && b.jahr === job.jahr && b.titel === job.titel)
        )
      );
      if (treffer) {
        job.zeile = treffer.zeile;
        neu.push(job);
        geaendert = true;
      } else {
        // Unrettbar ungültiger Job (z. B. alte Änderung auf noch nicht gespeicherter Zeile) -> verwerfen
        geaendert = true;
      }
      continue;
    }

    neu.push(job);
  }

  if (geaendert) {
    warte = neu;
    merke('warte', warte);
  }
}

async function syncWarteschlange() {
  bereinigeWarteschlange();
  if (!cfg || syncLaeuft || !warte.length || !navigator.onLine) {
    zeigeSync();
    return;
  }
  syncLaeuft = true;
  zeigeSync();
  try {
    while (warte.length) {
      const job = warte[0];
      try {
        const res = await sendeAktion(cfg, job);
        if (job.action === 'save' && res?.zeile) {
          const tmpId = job._tmpId || job.buch?._tmpId;
          if (tmpId) {
            const lokal = (daten?.buecher || []).find(x => x._tmpId === tmpId);
            if (lokal) {
              lokal.zeile = res.zeile;
              merke('daten', daten);
            }
            for (let i = 1; i < warte.length; i++) {
              if (warte[i]._tmpId === tmpId) {
                warte[i].zeile = res.zeile;
                if (warte[i].buch) warte[i].buch.zeile = res.zeile;
              }
            }
          }
        }
        warte.shift();
        merke('warte', warte);
        zeigeSync();
      } catch (err) {
        const msg = String(err?.message || err || '');
        if (msg.includes('Ungültige Zeilennummer') || msg.includes('Zeile wurde inzwischen geändert')) {
          warte.shift();
          merke('warte', warte);
          zeigeSync();
          zeigeMeldung('Veraltete Änderung übersprungen – Tabelle wird synchronisiert.', true);
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    zeigeMeldung('Sync pausiert: ' + err.message, true);
  } finally {
    syncLaeuft = false;
    zeigeSync();
  }
}

async function fuehreAktionAus(nutzlast) {
  const job = { ...nutzlast, syncId: neueSyncId() };
  if (demo) {
    merke('daten', daten);
    zeigeSync();
    return;
  }
  warte.push(job);
  merke('warte', warte);
  zeigeSync();
  if (navigator.onLine) {
    await syncWarteschlange();
    if (!warte.length) {
      // Frische Zeilennummern & berechnete Minuten holen
      try {
        daten = await ladeDaten(cfg);
        merke('daten', daten);
      } catch {}
    }
  }
}

// ---------- Lokale Buch-Hilfen ----------
function buchId(b) {
  return `${b.jahr}:${b.zeile || b._tmpId || b.titel}`;
}

function findeBuch(id) {
  return (daten?.buecher || []).find(b =>
    buchId(b) === id || (b._tmpId && `${b.jahr}:${b._tmpId}` === id)
  ) || null;
}

function gefilterteBuecher() {
  const alle = daten?.buecher || [];
  const q = suchtext.trim().toLowerCase();
  const liste = alle.filter(b => {
    if (filterJahr !== 'alle' && b.jahr !== filterJahr) return false;
    if (filterStatus !== 'alle' && b.status !== filterStatus) return false;
    if (filterFormat !== 'alle' && b.format !== filterFormat) return false;
    if (q) {
      const text = `${b.titel} ${b.autor} ${b.reihe} ${b.genre} ${b.sprecher} ${b.notizen}`.toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });

  liste.sort((a, b) => {
    if (sortierung === 'titel') return a.titel.localeCompare(b.titel, 'de');
    if (sortierung === 'bewertung') return (b.bewertung || 0) - (a.bewertung || 0) || a.titel.localeCompare(b.titel, 'de');
    if (sortierung === 'seiten') return (b.seiten || 0) - (a.seiten || 0);
    // neueste: nach Enddatum, sonst Startdatum, sonst Zeilennummer absteigend
    const da = a.enddatum || a.startdatum || '';
    const db = b.enddatum || b.startdatum || '';
    if (da !== db) return db.localeCompare(da);
    return (b.zeile || 0) - (a.zeile || 0);
  });
  return liste;
}

// ---------- Rendern: Hauptansicht ----------
function render() {
  zeigeSync();
  const verbunden = Boolean(cfg || demo);
  $('#btn-neu').hidden = !verbunden;
  $('#btn-neuladen').hidden = !cfg;
  $('#tabbar').hidden = !verbunden;

  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('aktiv', b.dataset.tab === tab);
  });

  if (!verbunden) {
    $('#oben').innerHTML = '';
    $('#inhalt').innerHTML = renderSetupInline();
    bindeSetupEvents($('#inhalt'));
    return;
  }

  renderOben();
  if (tab === 'statistik') {
    $('#inhalt').innerHTML = renderStatistik(daten?.buecher || [], filterJahr, {
      ziele,
      zielEditOffen,
      lokalFortschritt,
      monat: filterStatMonat,
      monatAnsicht: filterStatAnsicht,
    });
  } else {
    renderBuecherListe();
  }
  if (navigator.onLine) ladeFehlendeCover();
}

function renderOben() {
  const jahre = daten?.jahre || [];
  const jahrChips = jahre.map(j =>
    `<button class="chip ${filterJahr === j ? 'aktiv' : ''}" data-jahr="${esc(j)}">${esc(j)}</button>`
  ).join('') + (jahre.length > 1
    ? `<button class="chip ${filterJahr === 'alle' ? 'aktiv' : ''}" data-jahr="alle">Alle Jahre</button>`
    : '');

  if (tab === 'statistik') {
    $('#oben').innerHTML = `<div class="leiste">${jahrChips}</div>`;
    return;
  }

  const aktivFilter = (filterFormat !== 'alle' ? 1 : 0) + (sortierung !== 'neueste' ? 1 : 0);
  const jahrListe = (daten?.buecher || []).filter(b => filterJahr === 'alle' || b.jahr === filterJahr);
  const statusZaehler = { alle: jahrListe.length };
  STATI.forEach(st => { statusZaehler[st] = 0; });
  jahrListe.forEach(b => {
    if (b.status in statusZaehler) statusZaehler[b.status]++;
  });
  const statusChips = ['alle', ...STATI].map(st => {
    const anz = statusZaehler[st] ?? 0;
    const lbl = st === 'alle' ? 'Alle' : statusLabel(st);
    return `<button class="chip ${filterStatus === st ? 'aktiv' : ''}" data-status="${esc(st)}">${esc(lbl)} <span class="chip-n">${anz}</span></button>`;
  }).join('');

  $('#oben').innerHTML = `
    <div class="leiste">${jahrChips}${jahrChips ? '<span style="width:4px;flex-shrink:0"></span>' : ''}${statusChips}</div>
    <div class="filter-kopf">
      <input class="suche-input" id="suche" type="search" value="${esc(suchtext)}" placeholder="Titel, Autor, Reihe, Genre …" aria-label="Bücher durchsuchen">
      <button class="chip ${filterOffen || aktivFilter ? 'aktiv' : ''}" id="btn-filter">Filter${aktivFilter ? ' (' + aktivFilter + ')' : ''}</button>
    </div>
    ${filterOffen ? `<div class="filter-fach">
      <div class="filter-zeile">
        <button class="chip ${filterFormat === 'alle' ? 'aktiv' : ''}" data-format="alle">Alle Formate</button>
        ${FORMATE.map(f => `<button class="chip ${filterFormat === f ? 'aktiv' : ''}" data-format="${esc(f)}">${esc(FORMAT_KURZ[f])}</button>`).join('')}
      </div>
      <div class="filter-zeile">
        <label class="klein" for="sort-wahl">Sortierung:</label>
        <select id="sort-wahl">
          <option value="neueste" ${sortierung === 'neueste' ? 'selected' : ''}>Neueste zuerst</option>
          <option value="titel" ${sortierung === 'titel' ? 'selected' : ''}>Titel (A–Z)</option>
          <option value="bewertung" ${sortierung === 'bewertung' ? 'selected' : ''}>Beste Bewertung</option>
          <option value="seiten" ${sortierung === 'seiten' ? 'selected' : ''}>Meiste Seiten</option>
        </select>
        <button class="chip" id="btn-ansicht">${darstellung === 'liste' ? 'Ansicht: Liste' : darstellung === 'grid3' ? 'Ansicht: 3er' : 'Ansicht: 2er'}</button>
      </div>
    </div>` : ''}
  `;
}

function renderCoverPlatzhalter(b, klein = false) {
  if (klein) {
    return `<span>${esc((FORMAT_KURZ[b.format] || 'B').slice(0, 3).toUpperCase())}</span>`;
  }
  return `<div class="cover-ph">
    <span class="ph-format">${esc(FORMAT_KURZ[b.format] || b.format)}</span>
    <span class="ph-titel">${esc(b.titel)}</span>
    <span class="ph-autor">${esc(b.autor || '–')}</span>
  </div>`;
}

function renderBuchCover(b, klein = false) {
  const url = normalisiereCoverUrl(b.cover);
  if (url) {
    return `<img src="${esc(url)}" alt="${esc(b.titel)}" loading="lazy" referrerpolicy="no-referrer" data-cover-id="${esc(buchId(b))}" data-cover-klein="${klein ? '1' : '0'}">`;
  }
  return renderCoverPlatzhalter(b, klein);
}

async function ladeFehlendeCover() {
  if (coverLadenLaeuft || !daten?.buecher?.length || !navigator.onLine) return;
  const ohne = daten.buecher.filter(b => !b.cover && b.titel && !coverVersucht.has(buchId(b)));
  if (!ohne.length) return;
  coverLadenLaeuft = true;
  try {
    for (const b of ohne) {
      const id = buchId(b);
      coverVersucht.add(id);
      const url = await sucheCover(b).catch(() => '');
      if (!url) continue;
      b.cover = url;
      merke('daten', daten);
      render();
      if (overlay?.typ === 'detail' && overlay.id === id) renderOverlay();
      if (cfg && !demo && b.zeile) {
        sendeAktion(cfg, {
          action: 'updateFields',
          jahr: b.jahr,
          zeile: b.zeile,
          felder: { cover: url },
          syncId: neueSyncId(),
        }).catch(() => {});
      }
    }
  } finally {
    coverLadenLaeuft = false;
  }
}

function renderBuchKarte(b) {
  const id = buchId(b);
  const info = b.format === 'Hörbuch' && b.dauer
    ? b.dauer.slice(0, 5) + ' h'
    : (b.seiten ? b.seiten + ' S.' : (b.reihe ? b.reihe : ''));

  const quadrat = b.format === 'Hörbuch' ? ' quadrat' : '';

  if (darstellung === 'liste') {
    const zeigeBand = b.band && !titelHatBand(b.titel, b.band);
    const ende = b.status === 'Beendet' ? deDatum(b.enddatum) : '';
    return `<button class="liste-item" data-oeffne="${esc(id)}">
      <div class="liste-thumb${quadrat}">${renderBuchCover(b, true)}</div>
      <div class="liste-info">
        <div class="ltitel">${esc(b.titel)}${zeigeBand ? ' <span class="klein">· Band ' + esc(b.band) + '</span>' : ''}</div>
        <div class="lsub">${esc(b.autor || 'Unbekannt')} · ${esc(FORMAT_KURZ[b.format] || b.format)}${info ? ' · ' + esc(info) : ''}</div>
      </div>
      <div class="liste-rechts">
        <span>${esc(statusLabel(b.status))}</span>
        ${ende ? `<span class="ldatum">${esc(ende)}</span>` : ''}
        ${b.bewertung ? `<span class="sterne-klein">${sterneText(b.bewertung)}</span>` : ''}
      </div>
    </button>`;
  }

  return `<button class="karte" data-oeffne="${esc(id)}">
    <div class="cover-box${quadrat}">
      ${renderBuchCover(b)}
      <span class="badge-format">${esc(FORMAT_KURZ[b.format] || b.format)}</span>
      ${b.status === 'Am Lesen' ? '<span class="badge-status">Aktiv</span>' : ''}
    </div>
    <div class="meta">
      <div class="ktitel">${esc(b.titel)}</div>
      <div class="kautor">${esc(b.autor || '–')}</div>
      <div class="kfuss">
        <span>${esc(info || statusLabel(b.status))}</span>
        ${b.bewertung ? `<span class="sterne-klein">${'★'.repeat(b.bewertung)}</span>` : ''}
      </div>
    </div>
  </button>`;
}

function renderAktuellKarussell(aktivListe) {
  return `<div class="aktuell-karussell">
    ${aktivListe.map(b => {
      const id = buchId(b);
      const quadrat = b.format === 'Hörbuch' ? ' quadrat' : '';
      const f = holeFortschritt(b, lokalFortschritt);
      const kurz = formatiereFortschrittKurz(b, f);
      return `<div class="aktuell-karte" data-oeffne="${esc(id)}" role="button" tabindex="0">
        <div class="aktuell-cover${quadrat}">${renderBuchCover(b)}</div>
        <div class="aktuell-body">
          <div class="aktuell-titel">${esc(b.titel)}</div>
          <div class="aktuell-autor">${esc(b.autor || '–')}</div>
          <div class="aktuell-stand">
            <span>${esc(kurz.text)}</span>
            <strong>${kurz.prozent} %</strong>
          </div>
          <div class="ft-bar"><div class="ft-bar-fill" style="width:${kurz.prozent}%"></div></div>
          <div class="aktuell-aktionen">
            <button type="button" class="chip aktiv aktuell-upd-btn" data-update-fortschritt="${esc(id)}">Update</button>
          </div>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

function renderBuecherListe() {
  const liste = gefilterteBuecher();
  const entwurfHtml = entwurf && entwurf.titel !== undefined
    ? `<div class="entwurf-banner">
        <p><strong>Angefangener Eintrag:</strong> ${esc(entwurf.titel || '(ohne Titel)')}</p>
        <div class="btns">
          <button class="chip aktiv" id="btn-entwurf-weiter">Fortsetzen</button>
          <button class="chip" id="btn-entwurf-weg">Verwerfen</button>
        </div>
      </div>`
    : '';

  if (!liste.length) {
    $('#inhalt').innerHTML = entwurfHtml + `<div class="leer">
      <p><strong>Keine Einträge gefunden.</strong></p>
      <p class="klein">${suchtext || filterStatus !== 'alle' || filterFormat !== 'alle'
        ? 'Filter oder Suche anpassen, um mehr zu sehen.'
        : 'Trage dein erstes Buch über „+ Neu“ ein.'}</p>
      <button class="chip aktiv" id="btn-erstes-neu">+ Neues Buch eintragen</button>
    </div>`;
    return;
  }

  const wrapClass = darstellung === 'liste' ? 'liste' : darstellung === 'grid3' ? 'grid spalten-3' : 'grid';

  // Wenn „Alle“ aktiv ist und es laufende Bücher gibt, diese oben als Fortschritts-Karussell hervorheben
  if (filterStatus === 'alle' && !suchtext) {
    const aktiv = liste.filter(b => b.status === 'Am Lesen');
    const rest = liste.filter(b => b.status !== 'Am Lesen');
    $('#inhalt').innerHTML = entwurfHtml +
      (aktiv.length ? `<section class="abschnitt">
        <div class="abschnitt-kopf"><h2>Aktuell am Lesen / Hören</h2><span class="klein">${aktiv.length}</span></div>
        ${renderAktuellKarussell(aktiv)}
      </section>` : '') +
      (rest.length ? `<section class="abschnitt">
        <div class="abschnitt-kopf"><h2>${aktiv.length ? 'Bibliothek' : 'Bücher'}</h2><span class="klein">${rest.length}</span></div>
        <div class="${wrapClass}">${rest.map(renderBuchKarte).join('')}</div>
      </section>` : '');
    return;
  }

  if (filterStatus === 'Am Lesen' && !suchtext) {
    $('#inhalt').innerHTML = entwurfHtml + `<section class="abschnitt">
      <div class="abschnitt-kopf"><h2>${esc(statusLabel(filterStatus))}</h2><span class="klein">${liste.length}</span></div>
      ${renderAktuellKarussell(liste)}
    </section>`;
    return;
  }

  $('#inhalt').innerHTML = entwurfHtml + `<section class="abschnitt">
    <div class="abschnitt-kopf"><h2>${filterStatus === 'alle' ? 'Bücher' : esc(statusLabel(filterStatus))}</h2><span class="klein">${liste.length}</span></div>
    <div class="${wrapClass}">${liste.map(renderBuchKarte).join('')}</div>
  </section>`;
}

// ---------- Setup ----------
function renderSetupInline() {
  return `
    <div class="stat-box">
      <h3>Leselog verbinden</h3>
      <p>Öffne in deiner Google-Tabelle das Menü <strong>Leselog → Einrichten / Verbindung anzeigen</strong> und scanne den QR-Code – oder füge Adresse und Schlüssel hier ein.</p>
      <div class="feld">
        <label for="cfg-url">Script-Adresse (endet auf /exec)</label>
        <input id="cfg-url" type="url" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off">
        <p class="pruef" id="pruef-url"></p>
      </div>
      <div class="feld">
        <label for="cfg-key">Schlüssel</label>
        <input id="cfg-key" type="text" placeholder="Aus dem Einrichtungs-Fenster" autocomplete="off">
      </div>
      <button class="btn-haupt" id="btn-verbinden">Verbinden</button>
    </div>
    <div class="stat-box">
      <h3>Erstmal ausprobieren?</h3>
      <p class="klein">Du kannst Leselog sofort mit deinem Beispiel-Eintrag („Dungeon Crawler Carl“) lokal testen und später jederzeit verbinden.</p>
      <button class="btn-zweit" id="btn-demo">Demo-Modus starten</button>
    </div>
  `;
}

function bindeSetupEvents(root) {
  const urlInput = root.querySelector('#cfg-url');
  const keyInput = root.querySelector('#cfg-key');
  const pruef = root.querySelector('#pruef-url');
  if (urlInput && pruef) {
    urlInput.addEventListener('input', () => {
      const v = urlInput.value.trim();
      if (!v) { pruef.textContent = ''; pruef.className = 'pruef'; return; }
      const ok = URL_MUSTER.test(v);
      pruef.textContent = ok ? 'Adresse sieht gut aus ✓' : 'Muss mit https://script.google.com/…/exec enden.';
      pruef.className = ok ? 'pruef' : 'pruef fehler';
    });
  }
  root.querySelector('#btn-verbinden')?.addEventListener('click', () => {
    const url = urlInput.value.trim();
    const key = keyInput.value.trim();
    if (!URL_MUSTER.test(url)) return zeigeMeldung('Bitte gültige Script-Adresse (/exec) eingeben.', true);
    if (!key) return zeigeMeldung('Bitte Schlüssel eingeben.', true);
    verbinden({ url, key });
  });
  root.querySelector('#btn-demo')?.addEventListener('click', () => {
    demo = true;
    merke('demo', true);
    daten = structuredClone(DEMO_DATEN);
    merke('daten', daten);
    filterJahr = '2027';
    zeigeMeldung('Demo-Modus aktiv – du kannst Bücher testen, suchen und bewerten.');
    render();
  });
}

// ---------- Overlay (Detail, Editor, Einstellungen) ----------
function oeffneOverlay(neuOverlay, push = true) {
  overlay = neuOverlay;
  $('#detail').hidden = false;
  if (push) history.pushState({ leselogOverlay: true }, '');
  renderOverlay();
}

function schliesseOverlay(ohneHistory = false) {
  if (!overlay) return;
  overlay = null;
  $('#detail').hidden = true;
  $('#dbody').innerHTML = '';
  if (!ohneHistory && history.state?.leselogOverlay) {
    history.back();
  }
}

function renderOverlay() {
  if (!overlay) return;
  if (overlay.typ === 'detail') return renderDetailOverlay();
  if (overlay.typ === 'fortschritt') return renderFortschrittOverlay();
  if (overlay.typ === 'editor') return renderEditorOverlay();
  if (overlay.typ === 'einst') return renderEinstOverlay();
}

function renderDetailOverlay() {
  const b = findeBuch(overlay.id);
  if (!b) return schliesseOverlay();
  $('#dtitel').textContent = b.titel;
  $('#daktion').innerHTML = `<button class="icon" id="btn-bearbeiten">✎</button>`;

  const zeilen = [
    ['Jahr', b.jahr],
    ['Reihe', b.reihe ? (b.band ? `${b.reihe} (Band ${b.band})` : b.reihe) : ''],
    ['Sprecher / Übersetzer', b.sprecher],
    ['Genre', b.genre],
    ['Sprache', b.sprache],
    ['Seitenanzahl', b.seiten ? `${b.seiten} Seiten` : ''],
    ['Dauer', b.dauer ? `${b.dauer}${b.dauerMinuten ? ` (${b.dauerMinuten} Min.)` : ''}` : ''],
    ['Laufzeit-Hinweis', b.laufzeitHinweis],
    ['Releasedatum', deDatum(b.releasedatum)],
    ['Startdatum', deDatum(b.startdatum)],
    ['Enddatum', deDatum(b.enddatum)],
  ].filter(x => x[1]);

  $('#dbody').innerHTML = `
    <div class="detail-kopf">
      <div class="detail-cover${b.format === 'Hörbuch' ? ' quadrat' : ''}">${renderBuchCover(b)}</div>
      <div>
        <h2 class="detail-titel">${esc(b.titel)}</h2>
        <p class="detail-autor">${esc(b.autor || 'Unbekannter Autor')}</p>
        <div class="detail-tags">
          <span class="tag akzent">${esc(statusLabel(b.status))}</span>
          <span class="tag">${esc(b.format)}</span>
          ${b.band ? `<span class="tag">Band ${esc(b.band)}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="feld">
      <label>Status schnell ändern</label>
      <div class="wahl-zeile">
        ${STATI.map(st => `<button class="chip ${b.status === st ? 'aktiv' : ''}" data-quick-status="${esc(st)}">${esc(statusLabel(st))}</button>`).join('')}
      </div>
    </div>

    ${(() => {
      const f = holeFortschritt(b, lokalFortschritt);
      if (b.status !== 'Am Lesen' && !f) return '';
      const kurz = formatiereFortschrittKurz(b, f);
      const letzteLogs = Array.isArray(f?.log) ? f.log.slice(-3).reverse() : [];
      return `<div class="stat-box detail-ft-box">
        <div class="ziel-kopf">
          <h3>Fortschritt (${kurz.prozent} %)</h3>
          <button type="button" class="chip aktiv" id="btn-detail-fortschritt">Update</button>
        </div>
        <div class="aktuell-stand">
          <span>${esc(kurz.text)}</span>
          <strong>${kurz.prozent} %</strong>
        </div>
        <div class="ft-bar" style="margin-bottom:${letzteLogs.length ? '10px' : '0'}"><div class="ft-bar-fill" style="width:${kurz.prozent}%"></div></div>
        ${letzteLogs.length ? `<div class="ft-log-mini">
          ${letzteLogs.map(item => {
            const lf = formatiereLogEintrag(item);
            return `<div><span>${esc(lf.datum)}</span><span>${esc(lf.stand)}</span><strong>${esc(lf.deltaText)}</strong></div>`;
          }).join('')}
        </div>` : ''}
      </div>`;
    })()}

    <div class="feld">
      <label>Bewertung (1–5 Sterne)</label>
      <div class="sterne-wahl">
        ${[1, 2, 3, 4, 5].map(n => `<button class="stern-btn ${b.bewertung >= n ? 'aktiv' : ''}" data-quick-stern="${n}" aria-label="${n} Sterne">★</button>`).join('')}
        ${b.bewertung ? '<button class="stern-clear" data-quick-stern="0">Leeren</button>' : ''}
      </div>
    </div>

    ${zeilen.length ? `<table class="info-tabelle">${zeilen.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
    ${b.notizen ? `<div class="feld"><label>Notizen</label><div class="notiz-box">${esc(b.notizen)}</div></div>` : ''}

    <div class="btn-zeile">
      <button class="btn-zweit" id="btn-bearbeiten-unten">Bearbeiten</button>
      <button class="btn-gefahr halten" id="btn-loeschen"><span>Löschen (halten)</span></button>
    </div>
  `;

  $('#btn-bearbeiten')?.addEventListener('click', () => oeffneEditor(b, false));
  $('#btn-bearbeiten-unten')?.addEventListener('click', () => oeffneEditor(b, false));
  $('#btn-detail-fortschritt')?.addEventListener('click', () => oeffneFortschritt(b));
  bindeHalten($('#btn-loeschen'), () => loescheEintrag(b));
}

// ---------- Fortschritt-Overlay ----------
function oeffneFortschritt(b) {
  const aktuell = holeFortschritt(b, lokalFortschritt);
  const einheit = aktuell?.einheit || standardEinheit(b);
  const kapitel = Array.isArray(aktuell?.kapitel) ? aktuell.kapitel : [];
  const draft = {
    einheit,
    wert: aktuell ? aktuell.wert : (einheit === 'rest' ? (b.dauerMinuten || dauerZuMin(b.dauer)) : 0),
    gesamtKapitel: aktuell?.gesamtKapitel || kapitel.length || 0,
    kapitel,
    asin: aktuell?.asin || '',
    kapitelLaedt: false,
    kapitelStatus: '',
    gesamtSeiten: b.seiten || '',
    gesamtDauer: b.dauer ? b.dauer.slice(0, 5) : '',
    datum: heuteIso(),
  };
  oeffneOverlay({ typ: 'fortschritt', id: buchId(b), draft }, !overlay);
}

async function ladeHoerbuchKapitelImOverlay(b) {
  if (!cfg?.url || !cfg?.key) {
    overlay.draft.kapitelStatus = 'Bitte zuerst mit der Google-Tabelle verbinden.';
    renderOverlay();
    return;
  }
  overlay.draft.kapitelLaedt = true;
  overlay.draft.kapitelStatus = '';
  renderOverlay();
  try {
    const res = await sucheHoerbuchKapitel(cfg, b);
    if (!overlay || overlay.typ !== 'fortschritt' || overlay.id !== buchId(b)) return;
    if (Array.isArray(res.kapitel) && res.kapitel.length > 0) {
      overlay.draft.kapitel = res.kapitel;
      overlay.draft.gesamtKapitel = res.kapitel.length;
      if (res.asin) overlay.draft.asin = res.asin;
      if (res.cover) overlay.draft.audibleCover = res.cover;
      if (!b.dauer && res.runtimeSec > 0) {
        overlay.draft.gesamtDauer = minZuHm(Math.round(res.runtimeSec / 60));
      }
      overlay.draft.kapitelStatus = `${res.kapitel.length} Kapitel mit exakten Zeiten geladen ✓`;
    } else {
      overlay.draft.kapitelStatus = res.hinweis || 'Keine Kapitelzeiten bei Audible gefunden.';
    }
  } catch (err) {
    if (!overlay || overlay.typ !== 'fortschritt' || overlay.id !== buchId(b)) return;
    overlay.draft.kapitelStatus = err?.message || 'Kapitelzeiten konnten nicht geladen werden.';
  } finally {
    if (overlay && overlay.typ === 'fortschritt' && overlay.id === buchId(b)) {
      overlay.draft.kapitelLaedt = false;
      renderOverlay();
    }
  }
}

function renderFortschrittOverlay() {
  const b = findeBuch(overlay.id);
  if (!b) return schliesseOverlay();
  $('#dtitel').textContent = 'Fortschritt';
  $('#daktion').innerHTML = '';
  const state = holeFortschritt(b, lokalFortschritt);
  $('#dbody').innerHTML = renderFortschrittOverlayHtml(b, state, overlay.draft, renderBuchCover(b, true));
}

async function speichereFortschritt(alsBeendet = false, event = null) {
  const b = findeBuch(overlay.id);
  if (!b) return;
  const draft = overlay.draft;
  const zusatzFelder = {};

  if (draft.gesamtSeiten && !b.seiten) {
    const s = Number(draft.gesamtSeiten) || 0;
    if (s > 0) { b.seiten = s; zusatzFelder.seiten = s; }
  }
  if (draft.gesamtDauer && !b.dauer) {
    const min = hmZuMin(draft.gesamtDauer);
    if (min > 0) {
      const h = String(Math.floor(min / 60)).padStart(2, '0');
      const m = String(min % 60).padStart(2, '0');
      b.dauer = `${h}:${m}:00`;
      b.dauerMinuten = min;
      zusatzFelder.dauer = b.dauer;
    }
  }

  if (draft.audibleCover && b.format === 'Hörbuch' && (!b.cover || b.cover.includes('mzstatic.com'))) {
    b.cover = draft.audibleCover;
    zusatzFelder.cover = draft.audibleCover;
  }
  if (alsBeendet) {
    if (draft.einheit === 'seite' && b.seiten > 0) draft.wert = b.seiten;
    else if (draft.einheit === 'kapitel' && draft.gesamtKapitel > 0) draft.wert = draft.gesamtKapitel;
    else if (draft.einheit === 'zeit' && (b.dauerMinuten || dauerZuMin(b.dauer)) > 0) draft.wert = b.dauerMinuten || dauerZuMin(b.dauer);
    else if (draft.einheit === 'rest') draft.wert = 0;
    else { draft.einheit = 'prozent'; draft.wert = 100; }
  }

  const altState = holeFortschritt(b, lokalFortschritt);
  const neuState = erstelleAktualisiertenFortschritt(b, altState, draft, draft.datum || heuteIso());
  if (alsBeendet) neuState.prozent = 100;

  const jsonStr = JSON.stringify(neuState);
  lokalFortschritt[buchFortschrittSchluessel(b)] = neuState;
  merke('fortschritt', lokalFortschritt);

  const zielStatus = alsBeendet ? 'Beendet' : (b.status === 'Geplant' ? 'Am Lesen' : b.status);
  const buchMitStatus = { ...b, status: zielStatus };
  const felder = {
    ...zusatzFelder,
    fortschritt: jsonStr,
    gehoerteMinuten: berechneGehoerteMinuten(buchMitStatus, neuState),
    geleseneSeiten: berechneGeleseneSeiten(buchMitStatus, neuState),
  };
  if (draft.audibleCover && b.format === 'Hörbuch' && (!b.cover || b.cover.includes('mzstatic.com'))) {
    b.cover = draft.audibleCover;
    zusatzFelder.cover = draft.audibleCover;
  }
  if (alsBeendet) {
    felder.status = 'Beendet';
    if (!b.enddatum) {
      const d = draft.datum || heuteIso();
      felder.enddatum = (b.startdatum && b.startdatum > d) ? b.startdatum : d;
    }
  } else if (b.status === 'Geplant') {
    felder.status = 'Am Lesen';
    if (!b.startdatum) felder.startdatum = draft.datum || heuteIso();
  }

  schliesseOverlay();
  await quickUpdate(b, felder, event);
  if (!alsBeendet && event) funken(event.clientX, event.clientY);
}

async function quickUpdate(b, felder, event) {
  Object.assign(b, felder);
  merke('daten', daten);
  renderOverlay();
  render();
  if (event && felder.status === 'Beendet') funken(event.clientX, event.clientY);

  if (!b.zeile) {
    const tmpId = b._tmpId;
    if (tmpId) {
      const saveIdx = warte.findIndex(j => j.action === 'save' && (j._tmpId === tmpId || j.buch?._tmpId === tmpId));
      // Noch nicht gesendeten save-Job direkt aktualisieren, statt updateFields mit zeile: 0 anzuhängen
      if (saveIdx > 0 || (saveIdx === 0 && !syncLaeuft)) {
        Object.assign(warte[saveIdx].buch, felder);
        merke('warte', warte);
        zeigeMeldung('Gespeichert ✓');
        if (navigator.onLine) await syncWarteschlange();
        return;
      }
      if (saveIdx === 0 && syncLaeuft) {
        await fuehreAktionAus({
          action: 'updateFields',
          jahr: b.jahr,
          zeile: 0,
          _tmpId: tmpId,
          titel: b.titel,
          felder,
        });
        zeigeMeldung('Gespeichert ✓');
        return;
      }
    }
    // Buch hat noch keine Zeilennummer und keinen offenen save-Job -> als save speichern
    await fuehreAktionAus({ action: 'save', buch: { ...b }, _tmpId: b._tmpId });
    zeigeMeldung('Gespeichert ✓');
    return;
  }

  await fuehreAktionAus({
    action: 'updateFields',
    jahr: b.jahr,
    zeile: b.zeile,
    titel: b.titel,
    felder,
  });
  zeigeMeldung('Gespeichert ✓');
}

async function loescheEintrag(b) {
  daten.buecher = daten.buecher.filter(x => x !== b);
  merke('daten', daten);
  schliesseOverlay();
  render();
  zeigeMeldung(`„${b.titel}“ gelöscht.`);

  if (!b.zeile) {
    const tmpId = b._tmpId;
    if (tmpId) {
      const saveIdx = warte.findIndex(j => j.action === 'save' && (j._tmpId === tmpId || j.buch?._tmpId === tmpId));
      if (saveIdx > 0 || (saveIdx === 0 && !syncLaeuft)) {
        // Noch nicht an die Tabelle gesendet -> einfach aus der Warteschlange entfernen
        warte = warte.filter(j => j._tmpId !== tmpId && j.buch?._tmpId !== tmpId);
        merke('warte', warte);
        zeigeSync();
        return;
      }
      if (saveIdx === 0 && syncLaeuft) {
        await fuehreAktionAus({
          action: 'delete',
          jahr: b.jahr,
          zeile: 0,
          _tmpId: tmpId,
          titel: b.titel,
        });
        return;
      }
    }
    return;
  }

  await fuehreAktionAus({
    action: 'delete',
    jahr: b.jahr,
    zeile: b.zeile,
    titel: b.titel,
  });
}

// ---------- Editor (Neu / Bearbeiten + Buchsuche) ----------
function oeffneEditor(buch = null, istNeu = true) {
  const standardJahr = (filterJahr !== 'alle' && filterJahr) || (daten?.jahre && daten.jahre[0]) || String(new Date().getFullYear());
  const kopie = buch ? { releasedatum: '', ...buch } : {
    jahr: standardJahr,
    zeile: 0,
    titel: '',
    autor: '',
    sprecher: '',
    reihe: '',
    band: '',
    format: 'Buch Analog',
    status: 'Am Lesen',
    genre: '',
    sprache: 'Deutsch',
    seiten: '',
    dauer: '',
    laufzeitHinweis: '',
    releasedatum: '',
    startdatum: heuteIso(),
    enddatum: '',
    bewertung: 0,
    notizen: '',
    cover: '',
  };
  oeffneOverlay({ typ: 'editor', buch: kopie, neu: istNeu, suchTreffer: [], suchStatus: '', coverOptionen: [] }, !overlay);
}

function renderEditorOverlay() {
  const b = overlay.buch;
  const jahre = daten?.jahre?.length ? daten.jahre : [String(new Date().getFullYear())];
  $('#dtitel').textContent = overlay.neu ? 'Neues Buch' : 'Bearbeiten';
  $('#daktion').innerHTML = '';

  const min = dauerZuMin(b.dauer);

  $('#dbody').innerHTML = `
    <div class="suche-box">
      <h3>Buchsuche (Titel, Autor oder ISBN)</h3>
      <div class="suche-zeile">
        <input id="buch-suche-q" type="search" placeholder="z. B. Dungeon Crawler Carl oder ISBN …" autocomplete="off">
        <button type="button" class="chip aktiv" id="btn-buch-suche">Suchen</button>
      </div>
      ${b.titel ? `<div class="suche-aktionen">
        <button type="button" class="chip" id="btn-infos-suchen">Fehlende Infos suchen</button>
      </div>` : ''}
      ${overlay.suchStatus ? `<p class="klein" style="margin:8px 0 0">${esc(overlay.suchStatus)}</p>` : ''}
      ${overlay.suchTreffer.length ? `<div class="treffer-liste">
        ${overlay.suchTreffer.map((t, i) => `
          <button type="button" class="treffer-item" data-treffer="${i}">
            ${t.cover ? `<img src="${esc(t.cover)}" alt="" referrerpolicy="no-referrer" data-cover-format="1" class="${t.quelle === 'Apple Hörbücher' ? 'quadrat' : ''}">` : '<div class="liste-thumb">?</div>'}
            <div>
              <div class="tt">${esc(t.titel)}</div>
              <div class="ts">${esc([t.autor, t.seiten ? t.seiten + ' S.' : '', t.genre, t.jahr, t.sprache].filter(Boolean).join(' · '))}</div>
            </div>
          </button>
        `).join('')}
      </div>` : ''}
    </div>

    <form id="buch-form" autocomplete="off">
      <div class="feld">
        <label>Format</label>
        <div class="wahl-zeile">
          ${FORMATE.map(f => `<button type="button" class="chip ${b.format === f ? 'aktiv' : ''}" data-ed-format="${esc(f)}">${esc(f)}</button>`).join('')}
        </div>
      </div>

      <div class="feld">
        <label>Status</label>
        <div class="wahl-zeile">
          ${STATI.map(st => `<button type="button" class="chip ${b.status === st ? 'aktiv' : ''}" data-ed-status="${esc(st)}">${esc(statusLabel(st))}</button>`).join('')}
        </div>
      </div>

      <div class="feld">
        <label for="f-titel">Titel *</label>
        <input id="f-titel" name="titel" required value="${esc(b.titel)}">
      </div>

      <div class="feld">
        <label for="f-autor">Autor</label>
        <input id="f-autor" name="autor" value="${esc(b.autor)}" data-vorschlag="autoren">
      </div>

      <div class="feld">
        <label for="f-sprecher">Sprecher / Übersetzer</label>
        <input id="f-sprecher" name="sprecher" value="${esc(b.sprecher)}" data-vorschlag="sprecher">
      </div>

      <div class="zwei-sp">
        <div class="feld">
          <label for="f-reihe">Reihe</label>
          <input id="f-reihe" name="reihe" value="${esc(b.reihe)}" data-vorschlag="reihen">
        </div>
        <div class="feld">
          <label for="f-band">Band</label>
          <input id="f-band" name="band" value="${esc(b.band)}" placeholder="z. B. 1">
        </div>
      </div>

      <div class="zwei-sp">
        <div class="feld">
          <label for="f-genre">Genre</label>
          <input id="f-genre" name="genre" value="${esc(b.genre)}" data-vorschlag="genres">
        </div>
        <div class="feld">
          <label for="f-sprache">Sprache</label>
          <input id="f-sprache" name="sprache" value="${esc(b.sprache)}" data-vorschlag="sprachen">
        </div>
      </div>

      <div class="zwei-sp">
        <div class="feld">
          <label for="f-seiten">Seitenanzahl</label>
          <input id="f-seiten" name="seiten" type="number" inputmode="numeric" min="0" value="${esc(b.seiten || '')}">
        </div>
        <div class="feld">
          <label for="f-jahr">Jahres-Blatt</label>
          <select id="f-jahr" name="jahr">
            ${jahre.map(j => `<option value="${esc(j)}" ${b.jahr === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="zwei-sp">
        <div class="feld">
          <label for="f-dauer">Dauer (HH:MM:SS)</label>
          <input id="f-dauer" name="dauer" value="${esc(b.dauer)}" placeholder="z. B. 14:24:00">
          <p class="pruef" id="dauer-info">${min ? `≈ ${min} Min. (${(min / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Std.)` : ''}</p>
        </div>
        <div class="feld">
          <label for="f-hinweis">Laufzeit-Hinweis</label>
          <input id="f-hinweis" name="laufzeitHinweis" value="${esc(b.laufzeitHinweis)}" placeholder="Optional">
        </div>
      </div>

      <div class="feld">
        <label for="f-release">Releasedatum</label>
        <input id="f-release" name="releasedatum" type="date" value="${esc(b.releasedatum || '')}">
      </div>

      <div class="zwei-sp datum-sp">
        <div class="feld">
          <label for="f-start">Startdatum</label>
          <div class="heute-zeile">
            <input id="f-start" name="startdatum" type="date" value="${esc(b.startdatum)}">
            <button type="button" class="chip" data-heute="startdatum">Heute</button>
          </div>
        </div>
        <div class="feld">
          <label for="f-ende">Enddatum</label>
          <div class="heute-zeile">
            <input id="f-ende" name="enddatum" type="date" value="${esc(b.enddatum)}" ${b.startdatum ? `min="${esc(b.startdatum)}"` : ''}>
            ${b.startdatum ? '<button type="button" class="chip" id="btn-ende-wie-start">= Start</button>' : ''}
            <button type="button" class="chip" data-heute="enddatum">Heute</button>
          </div>
        </div>
      </div>

      <div class="feld">
        <label>Bewertung (1–5 Sterne)</label>
        <div class="sterne-wahl">
          ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="stern-btn ${b.bewertung >= n ? 'aktiv' : ''}" data-ed-stern="${n}">★</button>`).join('')}
          ${b.bewertung ? '<button type="button" class="stern-clear" data-ed-stern="0">Leeren</button>' : ''}
        </div>
      </div>

      <div class="feld">
        <label for="f-cover">Cover-Bild (URL)</label>
        <div class="heute-zeile">
          <input id="f-cover" name="cover" type="url" value="${esc(b.cover)}" placeholder="Wird automatisch gesucht oder URL einfügen">
          <button type="button" class="chip" id="btn-cover-suchen">Suchen</button>
        </div>
        <div id="cover-vorschau-wrap">${renderCoverVorschau(b.cover, b.format === 'Hörbuch')}</div>
        ${renderCoverAuswahl(overlay.coverOptionen, b.cover, b.format === 'Hörbuch')}
      </div>

      <div class="feld">
        <label for="f-notizen">Notizen</label>
        <textarea id="f-notizen" name="notizen">${esc(b.notizen)}</textarea>
      </div>

      <button type="submit" class="btn-haupt">${overlay.neu ? 'Eintrag speichern' : 'Änderungen speichern'}</button>
    </form>
  `;
}

function merkeEntwurfWennNeu() {
  if (overlay?.typ === 'editor' && overlay.neu) {
    entwurf = { ...overlay.buch };
    merke('entwurf', entwurf);
  }
}

function renderCoverVorschau(url, istQuadrat = false) {
  const sauber = normalisiereCoverUrl(url);
  if (!sauber) return '';
  return `<div class="cover-vorschau"><img src="${esc(sauber)}" alt="Cover" referrerpolicy="no-referrer" data-cover-format="1" class="${istQuadrat ? 'quadrat' : ''}"><button type="button" class="chip" id="btn-cover-weg">Cover entfernen</button></div>`;
}

function renderCoverAuswahl(optionen, aktuellUrl, istQuadrat = false) {
  if (!Array.isArray(optionen) || optionen.length < 2) return '';
  const aktiv = normalisiereCoverUrl(aktuellUrl);
  return `<div class="cover-auswahl-wrap">
    <p class="klein">Cover auswählen (${optionen.length} gefunden):</p>
    <div class="cover-auswahl">
      ${optionen.map(opt => `
        <button type="button" class="cover-opt ${opt.url === aktiv ? 'aktiv' : ''}" data-cover-wahl="${esc(opt.url)}">
          <img src="${esc(opt.url)}" alt="" referrerpolicy="no-referrer" data-cover-opt="1" class="${istQuadrat ? 'quadrat' : ''}">
          <span>${esc([opt.quelle, opt.jahr].filter(Boolean).join(' · ') || 'Cover')}</span>
        </button>
      `).join('')}
    </div>
  </div>`;
}

async function sucheCoverImEditor() {
  if (overlay?.typ !== 'editor') return;
  const b = overlay.buch;
  if (!String(b.titel || '').trim()) {
    zeigeMeldung('Bitte zuerst einen Titel eingeben.', true);
    return;
  }
  const btn = $('#btn-cover-suchen');
  if (btn) { btn.disabled = true; btn.textContent = 'Suche …'; }
  try {
    const gefunden = await sucheCoverAuswahl(b);
    if (overlay?.typ !== 'editor') return;
    const gesehen = new Set();
    const liste = [];
    const aktuell = normalisiereCoverUrl(b.cover);
    if (aktuell) {
      gesehen.add(aktuell);
      liste.push({ url: aktuell, quelle: 'Aktuell', jahr: '' });
    }
    for (const opt of gefunden) {
      if (!opt.url || gesehen.has(opt.url)) continue;
      gesehen.add(opt.url);
      liste.push(opt);
    }
    overlay.coverOptionen = liste;
    if (!gefunden.length) {
      zeigeMeldung('Kein Cover gefunden. Du kannst auch eine Bild-URL einfügen.', true);
    } else if (liste.length === 1) {
      b.cover = liste[0].url;
      merkeEntwurfWennNeu();
      renderOverlay();
      zeigeMeldung('Cover gefunden ✓');
    } else {
      if (!b.cover) b.cover = liste[0].url;
      merkeEntwurfWennNeu();
      renderOverlay();
      zeigeMeldung(`${liste.length} Cover gefunden – tippe dein gewünschtes Cover an.`);
    }
  } finally {
    const b2 = $('#btn-cover-suchen');
    if (b2) { b2.disabled = false; b2.textContent = 'Suchen'; }
  }
}

async function ergaenzeFehlendeInfosImEditor(automatisch = false) {
  if (overlay?.typ !== 'editor') return;
  const b = overlay.buch;
  if (!String(b.titel || '').trim()) {
    if (!automatisch) zeigeMeldung('Bitte zuerst einen Titel eingeben.', true);
    return;
  }
  const btn = $('#btn-infos-suchen');
  if (btn) { btn.disabled = true; btn.textContent = 'Suche Infos …'; }
  if (!automatisch) {
    overlay.suchStatus = 'Suche fehlende Infos …';
    renderOverlay();
  }
  try {
    const erg = await ergaenzeBuchinfos(b);
    if (overlay?.typ !== 'editor' || overlay.buch !== b) return;
    const gefuellt = [];
    if (!b.autor && erg.autor) { b.autor = erg.autor; gefuellt.push('Autor'); }
    if (!b.sprecher && erg.sprecher) { b.sprecher = erg.sprecher; gefuellt.push('Sprecher/Übersetzer'); }
    if (!b.reihe && erg.reihe) { b.reihe = erg.reihe; gefuellt.push('Reihe'); }
    if (!b.band && erg.band) { b.band = erg.band; gefuellt.push('Band'); }
    if (!b.seiten && erg.seiten) { b.seiten = erg.seiten; gefuellt.push('Seitenanzahl'); }
    if (!b.genre && erg.genre) { b.genre = erg.genre; gefuellt.push('Genre'); }
    if (!b.sprache && erg.sprache) { b.sprache = erg.sprache; gefuellt.push('Sprache'); }
    if (!b.releasedatum && erg.releasedatum) { b.releasedatum = erg.releasedatum; gefuellt.push('Releasedatum'); }
    if (!b.cover && erg.cover) { b.cover = erg.cover; gefuellt.push('Cover'); }
    if (overlay.neu && b.format === 'Buch Analog') {
      const g = b.genre || '';
      if (/\bmanga\b/i.test(g) && !/\bcomic\b/i.test(g)) {
        b.format = 'Manga';
        gefuellt.push('Format');
      } else if (/\bcomic/i.test(g) && !/\bmanga\b/i.test(g)) {
        b.format = 'Comic';
        gefuellt.push('Format');
      }
    }

    if (gefuellt.length) {
      overlay.suchStatus = automatisch
        ? `„${b.titel}“ übernommen & ergänzt: ${gefuellt.join(', ')} ✓`
        : `Ergänzt: ${gefuellt.join(', ')} ✓`;
      merkeEntwurfWennNeu();
      renderOverlay();
      if (!automatisch) zeigeMeldung(`Ergänzt: ${gefuellt.join(', ')} ✓`);
    } else {
      overlay.suchStatus = automatisch
        ? `„${b.titel}“ übernommen ✓`
        : 'Keine weiteren Infos in den Buch-Datenbanken gefunden.';
      renderOverlay();
    }
  } catch {
    if (overlay?.typ === 'editor' && overlay.buch === b) {
      overlay.suchStatus = automatisch
        ? `„${b.titel}“ übernommen ✓`
        : 'Suche fehlgeschlagen. Bitte später erneut versuchen.';
      renderOverlay();
    }
  } finally {
    const b2 = $('#btn-infos-suchen');
    if (b2) { b2.disabled = false; b2.textContent = 'Fehlende Infos suchen'; }
  }
}

async function starteBuchsuche() {
  const input = $('#buch-suche-q');
  const q = input?.value.trim();
  if (!q) return;
  overlay.suchStatus = 'Suche …';
  overlay.suchTreffer = [];
  renderOverlay();
  $('#buch-suche-q').value = q;

  const treffer = await sucheBuecher(q, overlay.buch?.format || '');
  if (overlay?.typ !== 'editor') return;
  overlay.suchTreffer = treffer;
  overlay.suchStatus = treffer.length ? `${treffer.length} Treffer – tippe einen an zum Übernehmen:` : 'Nichts gefunden. Probiere Titel + Autor oder ISBN.';
  renderOverlay();
  $('#buch-suche-q').value = q;
}

async function speichereEditorForm(event) {
  event.preventDefault();
  const b = overlay.buch;
  b.titel = String(b.titel || '').trim();
  if (!b.titel) return zeigeMeldung('Bitte einen Titel eingeben.', true);
  b.seiten = Number(b.seiten) || 0;
  b.dauerMinuten = dauerZuMin(b.dauer);
  b.cover = normalisiereCoverUrl(b.cover);

  if (overlay.neu) {
    b._tmpId = neueSyncId();
    if (!daten.jahre.includes(b.jahr)) daten.jahre.unshift(b.jahr);
    daten.buecher.push(b);
    entwurf = null;
    entferne('entwurf');
  } else {
    const ziel = findeBuch(buchId(b));
    if (ziel) Object.assign(ziel, b);
  }

  merke('daten', daten);
  schliesseOverlay();
  render();
  funken();
  zeigeMeldung(`„${b.titel}“ gespeichert ✓`);

  await fuehreAktionAus({ action: 'save', buch: { ...b }, _tmpId: b._tmpId });
  render();
}

// ---------- Einstellungen ----------
function renderEinstOverlay() {
  $('#dtitel').textContent = 'Einstellungen';
  $('#daktion').innerHTML = '';
  $('#dbody').innerHTML = `
    <div class="stat-box">
      <h3>Design</h3>
      <div class="wahl-zeile">
        <button class="chip ${design === '' ? 'aktiv' : ''}" data-design="">System</button>
        <button class="chip ${design === 'light' ? 'aktiv' : ''}" data-design="light">Hell</button>
        <button class="chip ${design === 'dark' ? 'aktiv' : ''}" data-design="dark">Dunkel</button>
        <button class="chip ${design === 'special' ? 'aktiv' : ''}" data-design="special">Special</button>
      </div>
    </div>

    <div class="stat-box">
      <h3>Buch-Ansicht</h3>
      <div class="wahl-zeile drei">
        <button class="chip ${darstellung === 'grid2' ? 'aktiv' : ''}" data-darst="grid2">2 Spalten</button>
        <button class="chip ${darstellung === 'grid3' ? 'aktiv' : ''}" data-darst="grid3">3 Spalten</button>
        <button class="chip ${darstellung === 'liste' ? 'aktiv' : ''}" data-darst="liste">Liste</button>
      </div>
    </div>

    <div class="stat-box">
      <h3>Verbindung</h3>
      ${cfg
        ? `<p class="klein">Verbunden mit Google Sheets ✓<br>${daten?.buecher?.length || 0} Einträge im lokalen Speicher.${warte.length ? `<br>${warte.length} ausstehende Änderung${warte.length > 1 ? 'en' : ''} in der Warteschlange.` : ''}</p>
           ${warte.length ? '<button class="btn-zweit halten" id="btn-warte-leeren" style="margin-bottom:8px"><span>Warteschlange leeren (halten)</span></button>' : ''}
           <button class="btn-gefahr halten" id="btn-trennen"><span>Verbindung trennen (halten)</span></button>`
        : `<p class="klein">Aktuell im Demo-Modus (nicht mit Google Sheets verbunden).</p>
           <button class="btn-haupt" id="btn-jetzt-verbinden">Mit Google Sheets verbinden</button>`}
    </div>

    <p class="klein" style="text-align:center">Leselog Version ${VERSION}</p>
  `;

  bindeHalten($('#btn-warte-leeren'), () => {
    warte = [];
    merke('warte', warte);
    zeigeSync();
    zeigeMeldung('Warteschlange geleert ✓');
    renderOverlay();
  });

  bindeHalten($('#btn-trennen'), () => {
    cfg = null;
    demo = false;
    daten = null;
    warte = [];
    entferne('cfg');
    entferne('demo');
    entferne('daten');
    entferne('warte');
    schliesseOverlay();
    zeigeMeldung('Verbindung getrennt.');
    render();
  });

  $('#btn-jetzt-verbinden')?.addEventListener('click', () => {
    demo = false;
    entferne('demo');
    daten = null;
    entferne('daten');
    schliesseOverlay();
    render();
  });
}

// ---------- Gedrückt-halten-Button (.halten) ----------
function bindeHalten(btn, aktion) {
  if (!btn) return;
  let timer = null;
  const start = e => {
    e.preventDefault();
    btn.classList.add('aktiv');
    timer = setTimeout(() => {
      timer = null;
      btn.classList.remove('aktiv');
      aktion();
    }, 1000);
  };
  const stop = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    btn.classList.remove('aktiv');
  };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
}

// ---------- Autovervollständigung ----------
function zeigeVorschlaege(input) {
  schliesseVorschlaege();
  const gruppe = input.dataset.vorschlag;
  const liste = daten?.vorschlaege?.[gruppe] || [];
  const q = input.value.trim().toLowerCase();
  const treffer = liste.filter(v => !q || v.toLowerCase().includes(q)).slice(0, 6);
  if (!treffer.length || (treffer.length === 1 && treffer[0].toLowerCase() === q)) return;

  const box = document.createElement('div');
  box.className = 'vorschlaege';
  box.innerHTML = treffer.map(v => `<button type="button" data-vorschlag-wert="${esc(v)}">${esc(v)}</button>`).join('');
  input.after(box);
}

function schliesseVorschlaege() {
  document.querySelectorAll('.vorschlaege').forEach(el => el.remove());
}

// ---------- Event-Delegation ----------
$('#btn-neu').addEventListener('click', () => oeffneEditor(null, true));
$('#btn-neuladen').addEventListener('click', () => auffrischen(true));
$('#btn-einst').addEventListener('click', () => oeffneOverlay({ typ: 'einst' }));
$('#zurueck').addEventListener('click', () => schliesseOverlay());

$('#tabbar').addEventListener('click', e => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  tab = btn.dataset.tab;
  render();
});

$('#oben').addEventListener('click', e => {
  const j = e.target.closest('[data-jahr]');
  if (j) { filterJahr = j.dataset.jahr; filterStatMonat = 'alle'; render(); return; }
  const st = e.target.closest('[data-status]');
  if (st) { filterStatus = st.dataset.status; render(); return; }
  const f = e.target.closest('[data-format]');
  if (f) { filterFormat = f.dataset.format; render(); return; }
  if (e.target.closest('#btn-filter')) { filterOffen = !filterOffen; render(); return; }
  if (e.target.closest('#btn-ansicht')) {
    darstellung = darstellung === 'grid2' ? 'grid3' : darstellung === 'grid3' ? 'liste' : 'grid2';
    merke('darstellung', darstellung);
    render();
  }
});

$('#oben').addEventListener('input', e => {
  if (e.target.id === 'suche') {
    suchtext = e.target.value;
    clearTimeout(suchTimer);
    suchTimer = setTimeout(() => renderBuecherListe(), 150);
  }
});

$('#oben').addEventListener('change', e => {
  if (e.target.id === 'sort-wahl') {
    sortierung = e.target.value;
    renderBuecherListe();
  }
});

$('#inhalt').addEventListener('click', e => {
  const updBtn = e.target.closest('[data-update-fortschritt]');
  if (updBtn) {
    e.stopPropagation();
    const b = findeBuch(updBtn.dataset.updateFortschritt);
    if (b) oeffneFortschritt(b);
    return;
  }
  const karte = e.target.closest('[data-oeffne]');
  if (karte) { oeffneOverlay({ typ: 'detail', id: karte.dataset.oeffne }); return; }
  if (e.target.closest('#btn-erstes-neu')) { oeffneEditor(null, true); return; }
  if (e.target.closest('#btn-entwurf-weiter') && entwurf) { oeffneEditor(entwurf, true); return; }
  if (e.target.closest('#btn-entwurf-weg')) { entwurf = null; entferne('entwurf'); render(); return; }
  const sm = e.target.closest('[data-stat-monat]');
  if (sm) {
    filterStatMonat = sm.dataset.statMonat === 'alle' ? 'alle' : Number(sm.dataset.statMonat);
    render();
    return;
  }
  const sa = e.target.closest('[data-stat-ansicht]');
  if (sa) {
    filterStatAnsicht = sa.dataset.statAnsicht === 'kalender' ? 'kalender' : 'kw';
    render();
    return;
  }
  if (e.target.closest('#btn-wrapped')) {
    oeffneWrapped(daten?.buecher || [], filterJahr, lokalFortschritt, filterStatMonat, ziele, filterStatAnsicht);
    return;
  }
  if (e.target.closest('#btn-ziel-edit')) {
    zielEditOffen = !zielEditOffen;
    render();
    if (zielEditOffen) $('#ziel-input')?.focus();
    return;
  }
  if (e.target.closest('#btn-ziel-weg')) {
    delete ziele[filterJahr];
    merke('ziele', ziele);
    zielEditOffen = false;
    render();
    zeigeMeldung('Jahresziel entfernt.');
  }
});

$('#inhalt').addEventListener('change', e => {
  if (e.target.id === 'stat-zeitraum') {
    filterStatMonat = e.target.value === 'alle' ? 'alle' : Number(e.target.value);
    render();
  }
});

$('#inhalt').addEventListener('submit', e => {
  if (e.target.id === 'ziel-form') {
    e.preventDefault();
    const val = Math.max(0, Math.round(Number($('#ziel-input')?.value) || 0));
    if (val > 0) {
      ziele[filterJahr] = val;
      zeigeMeldung(`Jahresziel ${filterJahr}: ${val} Titel gespeichert ✓`);
    } else {
      delete ziele[filterJahr];
      zeigeMeldung('Jahresziel entfernt.');
    }
    merke('ziele', ziele);
    zielEditOffen = false;
    render();
  }
});

$('#dbody').addEventListener('click', e => {
  if (!overlay) return;

  // Detail: schneller Status & Sterne
  const qs = e.target.closest('[data-quick-status]');
  if (qs && overlay.typ === 'detail') {
    const b = findeBuch(overlay.id);
    if (!b) return;
    const neuStatus = qs.dataset.quickStatus;
    const felder = { status: neuStatus };
    if (neuStatus === 'Beendet' && !b.enddatum) {
      const heute = heuteIso();
      felder.enddatum = (b.startdatum && b.startdatum > heute) ? b.startdatum : heute;
    }
    if (neuStatus === 'Am Lesen' && !b.startdatum) felder.startdatum = heuteIso();
    quickUpdate(b, felder, e);
    return;
  }
  const qst = e.target.closest('[data-quick-stern]');
  if (qst && overlay.typ === 'detail') {
    const b = findeBuch(overlay.id);
    if (!b) return;
    quickUpdate(b, { bewertung: Number(qst.dataset.quickStern) }, e);
    return;
  }

  // Fortschritt-Overlay: Einheit, Stepper, Heute, Speichern, Beenden, Log löschen
  if (overlay.typ === 'fortschritt') {
    const b = findeBuch(overlay.id);
    if (!b) return;
    const eh = e.target.closest('[data-ft-einheit]');
    if (eh) {
      const neuE = eh.dataset.ftEinheit;
      if (neuE !== overlay.draft.einheit) {
        overlay.draft.wert = konvertiereWertBeiEinheitWechsel(b, overlay.draft, neuE);
        overlay.draft.einheit = neuE;
        renderOverlay();
      }
      return;
    }
    const stp = e.target.closest('[data-ft-step]');
    if (stp) {
      const diff = Number(stp.dataset.ftStep) || 0;
      let neu = Math.max(0, (Number(overlay.draft.wert) || 0) + diff);
      if (overlay.draft.einheit === 'prozent') neu = Math.min(100, neu);
      if (overlay.draft.einheit === 'seite' && b.seiten > 0) neu = Math.min(b.seiten, neu);
      if (overlay.draft.einheit === 'kapitel' && overlay.draft.gesamtKapitel > 0) neu = Math.min(overlay.draft.gesamtKapitel, neu);
      const dauerMin = b.dauerMinuten || dauerZuMin(b.dauer);
      if ((overlay.draft.einheit === 'zeit' || overlay.draft.einheit === 'rest') && dauerMin > 0) neu = Math.min(dauerMin, neu);
      overlay.draft.wert = neu;
      renderOverlay();
      return;
    }
    if (e.target.closest('#btn-ft-heute')) {
      overlay.draft.datum = heuteIso();
      renderOverlay();
      return;
    }
    if (e.target.closest('#btn-ft-kapitel-laden')) {
      ladeHoerbuchKapitelImOverlay(b);
      return;
    }
    const kapBtn = e.target.closest('[data-ft-kap-idx]');
    if (kapBtn) {
      const idx = Math.max(0, Number(kapBtn.dataset.ftKapIdx) || 0);
      overlay.draft.wert = idx;
      renderOverlay();
      return;
    }
    if (e.target.closest('#btn-ft-speichern')) {
      speichereFortschritt(false, e);
      return;
    }
    if (e.target.closest('#btn-ft-beenden')) {
      speichereFortschritt(true, e);
      return;
    }
    const delLog = e.target.closest('[data-ft-del-log]');
    if (delLog) {
      const idx = Number(delLog.dataset.ftDelLog);
      const st = holeFortschritt(b, lokalFortschritt);
      if (st && Array.isArray(st.log) && idx >= 0 && idx < st.log.length) {
        st.log.splice(idx, 1);
        st.aktualisiert = new Date().toISOString();
        lokalFortschritt[buchFortschrittSchluessel(b)] = st;
        merke('fortschritt', lokalFortschritt);
        quickUpdate(b, { fortschritt: JSON.stringify(st) });
      }
      return;
    }
  }

  // Editor: Format, Status, Sterne, Heute, Buchsuche, Treffer, Cover, Vorschlag
  if (overlay.typ === 'editor') {
    const ef = e.target.closest('[data-ed-format]');
    if (ef) { overlay.buch.format = ef.dataset.edFormat; merkeEntwurfWennNeu(); renderOverlay(); return; }
    const es = e.target.closest('[data-ed-status]');
    if (es) {
      overlay.buch.status = es.dataset.edStatus;
      if (overlay.buch.status === 'Beendet') {
        if (!overlay.buch.enddatum) overlay.buch.enddatum = overlay.buch.startdatum || heuteIso();
        else if (overlay.buch.startdatum && overlay.buch.enddatum < overlay.buch.startdatum) {
          overlay.buch.enddatum = overlay.buch.startdatum;
        }
      }
      merkeEntwurfWennNeu();
      renderOverlay();
      return;
    }
    const est = e.target.closest('[data-ed-stern]');
    if (est) { overlay.buch.bewertung = Number(est.dataset.edStern); merkeEntwurfWennNeu(); renderOverlay(); return; }
    if (e.target.closest('#btn-ende-wie-start') && overlay.buch.startdatum) {
      overlay.buch.enddatum = overlay.buch.startdatum;
      merkeEntwurfWennNeu();
      renderOverlay();
      return;
    }
    const h = e.target.closest('[data-heute]');
    if (h) {
      const feld = h.dataset.heute;
      const altStart = overlay.buch.startdatum;
      const heute = heuteIso();
      overlay.buch[feld] = heute;
      if (feld === 'startdatum') {
        if ((overlay.buch.status === 'Beendet' && (!overlay.buch.enddatum || overlay.buch.enddatum === altStart))
            || (overlay.buch.enddatum && overlay.buch.enddatum < heute)) {
          overlay.buch.enddatum = heute;
        }
      }
      merkeEntwurfWennNeu();
      renderOverlay();
      return;
    }
    if (e.target.closest('#btn-buch-suche')) { starteBuchsuche(); return; }
    if (e.target.closest('#btn-infos-suchen')) { ergaenzeFehlendeInfosImEditor(false); return; }
    if (e.target.closest('#btn-cover-suchen')) { sucheCoverImEditor(); return; }
    if (e.target.closest('#btn-cover-weg')) { overlay.buch.cover = ''; merkeEntwurfWennNeu(); renderOverlay(); return; }
    const cw = e.target.closest('[data-cover-wahl]');
    if (cw) {
      overlay.buch.cover = cw.dataset.coverWahl;
      merkeEntwurfWennNeu();
      renderOverlay();
      zeigeMeldung('Cover ausgewählt ✓');
      return;
    }
    const tr = e.target.closest('[data-treffer]');
    if (tr) {
      const t = overlay.suchTreffer[Number(tr.dataset.treffer)];
      if (t) {
        if (t.titel) overlay.buch.titel = t.titel;
        if (t.autor) overlay.buch.autor = t.autor;
        if (t.sprecher && !overlay.buch.sprecher) overlay.buch.sprecher = t.sprecher;
        if (t.reihe && !overlay.buch.reihe) overlay.buch.reihe = t.reihe;
        if (t.band && !overlay.buch.band) overlay.buch.band = t.band;
        if (t.seiten) overlay.buch.seiten = t.seiten;
        if (t.genre && !overlay.buch.genre) overlay.buch.genre = t.genre;
        if (t.sprache) overlay.buch.sprache = t.sprache;
        if (t.releasedatum) overlay.buch.releasedatum = t.releasedatum;
        if (t.cover) overlay.buch.cover = t.cover;
        overlay.coverOptionen = Array.isArray(t.coverOptionen) ? [...t.coverOptionen] : (t.cover ? [{ url: t.cover, quelle: t.quelle || '', jahr: t.jahr || '' }] : []);
        if (overlay.neu && overlay.buch.format === 'Buch Analog') {
          const g = t.genre || '';
          if (t.quelle === 'Apple Hörbücher') overlay.buch.format = 'Hörbuch';
          else if (/\bmanga\b/i.test(g) && !/\bcomic\b/i.test(g)) overlay.buch.format = 'Manga';
          else if (/\bcomic/i.test(g) && !/\bmanga\b/i.test(g)) overlay.buch.format = 'Comic';
        }
        overlay.suchTreffer = [];
        const fehltInfos = !overlay.buch.seiten || !overlay.buch.sprecher || !overlay.buch.genre || !overlay.buch.cover || !overlay.buch.autor || !overlay.buch.releasedatum;
        overlay.suchStatus = fehltInfos
          ? `„${t.titel}“ übernommen – suche fehlende Infos …`
          : `„${t.titel}“ übernommen ✓`;
        merkeEntwurfWennNeu();
        renderOverlay();

        if (fehltInfos) {
          ergaenzeFehlendeInfosImEditor(true);
        }
      }
      return;
    }
    const vw = e.target.closest('[data-vorschlag-wert]');
    if (vw) {
      const box = vw.closest('.vorschlaege');
      const input = box?.previousElementSibling;
      if (input) {
        input.value = vw.dataset.vorschlagWert;
        overlay.buch[input.name] = input.value;
        merkeEntwurfWennNeu();
      }
      schliesseVorschlaege();
      return;
    }
  }

  // Einstellungen: Design & Darstellung
  const dg = e.target.closest('[data-design]');
  if (dg) { setzeDesign(dg.dataset.design, dg); return; }
  const dr = e.target.closest('[data-darst]');
  if (dr) { darstellung = dr.dataset.darst; merke('darstellung', darstellung); renderOverlay(); render(); }
});

$('#dbody').addEventListener('input', e => {
  if (overlay?.typ === 'fortschritt') {
    const b = findeBuch(overlay.id);
    if (!b) return;
    const t = e.target;
    const aktualisiereLive = (mitInput = false, mitSlider = false) => {
      const pct = berechneProzent(b, overlay.draft);
      const fill = $('#dbody .ft-bar-fill');
      const pctEl = $('#dbody .ft-pct');
      const spct = $('#ft-slider-pct');
      const unter = $('#ft-unter');
      if (fill) fill.style.width = pct + '%';
      if (pctEl) pctEl.textContent = pct + ' %';
      if (spct) spct.textContent = pct + ' %';
      if (unter) unter.textContent = unterZeileText(b, overlay.draft);
      if (mitInput) {
        const inp = $('#ft-wert-input');
        if (inp) {
          inp.value = (overlay.draft.einheit === 'zeit' || overlay.draft.einheit === 'rest')
            ? minZuHm(overlay.draft.wert)
            : String(Math.round(Number(overlay.draft.wert) || 0));
        }
      }
      if (mitSlider) {
        const sl = $('#ft-slider');
        if (sl) {
          const cfg = sliderKonfig(b, overlay.draft);
          sl.max = String(cfg.max);
          sl.value = String(cfg.val);
        }
      }
    };

    if (t.id === 'ft-slider') {
      const v = Math.max(0, Number(t.value) || 0);
      if (overlay.draft.einheit === 'rest') {
        const max = Number(t.max) || 0;
        overlay.draft.wert = Math.max(0, max - v);
      } else {
        overlay.draft.wert = v;
      }
      aktualisiereLive(true, false);
    } else if (t.id === 'ft-wert-input') {
      if (overlay.draft.einheit === 'zeit' || overlay.draft.einheit === 'rest') {
        overlay.draft.wert = hmZuMin(t.value);
      } else {
        overlay.draft.wert = Math.max(0, Number(t.value) || 0);
      }
      aktualisiereLive(false, true);
    } else if (t.id === 'ft-gesamt-kap') {
      overlay.draft.gesamtKapitel = Math.max(0, Number(t.value) || 0);
      aktualisiereLive(false, true);
    } else if (t.id === 'ft-gesamt-seiten') {
      overlay.draft.gesamtSeiten = t.value;
    } else if (t.id === 'ft-gesamt-dauer') {
      overlay.draft.gesamtDauer = t.value;
    } else if (t.id === 'ft-datum') {
      overlay.draft.datum = t.value;
    }
    return;
  }
  if (overlay?.typ !== 'editor') return;
  const t = e.target;
  if (t.name && t.name in overlay.buch) {
    const altWert = overlay.buch[t.name];
    overlay.buch[t.name] = t.value;
    if (t.name === 'startdatum') {
      const endeInput = $('#f-ende');
      if (endeInput) endeInput.min = t.value || '';
      if (t.value && (
        (overlay.buch.status === 'Beendet' && (!overlay.buch.enddatum || overlay.buch.enddatum === altWert))
        || (overlay.buch.enddatum && overlay.buch.enddatum < t.value)
      )) {
        overlay.buch.enddatum = t.value;
        if (endeInput) endeInput.value = t.value;
      }
    }
    merkeEntwurfWennNeu();
    if (t.name === 'dauer') {
      const min = dauerZuMin(t.value);
      const info = $('#dauer-info');
      if (info) info.textContent = min ? `≈ ${min} Min. (${(min / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Std.)` : '';
    }
    if (t.name === 'cover') {
      const wrap = $('#cover-vorschau-wrap');
      if (wrap) wrap.innerHTML = renderCoverVorschau(t.value, overlay.buch.format === 'Hörbuch');
    }
  }
  if (t.dataset?.vorschlag) zeigeVorschlaege(t);
});

$('#dbody').addEventListener('focusin', e => {
  if (e.target.dataset?.vorschlag) zeigeVorschlaege(e.target);
});

$('#dbody').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'buch-suche-q') {
    e.preventDefault();
    starteBuchsuche();
  }
});

$('#dbody').addEventListener('submit', e => {
  if (e.target.id === 'buch-form') speichereEditorForm(e);
});

document.addEventListener('click', e => {
  if (!e.target.closest('.feld')) schliesseVorschlaege();
});

// Cover-Format (quadratisch vs. hochkant) anhand der echten Bildmaße anpassen
document.addEventListener('load', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  if (!img.dataset?.coverId && !img.dataset?.coverFormat) return;
  if (!img.naturalWidth || !img.naturalHeight) return;
  const istQuadrat = (img.naturalWidth / img.naturalHeight) >= 0.85;
  const rahmen = img.closest('.cover-box, .detail-cover, .liste-thumb, .aktuell-cover, .ft-thumb') || img;
  rahmen.classList.toggle('quadrat', istQuadrat);
}, true);

// Fehlerhafte Cover-Bilder automatisch durch den Platzhalter ersetzen
document.addEventListener('error', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  if (img.dataset?.coverOpt === '1') {
    img.closest('.cover-opt')?.remove();
    return;
  }
  if (!img.dataset?.coverId) return;
  const b = findeBuch(img.dataset.coverId) || { titel: img.alt || '', autor: '', format: '' };
  const klein = img.dataset.coverKlein === '1';
  const tpl = document.createElement('template');
  tpl.innerHTML = renderCoverPlatzhalter(b, klein);
  img.replaceWith(tpl.content);
}, true);

// Tastatur & Zurück-Geste am Handy
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && overlay) {
    if (document.querySelector('.vorschlaege')) schliesseVorschlaege();
    else schliesseOverlay();
  }
});

addEventListener('popstate', () => {
  if (overlay) schliesseOverlay(true);
});

// ---------- Start ----------
setzeDesign(design);
pruefeLinkHash().then(neuVerbunden => {
  if (!neuVerbunden) {
    render();
    if (cfg) auffrischen(false);
  }
});

addEventListener('online', () => { syncWarteschlange(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && cfg) auffrischen(false);
});
setInterval(() => { if (warte.length) syncWarteschlange(); }, 60000);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(r => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update(); });
  }).catch(() => {});
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!overlay) location.reload();
    });
  }
}
