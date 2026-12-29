// Leselog – Einheitliches Statistikblatt für jeden Monat (12) und das gesamte Jahr (13. Bild).
// Kein Bento/Poster-Wechsel, keine Cover, keine abgeschnittenen Namen – immer im aktiven App-Theme.

import { holeFortschritt, berechneGehoerteMinuten, berechneGeleseneSeiten, minZuHm } from './fortschritt.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });

const MONAT_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONAT_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const FORMAT_LABELS = [
  ['Buch Analog', 'Buch (Analog)', 'Bücher (Analog)'],
  ['Buch Digital', 'Buch (Digital)', 'Bücher (Digital)'],
  ['Hörbuch', 'Hörbuch', 'Hörbücher'],
  ['Comic', 'Comic', 'Comics'],
  ['Manga', 'Manga', 'Manga'],
];

let aktiverContainer = null;
let keyHandler = null;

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

function berechneStatDaten(alleBuecher, jahr, lokalFortschritt, monat, ziele) {
  const jahrListe = jahr === 'alle' ? alleBuecher : alleBuecher.filter(b => b.jahr === jahr);
  const istMonat = jahr !== 'alle' && monat !== 'alle' && Number(monat) >= 1 && Number(monat) <= 12;
  const monatNr = istMonat ? Number(monat) : 0;

  const liste = istMonat
    ? jahrListe.filter(b => monatVonBuch(b, lokalFortschritt) === monatNr)
    : jahrListe;
  const beendet = liste.filter(b => b.status === 'Beendet');
  const angefangen = liste.filter(b => b.status === 'Am Lesen');

  // Kumulativer Jahresziel-Stand bis inkl. gewähltem Monat
  const jahresZiel = jahr !== 'alle' ? Number(ziele?.[jahr] || 0) : 0;
  const kumuliertBisMonat = istMonat
    ? jahrListe.filter(b => {
        if (b.status !== 'Beendet') return false;
        const m = monatVonBuch(b, lokalFortschritt);
        return m >= 1 && m <= monatNr;
      }).length
    : jahrListe.filter(b => b.status === 'Beendet').length;

  // Format-Aufschlüsselung
  const gesBeendet = Math.max(1, beendet.length);
  const aktiveFormate = FORMAT_LABELS.map(([id, sing, plur]) => {
    const n = beendet.filter(b => b.format === id).length;
    return {
      id,
      anzahl: n,
      pct: Math.round((n / gesBeendet) * 100),
      text: `${n} ${n === 1 ? sing : plur}`,
    };
  }).filter(f => f.anzahl > 0);
  const formatZeile = aktiveFormate.map(f => f.text).join('  ·  ');

  // Seiten & Hörbuch-Minuten (inkl. laufender Titel im Zeitraum)
  const seiten = beendet
    .filter(b => b.format !== 'Hörbuch')
    .reduce((s, b) => s + (b.seiten || 0), 0)
    + angefangen
      .filter(b => b.format !== 'Hörbuch')
      .reduce((s, b) => s + berechneGeleseneSeiten(b, holeFortschritt(b, lokalFortschritt)), 0);

  const hoerMin = beendet
    .filter(b => b.format === 'Hörbuch')
    .reduce((s, b) => s + (b.dauerMinuten || 0), 0)
    + angefangen
      .filter(b => b.format === 'Hörbuch')
      .reduce((s, b) => s + berechneGehoerteMinuten(b, holeFortschritt(b, lokalFortschritt)), 0);
  const hoerStd = hoerMin / 60;

  // Autoren & Top-Autor
  const autorMap = new Map();
  beendet.forEach(b => {
    const a = String(b.autor || '').trim();
    if (a) autorMap.set(a, (autorMap.get(a) || 0) + 1);
  });
  const topAutor = [...autorMap.entries()].sort((a, b) => b[1] - a[1])[0] || null;

  // Bewertungen & Sterne-Verteilung
  const bewertet = beendet.filter(b => b.bewertung > 0);
  const schnitt = bewertet.length
    ? bewertet.reduce((s, b) => s + b.bewertung, 0) / bewertet.length
    : 0;
  const sterneVerteilung = [5, 4, 3, 2, 1].map(s => {
    const n = bewertet.filter(b => Math.round(b.bewertung) === s).length;
    return { sterne: s, anzahl: n, pct: bewertet.length ? Math.round((n / bewertet.length) * 100) : 0 };
  });

  // Genres
  const genreMap = new Map();
  beendet.forEach(b => {
    String(b.genre || '').split('/').map(s => s.trim()).filter(Boolean).forEach(g => {
      genreMap.set(g, (genreMap.get(g) || 0) + 1);
    });
  });
  const topGenres = [...genreMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const genreSumme = topGenres.reduce((s, [, n]) => s + n, 0) || 1;
  const genresMitPct = topGenres.map(([name, n]) => ({
    name,
    anzahl: n,
    pct: Math.round((n / genreSumme) * 100),
  }));

  // Monatsverteilung im Jahr (nur fürs Jahresbild)
  const proMonat = Array(12).fill(0);
  jahrListe.filter(b => b.status === 'Beendet').forEach(b => {
    const m = monatVonBuch(b, lokalFortschritt);
    if (m >= 1 && m <= 12) proMonat[m - 1]++;
  });
  let besterMonatIdx = -1;
  let maxM = 0;
  proMonat.forEach((n, i) => {
    if (n > maxM) { maxM = n; besterMonatIdx = i; }
  });

  // Rekorde (nur für Formate, die tatsächlich vorhanden sind)
  const minMax = (arr, key) => {
    if (!arr.length) return null;
    let lang = arr[0];
    let kurz = arr[0];
    for (const item of arr) {
      if (item[key] > lang[key]) lang = item;
      if (item[key] < kurz[key]) kurz = item;
    }
    return { lang, kurz, einzel: arr.length === 1 || lang === kurz };
  };
  const buchRec = minMax(beendet.filter(b => (b.format === 'Buch Analog' || b.format === 'Buch Digital') && b.seiten > 0), 'seiten');
  const mangaRec = minMax(beendet.filter(b => b.format === 'Manga' && b.seiten > 0), 'seiten');
  const comicRec = minMax(beendet.filter(b => b.format === 'Comic' && b.seiten > 0), 'seiten');
  const hoerRec = minMax(beendet.filter(b => b.format === 'Hörbuch' && (b.dauerMinuten || 0) > 0), 'dauerMinuten');

  return {
    jahr,
    istMonat,
    monatNr,
    monatName: istMonat ? MONAT_LANG[monatNr - 1] : '',
    titel: jahr === 'alle' ? 'Alle Jahre' : istMonat ? `${MONAT_LANG[monatNr - 1]} ${jahr}` : String(jahr),
    beendetAnzahl: beendet.length,
    angefangenAnzahl: angefangen.length,
    jahresZiel,
    kumuliertBisMonat,
    aktiveFormate,
    formatZeile,
    seiten,
    hoerMin,
    hoerStd,
    autoren: autorMap.size,
    topAutor,
    schnitt,
    hatBewertungen: bewertet.length > 0,
    sterneVerteilung,
    genresMitPct,
    proMonat,
    besterMonatIdx,
    besterMonatAnzahl: maxM,
    rekorde: {
      buch: buchRec,
      manga: mangaRec,
      comic: comicRec,
      hoerbuch: hoerRec,
    },
  };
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
      bg: '#08070D',
      card: '#141222',
      text: varVal('--text', '#FAF6EC'),
      muted: varVal('--muted', '#B6AFCA'),
      accent: varVal('--accent', '#FFC72C'),
      accent2: varVal('--neon2', '#FF007F'),
      line: 'rgba(255, 199, 44, 0.28)',
      barTrack: 'rgba(255, 255, 255, 0.12)',
    };
  }
  if (istDark) {
    return {
      modus: 'dark',
      bg: varVal('--bg', '#111111'),
      card: '#1B1B1B',
      text: varVal('--text', '#FFFFFF'),
      muted: varVal('--muted', '#BBBBBB'),
      accent: varVal('--accent', '#E5483B'),
      accent2: varVal('--accent', '#E5483B'),
      line: 'rgba(255, 255, 255, 0.18)',
      barTrack: 'rgba(255, 255, 255, 0.12)',
    };
  }
  return {
    modus: 'light',
    bg: '#F7F6F2',
    card: '#FFFFFF',
    text: varVal('--text', '#111111'),
    muted: varVal('--muted', '#555555'),
    accent: varVal('--accent', '#D7372B'),
    accent2: '#111111',
    line: 'rgba(17, 17, 17, 0.16)',
    barTrack: 'rgba(17, 17, 17, 0.10)',
  };
}

function rundeEcken(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function zeichneKarte(ctx, x, y, w, h, fill, border, radius = 20) {
  ctx.fillStyle = fill;
  rundeEcken(ctx, x, y, w, h, radius);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// Bricht Text sauber an Wortgrenzen um, ohne jemals Buchstaben abzuschneiden
function brecheTextUm(ctx, text, maxW) {
  const worte = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!worte.length) return [''];
  const zeilen = [];
  let akt = worte[0];
  for (let i = 1; i < worte.length; i++) {
    const test = akt + ' ' + worte[i];
    if (ctx.measureText(test).width <= maxW) {
      akt = test;
    } else {
      zeilen.push(akt);
      akt = worte[i];
    }
  }
  zeilen.push(akt);
  return zeilen;
}

// Passt Schriftgröße sanft an, falls ein Text sonst zu viele Zeilen bräuchte – schneidet niemals ab
function bereiteTextAuf(ctx, text, maxW, weight, startSize, minSize, family, maxZeilen = 2) {
  let size = startSize;
  let zeilen = [];
  while (size >= minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    zeilen = brecheTextUm(ctx, text, maxW);
    if (zeilen.length <= maxZeilen) break;
    size -= 2;
  }
  ctx.font = `${weight} ${size}px ${family}`;
  zeilen = brecheTextUm(ctx, text, maxW);
  return { size, zeilen, font: `${weight} ${size}px ${family}` };
}

function zeichneTrennlinie(ctx, x1, x2, y, farbe) {
  ctx.strokeStyle = farbe;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
}

// ---------- Monats-Statistikblatt (zeigt ausschließlich den gewählten Monat) ----------

function zeichneMonatsBlatt(ctx, W, H, d, theme, istStory) {
  const pad = 64;
  const innerW = W - pad * 2;
  const gap = istStory ? 24 : 18;
  let y = istStory ? 104 : 74;

  // 1. Kopfzeile
  ctx.fillStyle = theme.accent;
  ctx.font = '700 24px monospace';
  ctx.fillText('LESELOG · MONATSSTATISTIK', pad, y);

  y += istStory ? 84 : 66;
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${istStory ? 76 : 62}px sans-serif`;
  ctx.fillText(d.titel, pad, y);

  // 2. Jahresziel (kumulativ bis inkl. diesem Monat)
  if (d.jahresZiel > 0) {
    y += istStory ? 34 : 22;
    const zH = istStory ? 124 : 102;
    zeichneKarte(ctx, pad, y, innerW, zH, theme.card, theme.line, 20);

    const stand = d.kumuliertBisMonat;
    const pct = Math.round((stand / d.jahresZiel) * 100);
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${istStory ? 21 : 19}px monospace`;
    ctx.fillText(`JAHRESZIEL ${d.jahr} BIS ENDE ${d.monatName.toUpperCase()}`, pad + 26, y + (istStory ? 40 : 34));

    const zVal = `${zahl(stand)} / ${zahl(d.jahresZiel)} (${pct} %)`;
    ctx.fillStyle = theme.accent;
    ctx.font = `800 ${istStory ? 26 : 22}px monospace`;
    ctx.fillText(zVal, W - pad - 26 - ctx.measureText(zVal).width, y + (istStory ? 42 : 35));

    const barX = pad + 26;
    const barY = y + (istStory ? 74 : 60);
    const barW = innerW - 52;
    const barH = 18;
    ctx.fillStyle = theme.barTrack;
    rundeEcken(ctx, barX, barY, barW, barH, 9);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = theme.accent;
      rundeEcken(ctx, barX, barY, Math.max(18, Math.round((Math.min(100, pct) / 100) * barW)), barH, 9);
      ctx.fill();
    }
    y += zH;
  }

  // 3. Kernzahlen (2x2 übersichtliche Kacheln)
  y += gap;
  const kW = Math.floor((innerW - gap) / 2);
  const kH = istStory ? 162 : 122;
  const kacheln = [
    { val: zahl(d.beendetAnzahl), lbl: d.beendetAnzahl === 1 ? 'Buch beendet' : 'Bücher beendet', akzent: true },
    { val: zahl(d.seiten), lbl: 'Seiten gelesen' },
    { val: `${dez(d.hoerStd)} Std.`, lbl: `${zahl(d.hoerMin)} Min. Hörbuch` },
    { val: d.schnitt ? `${dez(d.schnitt)} ★` : '–', lbl: `${zahl(d.autoren)} ${d.autoren === 1 ? 'Autor' : 'Autoren'}` },
  ];

  kacheln.forEach((k, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const kx = pad + col * (kW + gap);
    const ky = y + row * (kH + gap);
    zeichneKarte(ctx, kx, ky, kW, kH, theme.card, k.akzent ? theme.accent : theme.line, 20);

    ctx.fillStyle = k.akzent ? theme.accent : theme.text;
    ctx.font = `900 ${istStory ? 54 : 42}px monospace`;
    ctx.fillText(k.val, kx + 28, ky + (istStory ? 80 : 62));

    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 23 : 20}px monospace`;
    ctx.fillText(k.lbl, kx + 28, ky + (istStory ? 128 : 98));
  });
  y += 2 * kH + gap;

  // 4. Nach Format (sauber umgebrochen, nichts abgeschnitten)
  y += gap;
  const fmtInfo = bereiteTextAuf(
    ctx,
    d.formatZeile || (d.angefangenAnzahl ? `${d.angefangenAnzahl} Titel aktuell am Lesen / Hören` : 'Keine beendeten Titel in diesem Monat'),
    innerW - 56,
    '700',
    istStory ? 27 : 23,
    18,
    'sans-serif',
    2
  );
  const fmtH = (istStory ? 66 : 54) + fmtInfo.zeilen.length * (fmtInfo.size + 10);
  zeichneKarte(ctx, pad, y, innerW, fmtH, theme.card, theme.line, 20);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText('NACH FORMAT', pad + 28, y + (istStory ? 38 : 32));
  ctx.fillStyle = theme.text;
  ctx.font = fmtInfo.font;
  fmtInfo.zeilen.forEach((z, idx) => {
    ctx.fillText(z, pad + 28, y + (istStory ? 78 : 66) + idx * (fmtInfo.size + 10));
  });
  y += fmtH;

  // 5. Meistgelesener Autor (volle Breite, kompletter Name ohne Abschneiden!)
  if (d.topAutor) {
    y += gap;
    const autorLabel = `${d.topAutor[0]} (${d.topAutor[1]} ${d.topAutor[1] === 1 ? 'Titel' : 'Titel'})`;
    const autInfo = bereiteTextAuf(ctx, autorLabel, innerW - 56, '700', istStory ? 30 : 25, 19, 'sans-serif', 2);
    const autH = (istStory ? 66 : 54) + autInfo.zeilen.length * (autInfo.size + 10);
    zeichneKarte(ctx, pad, y, innerW, autH, theme.card, theme.line, 20);
    ctx.fillStyle = theme.accent;
    ctx.font = '700 20px monospace';
    ctx.fillText('MEISTGELESENER AUTOR', pad + 28, y + (istStory ? 38 : 32));
    ctx.fillStyle = theme.text;
    ctx.font = autInfo.font;
    autInfo.zeilen.forEach((z, idx) => {
      ctx.fillText(z, pad + 28, y + (istStory ? 78 : 66) + idx * (autInfo.size + 10));
    });
    y += autH;
  }

  // 6. Genres im Monat (saubere Liste mit Prozenten, volle Breite)
  if (d.genresMitPct.length > 0) {
    y += gap;
    const maxG = istStory ? 5 : 3;
    const gListe = d.genresMitPct.slice(0, maxG);
    const gStep = istStory ? 44 : 36;
    const gH = (istStory ? 66 : 54) + gListe.length * gStep;
    zeichneKarte(ctx, pad, y, innerW, gH, theme.card, theme.line, 20);
    ctx.fillStyle = theme.accent;
    ctx.font = '700 20px monospace';
    ctx.fillText('GENRES IM MONAT', pad + 28, y + (istStory ? 38 : 32));

    let gy = y + (istStory ? 80 : 68);
    gListe.forEach(g => {
      const rechts = `${g.anzahl}×  (${g.pct} %)`;
      ctx.font = `700 ${istStory ? 23 : 20}px monospace`;
      const rw = ctx.measureText(rechts).width;
      const gInfo = bereiteTextAuf(ctx, g.name, innerW - 84 - rw, '600', istStory ? 25 : 21, 17, 'sans-serif', 1);
      ctx.fillStyle = theme.text;
      ctx.font = gInfo.font;
      ctx.fillText(gInfo.zeilen[0], pad + 28, gy);
      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${istStory ? 23 : 20}px monospace`;
      ctx.fillText(rechts, W - pad - 28 - rw, gy);
      gy += gStep;
    });
    y += gH;
  }

  // 7. Sterne-Verteilung (wenn Platz & Bewertungen vorhanden)
  const fussY = H - 48;
  if (d.hatBewertungen && y + 200 < fussY) {
    y += gap;
    const verfuegbar = fussY - y - 34;
    const sStep = Math.min(istStory ? 44 : 34, Math.floor((verfuegbar - 56) / 5));
    const sH = Math.min(verfuegbar, 56 + 5 * sStep);
    if (sStep >= 24) {
      zeichneKarte(ctx, pad, y, innerW, sH, theme.card, theme.line, 20);
      ctx.fillStyle = theme.accent;
      ctx.font = '700 20px monospace';
      ctx.fillText('BEWERTUNGEN', pad + 28, y + 36);

      let sy = y + 74;
      d.sterneVerteilung.forEach(st => {
        const sterneTxt = '★'.repeat(st.sterne) + '☆'.repeat(5 - st.sterne);
        ctx.fillStyle = st.anzahl > 0 ? theme.accent : theme.muted;
        ctx.font = `700 ${istStory ? 24 : 20}px sans-serif`;
        ctx.fillText(sterneTxt, pad + 28, sy);

        const barX = pad + 190;
        const barW = innerW - 310;
        ctx.fillStyle = theme.barTrack;
        rundeEcken(ctx, barX, sy - 13, barW, 12, 6);
        ctx.fill();
        if (st.pct > 0) {
          ctx.fillStyle = theme.accent;
          rundeEcken(ctx, barX, sy - 13, Math.max(12, Math.round((st.pct / 100) * barW)), 12, 6);
          ctx.fill();
        }

        const pTxt = `${st.pct} %`;
        ctx.fillStyle = theme.text;
        ctx.font = `700 ${istStory ? 22 : 19}px monospace`;
        ctx.fillText(pTxt, W - pad - 28 - ctx.measureText(pTxt).width, sy);
        sy += sStep;
      });
    }
  }
}

// ---------- Jahres-Statistikblatt (das 13. Bild: umfangreich, aber klar & ohne Abschneiden) ----------

function zeichneJahresBlatt(ctx, W, H, d, theme, istStory) {
  const pad = 64;
  const innerW = W - pad * 2;
  const gap = istStory ? 22 : 14;
  let y = istStory ? 100 : 68;

  // 1. Kopfzeile
  ctx.fillStyle = theme.accent;
  ctx.font = '700 24px monospace';
  ctx.fillText('LESELOG · JAHRESSTATISTIK', pad, y);

  y += istStory ? 80 : 60;
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${istStory ? 76 : 58}px sans-serif`;
  ctx.fillText(d.titel, pad, y);

  // Jahresziel rechts neben dem Jahr (spart Platz im 4:5-Format und wirkt sehr edel)
  if (d.jahresZiel > 0) {
    const pct = Math.round((d.beendetAnzahl / d.jahresZiel) * 100);
    const zTxt = `Ziel: ${zahl(d.beendetAnzahl)} / ${zahl(d.jahresZiel)} (${pct} %)`;
    ctx.font = `800 ${istStory ? 26 : 22}px monospace`;
    const zw = ctx.measureText(zTxt).width + 36;
    const zh = 48;
    zeichneKarte(ctx, W - pad - zw, y - 46, zw, zh, theme.card, theme.accent, 24);
    ctx.fillStyle = theme.accent;
    ctx.fillText(zTxt, W - pad - zw + 18, y - 14);
  }

  // 2. 4 Kernzahlen (2x2)
  y += istStory ? 34 : 20;
  const kW = Math.floor((innerW - gap) / 2);
  const kH = istStory ? 148 : 108;
  const kacheln = [
    { val: zahl(d.beendetAnzahl), lbl: d.beendetAnzahl === 1 ? 'Buch beendet' : 'Bücher beendet', akzent: true },
    { val: zahl(d.seiten), lbl: 'Seiten gelesen' },
    { val: `${dez(d.hoerStd)} Std.`, lbl: `${zahl(d.hoerMin)} Min. Hörbuch` },
    {
      val: d.schnitt ? `${dez(d.schnitt)} ★` : zahl(d.autoren),
      lbl: d.schnitt ? `${zahl(d.autoren)} Autoren` : 'Eindeutige Autoren',
    },
  ];
  kacheln.forEach((k, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const kx = pad + col * (kW + gap);
    const ky = y + row * (kH + gap);
    zeichneKarte(ctx, kx, ky, kW, kH, theme.card, k.akzent ? theme.accent : theme.line, 18);

    ctx.fillStyle = k.akzent ? theme.accent : theme.text;
    ctx.font = `900 ${istStory ? 50 : 38}px monospace`;
    ctx.fillText(k.val, kx + 24, ky + (istStory ? 74 : 54));

    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 22 : 18}px monospace`;
    ctx.fillText(k.lbl, kx + 24, ky + (istStory ? 116 : 86));
  });
  y += 2 * kH + gap;

  // 3. Nach Format + Meistgelesener Autor (volle Breite, nichts abgeschnitten!)
  y += gap;
  const fmtText = d.formatZeile || 'Keine beendeten Titel';
  const fmtInfo = bereiteTextAuf(ctx, fmtText, innerW - 52, '700', istStory ? 25 : 21, 17, 'sans-serif', 2);
  const autText = d.topAutor ? `Meistgelesen: ${d.topAutor[0]} (${d.topAutor[1]} Titel)` : '';
  const autInfo = autText ? bereiteTextAuf(ctx, autText, innerW - 52, '600', istStory ? 23 : 19, 16, 'sans-serif', 2) : null;
  const infoH = (istStory ? 48 : 38)
    + fmtInfo.zeilen.length * (fmtInfo.size + 8)
    + (autInfo ? 12 + autInfo.zeilen.length * (autInfo.size + 8) : 0);

  zeichneKarte(ctx, pad, y, innerW, infoH, theme.card, theme.line, 18);
  let iy = y + (istStory ? 42 : 34);
  ctx.fillStyle = theme.text;
  ctx.font = fmtInfo.font;
  fmtInfo.zeilen.forEach(z => {
    ctx.fillText(z, pad + 26, iy);
    iy += fmtInfo.size + 8;
  });
  if (autInfo) {
    iy += 6;
    ctx.fillStyle = theme.muted;
    ctx.font = autInfo.font;
    autInfo.zeilen.forEach(z => {
      ctx.fillText(z, pad + 26, iy);
      iy += autInfo.size + 8;
    });
  }
  y += infoH;

  // 4. Rekorde (volle Breite pro Zeile, nur vorhandene Formate – kein Titel wird abgeschnitten!)
  const rekordZeilen = [];
  if (d.rekorde.buch) {
    rekordZeilen.push(['Längstes Buch', `${d.rekorde.buch.lang.titel} (${zahl(d.rekorde.buch.lang.seiten)} S.)`]);
    if (!d.rekorde.buch.einzel) rekordZeilen.push(['Kürzestes Buch', `${d.rekorde.buch.kurz.titel} (${zahl(d.rekorde.buch.kurz.seiten)} S.)`]);
  }
  if (d.rekorde.manga) {
    rekordZeilen.push(['Längster Manga', `${d.rekorde.manga.lang.titel} (${zahl(d.rekorde.manga.lang.seiten)} S.)`]);
    if (!d.rekorde.manga.einzel) rekordZeilen.push(['Kürzester Manga', `${d.rekorde.manga.kurz.titel} (${zahl(d.rekorde.manga.kurz.seiten)} S.)`]);
  }
  if (d.rekorde.comic) {
    rekordZeilen.push(['Längster Comic', `${d.rekorde.comic.lang.titel} (${zahl(d.rekorde.comic.lang.seiten)} S.)`]);
    if (!d.rekorde.comic.einzel) rekordZeilen.push(['Kürzester Comic', `${d.rekorde.comic.kurz.titel} (${zahl(d.rekorde.comic.kurz.seiten)} S.)`]);
  }
  if (d.rekorde.hoerbuch) {
    rekordZeilen.push(['Längstes Hörbuch', `${d.rekorde.hoerbuch.lang.titel} (${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} Std.)`]);
    if (!d.rekorde.hoerbuch.einzel) rekordZeilen.push(['Kürzestes Hörbuch', `${d.rekorde.hoerbuch.kurz.titel} (${minZuHm(d.rekorde.hoerbuch.kurz.dauerMinuten)} Std.)`]);
  }

  if (rekordZeilen.length > 0) {
    y += gap;
    const labelW = istStory ? 260 : 230;
    const valMaxW = innerW - 52 - labelW;
    const aufbereitet = rekordZeilen.map(([lbl, val]) => ({
      lbl,
      info: bereiteTextAuf(ctx, val, valMaxW, '600', istStory ? 24 : 20, 16, 'sans-serif', 2),
    }));
    let recH = istStory ? 62 : 50;
    aufbereitet.forEach(r => {
      recH += r.info.zeilen.length * (r.info.size + 6) + (istStory ? 18 : 11);
    });

    zeichneKarte(ctx, pad, y, innerW, recH, theme.card, theme.line, 18);
    ctx.fillStyle = theme.accent;
    ctx.font = '700 20px monospace';
    ctx.fillText('REKORDE', pad + 26, y + (istStory ? 38 : 30));

    let ry = y + (istStory ? 78 : 62);
    aufbereitet.forEach((r, idx) => {
      if (idx > 0) {
        zeichneTrennlinie(ctx, pad + 26, W - pad - 26, ry - (istStory ? 24 : 18), theme.line);
      }
      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${istStory ? 20 : 17}px monospace`;
      ctx.fillText(r.lbl, pad + 26, ry);

      ctx.fillStyle = theme.text;
      ctx.font = r.info.font;
      r.info.zeilen.forEach((z, zi) => {
        ctx.fillText(z, pad + 26 + labelW, ry + zi * (r.info.size + 6));
      });
      ry += r.info.zeilen.length * (r.info.size + 6) + (istStory ? 18 : 11);
    });
    y += recH;
  }

  // 5. Monatsverlauf (12 Balken unten im Jahresbild)
  const fussY = H - 48;
  const chartBoxY = y + gap;
  const chartBoxH = fussY - chartBoxY - 34;
  if (chartBoxH >= 140) {
    zeichneKarte(ctx, pad, chartBoxY, innerW, chartBoxH, theme.card, theme.line, 18);
    ctx.fillStyle = theme.accent;
    ctx.font = '700 20px monospace';
    const subM = d.besterMonatIdx >= 0
      ? `MONATSVERLAUF · STÄRKSTER MONAT: ${MONAT_LANG[d.besterMonatIdx].toUpperCase()} (${d.besterMonatAnzahl})`
      : 'MONATSVERLAUF';
    ctx.fillText(subM, pad + 26, chartBoxY + 36);

    const barAreaTop = chartBoxY + 72;
    const barAreaBottom = chartBoxY + chartBoxH - 42;
    const maxBarH = Math.max(36, barAreaBottom - barAreaTop);
    const maxVal = Math.max(1, ...d.proMonat);
    const bGap = 12;
    const bW = Math.floor((innerW - 52 - bGap * 11) / 12);

    d.proMonat.forEach((val, i) => {
      const bx = pad + 26 + i * (bW + bGap);
      const bh = val > 0 ? Math.max(16, Math.round((val / maxVal) * maxBarH)) : 6;
      const by = barAreaBottom - bh;

      ctx.fillStyle = val > 0 ? theme.accent : theme.barTrack;
      rundeEcken(ctx, bx, by, bW, bh, 6);
      ctx.fill();

      if (val > 0) {
        ctx.fillStyle = theme.text;
        ctx.font = '700 18px monospace';
        const vTxt = String(val);
        ctx.fillText(vTxt, bx + (bW - ctx.measureText(vTxt).width) / 2, by - 8);
      }

      ctx.fillStyle = theme.muted;
      ctx.font = '700 17px monospace';
      const ml = MONAT_KURZ[i];
      ctx.fillText(ml, bx + (bW - ctx.measureText(ml).width) / 2, barAreaBottom + 24);
    });
  }
}

function zeichneStatistikCanvas(canvas, d, format) {
  const istStory = format === 'vollbild';
  const W = 1080;
  const H = istStory ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = leseThemeFarben();

  // Hintergrund + Theme-Akzentstreifen oben
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, 0, W, theme.modus === 'special' ? 14 : 10);
  if (theme.modus === 'special') {
    ctx.fillStyle = theme.accent2;
    ctx.fillRect(0, 14, W, 5);
  }

  if (d.istMonat) {
    zeichneMonatsBlatt(ctx, W, H, d, theme, istStory);
  } else {
    zeichneJahresBlatt(ctx, W, H, d, theme, istStory);
  }

  // Fußzeile
  const pad = 64;
  const fussY = H - 36;
  ctx.fillStyle = theme.text;
  ctx.font = '800 28px sans-serif';
  ctx.fillText('leselog', pad, fussY);
  const bw = ctx.measureText('leselog').width;
  ctx.fillStyle = theme.accent;
  ctx.fillText('*', pad + bw + 2, fussY - 3);

  const rechts = d.istMonat ? `${d.monatName} ${d.jahr}` : (d.jahr === 'alle' ? 'Alle Jahre' : `Jahresübersicht ${d.jahr}`);
  ctx.fillStyle = theme.muted;
  ctx.font = '400 21px monospace';
  ctx.fillText(rechts, W - pad - ctx.measureText(rechts).width, fussY);
}

// ---------- Statistik-Bild-Viewer öffnen (12 Monate + 1 Jahresbild) ----------

export function oeffneWrapped(buecher, jahr, lokalFortschritt = {}, startMonat = 'alle', ziele = {}) {
  schliesseWrapped();
  let aktiverMonat = (jahr !== 'alle' && startMonat !== 'alle' && Number(startMonat) >= 1 && Number(startMonat) <= 12)
    ? Number(startMonat)
    : 'alle';
  let teilFormat = 'vollbild';

  const jahrListe = jahr === 'alle' ? buecher : buecher.filter(b => b.jahr === jahr);
  const hatMonat = Array(12).fill(false);
  jahrListe.forEach(b => {
    if (b.status !== 'Beendet' && b.status !== 'Am Lesen') return;
    const m = monatVonBuch(b, lokalFortschritt);
    if (m >= 1 && m <= 12) hatMonat[m - 1] = true;
  });

  const wrap = document.createElement('div');
  wrap.id = 'wrapped-overlay';
  wrap.className = 'wr-overlay';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  document.body.append(wrap);
  aktiverContainer = wrap;

  function render() {
    const d = berechneStatDaten(buecher, jahr, lokalFortschritt, aktiverMonat, ziele);
    const label = d.istMonat ? `${d.monatName} ${d.jahr}` : (jahr === 'alle' ? 'Alle Jahre' : `Jahr ${jahr}`);
    wrap.innerHTML = `
      <div class="wr-share-sheet">
        <div class="wr-share-top">
          <strong>Statistikblatt · ${esc(label)}</strong>
          <button type="button" class="wr-close" id="wr-close" aria-label="Schließen">×</button>
        </div>
        ${jahr !== 'alle' ? `
          <div class="wr-monat-tabs" aria-label="Monat oder Jahr wählen">
            <button type="button" class="wr-pill ${aktiverMonat === 'alle' ? 'aktiv' : ''}" data-wr-monat="alle">Jahr ${esc(jahr)}</button>
            ${MONAT_KURZ.map((lbl, idx) => {
              const nr = idx + 1;
              const aktiv = aktiverMonat === nr;
              const leer = !hatMonat[idx];
              return `<button type="button" class="wr-pill ${aktiv ? 'aktiv' : ''}${leer && !aktiv ? ' wr-pill-leer' : ''}" data-wr-monat="${nr}">${lbl}</button>`;
            }).join('')}
          </div>
        ` : ''}
        <div class="wr-canvas-wrap">
          <canvas id="wr-canvas"></canvas>
        </div>
        <div class="wr-share-tabs">
          <button type="button" class="wr-pill ${teilFormat === 'vollbild' ? 'aktiv' : ''}" data-wr-format="vollbild">Story (9:16)</button>
          <button type="button" class="wr-pill ${teilFormat === 'karte' ? 'aktiv' : ''}" data-wr-format="karte">Karte (4:5)</button>
        </div>
        <div class="wr-share-btns">
          <button type="button" class="wr-action-btn" id="wr-download">Als Bild speichern</button>
          ${typeof navigator.share === 'function' ? '<button type="button" class="wr-action-btn sekund" id="wr-native-share">Teilen …</button>' : ''}
        </div>
      </div>
    `;
    const canvas = wrap.querySelector('#wr-canvas');
    zeichneStatistikCanvas(canvas, d, teilFormat);
  }

  function dateiname() {
    if (aktiverMonat === 'alle') return `leselog-${jahr}-jahr.png`;
    const mm = String(aktiverMonat).padStart(2, '0');
    const name = MONAT_LANG[aktiverMonat - 1].toLowerCase().replace(/ä/g, 'ae');
    return `leselog-${jahr}-${mm}-${name}.png`;
  }

  async function canvasAlsBlob() {
    const canvas = wrap.querySelector('#wr-canvas');
    if (!canvas) return null;
    return await new Promise(res => canvas.toBlob(res, 'image/png'));
  }

  wrap.addEventListener('click', async e => {
    if (e.target.closest('#wr-close')) { schliesseWrapped(); return; }
    const mBtn = e.target.closest('[data-wr-monat]');
    if (mBtn) {
      aktiverMonat = mBtn.dataset.wrMonat === 'alle' ? 'alle' : Number(mBtn.dataset.wrMonat);
      render();
      return;
    }
    const fBtn = e.target.closest('[data-wr-format]');
    if (fBtn) { teilFormat = fBtn.dataset.wrFormat; render(); return; }

    if (e.target.closest('#wr-download')) {
      const blob = await canvasAlsBlob();
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = dateiname();
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return;
    }

    if (e.target.closest('#wr-native-share')) {
      const blob = await canvasAlsBlob();
      if (!blob) return;
      const fname = dateiname();
      const file = new File([blob], fname, { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: `Leselog Statistik` });
          return;
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      a.click();
    }
  });

  keyHandler = e => {
    if (e.key === 'Escape') schliesseWrapped();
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
