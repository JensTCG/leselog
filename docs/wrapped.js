// Leselog – Jahresrückblick („Wrapped“) mit Story-Folien, Bild-Export (PNG) & Teilen.

import { normalisiereCoverUrl } from './api.js';
import { holeFortschritt, berechneGehoerteMinuten, berechneGeleseneSeiten } from './fortschritt.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });

const MONAT_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONAT_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONAT_BUCH = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

let aktiverContainer = null;
let keyHandler = null;

const FORMATE_KURZ = [
  ['Buch Analog', 'Bücher (Analog)', 'Buch (Analog)'],
  ['Buch Digital', 'Bücher (Digital)', 'Buch (Digital)'],
  ['Hörbuch', 'Hörbücher', 'Hörbuch'],
  ['Comic', 'Comics', 'Comic'],
  ['Manga', 'Manga', 'Manga'],
];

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

function berechneDaten(alleBuecher, jahr, lokalFortschritt, monat = 'alle') {
  const jahrListe = jahr === 'alle' ? alleBuecher : alleBuecher.filter(b => b.jahr === jahr);
  const istMonat = jahr !== 'alle' && monat !== 'alle' && Number(monat) >= 1 && Number(monat) <= 12;
  const monatNr = istMonat ? Number(monat) : 0;
  const liste = istMonat
    ? jahrListe.filter(b => monatVonBuch(b, lokalFortschritt) === monatNr)
    : jahrListe;
  const beendet = liste.filter(b => b.status === 'Beendet');
  const angefangen = liste.filter(b => b.status === 'Am Lesen');

  const formatTeile = [];
  FORMATE_KURZ.forEach(([fmt, plural, singular]) => {
    const n = beendet.filter(b => b.format === fmt).length;
    if (n > 0) formatTeile.push(`${n} ${n === 1 ? singular : plural}`);
  });
  const formatZeile = formatTeile.join(' · ');

  const seiten = beendet
    .filter(b => b.format !== 'Hörbuch')
    .reduce((s, b) => s + (b.seiten || 0), 0)
    + angefangen
      .filter(b => b.format !== 'Hörbuch')
      .reduce((s, b) => s + berechneGeleseneSeiten(b, holeFortschritt(b, lokalFortschritt)), 0);
  const blaetter = Math.round(seiten / 2);
  const stapelCm = Math.max(1, Math.round(blaetter * 0.01 * 10) / 10);

  const hoerMin = beendet
    .filter(b => b.format === 'Hörbuch')
    .reduce((s, b) => s + (b.dauerMinuten || 0), 0)
    + angefangen
      .filter(b => b.format === 'Hörbuch')
      .reduce((s, b) => s + berechneGehoerteMinuten(b, holeFortschritt(b, lokalFortschritt)), 0);
  const hoerStd = hoerMin / 60;

  // Monate (nach Enddatum)
  const monateBuecher = Array.from({ length: 12 }, () => []);
  const monateSeiten = Array(12).fill(0);
  const monateMin = Array(12).fill(0);
  beendet.forEach(b => {
    const m = b.enddatum ? Number(b.enddatum.slice(5, 7)) : 0;
    if (m >= 1 && m <= 12) {
      monateBuecher[m - 1].push(b);
      if (b.format === 'Hörbuch') monateMin[m - 1] += (b.dauerMinuten || 0);
      else monateSeiten[m - 1] += (b.seiten || 0);
    }
  });

  // Stärkster Monat (nach Anzahl beendeter Bücher, bei Gleichstand nach Seiten + Hörminuten)
  let besterMonatIdx = -1;
  let besterScore = -1;
  for (let i = 0; i < 12; i++) {
    const n = monateBuecher[i].length;
    if (!n) continue;
    const score = n * 100000 + monateSeiten[i] + monateMin[i];
    if (score > besterScore) {
      besterScore = score;
      besterMonatIdx = i;
    }
  }

  // Genres
  const genreMap = new Map();
  beendet.forEach(b => {
    const teile = String(b.genre || '').split('/').map(s => s.trim()).filter(Boolean);
    teile.forEach(g => {
      if (!genreMap.has(g)) genreMap.set(g, []);
      genreMap.get(g).push(b);
    });
  });
  const topGenres = [...genreMap.entries()]
    .map(([name, items]) => ({ name, anzahl: items.length, items }))
    .sort((a, b) => b.anzahl - a.anzahl);
  const gesamtGenreTreffer = topGenres.reduce((s, g) => s + g.anzahl, 0) || 1;

  // Autoren
  const autorMap = new Map();
  beendet.forEach(b => {
    const a = String(b.autor || '').trim();
    if (!a) return;
    if (!autorMap.has(a)) autorMap.set(a, []);
    autorMap.get(a).push(b);
  });
  const topAutoren = [...autorMap.entries()]
    .map(([name, items]) => {
      const bew = items.filter(x => x.bewertung > 0);
      const schnitt = bew.length ? bew.reduce((s, x) => s + x.bewertung, 0) / bew.length : 0;
      return { name, anzahl: items.length, items, schnitt };
    })
    .sort((a, b) => b.anzahl - a.anzahl || b.schnitt - a.schnitt);

  // Bewertungsschnitt
  const bewertet = beendet.filter(b => b.bewertung > 0);
  const schnitt = bewertet.length
    ? bewertet.reduce((s, b) => s + b.bewertung, 0) / bewertet.length
    : 0;

  // Aktive Lesetage aus Start-/Enddaten + Fortschritts-Logbuch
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

  // Top-Cover für Zusammenfassung (beste Bewertung zuerst, dann neueste; falls keine beendet, laufende)
  const coverQuelle = beendet.length ? beendet : angefangen;
  const topCoverBuecher = coverQuelle
    .slice()
    .sort((a, b) => (b.bewertung || 0) - (a.bewertung || 0) || (b.enddatum || '').localeCompare(a.enddatum || ''))
    .slice(0, 5);

  const jahrTitel = jahr === 'alle'
    ? 'ALLE JAHRE'
    : istMonat
      ? `${MONAT_LANG[monatNr - 1].toUpperCase()} ${jahr}`
      : String(jahr);

  return {
    jahr,
    istMonat,
    monatNr,
    monatName: istMonat ? MONAT_LANG[monatNr - 1] : '',
    jahrTitel,
    beendet,
    angefangen,
    alleSichtbar: [...beendet, ...angefangen],
    formatZeile,
    seiten,
    blaetter,
    stapelCm,
    hoerMin,
    hoerStd,
    monateBuecher,
    monateSeiten,
    monateMin,
    besterMonatIdx,
    topGenres,
    gesamtGenreTreffer,
    topAutoren,
    schnitt,
    lesetage: tageSet.size,
    topCoverBuecher,
  };
}

function miniCoverHtml(b, klasse = '') {
  const url = normalisiereCoverUrl(b.cover);
  const q = b.format === 'Hörbuch' ? ' quadrat' : '';
  if (url) {
    return `<div class="wr-cover${q} ${klasse}"><img src="${esc(url)}" alt="${esc(b.titel)}" referrerpolicy="no-referrer"></div>`;
  }
  return `<div class="wr-cover wr-cover-ph${q} ${klasse}"><span>${esc(b.titel)}</span></div>`;
}

function baueFolien(d) {
  const folien = [];

  // 1. Intro
  folien.push({
    id: 'intro',
    stil: 'wr-s-intro',
    render: () => `
      <div class="wr-collage">
        ${d.alleSichtbar.slice(0, 12).map(b => miniCoverHtml(b, 'wr-col-item')).join('')}
      </div>
      <div class="wr-intro-text">
        <div class="wr-brand">LESELOG</div>
        <div class="wr-big-title">${d.istMonat ? 'MONATS-RÜCKBLICK' : 'RÜCKBLICK'}<br>${esc(d.jahrTitel)}</div>
        <p class="wr-sub">${zahl(d.beendet.length)} beendete Titel${d.angefangen.length ? ` · ${zahl(d.angefangen.length)} aktuell aktiv` : ''}${d.formatZeile ? `<br>${esc(d.formatZeile)}` : ''}</p>
      </div>
    `,
  });

  // 2. Seiten gelesen
  if (d.seiten > 0) {
    const striche = Math.min(28, Math.max(8, Math.round(d.seiten / 250)));
    folien.push({
      id: 'seiten',
      stil: 'wr-s-seiten',
      render: () => `
        <div class="wr-kicker">LESELEISTUNG</div>
        <div class="wr-stat-num">${zahl(d.seiten)}</div>
        <div class="wr-stat-lbl">Seiten gelesen.</div>
        <div class="wr-stapel-wrap">
          <div class="wr-lineal"><span>${dez(d.stapelCm)} cm</span></div>
          <div class="wr-stapel">
            ${Array.from({ length: striche }, () => '<div class="wr-blatt"></div>').join('')}
          </div>
        </div>
        <p class="wr-sub">Das sind rund <strong>${zahl(d.blaetter)} Blätter</strong> übereinander gestapelt (ca. ${dez(d.stapelCm)} cm hoch).</p>
      `,
    });
  }

  // 3. Hörbücher gehört
  if (d.hoerMin > 0) {
    folien.push({
      id: 'hoerbuch',
      stil: 'wr-s-audio',
      render: () => `
        <div class="wr-kicker">AUF DIE OHREN</div>
        <div class="wr-stat-num">${dez(d.hoerStd)} Std.</div>
        <div class="wr-stat-lbl">Hörbuch gehört.</div>
        <div class="wr-wellen" aria-hidden="true">
          <div class="wr-ring r1"></div>
          <div class="wr-ring r2"></div>
          <div class="wr-ring r3"></div>
          <div class="wr-kopfhoerer">🎧</div>
        </div>
        <p class="wr-sub">Insgesamt <strong>${zahl(d.hoerMin)} Minuten</strong> – das sind ${dez(d.hoerStd / 24, 1)} volle Tage am Stück.</p>
      `,
    });
  }

  // 4. Alle Titel (Cover-Wand)
  folien.push({
    id: 'buecher',
    stil: 'wr-s-buecher',
    teilbar: 'alle',
    render: () => `
      <div class="wr-kicker">${d.istMonat ? `DEIN ${esc(d.monatName.toUpperCase())}` : 'DEINE BIBLIOTHEK'}</div>
      <div class="wr-stat-num">${zahl(d.beendet.length)}</div>
      <div class="wr-stat-lbl">Titel beendet.</div>
      <p class="wr-sub">${d.formatZeile || (d.jahr !== 'alle' && !d.istMonat ? `Im Schnitt ${dez(d.beendet.length / 12, 1)} Titel pro Monat.` : 'Alle abgeschlossenen Einträge im Überblick.')}</p>
      <div class="wr-grid">
        ${d.alleSichtbar.slice(0, 30).map(b => miniCoverHtml(b)).join('')}
      </div>
      ${d.alleSichtbar.length > 30 ? `<p class="wr-sub">+ ${d.alleSichtbar.length - 30} weitere Titel</p>` : ''}
    `,
  });

  // 5. Stärkster Monat (nur im Jahresmodus)
  if (!d.istMonat && d.besterMonatIdx >= 0) {
    const m = d.besterMonatIdx;
    const items = d.monateBuecher[m];
    const maxM = Math.max(1, ...d.monateBuecher.map(arr => arr.length));
    const details = [];
    if (d.monateSeiten[m] > 0) details.push(`${zahl(d.monateSeiten[m])} Seiten`);
    if (d.monateMin[m] > 0) details.push(`${dez(d.monateMin[m] / 60)} Std. Hörbuch`);
    details.push(`${items.length} ${items.length === 1 ? 'Titel' : 'Titel'}`);

    folien.push({
      id: 'monat-top',
      stil: 'wr-s-monat',
      render: () => `
        <div class="wr-kicker">DEIN STÄRKSTER MONAT</div>
        <div class="wr-big-title">${MONAT_LANG[m]}</div>
        <p class="wr-sub">${details.join(' · ')}</p>
        <div class="wr-grid wr-grid-4">
          ${items.slice(0, 8).map(b => miniCoverHtml(b)).join('')}
        </div>
        <div class="wr-mini-bars">
          ${d.monateBuecher.map((arr, i) => {
            const h = arr.length ? Math.max(12, Math.round((arr.length / maxM) * 60)) : 6;
            return `<div class="wr-mb-col ${i === m ? 'aktiv' : ''}">
              <div class="wr-mb-bar" style="height:${h}px"></div>
              <span>${MONAT_BUCH[i]}</span>
            </div>`;
          }).join('')}
        </div>
      `,
    });
  }

  // 6. Dein Jahr Monat für Monat (nur im Jahresmodus)
  if (!d.istMonat && d.monateBuecher.some(arr => arr.length > 0)) {
    folien.push({
      id: 'monate',
      stil: 'wr-s-timeline',
      teilbar: 'monate',
      render: () => `
        <div class="wr-kicker">MONAT FÜR MONAT</div>
        <div class="wr-med-title">Dein Jahr in Covern</div>
        <div class="wr-timeline">
          ${MONAT_KURZ.map((name, i) => `
            <div class="wr-tl-row">
              <span class="wr-tl-lbl">${name}</span>
              <div class="wr-tl-covers">
                ${d.monateBuecher[i].slice(0, 10).map(b => miniCoverHtml(b, 'wr-tl-item')).join('')}
                ${d.monateBuecher[i].length > 10 ? `<span class="wr-tl-more">+${d.monateBuecher[i].length - 10}</span>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `,
    });
  }

  // 7. Lieblingsgenre
  if (d.topGenres.length > 0) {
    const top = d.topGenres[0];
    folien.push({
      id: 'genre',
      stil: 'wr-s-genre',
      render: () => `
        <div class="wr-kicker">DEIN LIEBLINGSGENRE</div>
        <div class="wr-big-title">${esc(top.name)}</div>
        <div class="wr-genre-bars">
          ${d.topGenres.slice(0, 4).map((g, i) => {
            const pct = Math.round((g.anzahl / d.gesamtGenreTreffer) * 100);
            return `<div class="wr-gb-row ${i === 0 ? 'top' : ''}">
              <div class="wr-gb-head"><span>${esc(g.name)}</span><strong>${pct} %</strong></div>
              <div class="wr-gb-track"><div class="wr-gb-fill" style="width:${Math.max(8, pct)}%"></div></div>
            </div>`;
          }).join('')}
        </div>
        <div class="wr-grid wr-grid-5">
          ${top.items.slice(0, 10).map(b => miniCoverHtml(b)).join('')}
        </div>
      `,
    });
  }

  // 8. Meistgelesener Autor
  if (d.topAutoren.length > 0) {
    const topA = d.topAutoren[0];
    folien.push({
      id: 'autor',
      stil: 'wr-s-autor',
      render: () => `
        <div class="wr-kicker">AM MEISTEN GELESEN VON</div>
        <div class="wr-big-title">${esc(topA.name)}</div>
        <div class="wr-grid wr-grid-4">
          ${topA.items.slice(0, 8).map(b => miniCoverHtml(b)).join('')}
        </div>
        <div class="wr-stat-num">${zahl(topA.anzahl)} ${topA.anzahl === 1 ? 'Titel' : 'Titel'}</div>
        ${topA.schnitt ? `<p class="wr-sub">Im Schnitt <strong>${dez(topA.schnitt)} ★</strong> von dir.</p>` : ''}
      `,
    });
  }

  // 9. Abschluss-Übersichtskarte
  folien.push({
    id: 'summary',
    stil: 'wr-s-summary',
    teilbar: 'summary',
    render: () => `
      <div class="wr-sum-card">
        <div class="wr-sum-head">
          <div>
            <div class="wr-brand">LESELOG</div>
            <div class="wr-sum-title">RÜCKBLICK ${esc(d.jahrTitel)}</div>
          </div>
          <div class="wr-sum-covers">
            ${d.topCoverBuecher.map(b => miniCoverHtml(b, 'wr-sum-c')).join('')}
          </div>
        </div>
        <div class="wr-sum-big"><strong>${zahl(d.beendet.length)}</strong> Titel beendet</div>
        <div class="wr-sum-grid">
          ${d.topGenres[0] ? `<div><strong>${esc(d.topGenres[0].name)}</strong><span>Top-Genre</span></div>` : ''}
          ${d.seiten > 0 ? `<div><strong>${zahl(d.seiten)}</strong><span>Seiten gelesen</span></div>` : ''}
          ${d.besterMonatIdx >= 0 ? `<div><strong>${MONAT_LANG[d.besterMonatIdx]}</strong><span>Stärkster Monat</span></div>` : ''}
          ${d.hoerMin > 0 ? `<div><strong>${dez(d.hoerStd)} Std.</strong><span>Hörbuch gehört</span></div>` : ''}
        </div>
        <div class="wr-sum-rows">
          ${d.topAutoren[0] ? `<div><span>Autor des Jahres</span><strong>${esc(d.topAutoren[0].name)}</strong></div>` : ''}
          ${d.schnitt ? `<div><span>Ø Bewertung</span><strong>${dez(d.schnitt)} ★</strong></div>` : ''}
          ${d.lesetage ? `<div><span>Erfasste Lesetage</span><strong>${zahl(d.lesetage)} Tage</strong></div>` : ''}
        </div>
      </div>
    `,
  });

  return folien;
}

// ---------- Bild-Export & Teilen (HTML5 Canvas) ----------

function ladeBildEinzeln(src, timeoutMs) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0 ? img : null); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

async function ladeBildCors(url) {
  if (!url) return null;
  // wsrv.nl liefert garantiert CORS-Header für Amazon, Apple, JPC, Panini & Google Books
  const proxyUrl = `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=420&output=jpg&q=85`;
  const viaProxy = await ladeBildEinzeln(proxyUrl, 7000);
  if (viaProxy) return viaProxy;
  return await ladeBildEinzeln(url, 3500);
}

function rundeEcken(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function zeichneCover(ctx, img, buch, x, y, w, h, radius = 8) {
  ctx.save();
  rundeEcken(ctx, x, y, w, h, radius);
  ctx.clip();
  if (img && img.naturalWidth > 0) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#242A24';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = '#FAF6EC';
    ctx.font = `700 ${Math.max(10, Math.round(w * 0.13))}px sans-serif`;
    const titel = String(buch?.titel || '').slice(0, 26);
    ctx.fillText(titel.slice(0, 12), x + 6, y + h * 0.42, w - 12);
    if (titel.length > 12) ctx.fillText(titel.slice(12, 24), x + 6, y + h * 0.58, w - 12);
  }
  ctx.restore();
}

function leseThemeFarben() {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const varVal = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
  const attr = root.dataset.theme || '';
  const istSpecial = attr === 'special';
  const istDark = attr === 'dark' || (!attr && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);

  if (istSpecial) {
    return {
      modus: 'special',
      bg1: '#050508',
      bg2: '#151126',
      bgAlt1: '#0C0B14',
      bgAlt2: '#19132B',
      text: varVal('--text', '#FAF6EC'),
      muted: varVal('--muted', '#C2BCD0'),
      accent: varVal('--accent', '#FFC72C'),
      accent2: varVal('--neon2', '#FF007F'),
      line: 'rgba(255, 199, 44, 0.35)',
    };
  }
  if (istDark) {
    return {
      modus: 'dark',
      bg1: varVal('--bg', '#111111'),
      bg2: '#1E1E1E',
      bgAlt1: '#161616',
      bgAlt2: varVal('--bg', '#111111'),
      text: varVal('--text', '#FFFFFF'),
      muted: varVal('--muted', '#CCCCCC'),
      accent: varVal('--accent', '#E5483B'),
      accent2: varVal('--accent', '#E5483B'),
      line: 'rgba(255, 255, 255, 0.22)',
    };
  }
  return {
    modus: 'light',
    bg1: varVal('--bg', '#FFFFFF'),
    bg2: '#F4F4F4',
    bgAlt1: '#FFFFFF',
    bgAlt2: varVal('--ph', '#F2F2F2'),
    text: varVal('--text', '#111111'),
    muted: varVal('--muted', '#444444'),
    accent: varVal('--accent', '#D7372B'),
    accent2: varVal('--line', '#111111'),
    line: 'rgba(17, 17, 17, 0.18)',
  };
}

async function zeichneExportCanvas(canvas, d, modus, format) {
  const istStory = format === 'vollbild';
  const W = 1080;
  const H = istStory ? 1920 : 1260;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = leseThemeFarben();

  // Hintergrund passend zum aktiven App-Theme
  const bg = ctx.createLinearGradient(0, 0, W, H);
  if (modus === 'summary') {
    bg.addColorStop(0, theme.bg1);
    bg.addColorStop(1, theme.bg2);
  } else {
    bg.addColorStop(0, theme.bgAlt1);
    bg.addColorStop(1, theme.bgAlt2);
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Akzentstreifen oben passend zum Theme
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, 0, W, theme.modus === 'special' ? 14 : 10);
  if (theme.modus === 'special') {
    ctx.fillStyle = theme.accent2;
    ctx.fillRect(0, 14, W, 6);
  }

  const textFarbe = theme.text;
  const mutedFarbe = theme.muted;
  const akzent = theme.accent;
  const linienFarbe = theme.line;

  // Cover vorladen (nur die tatsächlich benötigten)
  const alleFuerGrid = d.alleSichtbar.slice(0, istStory ? 30 : 25);
  const benoetigte = modus === 'summary'
    ? d.topCoverBuecher
    : modus === 'alle'
      ? alleFuerGrid
      : d.monateBuecher.flatMap(arr => arr.slice(0, 8));
  const einzigUrls = [...new Set(benoetigte.map(b => normalisiereCoverUrl(b.cover)).filter(Boolean))];
  const geladen = await Promise.all(einzigUrls.map(async u => [u, await ladeBildCors(u)]));
  const bilder = new Map(geladen);

  const pad = 72;
  const kopfY = istStory ? 132 : 90;
  const kartenBg = theme.modus === 'light'
    ? 'rgba(17, 17, 17, 0.04)'
    : theme.modus === 'special'
      ? 'rgba(255, 199, 44, 0.07)'
      : 'rgba(255, 255, 255, 0.06)';

  // Kopfzeile
  ctx.fillStyle = akzent;
  ctx.font = '700 26px monospace';
  const kicker = d.istMonat ? `LESELOG MONATS-RÜCKBLICK · ${d.jahrTitel}` : `LESELOG RÜCKBLICK · ${d.jahrTitel}`;
  ctx.fillText(kicker, pad, kopfY);

  if (modus === 'summary') {
    let y = kopfY + 106;
    ctx.fillStyle = textFarbe;
    ctx.font = '800 92px sans-serif';
    const numStr = String(d.beendet.length);
    ctx.fillText(numStr, pad, y);
    ctx.font = '600 42px sans-serif';
    ctx.fillStyle = mutedFarbe;
    ctx.fillText(d.beendet.length === 1 ? 'Titel beendet' : 'Titel beendet', pad + ctx.measureText(numStr).width + 22, y - 12);

    if (d.formatZeile) {
      y += 44;
      ctx.fillStyle = akzent;
      ctx.font = '700 26px monospace';
      ctx.fillText(d.formatZeile, pad, y, W - pad * 2);
    }

    // Große Cover-Reihe über die volle Breite
    const topItems = d.topCoverBuecher.slice(0, 5);
    if (topItems.length > 0) {
      y += 38;
      const gap = 18;
      const nCov = Math.max(3, topItems.length);
      const cW = Math.min(200, Math.floor((W - pad * 2 - gap * (nCov - 1)) / nCov));
      const cH = Math.round(cW * 1.45);
      topItems.forEach((b, i) => {
        const cx = pad + i * (cW + gap);
        const hEff = b.format === 'Hörbuch' ? cW : cH;
        const cy = y + (cH - hEff) / 2;
        zeichneCover(ctx, bilder.get(normalisiereCoverUrl(b.cover)), b, cx, cy, cW, hEff, 12);
        ctx.strokeStyle = linienFarbe;
        ctx.lineWidth = 2;
        rundeEcken(ctx, cx, cy, cW, hEff, 12);
        ctx.stroke();
      });
      y += cH + 44;
    } else {
      y += 44;
    }

    // 2x2 KPI-Kacheln in Boxen
    const kacheln = [
      d.seiten > 0 ? [zahl(d.seiten), 'Seiten gelesen'] : null,
      d.hoerMin > 0 ? [`${dez(d.hoerStd)} Std.`, `Hörbuch (${zahl(d.hoerMin)} Min.)`] : null,
      d.topGenres[0] ? [d.topGenres[0].name, 'Top-Genre'] : null,
      (!d.istMonat && d.besterMonatIdx >= 0)
        ? [MONAT_LANG[d.besterMonatIdx], 'Stärkster Monat']
        : (d.schnitt ? [`${dez(d.schnitt)} ★`, 'Ø Bewertung'] : null),
    ].filter(Boolean);

    const boxGap = 20;
    const boxW = Math.floor((W - pad * 2 - boxGap) / 2);
    const boxH = istStory ? 168 : 138;
    kacheln.forEach(([val, lbl], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = pad + col * (boxW + boxGap);
      const by = y + row * (boxH + boxGap);
      ctx.fillStyle = kartenBg;
      rundeEcken(ctx, bx, by, boxW, boxH, 14);
      ctx.fill();
      ctx.strokeStyle = linienFarbe;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = akzent;
      ctx.font = '800 44px sans-serif';
      ctx.fillText(String(val).slice(0, 18), bx + 26, by + (istStory ? 76 : 64), boxW - 52);
      ctx.fillStyle = mutedFarbe;
      ctx.font = '400 24px monospace';
      ctx.fillText(lbl, bx + 26, by + (istStory ? 122 : 104), boxW - 52);
    });

    y += Math.ceil(kacheln.length / 2) * (boxH + boxGap) + 34;

    // Zusatzzeilen
    const zeilen = [
      d.topAutoren[0] ? [d.istMonat ? 'Top-Autor' : 'Autor des Jahres', d.topAutoren[0].name] : null,
      d.schnitt ? ['Ø Bewertung', `${dez(d.schnitt)} ★`] : null,
      d.lesetage ? ['Aktive Lesetage', `${zahl(d.lesetage)} Tage`] : null,
      d.angefangen.length ? ['Aktuell am Lesen / Hören', `${zahl(d.angefangen.length)} Titel`] : null,
    ].filter(Boolean);

    ctx.strokeStyle = linienFarbe;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();
    y += 58;

    zeilen.forEach(([k, v]) => {
      if (y > H - 110) return;
      ctx.fillStyle = mutedFarbe;
      ctx.font = '400 28px monospace';
      ctx.fillText(k, pad, y);
      ctx.fillStyle = textFarbe;
      ctx.font = '700 30px sans-serif';
      const vw = Math.min(W - pad * 2 - 360, ctx.measureText(v).width);
      ctx.fillText(v, W - pad - vw, y, W - pad * 2 - 360);
      y += istStory ? 66 : 54;
    });
  } else if (modus === 'alle') {
    ctx.fillStyle = textFarbe;
    ctx.font = '800 62px sans-serif';
    const headline = d.istMonat
      ? `${d.monatName} ${d.jahr} · ${d.beendet.length} beendet`
      : `${d.beendet.length} Titel im Überblick`;
    ctx.fillText(headline, pad, kopfY + 80, W - pad * 2);
    ctx.fillStyle = mutedFarbe;
    ctx.font = '400 26px monospace';
    const subTeile = [];
    if (d.seiten > 0) subTeile.push(`${zahl(d.seiten)} Seiten`);
    if (d.hoerMin > 0) subTeile.push(`${dez(d.hoerStd)} Std. Hörbuch`);
    if (d.formatZeile) subTeile.push(d.formatZeile);
    ctx.fillText(subTeile.join(' · '), pad, kopfY + 128, W - pad * 2);

    const items = alleFuerGrid;
    const startY = kopfY + 168;
    const verfuegbarH = H - startY - 96;
    const verfuegbarW = W - pad * 2;
    const gap = 16;

    // Optimale Spaltenzahl berechnen, damit alle Cover möglichst groß reinpassen
    let cols = items.length <= 4 ? 2 : items.length <= 9 ? 3 : items.length <= 16 ? 4 : 5;
    let rows = Math.ceil(items.length / cols);
    let cW = Math.floor((verfuegbarW - gap * (cols - 1)) / cols);
    let cH = Math.round(cW * 1.45);
    while (rows * cH + (rows - 1) * gap > verfuegbarH && cols < 6) {
      cols++;
      rows = Math.ceil(items.length / cols);
      cW = Math.floor((verfuegbarW - gap * (cols - 1)) / cols);
      cH = Math.round(cW * 1.45);
    }
    if (rows * cH + (rows - 1) * gap > verfuegbarH) {
      cH = Math.floor((verfuegbarH - gap * (rows - 1)) / rows);
      cW = Math.round(cH / 1.45);
    }

    const gridW = cols * cW + (cols - 1) * gap;
    const offsetX = pad + Math.floor((verfuegbarW - gridW) / 2);

    items.forEach((b, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = offsetX + col * (cW + gap);
      const cy = startY + row * (cH + gap);
      if (cy + cH <= H - 84) {
        const hEff = b.format === 'Hörbuch' ? Math.min(cW, cH) : cH;
        const yEff = cy + Math.floor((cH - hEff) / 2);
        zeichneCover(ctx, bilder.get(normalisiereCoverUrl(b.cover)), b, cx, yEff, cW, hEff, 10);
        ctx.strokeStyle = linienFarbe;
        ctx.lineWidth = 2;
        rundeEcken(ctx, cx, yEff, cW, hEff, 10);
        ctx.stroke();
      }
    });
  } else {
    // Monat für Monat
    ctx.fillStyle = textFarbe;
    ctx.font = '800 62px sans-serif';
    ctx.fillText('Dein Jahr in Büchern', pad, kopfY + 80);
    ctx.fillStyle = mutedFarbe;
    ctx.font = '400 26px monospace';
    ctx.fillText(`${d.beendet.length} beendete Titel, Monat für Monat`, pad, kopfY + 126);

    const startY = kopfY + 172;
    const rowH = Math.floor((H - startY - 96) / 12);
    const cH = Math.min(rowH - 10, 92);
    const cW = Math.round(cH * 0.68);

    MONAT_KURZ.forEach((name, i) => {
      const ry = startY + i * rowH;
      ctx.fillStyle = mutedFarbe;
      ctx.font = '700 26px monospace';
      ctx.fillText(name, pad, ry + cH * 0.62);

      const items = d.monateBuecher[i].slice(0, 9);
      items.forEach((b, j) => {
        const cx = pad + 100 + j * (cW + 10);
        if (cx + cW <= W - pad) {
          zeichneCover(ctx, bilder.get(normalisiereCoverUrl(b.cover)), b, cx, ry, cW, cH, 6);
        }
      });
    });
  }

  // Fußzeile
  ctx.fillStyle = akzent;
  ctx.font = '700 24px monospace';
  ctx.fillText('LESELOG', pad, H - 48);
}

// ---------- Story-Viewer öffnen ----------

export function oeffneWrapped(buecher, jahr, lokalFortschritt = {}, monat = 'alle') {
  schliesseWrapped();
  const d = berechneDaten(buecher, jahr, lokalFortschritt, monat);
  const folien = baueFolien(d);
  let idx = 0;
  let teilModus = 'summary';
  let teilFormat = 'vollbild';
  let teilOffen = false;

  const wrap = document.createElement('div');
  wrap.id = 'wrapped-overlay';
  wrap.className = 'wr-overlay';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  document.body.append(wrap);
  aktiverContainer = wrap;

  function render() {
    if (teilOffen) {
      wrap.innerHTML = `
        <div class="wr-share-sheet">
          <div class="wr-share-top">
            <button type="button" class="wr-close" id="wr-share-back" aria-label="Zurück">‹</button>
            <strong>Bild teilen &amp; speichern</strong>
            <button type="button" class="wr-close" id="wr-close" aria-label="Schließen">×</button>
          </div>
          <div class="wr-share-tabs">
            <button type="button" class="wr-pill ${teilModus === 'summary' ? 'aktiv' : ''}" data-wr-modus="summary">Übersicht</button>
            <button type="button" class="wr-pill ${teilModus === 'alle' ? 'aktiv' : ''}" data-wr-modus="alle">Alle Titel</button>
            ${!d.istMonat ? `<button type="button" class="wr-pill ${teilModus === 'monate' ? 'aktiv' : ''}" data-wr-modus="monate">Monate</button>` : ''}
          </div>
          <div class="wr-canvas-wrap">
            <div class="klein" id="wr-canvas-status" style="position:absolute">Cover werden geladen …</div>
            <canvas id="wr-canvas"></canvas>
          </div>
          <div class="wr-share-tabs">
            <button type="button" class="wr-pill ${teilFormat === 'vollbild' ? 'aktiv' : ''}" data-wr-format="vollbild">Vollbild (Story)</button>
            <button type="button" class="wr-pill ${teilFormat === 'karte' ? 'aktiv' : ''}" data-wr-format="karte">Karte (kompakt)</button>
          </div>
          <div class="wr-share-btns">
            <button type="button" class="wr-action-btn" id="wr-download">Als Bild speichern</button>
            ${typeof navigator.share === 'function' ? '<button type="button" class="wr-action-btn sekund" id="wr-native-share">Teilen …</button>' : ''}
          </div>
        </div>
      `;
      const canvas = wrap.querySelector('#wr-canvas');
      const statusEl = wrap.querySelector('#wr-canvas-status');
      zeichneExportCanvas(canvas, d, teilModus, teilFormat).finally(() => {
        if (statusEl) statusEl.remove();
      });
      return;
    }

    const f = folien[idx];
    wrap.innerHTML = `
      <div class="wr-stage ${f.stil}">
        <div class="wr-bars">
          ${folien.map((_, i) => `<div class="wr-bar-seg ${i < idx ? 'fertig' : i === idx ? 'aktiv' : ''}"></div>`).join('')}
        </div>
        <div class="wr-top-row">
          <span class="wr-top-lbl">LESELOG RÜCKBLICK ${esc(d.jahrTitel)}</span>
          <button type="button" class="wr-close" id="wr-close" aria-label="Schließen">×</button>
        </div>
        <div class="wr-content">${f.render()}</div>
        <div class="wr-footer">
          <button type="button" class="wr-nav-btn" id="wr-prev" ${idx === 0 ? 'disabled' : ''}>‹ Zurück</button>
          <button type="button" class="wr-share-btn" id="wr-open-share">↗ Teilen / Bild</button>
          <button type="button" class="wr-nav-btn" id="wr-next">${idx === folien.length - 1 ? 'Fertig' : 'Weiter ›'}</button>
        </div>
      </div>
    `;
  }

  function weiter() {
    if (idx < folien.length - 1) { idx++; render(); }
    else schliesseWrapped();
  }
  function zurueck() {
    if (idx > 0) { idx--; render(); }
  }

  async function canvasAlsBlob() {
    const canvas = wrap.querySelector('#wr-canvas');
    if (!canvas) return null;
    return await new Promise(res => canvas.toBlob(res, 'image/png'));
  }

  wrap.addEventListener('click', async e => {
    if (e.target.closest('#wr-close')) { schliesseWrapped(); return; }
    if (e.target.closest('#wr-share-back')) { teilOffen = false; render(); return; }
    if (e.target.closest('#wr-prev')) { zurueck(); return; }
    if (e.target.closest('#wr-next')) { weiter(); return; }
    if (e.target.closest('#wr-open-share')) {
      const f = folien[idx];
      teilModus = f.teilbar || 'summary';
      teilOffen = true;
      render();
      return;
    }
    const mBtn = e.target.closest('[data-wr-modus]');
    if (mBtn) { teilModus = mBtn.dataset.wrModus; render(); return; }
    const fBtn = e.target.closest('[data-wr-format]');
    if (fBtn) { teilFormat = fBtn.dataset.wrFormat; render(); return; }

    if (e.target.closest('#wr-download')) {
      const blob = await canvasAlsBlob();
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `leselog-rueckblick-${d.jahr}-${teilModus}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return;
    }

    if (e.target.closest('#wr-native-share')) {
      const blob = await canvasAlsBlob();
      if (!blob) return;
      const file = new File([blob], `leselog-rueckblick-${d.jahr}.png`, { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: `Leselog Rückblick ${d.jahrTitel}` });
          return;
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
      // Fallback: herunterladen
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `leselog-rueckblick-${d.jahr}-${teilModus}.png`;
      a.click();
      return;
    }

    // Tippen links/rechts auf der Story-Fläche zum Blättern
    if (!teilOffen && !e.target.closest('button')) {
      const rect = wrap.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      if (relX < 0.3) zurueck();
      else weiter();
    }
  });

  // Wisch-Geste (Swipe links/rechts)
  let touchStartX = 0;
  wrap.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0]?.clientX || 0;
  }, { passive: true });
  wrap.addEventListener('touchend', e => {
    if (teilOffen) return;
    const dx = (e.changedTouches[0]?.clientX || 0) - touchStartX;
    if (Math.abs(dx) > 55) {
      if (dx < 0) weiter();
      else zurueck();
    }
  }, { passive: true });

  keyHandler = e => {
    if (e.key === 'Escape') {
      if (teilOffen) { teilOffen = false; render(); }
      else schliesseWrapped();
    } else if (!teilOffen && e.key === 'ArrowRight') {
      weiter();
    } else if (!teilOffen && e.key === 'ArrowLeft') {
      zurueck();
    }
  };
  document.addEventListener('keydown', keyHandler);

  render();
}

export function schliesseWrapped() {
  if (keyHandler) {
    document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
  if (aktiverContainer) {
    aktiverContainer.remove();
    aktiverContainer = null;
  }
}
