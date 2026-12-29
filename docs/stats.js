// Leselog – Statistik-Dashboard nach Canva-Entwurf (Bisher Jahr + Monatsansicht mit KW-Vergleich & Lesekalender).

import { holeFortschritt, berechneGehoerteMinuten, berechneGeleseneSeiten } from './fortschritt.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });

export const kurzSeiten = n => {
  const v = Math.round(Number(n || 0));
  if (v >= 1000) return (v / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'k';
  return String(v);
};

export const MONAT_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const MONAT_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function monatVonBuch(b, lokalFortschritt) {
  if (b.status === 'Beendet') {
    const d = b.enddatum || b.startdatum || '';
    const m = d ? Number(d.slice(5, 7)) : 0;
    return (m >= 1 && m <= 12) ? m : 0;
  }
  const f = holeFortschritt(b, lokalFortschritt);
  const d = (f?.log?.length ? f.log[f.log.length - 1]?.d : '') || b.startdatum || '';
  const m = d ? Number(d.slice(5, 7)) : 0;
  return (m >= 1 && m <= 12) ? m : 0;
}

export function isoKalenderwoche(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function datumZuIso(jahr, monat, tag) {
  return `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`;
}

function berechneStreakAusTagen(tageSet) {
  const sortiert = [...tageSet].sort();
  let bester = 0;
  let akt = 0;
  let prev = null;
  for (const iso of sortiert) {
    const ms = new Date(iso + 'T00:00:00').getTime();
    if (isNaN(ms)) continue;
    if (prev !== null && Math.round((ms - prev) / 86400000) === 1) akt++;
    else akt = 1;
    if (akt > bester) bester = akt;
    prev = ms;
  }
  return bester;
}

function sammleAktiveTageFuerListe(buecherListe, lokalFortschritt, zielJahr, zielMonat = 0) {
  const gelesenTage = new Set();
  const gehoertTage = new Set();
  const alleTage = new Set();

  const passtDatum = iso => {
    if (!iso || iso.length < 10) return false;
    if (zielJahr !== 'alle' && !iso.startsWith(String(zielJahr) + '-')) return false;
    if (zielMonat > 0 && Number(iso.slice(5, 7)) !== zielMonat) return false;
    return true;
  };

  const merkeTag = (iso, istHb) => {
    if (!passtDatum(iso)) return;
    alleTage.add(iso);
    if (istHb) gehoertTage.add(iso);
    else gelesenTage.add(iso);
  };

  buecherListe.forEach(b => {
    if (b.status !== 'Beendet' && b.status !== 'Am Lesen') return;
    const istHb = b.format === 'Hörbuch';
    const f = holeFortschritt(b, lokalFortschritt);
    if (b.startdatum && b.enddatum && b.enddatum >= b.startdatum) {
      const s = new Date(b.startdatum + 'T00:00:00');
      const e = new Date(b.enddatum + 'T00:00:00');
      const diff = Math.min(60, Math.round((e - s) / 86400000));
      for (let i = 0; i <= diff; i++) {
        const cur = new Date(s.getTime() + i * 86400000);
        merkeTag(datumZuIso(cur.getFullYear(), cur.getMonth() + 1, cur.getDate()), istHb);
      }
    } else {
      if (b.startdatum) merkeTag(b.startdatum, istHb);
      if (b.enddatum) merkeTag(b.enddatum, istHb);
    }
    if (f?.log?.length) {
      f.log.forEach(e => {
        if (e.d) merkeTag(e.d, istHb);
      });
    }
  });

  return { gelesenTage, gehoertTage, alleTage };
}

// Gemeinsame Daten-Berechnung für In-App-Statistik UND Export-Bild
export function berechneDashboardDaten(buecher, jahr, lokalFortschritt = {}, monat = 'alle', ziele = {}) {
  const jahrListe = jahr === 'alle' ? buecher : buecher.filter(b => b.jahr === jahr);
  const istMonat = jahr !== 'alle' && monat !== 'alle' && Number(monat) >= 1 && Number(monat) <= 12;
  const monatNr = istMonat ? Number(monat) : 0;

  const liste = istMonat
    ? jahrListe.filter(b => monatVonBuch(b, lokalFortschritt) === monatNr)
    : jahrListe;
  const beendet = liste.filter(b => b.status === 'Beendet');
  const amLesen = liste.filter(b => b.status === 'Am Lesen');

  const jahresZiel = jahr !== 'alle' ? Number(ziele?.[jahr] || 0) : 0;

  // Seiten & Hörbuch-Minuten (inkl. laufender Titel im Zeitraum)
  const seiten = beendet
    .filter(b => b.format !== 'Hörbuch')
    .reduce((s, b) => s + (b.seiten || 0), 0)
    + amLesen
      .filter(b => b.format !== 'Hörbuch')
      .reduce((s, b) => s + berechneGeleseneSeiten(b, holeFortschritt(b, lokalFortschritt)), 0);

  const hoerMin = beendet
    .filter(b => b.format === 'Hörbuch')
    .reduce((s, b) => s + (b.dauerMinuten || 0), 0)
    + amLesen
      .filter(b => b.format === 'Hörbuch')
      .reduce((s, b) => s + berechneGehoerteMinuten(b, holeFortschritt(b, lokalFortschritt)), 0);
  const hoerStd = hoerMin / 60;

  // Streak: im Monat der Streak dieses Monats; im Jahr der höchste Monats-Streak
  const tageInfo = sammleAktiveTageFuerListe(liste, lokalFortschritt, jahr, istMonat ? monatNr : 0);
  let streak = 0;
  if (istMonat) {
    streak = berechneStreakAusTagen(tageInfo.alleTage);
  } else {
    for (let m = 1; m <= 12; m++) {
      const mTage = sammleAktiveTageFuerListe(jahrListe, lokalFortschritt, jahr, m);
      const st = berechneStreakAusTagen(mTage.alleTage);
      if (st > streak) streak = st;
    }
    if (!streak) streak = berechneStreakAusTagen(tageInfo.alleTage);
  }

  // Durchschnittlich gehörte Stunden pro aktivem Hörtag (bzw. pro Tag im Zeitraum)
  const hoerTageAnzahl = tageInfo.gehoertTage.size;
  const hoerStdProTag = hoerTageAnzahl > 0 ? hoerStd / hoerTageAnzahl : 0;

  // Format-Zähler
  const anzahlManga = beendet.filter(b => b.format === 'Manga').length;
  const anzahlComics = beendet.filter(b => b.format === 'Comic').length;
  const anzahlHoerbuecher = beendet.filter(b => b.format === 'Hörbuch').length;
  const anzahlBuecherPrint = beendet.filter(b => b.format === 'Buch Analog' || b.format === 'Buch Digital').length;

  // Seiten pro Monat (für das 12-Monats-Balkendiagramm in „Bisher 2027“)
  const seitenProMonat = Array(12).fill(0);
  jahrListe.forEach(b => {
    if (b.format === 'Hörbuch') return;
    const m = monatVonBuch(b, lokalFortschritt);
    if (m < 1 || m > 12) return;
    if (b.status === 'Beendet') seitenProMonat[m - 1] += (b.seiten || 0);
    else if (b.status === 'Am Lesen') seitenProMonat[m - 1] += berechneGeleseneSeiten(b, holeFortschritt(b, lokalFortschritt));
  });
  let maxSeitenMonat = 0;
  let staerksterMonatIdx = -1;
  seitenProMonat.forEach((v, i) => {
    if (v > maxSeitenMonat) { maxSeitenMonat = v; staerksterMonatIdx = i; }
  });

  // Kalenderwochen-Vergleich & Lesekalender (für Monatsmodus)
  let kwZeilen = [];
  let kalender = null;
  if (istMonat) {
    const jahrNum = Number(jahr);
    const tageImMonat = new Date(jahrNum, monatNr, 0).getDate();
    const ersterWochentag = (new Date(jahrNum, monatNr - 1, 1).getDay() + 6) % 7; // Mo=0..So=6

    // Alle eindeutigen KWs dieses Monats in Reihenfolge
    const kwMap = new Map();
    for (let tag = 1; tag <= tageImMonat; tag++) {
      const kw = isoKalenderwoche(new Date(jahrNum, monatNr - 1, tag));
      if (!kwMap.has(kw)) kwMap.set(kw, { kw, label: `KW ${String(kw).padStart(2, '0')}`, seiten: 0, hoerMin: 0 });
    }

    // Seiten & Hörminuten den KWs des Monats zuordnen
    liste.forEach(b => {
      if (b.status !== 'Beendet' && b.status !== 'Am Lesen') return;
      const f = holeFortschritt(b, lokalFortschritt);
      const refIso = (b.status === 'Beendet' ? (b.enddatum || b.startdatum) : ((f?.log?.length ? f.log[f.log.length - 1]?.d : '') || b.startdatum)) || '';
      const d = refIso ? new Date(refIso + 'T00:00:00') : null;
      const kw = (d && !isNaN(d.getTime())) ? isoKalenderwoche(d) : [...kwMap.keys()][0];
      const eintrag = kwMap.get(kw) || [...kwMap.values()][0];
      if (!eintrag) return;
      if (b.format === 'Hörbuch') {
        eintrag.hoerMin += (b.status === 'Beendet' ? (b.dauerMinuten || 0) : berechneGehoerteMinuten(b, f));
      } else {
        eintrag.seiten += (b.status === 'Beendet' ? (b.seiten || 0) : berechneGeleseneSeiten(b, f));
      }
    });
    kwZeilen = [...kwMap.values()].map(k => ({ ...k, hoerStd: k.hoerMin / 60 }));

    // Lesekalender: jeder Tag 1..tageImMonat -> 'beides' | 'gelesen' | 'gehoert' | 'leer'
    const tage = [];
    for (let tag = 1; tag <= tageImMonat; tag++) {
      const iso = datumZuIso(jahrNum, monatNr, tag);
      const gel = tageInfo.gelesenTage.has(iso);
      const geh = tageInfo.gehoertTage.has(iso);
      const typ = (gel && geh) ? 'beides' : gel ? 'gelesen' : geh ? 'gehoert' : 'leer';
      tage.push({ tag, iso, typ });
    }
    kalender = {
      tageImMonat,
      ersterWochentag,
      tage,
    };
  }

  return {
    jahr,
    istMonat,
    monatNr,
    monatName: istMonat ? MONAT_LANG[monatNr - 1] : '',
    zeitraumLabel: jahr === 'alle'
      ? 'Alle Jahre'
      : istMonat
        ? `${String(monatNr).padStart(2, '0')}/${jahr}`
        : `Bisher ${jahr}`,
    beendetAnzahl: beendet.length,
    amLesenAnzahl: amLesen.length,
    jahresZiel,
    seiten,
    hoerMin,
    hoerStd,
    hoerStdProTag,
    streak,
    anzahlManga,
    anzahlComics,
    anzahlHoerbuecher,
    anzahlBuecherPrint,
    seitenProMonat,
    maxSeitenMonat: Math.max(1, maxSeitenMonat),
    staerksterMonatIdx,
    kwZeilen,
    kalender,
  };
}

export function renderStatistik(buecher, jahr, optionen = {}) {
  const { ziele = {}, zielEditOffen = false, lokalFortschritt = {}, monat = 'alle', monatAnsicht = 'kw' } = optionen;
  const d = berechneDashboardDaten(buecher, jahr, lokalFortschritt, monat, ziele);

  const dropdownHtml = jahr !== 'alle' ? `
    <label class="st-drop-wrap${d.istMonat ? ' st-drop-monat' : ''}" aria-label="Zeitraum wählen">
      <select id="stat-zeitraum" class="st-drop">
        <option value="alle" ${!d.istMonat ? 'selected' : ''}>Bisher ${esc(jahr)}</option>
        ${MONAT_LANG.map((name, i) => {
          const nr = i + 1;
          const lbl = `${String(nr).padStart(2, '0')}/${jahr}`;
          return `<option value="${nr}" ${d.istMonat && d.monatNr === nr ? 'selected' : ''}>${esc(lbl)} · ${esc(name)}</option>`;
        }).join('')}
      </select>
    </label>
  ` : `<span class="st-drop-statisch">Alle Jahre</span>`;

  // ---------- MONATSANSICHT (01/2027 – 12/2027) nach neuem Canva-Entwurf ----------
  if (d.istMonat) {
    const maxKwSeiten = Math.max(1, ...d.kwZeilen.map(k => k.seiten));
    const maxKwHoer = Math.max(0.1, ...d.kwZeilen.map(k => k.hoerStd));

    const kwHtml = `
      <div class="st-kw-grid st-monat-kw">
        <div class="st-card st-m-box">
          <div class="st-card-titel">Gelesen</div>
          <div class="st-card-sub">Seiten pro Woche</div>
          <div class="st-kw-liste">
            ${d.kwZeilen.map(k => {
              const pct = k.seiten > 0 ? Math.max(10, Math.round((k.seiten / maxKwSeiten) * 100)) : 6;
              return `<div class="st-kw-row">
                <span class="st-kw-lbl top">${esc(k.label)}</span>
                <div class="st-kw-track">
                  <div class="st-kw-bar st-bar-m-gelesen" style="width:${pct}%"></div>
                </div>
                <span class="st-kw-val">${k.seiten > 0 ? esc(kurzSeiten(k.seiten)) : '0'}</span>
              </div>`;
            }).join('')}
          </div>
        </div>
        <div class="st-card st-m-box">
          <div class="st-card-titel st-right">Gehört</div>
          <div class="st-card-sub st-right">Stunden pro Woche</div>
          <div class="st-kw-liste">
            ${d.kwZeilen.map(k => {
              const pct = k.hoerStd > 0 ? Math.max(10, Math.round((k.hoerStd / maxKwHoer) * 100)) : 6;
              return `<div class="st-kw-row reverse">
                <span class="st-kw-val st-right">${k.hoerStd > 0 ? esc(dez(k.hoerStd) + ' Std') : '0 Std'}</span>
                <div class="st-kw-track reverse">
                  <div class="st-kw-bar st-bar-m-gehoert" style="width:${pct}%"></div>
                </div>
                <span class="st-kw-lbl st-right top">${esc(k.label)}</span>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    const kal = d.kalender;
    const leerVorne = Array.from({ length: kal.ersterWochentag }, () => '<div class="st-kal-tag leer-platz"></div>').join('');
    const kalHtml = `
      <div class="st-card st-m-box">
        <div class="st-kal-kopf">
          <div>
            <div class="st-card-titel">Lesekalender</div>
            <div class="st-card-sub">${esc(d.monatName)} ${esc(jahr)} · ${kal.tageImMonat} Tage</div>
          </div>
          <div class="st-kal-legende">
            <span><i class="st-dot gelesen"></i>Gelesen</span>
            <span><i class="st-dot gehoert"></i>Gehört</span>
            <span><i class="st-dot beides"></i>Beides</span>
          </div>
        </div>
        <div class="st-kal-wochen">
          ${WOCHENTAGE.map(w => `<span>${w}</span>`).join('')}
        </div>
        <div class="st-kal-grid">
          ${leerVorne}
          ${kal.tage.map(t => `<div class="st-kal-tag ${t.typ}">${t.tag}</div>`).join('')}
        </div>
      </div>
    `;

    return `
      <div class="st-monat-wrap">
        <div class="st-kopf-mitte">
          ${dropdownHtml}
        </div>

        <div class="st-grid-3">
          <button type="button" class="st-card st-m-box st-card-btn" id="btn-ziel-edit" title="Jahresziel bearbeiten">
            <div class="st-lbl">Gelesene Bücher</div>
            <div class="st-val st-m-rot">${zahl(d.beendetAnzahl)}${d.jahresZiel > 0 ? `<span class="st-m-slash">/${zahl(d.jahresZiel)}</span>` : ''}</div>
          </button>
          <div class="st-card st-m-box">
            <div class="st-lbl">Seiten gelesen</div>
            <div class="st-val st-m-rot">${esc(kurzSeiten(d.seiten))}</div>
          </div>
          <div class="st-card st-m-box">
            <div class="st-lbl">Streak</div>
            <div class="st-val st-m-rot">${zahl(d.streak)} <span class="st-val-unit">Tage</span></div>
          </div>
        </div>

        ${zielEditOffen ? `
          <div class="st-card st-m-box st-ziel-edit">
            <form id="ziel-form" class="ziel-form">
              <label for="ziel-input" class="st-lbl" style="margin:0">Jahresziel ${esc(jahr)}:</label>
              <input id="ziel-input" type="number" inputmode="numeric" min="0" max="999" value="${esc(d.jahresZiel || '')}" placeholder="z. B. 100">
              <button type="submit" class="chip aktiv">Speichern</button>
              ${d.jahresZiel ? '<button type="button" class="chip" id="btn-ziel-weg">Löschen</button>' : ''}
            </form>
          </div>
        ` : ''}

        <div class="st-grid-2">
          <div class="st-card st-m-box">
            <div class="st-lbl">Hörbücher gehört</div>
            <div class="st-val st-m-rot">${dez(d.hoerStd)} Std.</div>
          </div>
          <div class="st-card st-m-box">
            <div class="st-lbl">Im Ø gehört pro Tag</div>
            <div class="st-val st-m-rot">${dez(d.hoerStdProTag)} Std.</div>
          </div>
        </div>

        <div class="st-grid-4">
          <div class="st-card st-m-box">
            <div class="st-lbl">Hörbücher</div>
            <div class="st-val st-m-rot st-val-big">${zahl(d.anzahlHoerbuecher)}</div>
          </div>
          <div class="st-card st-m-box">
            <div class="st-lbl">Bücher</div>
            <div class="st-val st-m-rot st-val-big">${zahl(d.anzahlBuecherPrint)}</div>
          </div>
          <div class="st-card st-m-box">
            <div class="st-lbl">Manga</div>
            <div class="st-val st-m-rot st-val-big">${zahl(d.anzahlManga)}</div>
          </div>
          <div class="st-card st-m-box">
            <div class="st-lbl">Comics</div>
            <div class="st-val st-m-rot st-val-big">${zahl(d.anzahlComics)}</div>
          </div>
        </div>

        <div class="st-ansicht-bar">
          <div class="st-seg">
            <button type="button" class="st-seg-btn ${monatAnsicht === 'kw' ? 'aktiv' : ''}" data-stat-ansicht="kw">KW-Vergleich</button>
            <button type="button" class="st-seg-btn ${monatAnsicht === 'kalender' ? 'aktiv' : ''}" data-stat-ansicht="kalender">Lesekalender</button>
          </div>
          <button type="button" class="st-export-chip" id="btn-wrapped">Als Bild teilen ↗</button>
        </div>

        ${monatAnsicht === 'kalender' ? kalHtml : kwHtml}
      </div>
    `;
  }

  // ---------- GESAMTANSICHT (Bisher 2027 – bleibt vorerst unverändert) ----------
  const mittelHtml = `
    <div class="st-card st-card-neutral st-chart-card">
      <div class="st-card-kopf">
        <div>
          <div class="st-card-titel">Seiten gelesen</div>
          <div class="st-card-sub">${jahr === 'alle' ? 'Gesamt' : 'Dieses Jahr'}</div>
        </div>
        <button type="button" class="st-export-chip" id="btn-wrapped">Als Bild teilen ↗</button>
      </div>
      <div class="st-monat-chart">
        ${d.seitenProMonat.map((val, i) => {
          const h = val > 0 ? Math.max(16, Math.round((val / d.maxSeitenMonat) * 124)) : 6;
          const top = i === d.staerksterMonatIdx && val > 0;
          return `<div class="st-m-sp">
            <span class="st-m-val">${val > 0 ? esc(kurzSeiten(val)) : ''}</span>
            <div class="st-m-bar ${top ? 'top' : val > 0 ? 'aktiv' : ''}" style="height:${h}px"></div>
            <span class="st-m-lbl ${top ? 'top' : ''}">${MONAT_KURZ[i]}</span>
          </div>`;
        }).join('')}
      </div>
    </div>
  `;

  return `
    <div class="st-kopf">
      <h2 class="st-titel">STATS</h2>
      ${dropdownHtml}
    </div>

    <div class="st-grid-3">
      <button type="button" class="st-card st-card-a st-card-btn" id="btn-ziel-edit" title="Jahresziel bearbeiten">
        <div class="st-lbl">Gelesene Bücher</div>
        <div class="st-val">${zahl(d.beendetAnzahl)}${d.jahresZiel > 0 ? ` <span class="st-val-sub">von ${zahl(d.jahresZiel)}</span>` : ''}</div>
      </button>
      <div class="st-card st-card-b">
        <div class="st-lbl">Seiten gelesen</div>
        <div class="st-val">${esc(kurzSeiten(d.seiten))}</div>
      </div>
      <div class="st-card st-card-c">
        <div class="st-lbl">Streak</div>
        <div class="st-val">${zahl(d.streak)} <span class="st-val-unit">Tage</span></div>
      </div>
    </div>

    ${zielEditOffen && jahr !== 'alle' ? `
      <div class="st-card st-card-neutral st-ziel-edit">
        <form id="ziel-form" class="ziel-form">
          <label for="ziel-input" class="st-lbl" style="margin:0">Jahresziel ${esc(jahr)}:</label>
          <input id="ziel-input" type="number" inputmode="numeric" min="0" max="999" value="${esc(d.jahresZiel || '')}" placeholder="z. B. 100">
          <button type="submit" class="chip aktiv">Speichern</button>
          ${d.jahresZiel ? '<button type="button" class="chip" id="btn-ziel-weg">Löschen</button>' : ''}
        </form>
      </div>
    ` : ''}

    <div class="st-grid-2">
      <div class="st-card st-card-b">
        <div class="st-lbl">Hörbücher gehört</div>
        <div class="st-val">${dez(d.hoerStd)} Std.</div>
      </div>
      <div class="st-card st-card-neutral">
        <div class="st-lbl">Im Ø gehört pro Tag</div>
        <div class="st-val">${dez(d.hoerStdProTag)} Std.</div>
      </div>
    </div>

    ${mittelHtml}

    <div class="st-grid-3">
      <div class="st-card st-card-a">
        <div class="st-lbl">Anzahl Manga</div>
        <div class="st-val st-val-big">${zahl(d.anzahlManga)}</div>
      </div>
      <div class="st-card st-card-neutral">
        <div class="st-lbl">Anzahl Comics</div>
        <div class="st-val st-val-big">${zahl(d.anzahlComics)}</div>
      </div>
      <div class="st-card st-card-c">
        <div class="st-lbl">Anzahl Hörbücher</div>
        <div class="st-val st-val-big">${zahl(d.anzahlHoerbuecher)}</div>
      </div>
    </div>
  `;
}
