// Leselog – Jahres- & Monatsstatistik (passend zum Tabellenblatt „Zusammenfassung“ + Jahresziel & Monats-Details).

import { normalisiereCoverUrl } from './api.js';
import { holeFortschritt, berechneGehoerteMinuten, berechneGeleseneSeiten, minZuHm } from './fortschritt.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });
const kurzZahl = n => {
  const v = Number(n || 0);
  if (!v) return '';
  if (v >= 1000) return (v / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + 'k';
  return String(Math.round(v));
};

const FORMATE = ['Buch Analog', 'Buch Digital', 'Hörbuch', 'Comic', 'Manga'];
const MONATE = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONAT_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONAT_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function monatVonBuch(b, lokalFortschritt) {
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

export function renderStatistik(buecher, jahr, optionen = {}) {
  const { ziele = {}, zielEditOffen = false, lokalFortschritt = {}, monat = 'alle' } = optionen;
  const jahrListe = jahr === 'alle' ? buecher : buecher.filter(b => b.jahr === jahr);
  const istMonat = jahr !== 'alle' && monat !== 'alle' && Number(monat) >= 1 && Number(monat) <= 12;
  const monatNr = istMonat ? Number(monat) : 0;

  // Für Monats-Chips: welche Monate im gewählten Jahr Daten haben
  const hatMonatDaten = Array(12).fill(false);
  jahrListe.forEach(b => {
    if (b.status !== 'Beendet' && b.status !== 'Am Lesen') return;
    const m = monatVonBuch(b, lokalFortschritt);
    if (m >= 1 && m <= 12) hatMonatDaten[m - 1] = true;
  });

  const liste = istMonat
    ? jahrListe.filter(b => monatVonBuch(b, lokalFortschritt) === monatNr)
    : jahrListe;
  const beendet = liste.filter(b => b.status === 'Beendet');
  const amLesen = liste.filter(b => b.status === 'Am Lesen');

  const nachFormat = Object.fromEntries(FORMATE.map(f => [f, beendet.filter(b => b.format === f).length]));
  const maxFormat = Math.max(1, ...Object.values(nachFormat));

  const autoren = new Set(beendet.map(b => b.autor.trim()).filter(Boolean)).size;
  const seitenBeendet = beendet
    .filter(b => b.format !== 'Hörbuch')
    .reduce((s, b) => s + (b.seiten || 0), 0);
  const seitenLaufend = amLesen
    .filter(b => b.format !== 'Hörbuch')
    .reduce((s, b) => s + berechneGeleseneSeiten(b, holeFortschritt(b, lokalFortschritt)), 0);
  const seitenBuecherManga = seitenBeendet + seitenLaufend;

  const hoerbuchMinBeendet = beendet
    .filter(b => b.format === 'Hörbuch')
    .reduce((s, b) => s + (b.dauerMinuten || 0), 0);
  const hoerbuchMinLaufend = amLesen
    .filter(b => b.format === 'Hörbuch')
    .reduce((s, b) => s + berechneGehoerteMinuten(b, holeFortschritt(b, lokalFortschritt)), 0);
  const hoerbuchMin = hoerbuchMinBeendet + hoerbuchMinLaufend;
  const hoerbuchStd = hoerbuchMin / 60;

  const bewertet = beendet.filter(b => b.bewertung > 0);
  const schnitt = bewertet.length
    ? bewertet.reduce((s, b) => s + b.bewertung, 0) / bewertet.length
    : 0;

  // Rekorde (Seiten für Buch/Comic/Manga + Dauer für Hörbuch)
  const buecherMitSeiten = beendet.filter(b => b.seiten > 0 && (b.format === 'Buch Analog' || b.format === 'Buch Digital'));
  const comicMitSeiten = beendet.filter(b => b.seiten > 0 && b.format === 'Comic');
  const mangaMitSeiten = beendet.filter(b => b.seiten > 0 && b.format === 'Manga');
  const hoerbuecherMitDauer = beendet.filter(b => b.format === 'Hörbuch' && (b.dauerMinuten || 0) > 0);
  const laengstesBuch = buecherMitSeiten.reduce((a, b) => (!a || b.seiten > a.seiten ? b : a), null);
  const kuerzestesBuch = buecherMitSeiten.reduce((a, b) => (!a || b.seiten < a.seiten ? b : a), null);
  const laengsterComic = comicMitSeiten.reduce((a, b) => (!a || b.seiten > a.seiten ? b : a), null);
  const kuerzesterComic = comicMitSeiten.reduce((a, b) => (!a || b.seiten < a.seiten ? b : a), null);
  const laengsterManga = mangaMitSeiten.reduce((a, b) => (!a || b.seiten > a.seiten ? b : a), null);
  const kuerzesterManga = mangaMitSeiten.reduce((a, b) => (!a || b.seiten < a.seiten ? b : a), null);
  const laengstesHoerbuch = hoerbuecherMitDauer.reduce((a, b) => (!a || b.dauerMinuten > a.dauerMinuten ? b : a), null);
  const kuerzestesHoerbuch = hoerbuecherMitDauer.reduce((a, b) => (!a || b.dauerMinuten < a.dauerMinuten ? b : a), null);

  // Monatsverteilung nach Enddatum (Anzahl, Seiten, Hörminuten)
  const proMonat = Array(12).fill(0);
  const seitenProMonat = Array(12).fill(0);
  const hoerMinProMonat = Array(12).fill(0);
  beendet.forEach(b => {
    const m = b.enddatum ? Number(b.enddatum.slice(5, 7)) : 0;
    if (m >= 1 && m <= 12) {
      proMonat[m - 1]++;
      if (b.format === 'Hörbuch') {
        hoerMinProMonat[m - 1] += (b.dauerMinuten || 0);
      } else {
        seitenProMonat[m - 1] += (b.seiten || 0);
      }
    }
  });
  amLesen.forEach(b => {
    const f = holeFortschritt(b, lokalFortschritt);
    const letztesDatum = (f?.log?.length ? f.log[f.log.length - 1]?.d : '') || b.startdatum || '';
    const m = letztesDatum ? Number(letztesDatum.slice(5, 7)) : 0;
    if (m >= 1 && m <= 12) {
      if (b.format === 'Hörbuch') {
        hoerMinProMonat[m - 1] += berechneGehoerteMinuten(b, f);
      } else {
        seitenProMonat[m - 1] += berechneGeleseneSeiten(b, f);
      }
    }
  });
  const maxMonat = Math.max(1, ...proMonat);
  const maxSeitenMonat = Math.max(1, ...seitenProMonat);
  const maxHoerMinMonat = Math.max(1, ...hoerMinProMonat);
  const hatSeitenMonat = seitenProMonat.some(v => v > 0);
  const hatHoerMonat = hoerMinProMonat.some(v => v > 0);

  // Top-Genres & Top-Autoren
  const zaehle = (arr) => {
    const map = new Map();
    arr.forEach(x => {
      const k = String(x || '').trim();
      if (k) map.set(k, (map.get(k) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };
  const topGenres = zaehle(beendet.flatMap(b => b.genre.split('/').map(s => s.trim())));
  const topAutoren = zaehle(beendet.map(b => b.autor));

  // Aktive Lesetage & längster Streak (aus Start-/Enddatum + Fortschritts-Logbuch)
  const tageSet = new Set();
  liste.forEach(b => {
    if (b.startdatum) tageSet.add(b.startdatum);
    if (b.enddatum) tageSet.add(b.enddatum);
    const f = holeFortschritt(b, lokalFortschritt);
    if (f?.log?.length) {
      f.log.forEach(e => {
        if (e.d && (jahr === 'alle' || e.d.startsWith(jahr))) tageSet.add(e.d);
      });
    }
  });
  const sortierteTage = [...tageSet].sort();
  let besterStreak = 0;
  let aktStreak = 0;
  let prevMs = null;
  sortierteTage.forEach(iso => {
    const ms = new Date(iso + 'T00:00:00').getTime();
    if (isNaN(ms)) return;
    if (prevMs !== null && Math.round((ms - prevMs) / 86400000) === 1) {
      aktStreak++;
    } else {
      aktStreak = 1;
    }
    if (aktStreak > besterStreak) besterStreak = aktStreak;
    prevMs = ms;
  });

  // Sterne-Verteilung (5★ bis 1★)
  const sterneGesamt = Math.max(1, bewertet.length);
  const sterneVerteilung = [5, 4, 3, 2, 1].map(s => {
    const n = bewertet.filter(b => Math.round(b.bewertung) === s).length;
    return { sterne: s, n, pct: bewertet.length ? Math.round((n / sterneGesamt) * 100) : 0 };
  });

  // Ø Lesedauer pro beendetem Titel (Startdatum → Enddatum)
  const leseTageListe = beendet.map(b => {
    if (!b.startdatum || !b.enddatum) return null;
    const a = new Date(b.startdatum + 'T00:00:00');
    const c = new Date(b.enddatum + 'T00:00:00');
    if (isNaN(a.getTime()) || isNaN(c.getTime()) || c < a) return null;
    return Math.max(1, Math.round((c - a) / 86400000) + 1);
  }).filter(Boolean);
  const schnittTage = leseTageListe.length
    ? leseTageListe.reduce((s, v) => s + v, 0) / leseTageListe.length
    : 0;

  // Genre-Donut (SVG)
  const genreGesamt = topGenres.reduce((s, [, n]) => s + n, 0) || 1;
  const donutUmfang = 2 * Math.PI * 36;
  let donutOffset = 0;
  const donutSegmente = topGenres.map(([name, n], idx) => {
    const anteil = n / genreGesamt;
    const laenge = anteil * donutUmfang;
    const seg = { name, n, pct: Math.round(anteil * 100), laenge, offset: donutOffset, idx };
    donutOffset += laenge;
    return seg;
  });

  const titel = jahr === 'alle'
    ? 'Alle Jahre'
    : istMonat
      ? `${MONAT_LANG[monatNr - 1]} ${jahr}`
      : 'Jahresübersicht ' + jahr;

  const monatsLeisteHtml = jahr !== 'alle' ? `
    <div class="stat-monat-leiste" aria-label="Zeitraum wählen">
      <button type="button" class="chip ${!istMonat ? 'aktiv' : ''}" data-stat-monat="alle">Ganzes Jahr</button>
      ${MONAT_KURZ.map((lbl, idx) => {
        const nr = idx + 1;
        const aktiv = istMonat && monatNr === nr;
        const leer = !hatMonatDaten[idx];
        return `<button type="button" class="chip ${aktiv ? 'aktiv' : ''}${leer && !aktiv ? ' stat-monat-leer' : ''}" data-stat-monat="${nr}">${lbl}</button>`;
      }).join('')}
    </div>
  ` : '';

  // Jahresziel (im Jahresmodus: Gesamtstand; im Monatsmodus: kumulativer Stand bis Ende des Monats)
  const aktuellesZiel = jahr !== 'alle' ? Number(ziele[jahr] || 0) : 0;
  const kumuliertBisMonat = istMonat
    ? jahrListe.filter(b => {
        if (b.status !== 'Beendet') return false;
        const m = monatVonBuch(b, lokalFortschritt);
        return m >= 1 && m <= monatNr;
      }).length
    : beendet.length;
  const zielStand = istMonat ? kumuliertBisMonat : beendet.length;
  const zielPct = aktuellesZiel > 0 ? Math.min(100, Math.round((zielStand / aktuellesZiel) * 100)) : 0;
  const zielRest = aktuellesZiel > 0 ? Math.max(0, aktuellesZiel - zielStand) : 0;
  const ringUmfang = 2 * Math.PI * 30;
  const ringOffset = ringUmfang - (zielPct / 100) * ringUmfang;

  const zielBoxHtml = jahr !== 'alle' ? `
    <div class="stat-box ziel-box">
      <div class="ziel-kopf">
        <h3>${istMonat ? `Jahresziel ${esc(jahr)} (bis ${esc(MONAT_LANG[monatNr - 1])})` : `Jahresziel ${esc(jahr)}`}</h3>
        <button type="button" class="chip" id="btn-ziel-edit">${aktuellesZiel ? 'Ändern' : 'Ziel setzen'}</button>
      </div>
      ${zielEditOffen ? `
        <form id="ziel-form" class="ziel-form">
          <input id="ziel-input" type="number" inputmode="numeric" min="0" max="999" value="${esc(aktuellesZiel || '')}" placeholder="z. B. 100">
          <button type="submit" class="chip aktiv">Speichern</button>
          ${aktuellesZiel ? '<button type="button" class="chip" id="btn-ziel-weg">Löschen</button>' : ''}
        </form>
      ` : aktuellesZiel > 0 ? `
        <div class="ziel-inhalt">
          <div class="ziel-ring" aria-label="${zielPct} Prozent erreicht">
            <svg viewBox="0 0 72 72">
              <circle class="ziel-spur" cx="36" cy="36" r="30"></circle>
              <circle class="ziel-wert" cx="36" cy="36" r="30" stroke-dasharray="${ringUmfang.toFixed(1)}" stroke-dashoffset="${ringOffset.toFixed(1)}"></circle>
            </svg>
            <span class="ziel-ring-txt">${zielPct}%</span>
          </div>
          <div class="ziel-text">
            <div class="ziel-haupt"><strong>${zahl(zielStand)}</strong> / ${zahl(aktuellesZiel)} Bücher${istMonat ? ` <span class="klein">(+${zahl(beendet.length)} im ${esc(MONAT_KURZ[monatNr - 1])})</span>` : ''}</div>
            <div class="klein">${zielRest > 0 ? `Noch ${zahl(zielRest)} bis zum Ziel` : 'Jahresziel erreicht! 🎉'}</div>
          </div>
        </div>
      ` : `
        <p class="klein" style="margin:0">Lege fest, wie viele Bücher, Hörbücher, Comics &amp; Manga du ${esc(jahr)} schaffen möchtest (z. B. 100).</p>
      `}
    </div>
  ` : '';

  if (!beendet.length && !amLesen.length) {
    return `${monatsLeisteHtml}${zielBoxHtml}<div class="leer">
      <p><strong>${esc(titel)}</strong></p>
      <p class="klein">${istMonat ? 'Keine beendeten oder laufenden Titel in diesem Monat.' : 'Noch keine beendeten Bücher in diesem Zeitraum.'}</p>
    </div>`;
  }

  const monatTitelListeHtml = istMonat ? `
    <div class="stat-box">
      <h3>Titel im ${esc(MONAT_LANG[monatNr - 1])} <span class="klein">(${zahl(beendet.length + amLesen.length)})</span></h3>
      <div class="stat-monat-liste">
        ${[...beendet, ...amLesen].map(b => {
          const url = normalisiereCoverUrl(b.cover);
          const istHb = b.format === 'Hörbuch';
          const f = holeFortschritt(b, lokalFortschritt);
          let umfang = '';
          if (istHb) {
            const min = berechneGehoerteMinuten(b, f);
            umfang = b.status === 'Beendet' ? `${minZuHm(min)} Std.` : `${minZuHm(min)} gehört`;
          } else {
            const s = berechneGeleseneSeiten(b, f);
            umfang = s ? (b.status === 'Beendet' ? `${zahl(s)} S.` : `${zahl(s)} S. gelesen`) : '';
          }
          return `<div class="stat-monat-item">
            <div class="stat-monat-cov${istHb ? ' quadrat' : ''}">
              ${url ? `<img src="${esc(url)}" alt="${esc(b.titel)}" loading="lazy" referrerpolicy="no-referrer">` : `<span>${esc(b.titel.slice(0, 12))}</span>`}
            </div>
            <div class="stat-monat-info">
              <div class="stat-monat-titel">${esc(b.titel)}</div>
              <div class="klein">${esc(b.format)}${umfang ? ' · ' + esc(umfang) : ''}${b.status === 'Am Lesen' ? ' · Am Lesen' : ''}</div>
            </div>
            <div class="stat-monat-meta">${b.bewertung ? `${b.bewertung} ★` : ''}</div>
          </div>`;
        }).join('')}
      </div>
    </div>
  ` : '';

  return `
    ${monatsLeisteHtml}
    ${(beendet.length || (istMonat && amLesen.length)) ? `
      <button type="button" class="wrapped-banner" id="btn-wrapped">
        <div class="wrapped-banner-txt">
          <span class="wrapped-kicker">${istMonat ? 'LESELOG MONATS-RÜCKBLICK' : 'LESELOG RÜCKBLICK'}</span>
          <strong>${jahr === 'alle' ? 'Dein Gesamt-Rückblick' : istMonat ? `Dein ${esc(MONAT_LANG[monatNr - 1])} ${esc(jahr)}` : 'Dein Lesejahr ' + esc(jahr)} ansehen &amp; teilen →</strong>
        </div>
        <span class="wrapped-badge">${zahl(beendet.length)} Titel</span>
      </button>
    ` : ''}

    <div class="abschnitt-kopf">
      <h2>${esc(titel)}</h2>
      <span class="klein">${amLesen.length ? amLesen.length + ' am Lesen / Hören' : ''}</span>
    </div>

    <div class="kpi-grid">
      <div class="kpi akzent">
        <div class="kpi-wert">${zahl(beendet.length)}</div>
        <div class="kpi-label">Beendet gesamt</div>
      </div>
      <div class="kpi">
        <div class="kpi-wert">${zahl(seitenBuecherManga)}</div>
        <div class="kpi-label">Seiten${seitenLaufend > 0 ? ' (inkl. laufend)' : ' (Bücher, Comic &amp; Manga)'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-wert">${dez(hoerbuchStd)} h</div>
        <div class="kpi-label">Hörbücher (${zahl(hoerbuchMin)} Min.${hoerbuchMinLaufend > 0 ? ', inkl. laufend' : ''})</div>
      </div>
      <div class="kpi">
        <div class="kpi-wert">${zahl(autoren)}</div>
        <div class="kpi-label">Eindeutige Autoren${schnitt ? ' · Ø ' + dez(schnitt) + ' ★' : ''}${schnittTage ? ' · Ø ' + dez(schnittTage) + ' T.' : ''}</div>
      </div>
    </div>

    ${zielBoxHtml}

    <div class="stat-box">
      <h3>Nach Format (Beendet)</h3>
      ${FORMATE.map(f => {
        const n = nachFormat[f];
        const pct = Math.round((n / maxFormat) * 100);
        return `<div class="balken-zeile">
          <div class="balken-kopf"><span>${esc(f)}</span><strong>${zahl(n)}</strong></div>
          <div class="balken-spur"><div class="balken-fuell ${n > 0 ? 'akzent' : ''}" style="width:${n ? Math.max(4, pct) : 0}%"></div></div>
        </div>`;
      }).join('')}
    </div>

    ${monatTitelListeHtml}

    ${!istMonat ? `
    <div class="stat-box">
      <h3>Beendet pro Monat</h3>
      <div class="monat-chart">
        ${proMonat.map((n, i) => {
          const h = n ? Math.max(10, Math.round((n / maxMonat) * 68)) : 2;
          return `<div class="monat-sp">
            <span class="monat-zahl">${n || ''}</span>
            <div class="monat-bar ${n ? 'voll' : ''}" style="height:${h}px"></div>
            <span class="monat-lbl">${MONATE[i]}</span>
          </div>`;
        }).join('')}
      </div>
    </div>

    ${hatSeitenMonat ? `
      <div class="stat-box">
        <h3>Seiten pro Monat <span class="klein">(${zahl(seitenBuecherManga)} S.)</span></h3>
        <div class="monat-chart">
          ${seitenProMonat.map((n, i) => {
            const h = n ? Math.max(10, Math.round((n / maxSeitenMonat) * 68)) : 2;
            return `<div class="monat-sp">
              <span class="monat-zahl">${kurzZahl(n)}</span>
              <div class="monat-bar ${n ? 'voll' : ''}" style="height:${h}px"></div>
              <span class="monat-lbl">${MONATE[i]}</span>
            </div>`;
          }).join('')}
        </div>
      </div>
    ` : ''}

    ${hatHoerMonat ? `
      <div class="stat-box">
        <h3>Hörbuch-Stunden pro Monat <span class="klein">(${dez(hoerbuchStd)} h)</span></h3>
        <div class="monat-chart">
          ${hoerMinProMonat.map((min, i) => {
            const std = min / 60;
            const h = min ? Math.max(10, Math.round((min / maxHoerMinMonat) * 68)) : 2;
            return `<div class="monat-sp">
              <span class="monat-zahl">${min ? dez(std, 0) + 'h' : ''}</span>
              <div class="monat-bar ${min ? 'voll' : ''}" style="height:${h}px"></div>
              <span class="monat-lbl">${MONATE[i]}</span>
            </div>`;
          }).join('')}
        </div>
      </div>
    ` : ''}
    ` : ''}

    <div class="stat-box">
      <h3>Rekorde</h3>
      <table class="info-tabelle" style="margin:0;border-top:0">
        <tr><th>Längstes Buch</th><td>${laengstesBuch ? `${zahl(laengstesBuch.seiten)} S. <span class="klein">(${esc(laengstesBuch.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzestes Buch</th><td>${kuerzestesBuch ? `${zahl(kuerzestesBuch.seiten)} S. <span class="klein">(${esc(kuerzestesBuch.titel)})</span>` : '–'}</td></tr>
        <tr><th>Längster Manga</th><td>${laengsterManga ? `${zahl(laengsterManga.seiten)} S. <span class="klein">(${esc(laengsterManga.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzester Manga</th><td>${kuerzesterManga ? `${zahl(kuerzesterManga.seiten)} S. <span class="klein">(${esc(kuerzesterManga.titel)})</span>` : '–'}</td></tr>
        <tr><th>Längster Comic</th><td>${laengsterComic ? `${zahl(laengsterComic.seiten)} S. <span class="klein">(${esc(laengsterComic.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzester Comic</th><td>${kuerzesterComic ? `${zahl(kuerzesterComic.seiten)} S. <span class="klein">(${esc(kuerzesterComic.titel)})</span>` : '–'}</td></tr>
        <tr><th>Längstes Hörbuch</th><td>${laengstesHoerbuch ? `${minZuHm(laengstesHoerbuch.dauerMinuten)} Std. <span class="klein">(${esc(laengstesHoerbuch.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzestes Hörbuch</th><td>${kuerzestesHoerbuch ? `${minZuHm(kuerzestesHoerbuch.dauerMinuten)} Std. <span class="klein">(${esc(kuerzestesHoerbuch.titel)})</span>` : '–'}</td></tr>
      </table>
    </div>

    ${(schnittTage > 0 || sortierteTage.length > 0) ? `
      <div class="stat-box">
        <h3>Leserhythmus</h3>
        <div class="rhythmus-grid">
          <div>
            <strong>${zahl(sortierteTage.length)}</strong>
            <span class="klein">Aktive Tage</span>
          </div>
          <div>
            <strong>${zahl(besterStreak)} ${besterStreak === 1 ? 'Tag' : 'Tage'}</strong>
            <span class="klein">Längster Streak</span>
          </div>
          <div>
            <strong>${schnittTage ? dez(schnittTage) + ' T.' : '–'}</strong>
            <span class="klein">Ø pro Titel</span>
          </div>
        </div>
      </div>
    ` : ''}

    ${bewertet.length ? `
      <div class="stat-box">
        <h3>Bewertungen <span class="klein">(Ø ${dez(schnitt)} ★)</span></h3>
        <div class="sterne-liste">
          ${sterneVerteilung.map(st => `
            <div class="sterne-zeile">
              <span class="sterne-lbl">${'★'.repeat(st.sterne)}<span class="sterne-leer">${'☆'.repeat(5 - st.sterne)}</span></span>
              <div class="balken-spur"><div class="balken-fuell ${st.n > 0 ? 'akzent' : ''}" style="width:${st.pct}%"></div></div>
              <strong class="sterne-pct">${st.pct} %</strong>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${topGenres.length ? `<div class="stat-box">
      <h3>Top Genres</h3>
      <div class="donut-wrap">
        <div class="donut-ring">
          <svg viewBox="0 0 100 100" aria-label="Genre-Verteilung">
            <circle class="donut-spur" cx="50" cy="50" r="36"></circle>
            ${donutSegmente.map(s => `
              <circle class="donut-seg donut-c-${s.idx}" cx="50" cy="50" r="36"
                stroke-dasharray="${Math.max(1, s.laenge - 2).toFixed(2)} ${(donutUmfang - Math.max(1, s.laenge - 2)).toFixed(2)}"
                stroke-dashoffset="${(-s.offset).toFixed(2)}"></circle>
            `).join('')}
          </svg>
          <div class="donut-mitte">
            <span class="klein">Meist</span>
            <strong>${esc(topGenres[0][0].slice(0, 12))}</strong>
          </div>
        </div>
        <div class="donut-legende">
          ${donutSegmente.map(s => `
            <div class="donut-leg-item">
              <span class="donut-dot donut-bg-${s.idx}"></span>
              <span class="donut-leg-name">${esc(s.name)}</span>
              <strong>${s.pct} %</strong>
            </div>
          `).join('')}
        </div>
      </div>
    </div>` : ''}

    ${topAutoren.length ? `<div class="stat-box">
      <h3>Meistgelesene Autoren</h3>
      ${topAutoren.map(([a, n]) => `
        <div class="balken-zeile">
          <div class="balken-kopf"><span>${esc(a)}</span><strong>${n}</strong></div>
          <div class="balken-spur"><div class="balken-fuell" style="width:${Math.round((n / topAutoren[0][1]) * 100)}%"></div></div>
        </div>
      `).join('')}
    </div>` : ''}
  `;
}
