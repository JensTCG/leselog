// Leselog – Monats- & Jahresstatistik als reine Typografie-Karten (12 Monate + 1 Jahresbild, ohne Cover).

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
  const formate = FORMAT_LABELS.map(([id, sing, plur]) => {
    const n = beendet.filter(b => b.format === id).length;
    return { id, anzahl: n, text: `${n} ${n === 1 ? sing : plur}` };
  });
  const aktiveFormate = formate.filter(f => f.anzahl > 0);
  const formatZeile = aktiveFormate.map(f => f.text).join(' · ');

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

  // Autoren & Bewertung
  const autoren = new Set(beendet.map(b => String(b.autor || '').trim()).filter(Boolean)).size;
  const bewertet = beendet.filter(b => b.bewertung > 0);
  const schnitt = bewertet.length
    ? bewertet.reduce((s, b) => s + b.bewertung, 0) / bewertet.length
    : 0;

  // Genres
  const genreMap = new Map();
  beendet.forEach(b => {
    String(b.genre || '').split('/').map(s => s.trim()).filter(Boolean).forEach(g => {
      genreMap.set(g, (genreMap.get(g) || 0) + 1);
    });
  });
  const topGenres = [...genreMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // Stärkster Monat (für Jahresbild)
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

  // Rekorde (Buch, Manga, Comic, Hörbuch)
  const minMax = (arr, key) => {
    if (!arr.length) return { lang: null, kurz: null };
    let lang = arr[0];
    let kurz = arr[0];
    for (const item of arr) {
      if (item[key] > lang[key]) lang = item;
      if (item[key] < kurz[key]) kurz = item;
    }
    return { lang, kurz };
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
    titel: jahr === 'alle' ? 'ALLE JAHRE' : istMonat ? `${MONAT_LANG[monatNr - 1].toUpperCase()} ${jahr}` : String(jahr),
    beendetAnzahl: beendet.length,
    angefangenAnzahl: angefangen.length,
    jahresZiel,
    kumuliertBisMonat,
    formate,
    aktiveFormate,
    formatZeile,
    seiten,
    hoerMin,
    hoerStd,
    autoren,
    schnitt,
    topGenres,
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
      bg1: '#050508',
      bg2: '#151126',
      boxBg: 'rgba(255, 199, 44, 0.08)',
      text: varVal('--text', '#FAF6EC'),
      muted: varVal('--muted', '#C2BCD0'),
      accent: varVal('--accent', '#FFC72C'),
      accent2: varVal('--neon2', '#FF007F'),
      line: 'rgba(255, 199, 44, 0.36)',
      barTrack: 'rgba(255, 255, 255, 0.14)',
    };
  }
  if (istDark) {
    return {
      modus: 'dark',
      bg1: varVal('--bg', '#111111'),
      bg2: '#1C1C1C',
      boxBg: 'rgba(255, 255, 255, 0.05)',
      text: varVal('--text', '#FFFFFF'),
      muted: varVal('--muted', '#CCCCCC'),
      accent: varVal('--accent', '#E5483B'),
      accent2: varVal('--accent', '#E5483B'),
      line: 'rgba(255, 255, 255, 0.22)',
      barTrack: 'rgba(255, 255, 255, 0.14)',
    };
  }
  return {
    modus: 'light',
    bg1: varVal('--bg', '#FFFFFF'),
    bg2: '#F5F5F5',
    boxBg: '#FFFFFF',
    text: varVal('--text', '#111111'),
    muted: varVal('--muted', '#4A4A4A'),
    accent: varVal('--accent', '#D7372B'),
    accent2: '#111111',
    line: 'rgba(17, 17, 17, 0.22)',
    barTrack: 'rgba(17, 17, 17, 0.12)',
  };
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

function kuerzeText(ctx, text, maxW) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  let out = s;
  while (out.length > 3 && ctx.measureText(out + '…').width > maxW) {
    out = out.slice(0, -1);
  }
  return out.trim() + '…';
}

function zeichneStatistikCanvas(canvas, d, format) {
  const istStory = format === 'vollbild';
  const W = 1080;
  const H = istStory ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = leseThemeFarben();

  // Hintergrund
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bg1);
  bg.addColorStop(1, theme.bg2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Akzentstreifen oben
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, 0, W, theme.modus === 'special' ? 16 : 12);
  if (theme.modus === 'special') {
    ctx.fillStyle = theme.accent2;
    ctx.fillRect(0, 16, W, 6);
  }

  const pad = 72;
  const innerW = W - pad * 2;
  let y = istStory ? 124 : 88;

  // 1. Header
  ctx.fillStyle = theme.accent;
  ctx.font = '700 26px monospace';
  ctx.fillText(d.istMonat ? 'LESELOG · MONATSSTATISTIK' : 'LESELOG · JAHRESSTATISTIK', pad, y);

  y += istStory ? 84 : 68;
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${istStory ? 74 : 62}px sans-serif`;
  ctx.fillText(d.titel, pad, y, innerW);

  // 2. Jahresziel-Balken (kumulativ bei Monaten, gesamt beim Jahr)
  if (d.jahresZiel > 0) {
    y += istStory ? 44 : 30;
    const zielH = istStory ? 132 : 108;
    ctx.fillStyle = theme.boxBg;
    rundeEcken(ctx, pad, y, innerW, zielH, 14);
    ctx.fill();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    const stand = d.istMonat ? d.kumuliertBisMonat : d.beendetAnzahl;
    const pct = Math.min(100, Math.round((stand / d.jahresZiel) * 100));
    const zielLabel = d.istMonat
      ? `JAHRESZIEL ${d.jahr} (BIS ${d.monatName.toUpperCase()})`
      : `JAHRESZIEL ${d.jahr}`;

    ctx.fillStyle = theme.muted;
    ctx.font = '700 22px monospace';
    ctx.fillText(zielLabel, pad + 26, y + (istStory ? 42 : 34));

    const rechtsTxt = `${zahl(stand)} / ${zahl(d.jahresZiel)} Bücher${d.istMonat && d.beendetAnzahl > 0 ? ` (+${zahl(d.beendetAnzahl)})` : ''}`;
    ctx.fillStyle = theme.accent;
    ctx.font = '800 30px monospace';
    const rw = ctx.measureText(rechtsTxt).width;
    ctx.fillText(rechtsTxt, W - pad - 26 - rw, y + (istStory ? 44 : 36));

    // Fortschrittsbalken
    const barX = pad + 26;
    const barY = y + (istStory ? 76 : 64);
    const barW = innerW - 52;
    const barH = 22;
    ctx.fillStyle = theme.barTrack;
    rundeEcken(ctx, barX, barY, barW, barH, 11);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = theme.accent;
      rundeEcken(ctx, barX, barY, Math.max(22, Math.round((pct / 100) * barW)), barH, 11);
      ctx.fill();
    }
    y += zielH;
  }

  // 3. Haupt-Block: Bücher beendet + Format-Aufschlüsselung
  y += istStory ? 44 : 28;
  const hauptH = istStory ? 184 : 148;
  ctx.fillStyle = theme.boxBg;
  rundeEcken(ctx, pad, y, innerW, hauptH, 14);
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.font = `900 ${istStory ? 76 : 62}px monospace`;
  const numTxt = zahl(d.beendetAnzahl);
  ctx.fillText(numTxt, pad + 28, y + (istStory ? 92 : 76));
  const numW = ctx.measureText(numTxt).width;

  ctx.fillStyle = theme.text;
  ctx.font = `700 ${istStory ? 38 : 32}px sans-serif`;
  ctx.fillText(
    d.beendetAnzahl === 1 ? 'Buch beendet' : 'Bücher beendet',
    pad + 28 + numW + 22,
    y + (istStory ? 84 : 70)
  );

  ctx.fillStyle = theme.muted;
  ctx.font = `700 ${istStory ? 25 : 22}px monospace`;
  const fmtText = d.formatZeile || (d.angefangenAnzahl ? `${d.angefangenAnzahl} aktuell am Lesen / Hören` : 'Noch keine beendeten Titel');
  ctx.fillText(kuerzeText(ctx, fmtText, innerW - 56), pad + 28, y + (istStory ? 148 : 120));
  y += hauptH;

  // 4. 2x2 KPI-Kacheln
  y += istStory ? 32 : 24;
  const kacheln = [
    [zahl(d.seiten), 'Seiten gelesen'],
    [`${dez(d.hoerStd)} Std.`, `${zahl(d.hoerMin)} Min. Hörbuch`],
    [zahl(d.autoren), d.autoren === 1 ? 'Autor' : 'Eindeutige Autoren'],
    d.istMonat
      ? [d.schnitt ? `${dez(d.schnitt)} ★` : '–', 'Ø Bewertung']
      : (d.besterMonatIdx >= 0
          ? [MONAT_LANG[d.besterMonatIdx], `Stärkster Monat (${d.besterMonatAnzahl})`]
          : [d.schnitt ? `${dez(d.schnitt)} ★` : '–', 'Ø Bewertung']),
  ];
  const gap = 20;
  const boxW = Math.floor((innerW - gap) / 2);
  const boxH = istStory ? 156 : 124;

  kacheln.forEach(([val, lbl], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = pad + col * (boxW + gap);
    const by = y + row * (boxH + gap);

    ctx.fillStyle = theme.boxBg;
    rundeEcken(ctx, bx, by, boxW, boxH, 14);
    ctx.fill();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.font = `800 ${istStory ? 46 : 38}px monospace`;
    ctx.fillText(kuerzeText(ctx, val, boxW - 48), bx + 24, by + (istStory ? 74 : 58));

    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 24 : 21}px monospace`;
    ctx.fillText(kuerzeText(ctx, lbl, boxW - 48), bx + 24, by + (istStory ? 120 : 98));
  });
  y += 2 * boxH + gap;

  // 5. Unterer Bereich:
  //    - Im Monatsmodus: Genres + (optional) Monats-Rekorde
  //    - Im Jahresmodus: Alle Rekorde (Buch, Manga, Comic, Hörbuch – jeweils Längstes & Kürzestes)
  y += istStory ? 40 : 26;

  if (d.istMonat) {
    // Genres-Box
    if (d.topGenres.length > 0) {
      ctx.fillStyle = theme.accent;
      ctx.font = '700 22px monospace';
      ctx.fillText('GENRES IN DIESEM MONAT', pad, y);
      y += istStory ? 42 : 34;

      const maxG = istStory ? 5 : 3;
      d.topGenres.slice(0, maxG).forEach(([name, count]) => {
        ctx.fillStyle = theme.text;
        ctx.font = `700 ${istStory ? 28 : 24}px sans-serif`;
        ctx.fillText(kuerzeText(ctx, name, innerW - 120), pad, y);

        const cTxt = `${count}×`;
        ctx.fillStyle = theme.accent;
        ctx.font = `700 ${istStory ? 28 : 24}px monospace`;
        ctx.fillText(cTxt, W - pad - ctx.measureText(cTxt).width, y);
        y += istStory ? 46 : 36;
      });
    }

    // Kompakte Monats-Rekorde (falls Platz)
    const monatsRecs = [
      d.rekorde.buch.lang ? ['Längstes Buch', `${zahl(d.rekorde.buch.lang.seiten)} S. · ${d.rekorde.buch.lang.titel}`] : null,
      d.rekorde.manga.lang ? ['Längster Manga', `${zahl(d.rekorde.manga.lang.seiten)} S. · ${d.rekorde.manga.lang.titel}`] : null,
      d.rekorde.comic.lang ? ['Längster Comic', `${zahl(d.rekorde.comic.lang.seiten)} S. · ${d.rekorde.comic.lang.titel}`] : null,
      d.rekorde.hoerbuch.lang ? ['Längstes Hörbuch', `${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} Std. · ${d.rekorde.hoerbuch.lang.titel}`] : null,
    ].filter(Boolean);

    if (monatsRecs.length > 0 && y < H - 180) {
      y += 18;
      ctx.strokeStyle = theme.line;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(W - pad, y);
      ctx.stroke();
      y += 42;

      ctx.fillStyle = theme.accent;
      ctx.font = '700 22px monospace';
      ctx.fillText('HIGHLIGHTS', pad, y);
      y += 40;

      monatsRecs.forEach(([lbl, val]) => {
        if (y > H - 95) return;
        ctx.fillStyle = theme.muted;
        ctx.font = '700 22px monospace';
        ctx.fillText(lbl, pad, y);
        ctx.fillStyle = theme.text;
        ctx.font = '600 24px sans-serif';
        const valX = pad + 260;
        ctx.fillText(kuerzeText(ctx, val, W - pad - valX), valX, y);
        y += istStory ? 44 : 36;
      });
    }
  } else {
    // Jahresmodus: Alle Rekorde (Buch, Manga, Comic, Hörbuch – jeweils Längstes & Kürzestes)
    ctx.fillStyle = theme.accent;
    ctx.font = '700 22px monospace';
    ctx.fillText('REKORDE (LÄNGSTES & KÜRZESTES)', pad, y);
    y += istStory ? 44 : 34;

    const zeilen = [
      ['Buch (lang)', d.rekorde.buch.lang ? `${zahl(d.rekorde.buch.lang.seiten)} S. · ${d.rekorde.buch.lang.titel}` : '–'],
      ['Buch (kurz)', d.rekorde.buch.kurz ? `${zahl(d.rekorde.buch.kurz.seiten)} S. · ${d.rekorde.buch.kurz.titel}` : '–'],
      ['Manga (lang)', d.rekorde.manga.lang ? `${zahl(d.rekorde.manga.lang.seiten)} S. · ${d.rekorde.manga.lang.titel}` : '–'],
      ['Manga (kurz)', d.rekorde.manga.kurz ? `${zahl(d.rekorde.manga.kurz.seiten)} S. · ${d.rekorde.manga.kurz.titel}` : '–'],
      ['Comic (lang)', d.rekorde.comic.lang ? `${zahl(d.rekorde.comic.lang.seiten)} S. · ${d.rekorde.comic.lang.titel}` : '–'],
      ['Comic (kurz)', d.rekorde.comic.kurz ? `${zahl(d.rekorde.comic.kurz.seiten)} S. · ${d.rekorde.comic.kurz.titel}` : '–'],
      ['Hörbuch (lang)', d.rekorde.hoerbuch.lang ? `${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} Std. · ${d.rekorde.hoerbuch.lang.titel}` : '–'],
      ['Hörbuch (kurz)', d.rekorde.hoerbuch.kurz ? `${minZuHm(d.rekorde.hoerbuch.kurz.dauerMinuten)} Std. · ${d.rekorde.hoerbuch.kurz.titel}` : '–'],
    ];

    const schrittY = istStory ? 56 : 42;
    const labelW = 240;
    zeilen.forEach(([lbl, val], idx) => {
      if (y > H - 90) return;
      if (idx > 0 && idx % 2 === 0) {
        ctx.strokeStyle = theme.line;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, y - schrittY * 0.65);
        ctx.lineTo(W - pad, y - schrittY * 0.65);
        ctx.stroke();
      }
      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${istStory ? 23 : 20}px monospace`;
      ctx.fillText(lbl, pad, y);

      ctx.fillStyle = val === '–' ? theme.muted : theme.text;
      ctx.font = `600 ${istStory ? 25 : 22}px sans-serif`;
      ctx.fillText(kuerzeText(ctx, val, innerW - labelW), pad + labelW, y);
      y += schrittY;
    });

    // Optional Ø Bewertung im Jahresbild unten anzeigen, falls Platz
    if (d.schnitt > 0 && y < H - 95) {
      y += 10;
      ctx.fillStyle = theme.muted;
      ctx.font = '700 22px monospace';
      ctx.fillText(`Ø Bewertung: ${dez(d.schnitt)} ★${d.topGenres[0] ? ` · Top-Genre: ${d.topGenres[0][0]}` : ''}`, pad, y, innerW);
    }
  }

  // Fußzeile
  ctx.fillStyle = theme.accent;
  ctx.font = '700 24px monospace';
  ctx.fillText('LESELOG', pad, H - 44);
  const rechtsFuss = d.istMonat ? `${d.monatName} ${d.jahr}` : String(d.jahr === 'alle' ? 'Alle Jahre' : d.jahr);
  ctx.fillStyle = theme.muted;
  ctx.font = '400 22px monospace';
  ctx.fillText(rechtsFuss, W - pad - ctx.measureText(rechtsFuss).width, H - 44);
}

// ---------- Statistik-Bild-Viewer öffnen (12 Monate + 1 Jahresbild) ----------

export function oeffneWrapped(buecher, jahr, lokalFortschritt = {}, startMonat = 'alle', ziele = {}) {
  schliesseWrapped();
  let aktiverMonat = (jahr !== 'alle' && startMonat !== 'alle' && Number(startMonat) >= 1 && Number(startMonat) <= 12)
    ? Number(startMonat)
    : 'alle';
  let teilFormat = 'vollbild';

  // Prüfen, welche Monate Daten enthalten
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

  function aktuellerDatensatz() {
    return berechneStatDaten(buecher, jahr, lokalFortschritt, aktiverMonat, ziele);
  }

  function render() {
    const d = aktuellerDatensatz();
    const dateiLabel = d.istMonat ? `${d.monatName} ${d.jahr}` : (jahr === 'alle' ? 'Alle Jahre' : `Jahr ${jahr}`);
    wrap.innerHTML = `
      <div class="wr-share-sheet">
        <div class="wr-share-top">
          <strong>Statistik-Bild · ${esc(dateiLabel)}</strong>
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
