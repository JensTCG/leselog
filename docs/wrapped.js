// Leselog – Monats- & Jahresstatistik im modernen Bento-Design (12 Monate + 1 Jahresbild, ohne Cover).

import { holeFortschritt, berechneGehoerteMinuten, berechneGeleseneSeiten, minZuHm } from './fortschritt.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });

const MONAT_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONAT_KLEIN = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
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

function tageZwischen(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const a = new Date(startIso + 'T00:00:00');
  const b = new Date(endIso + 'T00:00:00');
  if (isNaN(a.getTime()) || isNaN(b.getTime()) || b < a) return null;
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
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

  // Format-Aufschlüsselung (inkl. Prozent für Format-Donut)
  const gesamtBeendet = Math.max(1, beendet.length);
  const formate = FORMAT_LABELS.map(([id, sing, plur]) => {
    const n = beendet.filter(b => b.format === id).length;
    return { id, anzahl: n, pct: Math.round((n / gesamtBeendet) * 100), text: `${n} ${n === 1 ? sing : plur}` };
  });
  const aktiveFormate = formate.filter(f => f.anzahl > 0);
  const formatZeile = aktiveFormate.map(f => f.text).join(' · ');

  // Sterne-Verteilung (5★ bis 1★)
  const bewertetGesamt = Math.max(1, beendet.filter(b => b.bewertung > 0).length);
  const sterneVerteilung = [5, 4, 3, 2, 1].map(s => {
    const n = beendet.filter(b => Math.round(b.bewertung) === s).length;
    return { sterne: s, anzahl: n, pct: beendet.some(b => b.bewertung > 0) ? Math.round((n / bewertetGesamt) * 100) : 0 };
  });

  // Top 5 Titel (beste Bewertung zuerst, dann neueste)
  const top5 = beendet
    .slice()
    .sort((a, b) => (b.bewertung || 0) - (a.bewertung || 0) || (b.enddatum || '').localeCompare(a.enddatum || ''))
    .slice(0, 5);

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

  // Autoren & Bewertung & Top-Autor
  const autorMap = new Map();
  beendet.forEach(b => {
    const a = String(b.autor || '').trim();
    if (a) autorMap.set(a, (autorMap.get(a) || 0) + 1);
  });
  const topAutor = [...autorMap.entries()].sort((a, b) => b[1] - a[1])[0] || null;

  const bewertet = beendet.filter(b => b.bewertung > 0);
  const schnitt = bewertet.length
    ? bewertet.reduce((s, b) => s + b.bewertung, 0) / bewertet.length
    : 0;

  // Ø Lesetage pro Titel
  const dauerListe = beendet.map(b => tageZwischen(b.startdatum, b.enddatum)).filter(Boolean);
  const schnittTage = dauerListe.length
    ? dauerListe.reduce((s, v) => s + v, 0) / dauerListe.length
    : 0;

  // Genres (inkl. Prozent)
  const genreMap = new Map();
  beendet.forEach(b => {
    String(b.genre || '').split('/').map(s => s.trim()).filter(Boolean).forEach(g => {
      genreMap.set(g, (genreMap.get(g) || 0) + 1);
    });
  });
  const topGenres = [...genreMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const genreGesamt = topGenres.reduce((s, [, n]) => s + n, 0) || 1;
  const genresMitPct = topGenres.map(([name, n]) => ({ name, anzahl: n, pct: Math.round((n / genreGesamt) * 100) }));

  // Monatsverteilung im Jahr (für Balkendiagramm unten)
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
    titel: jahr === 'alle' ? 'Alle Jahre' : istMonat ? `${MONAT_LANG[monatNr - 1]} ${jahr}` : String(jahr),
    beendetAnzahl: beendet.length,
    angefangenAnzahl: angefangen.length,
    jahresZiel,
    kumuliertBisMonat,
    aktiveFormate,
    formatZeile,
    sterneVerteilung,
    top5,
    seiten,
    hoerMin,
    hoerStd,
    autoren: autorMap.size,
    topAutor,
    schnitt,
    schnittTage,
    topGenres,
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
      bg: '#09080F',
      card: '#161424',
      cardStrong: '#1E1A30',
      text: varVal('--text', '#FAF6EC'),
      muted: varVal('--muted', '#A8A0BD'),
      accent: varVal('--accent', '#FFC72C'),
      accent2: varVal('--neon2', '#FF007F'),
      barMuted: 'rgba(255, 199, 44, 0.22)',
      barTrack: 'rgba(255, 255, 255, 0.10)',
    };
  }
  if (istDark) {
    return {
      modus: 'dark',
      bg: '#121012',
      card: '#211D21',
      cardStrong: '#2A242A',
      text: '#F7F3F0',
      muted: '#A89FA5',
      accent: varVal('--accent', '#E5483B'),
      accent2: varVal('--accent', '#E5483B'),
      barMuted: 'rgba(229, 72, 59, 0.28)',
      barTrack: 'rgba(255, 255, 255, 0.10)',
    };
  }
  return {
    modus: 'light',
    bg: '#F4F2EE',
    card: '#FFFFFF',
    cardStrong: '#EBE7E0',
    text: '#141414',
    muted: '#66635E',
    accent: varVal('--accent', '#D7372B'),
    accent2: '#141414',
    barMuted: 'rgba(215, 55, 43, 0.24)',
    barTrack: 'rgba(20, 20, 20, 0.08)',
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

function kuerzeText(ctx, text, maxW) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  let out = s;
  while (out.length > 3 && ctx.measureText(out + '…').width > maxW) {
    out = out.slice(0, -1);
  }
  return out.trim() + '…';
}

function zeichneBentoKarte(ctx, x, y, w, h, fill, radius = 26) {
  ctx.fillStyle = fill;
  rundeEcken(ctx, x, y, w, h, radius);
  ctx.fill();
}

function zeichneStatistikCanvas(canvas, d, format) {
  const istStory = format === 'vollbild';
  const W = 1080;
  const H = istStory ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = leseThemeFarben();

  // Ruhiger, moderner Hintergrund
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 64;
  const innerW = W - pad * 2;
  const gap = 22;
  let y = istStory ? 104 : 76;

  // 1. Kicker (wie "2026 · by the numbers")
  ctx.fillStyle = theme.accent;
  ctx.font = '700 28px monospace';
  const kicker = d.istMonat ? `${d.titel.toLowerCase()} · in zahlen` : `${d.titel.toLowerCase()} · in zahlen`;
  ctx.fillText(kicker, pad, y);

  // 2. Große Hero-Zahl (wie "26 books*") + optional Ziel-Pill rechts
  y += istStory ? 148 : 118;
  const heroNum = zahl(d.beendetAnzahl);
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${istStory ? 156 : 124}px sans-serif`;
  ctx.fillText(heroNum, pad, y);
  const heroW = ctx.measureText(heroNum).width;

  const heroWord = d.beendetAnzahl === 1 ? 'Buch' : 'Bücher';
  ctx.font = `800 ${istStory ? 54 : 44}px sans-serif`;
  ctx.fillText(heroWord, pad + heroW + 18, y - 8);
  const wordW = ctx.measureText(heroWord).width;

  ctx.fillStyle = theme.accent;
  ctx.fillText('*', pad + heroW + 18 + wordW + 2, y - 16);

  // Ziel-Pill rechts neben dem Hero (wenn Jahresziel gesetzt)
  if (d.jahresZiel > 0) {
    const stand = d.istMonat ? d.kumuliertBisMonat : d.beendetAnzahl;
    const pct = Math.round((stand / d.jahresZiel) * 100);
    const pillTxt = `${zahl(stand)} / ${zahl(d.jahresZiel)} (${pct}%)`;
    ctx.font = '700 24px monospace';
    const pw = ctx.measureText(pillTxt).width + 40;
    const ph = 52;
    const px = W - pad - pw;
    const py = y - (istStory ? 84 : 68);
    zeichneBentoKarte(ctx, px, py, pw, ph, theme.cardStrong, 26);
    ctx.fillStyle = theme.accent;
    ctx.fillText(pillTxt, px + 20, py + 34);
  }

  // Format-Zeile direkt unter dem Hero (falls vorhanden)
  if (d.formatZeile) {
    y += istStory ? 44 : 34;
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${istStory ? 26 : 22}px monospace`;
    ctx.fillText(kuerzeText(ctx, d.formatZeile, innerW), pad, y);
  }

  // 3. 2x2 Bento-Kacheln
  y += istStory ? 44 : 28;
  const kacheln = [
    { val: zahl(d.seiten), lbl: 'Seiten gelesen', akzentSuffix: '' },
    { val: `${dez(d.hoerStd)} h`, lbl: `${zahl(d.hoerMin)} Min. Hörbuch`, akzentSuffix: '' },
    { val: d.schnitt ? dez(d.schnitt) : '–', lbl: 'Ø Bewertung', akzentSuffix: d.schnitt ? ' ★' : '' },
    d.jahresZiel > 0
      ? {
          val: `${zahl(d.istMonat ? d.kumuliertBisMonat : d.beendetAnzahl)}/${zahl(d.jahresZiel)}`,
          lbl: d.istMonat ? `Jahresziel bis ${d.monatName}` : `Jahresziel ${d.jahr}`,
          akzentSuffix: '',
        }
      : { val: zahl(d.autoren), lbl: d.autoren === 1 ? 'Autor' : 'Eindeutige Autoren', akzentSuffix: '' },
  ];

  const boxW = Math.floor((innerW - gap) / 2);
  const boxH = istStory ? 168 : 126;

  kacheln.forEach((k, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = pad + col * (boxW + gap);
    const by = y + row * (boxH + gap);

    zeichneBentoKarte(ctx, bx, by, boxW, boxH, theme.card, 26);

    ctx.fillStyle = theme.text;
    ctx.font = `800 ${istStory ? 54 : 42}px sans-serif`;
    const valDraw = kuerzeText(ctx, k.val, boxW - 64);
    ctx.fillText(valDraw, bx + 30, by + (istStory ? 84 : 64));

    if (k.akzentSuffix) {
      const vw = ctx.measureText(valDraw).width;
      ctx.fillStyle = theme.accent;
      ctx.fillText(k.akzentSuffix, bx + 30 + vw, by + (istStory ? 84 : 64));
    }

    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 25 : 21}px monospace`;
    ctx.fillText(kuerzeText(ctx, k.lbl, boxW - 60), bx + 30, by + (istStory ? 132 : 102));
  });
  y += 2 * boxH + gap;

  // 4. Volle-Breite Highlight-Bento-Karte (Meistgelesener Autor / Top-Genre)
  y += gap;
  const fullH = istStory ? 142 : 108;
  zeichneBentoKarte(ctx, pad, y, innerW, fullH, theme.card, 26);

  if (d.topAutor) {
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${istStory ? 40 : 32}px sans-serif`;
    ctx.fillText(kuerzeText(ctx, d.topAutor[0], innerW - 64), pad + 30, y + (istStory ? 68 : 52));
    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 24 : 20}px monospace`;
    const subAutor = `meistgelesen · ${d.topAutor[1]} Titel${d.topGenres[0] ? `   ·   top-genre: ${d.topGenres[0][0]}` : ''}`;
    ctx.fillText(kuerzeText(ctx, subAutor, innerW - 64), pad + 30, y + (istStory ? 112 : 86));
  } else {
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${istStory ? 26 : 22}px monospace`;
    ctx.fillText('Noch keine beendeten Titel in diesem Zeitraum', pad + 30, y + (istStory ? 80 : 62));
  }
  y += fullH;

  // 5. Rekorde / Genres Bento-Bereich (rein typografisch, keine Cover!)
  y += gap;
  if (d.istMonat) {
    // 3 Karten nebeneinander wie bei otium (nur Typografie, groß & klar)
    const triW = Math.floor((innerW - gap * 2) / 3);
    const triH = istStory ? 280 : 210;
    const genreTxt = d.topGenres.length ? d.topGenres.map(([g, n]) => `${g} (${n})`).join(', ') : '–';
    const langTitel = d.rekorde.buch.lang || d.rekorde.manga.lang || d.rekorde.comic.lang;
    const triKarten = [
      {
        kicker: 'TOP-GENRE',
        titel: d.topGenres[0] ? d.topGenres[0][0] : '–',
        wert: d.topGenres[0] ? `${d.topGenres[0][1]} Titel` : '',
        extra: d.topGenres[1] ? `+ ${d.topGenres[1][0]}` : '',
      },
      {
        kicker: 'LÄNGSTER TITEL',
        titel: langTitel ? langTitel.titel : '–',
        wert: langTitel ? `${zahl(langTitel.seiten)} Seiten` : '',
        extra: langTitel ? langTitel.format : '',
      },
      {
        kicker: 'TOP-HÖRBUCH',
        titel: d.rekorde.hoerbuch.lang ? d.rekorde.hoerbuch.lang.titel : '–',
        wert: d.rekorde.hoerbuch.lang ? `${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} Std.` : (d.hoerMin > 0 ? `${dez(d.hoerStd)} Std.` : ''),
        extra: d.hoerMin > 0 ? `${zahl(d.hoerMin)} Min.` : '',
      },
    ];

    triKarten.forEach((tk, i) => {
      const tx = pad + i * (triW + gap);
      zeichneBentoKarte(ctx, tx, y, triW, triH, theme.card, 26);

      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${istStory ? 19 : 17}px monospace`;
      ctx.fillText(tk.kicker, tx + 24, y + (istStory ? 48 : 38));

      ctx.fillStyle = theme.text;
      ctx.font = `800 ${istStory ? 30 : 25}px sans-serif`;
      const maxTW = triW - 48;
      // 2-Zeilen-Umbruch für längere Titel
      const worte = String(tk.titel).split(' ');
      let z1 = '';
      let z2 = '';
      for (const w of worte) {
        if (ctx.measureText((z1 ? z1 + ' ' : '') + w).width <= maxTW) {
          z1 = z1 ? z1 + ' ' + w : w;
        } else {
          z2 = z2 ? z2 + ' ' + w : w;
        }
      }
      ctx.fillText(kuerzeText(ctx, z1 || tk.titel, maxTW), tx + 24, y + (istStory ? 112 : 88));
      if (z2) {
        ctx.fillText(kuerzeText(ctx, z2, maxTW), tx + 24, y + (istStory ? 150 : 120));
      }

      if (tk.wert) {
        ctx.fillStyle = theme.accent;
        ctx.font = `800 ${istStory ? 28 : 24}px monospace`;
        ctx.fillText(kuerzeText(ctx, tk.wert, maxTW), tx + 24, y + triH - (istStory ? 56 : 44));
      }
      if (tk.extra) {
        ctx.fillStyle = theme.muted;
        ctx.font = `400 ${istStory ? 20 : 18}px monospace`;
        ctx.fillText(kuerzeText(ctx, tk.extra, maxTW), tx + 24, y + triH - (istStory ? 24 : 18));
      }
    });
    y += triH;

    // In Story-Ansicht zusätzlich komplette Genre-Zeile
    if (istStory && d.topGenres.length > 0) {
      y += gap;
      const gH = 104;
      zeichneBentoKarte(ctx, pad, y, innerW, gH, theme.card, 24);
      ctx.fillStyle = theme.muted;
      ctx.font = '700 20px monospace';
      ctx.fillText('GENRES', pad + 28, y + 40);
      ctx.fillStyle = theme.text;
      ctx.font = '600 24px sans-serif';
      ctx.fillText(kuerzeText(ctx, genreTxt, innerW - 56), pad + 28, y + 78);
      y += gH;
    }
  } else {
    // Jahresbild: 4 Rekord-Bento-Karten (2x2) für Buch, Manga, Comic & Hörbuch (jeweils Längstes + Kürzestes)
    const recKarten = [
      {
        label: 'BUCH (SEITEN)',
        lang: d.rekorde.buch.lang ? `${zahl(d.rekorde.buch.lang.seiten)} S. · ${d.rekorde.buch.lang.titel}` : '–',
        kurz: d.rekorde.buch.kurz ? `${zahl(d.rekorde.buch.kurz.seiten)} S. · ${d.rekorde.buch.kurz.titel}` : '–',
      },
      {
        label: 'MANGA (SEITEN)',
        lang: d.rekorde.manga.lang ? `${zahl(d.rekorde.manga.lang.seiten)} S. · ${d.rekorde.manga.lang.titel}` : '–',
        kurz: d.rekorde.manga.kurz ? `${zahl(d.rekorde.manga.kurz.seiten)} S. · ${d.rekorde.manga.kurz.titel}` : '–',
      },
      {
        label: 'COMIC (SEITEN)',
        lang: d.rekorde.comic.lang ? `${zahl(d.rekorde.comic.lang.seiten)} S. · ${d.rekorde.comic.lang.titel}` : '–',
        kurz: d.rekorde.comic.kurz ? `${zahl(d.rekorde.comic.kurz.seiten)} S. · ${d.rekorde.comic.kurz.titel}` : '–',
      },
      {
        label: 'HÖRBUCH (DAUER)',
        lang: d.rekorde.hoerbuch.lang ? `${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} h · ${d.rekorde.hoerbuch.lang.titel}` : '–',
        kurz: d.rekorde.hoerbuch.kurz ? `${minZuHm(d.rekorde.hoerbuch.kurz.dauerMinuten)} h · ${d.rekorde.hoerbuch.kurz.titel}` : '–',
      },
    ];
    const rW = Math.floor((innerW - gap) / 2);
    const rH = istStory ? 186 : 132;

    recKarten.forEach((rk, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const rx = pad + col * (rW + gap);
      const ry = y + row * (rH + gap);

      zeichneBentoKarte(ctx, rx, ry, rW, rH, theme.card, 24);

      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${istStory ? 20 : 17}px monospace`;
      ctx.fillText(rk.label, rx + 24, ry + (istStory ? 42 : 32));

      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${istStory ? 19 : 16}px monospace`;
      ctx.fillText('↑', rx + 24, ry + (istStory ? 92 : 70));
      ctx.fillStyle = theme.text;
      ctx.font = `600 ${istStory ? 23 : 19}px sans-serif`;
      ctx.fillText(kuerzeText(ctx, rk.lang, rW - 72), rx + 50, ry + (istStory ? 92 : 70));

      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${istStory ? 19 : 16}px monospace`;
      ctx.fillText('↓', rx + 24, ry + (istStory ? 142 : 106));
      ctx.fillStyle = theme.text;
      ctx.font = `600 ${istStory ? 23 : 19}px sans-serif`;
      ctx.fillText(kuerzeText(ctx, rk.kurz, rW - 72), rx + 50, ry + (istStory ? 142 : 106));
    });
    y += 2 * rH + gap;
  }

  // 6. Monats-Balkendiagramm ganz unten (wie bei otium!)
  const fussY = H - 56;
  const chartBottom = fussY - (istStory ? 92 : 66);
  const chartMaxH = Math.max(70, Math.min(istStory ? 220 : 130, chartBottom - y - 48));
  const maxVal = Math.max(1, ...d.proMonat);
  const barGap = 14;
  const barW = Math.floor((innerW - barGap * 11) / 12);

  d.proMonat.forEach((val, i) => {
    const bx = pad + i * (barW + barGap);
    const bh = val > 0 ? Math.max(20, Math.round((val / maxVal) * chartMaxH)) : 10;
    const by = chartBottom - bh;

    let farbe = theme.barTrack;
    if (val > 0) {
      if (d.istMonat) {
        farbe = (i + 1 === d.monatNr) ? theme.accent : theme.barMuted;
      } else {
        farbe = theme.accent;
      }
    }
    zeichneBentoKarte(ctx, bx, by, barW, bh, farbe, 10);

    // Monatslabel darunter
    ctx.fillStyle = (d.istMonat && i + 1 === d.monatNr) ? theme.text : theme.muted;
    ctx.font = `${(d.istMonat && i + 1 === d.monatNr) ? '700' : '400'} 21px monospace`;
    const lbl = MONAT_KLEIN[i];
    const lw = ctx.measureText(lbl).width;
    ctx.fillText(lbl, bx + (barW - lw) / 2, chartBottom + 32);
  });

  // 7. Fußzeile (wie "otium*")
  ctx.fillStyle = theme.text;
  ctx.font = '800 34px sans-serif';
  ctx.fillText('leselog', pad, fussY);
  const brandW = ctx.measureText('leselog').width;
  ctx.fillStyle = theme.accent;
  ctx.fillText('*', pad + brandW + 2, fussY - 4);

  const rechtsFuss = d.istMonat ? `${d.monatName} ${d.jahr}` : String(d.jahr === 'alle' ? 'Alle Jahre' : d.jahr);
  ctx.fillStyle = theme.muted;
  ctx.font = '400 24px monospace';
  ctx.fillText(rechtsFuss, W - pad - ctx.measureText(rechtsFuss).width, fussY);
}

function zeichneDonutCanvas(ctx, cx, cy, r, dicke, segmente, farben, trackFarbe) {
  ctx.save();
  ctx.lineWidth = dicke;
  ctx.strokeStyle = trackFarbe;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  const gesamt = segmente.reduce((s, x) => s + x.anzahl, 0);
  if (gesamt > 0) {
    let winkel = -Math.PI / 2;
    segmente.forEach((seg, idx) => {
      const span = (seg.anzahl / gesamt) * Math.PI * 2;
      if (span <= 0) return;
      ctx.strokeStyle = farben[idx % farben.length];
      ctx.beginPath();
      ctx.arc(cx, cy, r, winkel + 0.03, winkel + Math.max(0.05, span - 0.03));
      ctx.stroke();
      winkel += span;
    });
  }
  ctx.restore();
}

function zeichnePosterCanvas(canvas, d, format) {
  const istStory = format === 'vollbild';
  const W = 1080;
  const H = istStory ? 1920 : 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = leseThemeFarben();

  const donutFarben = theme.modus === 'special'
    ? ['#FFC72C', '#FF007F', '#00E5FF', '#A8A0BD', '#FAF6EC']
    : theme.modus === 'dark'
      ? ['#E5483B', '#F2A399', '#8EA4B8', '#A89FA5', '#FFFFFF']
      : ['#D7372B', '#141414', '#6E8599', '#A89B8C', '#4A4A4A'];

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 56;
  const innerW = W - pad * 2;
  const gap = 22;
  let y = istStory ? 96 : 70;

  // Header im Reading-Stats-Stil
  ctx.fillStyle = theme.accent;
  ctx.font = '700 24px monospace';
  const subHead = d.istMonat ? 'MONATS-ÜBERSICHT' : 'JAHRES-ÜBERSICHT';
  ctx.fillText(subHead, pad, y);

  y += istStory ? 72 : 58;
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${istStory ? 66 : 54}px sans-serif`;
  ctx.fillText(`LESESTATISTIK ${d.titel.toUpperCase()}`, pad, y, innerW);

  y += istStory ? 34 : 26;
  ctx.fillStyle = theme.muted;
  ctx.font = '700 20px monospace';
  ctx.fillText('BÜCHER  ·  SEITEN  ·  HÖRBÜCHER  ·  GENRES  ·  BEWERTUNGEN', pad, y, innerW);

  const colW = Math.floor((innerW - gap) / 2);

  // Zeile 1: Links = BISHER / ZAHLEN, Rechts = FORMAT-DONUT
  y += istStory ? 36 : 24;
  const row1H = istStory ? 420 : 300;

  // Box 1A: Zahlen im Zeitraum
  zeichneBentoKarte(ctx, pad, y, colW, row1H, theme.card, 22);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText(d.istMonat ? 'IM MONAT' : 'IM JAHR', pad + 26, y + 40);

  const zahlenZeilen = [
    ['Bücher beendet', zahl(d.beendetAnzahl)],
    ['Seiten gelesen', zahl(d.seiten)],
    ['Hörbuch (Std.)', `${dez(d.hoerStd)} h`],
    ['Hörbuch (Min.)', `${zahl(d.hoerMin)} Min.`],
    ['Ø Bewertung', d.schnitt ? `${dez(d.schnitt)} ★` : '–'],
    ['Autoren', zahl(d.autoren)],
  ];
  let zy = y + (istStory ? 92 : 76);
  const zStep = istStory ? 54 : 38;
  zahlenZeilen.forEach(([k, v]) => {
    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 23 : 19}px monospace`;
    ctx.fillText(k, pad + 26, zy);
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${istStory ? 26 : 21}px monospace`;
    ctx.fillText(v, pad + colW - 26 - ctx.measureText(v).width, zy);
    zy += zStep;
  });

  // Box 1B: Format-Breakdown mit Donut
  const xR = pad + colW + gap;
  zeichneBentoKarte(ctx, xR, y, colW, row1H, theme.card, 22);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText('FORMATE', xR + 26, y + 40);

  const donutR = istStory ? 74 : 52;
  const donutCx = xR + colW / 2;
  const donutCy = y + (istStory ? 148 : 114);
  zeichneDonutCanvas(ctx, donutCx, donutCy, donutR, istStory ? 26 : 20, d.aktiveFormate, donutFarben, theme.barTrack);

  ctx.fillStyle = theme.text;
  ctx.font = `800 ${istStory ? 34 : 26}px monospace`;
  const midTxt = zahl(d.beendetAnzahl);
  ctx.fillText(midTxt, donutCx - ctx.measureText(midTxt).width / 2, donutCy + 10);

  let fy = donutCy + donutR + (istStory ? 44 : 30);
  const fStep = istStory ? 38 : 28;
  d.aktiveFormate.slice(0, 4).forEach((f, idx) => {
    if (fy > y + row1H - 18) return;
    ctx.fillStyle = donutFarben[idx % donutFarben.length];
    ctx.beginPath();
    ctx.arc(xR + 34, fy - 7, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.text;
    ctx.font = `600 ${istStory ? 22 : 18}px sans-serif`;
    ctx.fillText(kuerzeText(ctx, f.id, colW - 140), xR + 54, fy);
    const pTxt = `${f.pct}%`;
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${istStory ? 22 : 18}px monospace`;
    ctx.fillText(pTxt, xR + colW - 26 - ctx.measureText(pTxt).width, fy);
    fy += fStep;
  });

  y += row1H + gap;

  // Zeile 2: Links = STERNE-VERTEILUNG, Rechts = GENRE-VERTEILUNG
  const row2H = istStory ? 370 : 275;

  // Box 2A: Sterne-Verteilung
  zeichneBentoKarte(ctx, pad, y, colW, row2H, theme.card, 22);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText('BEWERTUNGEN', pad + 26, y + 40);

  let sy = y + (istStory ? 96 : 80);
  const sStep = istStory ? 54 : 39;
  d.sterneVerteilung.forEach(st => {
    const sterneStr = '★'.repeat(st.sterne) + '☆'.repeat(5 - st.sterne);
    ctx.fillStyle = st.anzahl > 0 ? theme.accent : theme.muted;
    ctx.font = `700 ${istStory ? 26 : 21}px sans-serif`;
    ctx.fillText(sterneStr, pad + 26, sy);

    // Kleiner Balken in der Mitte
    const bX = pad + (istStory ? 190 : 158);
    const bW = colW - (istStory ? 286 : 244);
    const bH = 12;
    ctx.fillStyle = theme.barTrack;
    rundeEcken(ctx, bX, sy - 12, bW, bH, 6);
    ctx.fill();
    if (st.pct > 0) {
      ctx.fillStyle = theme.accent;
      rundeEcken(ctx, bX, sy - 12, Math.max(10, Math.round((st.pct / 100) * bW)), bH, 6);
      ctx.fill();
    }

    const pTxt = `${st.pct}%`;
    ctx.fillStyle = theme.text;
    ctx.font = `700 ${istStory ? 22 : 18}px monospace`;
    ctx.fillText(pTxt, pad + colW - 26 - ctx.measureText(pTxt).width, sy);
    sy += sStep;
  });

  // Box 2B: Genre-Breakdown
  zeichneBentoKarte(ctx, xR, y, colW, row2H, theme.card, 22);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText('GENRES', xR + 26, y + 40);

  let gy = y + (istStory ? 96 : 80);
  const gStep = istStory ? 46 : 36;
  d.genresMitPct.slice(0, istStory ? 6 : 5).forEach((g, idx) => {
    ctx.fillStyle = donutFarben[idx % donutFarben.length];
    ctx.beginPath();
    ctx.arc(xR + 34, gy - 7, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.text;
    ctx.font = `600 ${istStory ? 23 : 19}px sans-serif`;
    ctx.fillText(kuerzeText(ctx, g.name, colW - 140), xR + 54, gy);
    const pTxt = `${g.pct}%`;
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${istStory ? 22 : 18}px monospace`;
    ctx.fillText(pTxt, xR + colW - 26 - ctx.measureText(pTxt).width, gy);
    gy += gStep;
  });

  y += row2H + gap;

  // Zeile 3: Links = TOP 5 TITEL, Rechts = JAHRESZIEL / CHALLENGE + REKORDE
  const fussY = H - 52;
  const row3H = Math.max(220, fussY - y - 54);

  // Box 3A: Top 5 Titel
  zeichneBentoKarte(ctx, pad, y, colW, row3H, theme.card, 22);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText(d.istMonat ? 'TOP TITEL IM MONAT' : 'TOP 5 DES JAHRES', pad + 26, y + 40);

  let ty = y + (istStory ? 96 : 78);
  const tStep = Math.min(istStory ? 74 : 46, Math.floor((row3H - 90) / 5));
  d.top5.forEach((b, idx) => {
    if (ty > y + row3H - 22) return;
    ctx.fillStyle = theme.accent;
    ctx.font = `800 ${istStory ? 24 : 20}px monospace`;
    ctx.fillText(`${idx + 1}.`, pad + 26, ty);
    ctx.fillStyle = theme.text;
    ctx.font = `600 ${istStory ? 23 : 19}px sans-serif`;
    const titelTxt = b.bewertung ? `${b.titel} (${b.bewertung}★)` : b.titel;
    ctx.fillText(kuerzeText(ctx, titelTxt, colW - 88), pad + 64, ty);
    ty += tStep;
  });

  // Box 3B: Challenge-Fortschritt & Top-Autor / Rekorde
  zeichneBentoKarte(ctx, xR, y, colW, row3H, theme.card, 22);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText('LESE-CHALLENGE', xR + 26, y + 40);

  let cy = y + (istStory ? 96 : 78);
  if (d.jahresZiel > 0) {
    const stand = d.istMonat ? d.kumuliertBisMonat : d.beendetAnzahl;
    const pct = Math.round((stand / d.jahresZiel) * 100);
    const cZeilen = [
      ['Ziel', `${zahl(d.jahresZiel)} Bücher`],
      ['Geschafft', `${zahl(stand)} Bücher`],
      ['Fortschritt', `${pct} %`],
    ];
    cZeilen.forEach(([k, v]) => {
      ctx.fillStyle = theme.muted;
      ctx.font = `400 ${istStory ? 22 : 19}px monospace`;
      ctx.fillText(k, xR + 26, cy);
      ctx.fillStyle = k === 'Fortschritt' ? theme.accent : theme.text;
      ctx.font = `800 ${istStory ? 24 : 20}px monospace`;
      ctx.fillText(v, xR + colW - 26 - ctx.measureText(v).width, cy);
      cy += istStory ? 44 : 34;
    });
    // Fortschrittsbalken
    const pbW = colW - 52;
    ctx.fillStyle = theme.barTrack;
    rundeEcken(ctx, xR + 26, cy - 8, pbW, 16, 8);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = theme.accent;
      rundeEcken(ctx, xR + 26, cy - 8, Math.max(16, Math.round((Math.min(100, pct) / 100) * pbW)), 16, 8);
      ctx.fill();
    }
    cy += istStory ? 54 : 36;
  }

  // Darunter Top-Autor & Längstes Buch/Hörbuch
  const extraInfos = [
    d.topAutor ? ['Meistgelesen', d.topAutor[0]] : null,
    d.rekorde.buch.lang ? ['Längstes Buch', `${zahl(d.rekorde.buch.lang.seiten)} S.`] : null,
    d.rekorde.manga.lang ? ['Längster Manga', `${zahl(d.rekorde.manga.lang.seiten)} S.`] : null,
    d.rekorde.hoerbuch.lang ? ['Längstes Hörbuch', `${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} h`] : null,
  ].filter(Boolean);

  extraInfos.forEach(([k, v]) => {
    if (cy > y + row3H - 22) return;
    ctx.fillStyle = theme.muted;
    ctx.font = `400 ${istStory ? 20 : 17}px monospace`;
    ctx.fillText(k, xR + 26, cy);
    ctx.fillStyle = theme.text;
    ctx.font = `700 ${istStory ? 21 : 18}px sans-serif`;
    const vw = Math.min(colW - 220, ctx.measureText(v).width);
    ctx.fillText(kuerzeText(ctx, v, colW - 220), xR + colW - 26 - vw, cy);
    cy += istStory ? 40 : 30;
  });

  // Fußzeile
  ctx.fillStyle = theme.text;
  ctx.font = '800 32px sans-serif';
  ctx.fillText('leselog', pad, fussY);
  const bw = ctx.measureText('leselog').width;
  ctx.fillStyle = theme.accent;
  ctx.fillText('*', pad + bw + 2, fussY - 4);
  const rf = d.istMonat ? `${d.monatName} ${d.jahr}` : String(d.jahr === 'alle' ? 'Alle Jahre' : d.jahr);
  ctx.fillStyle = theme.muted;
  ctx.font = '400 22px monospace';
  ctx.fillText(rf, W - pad - ctx.measureText(rf).width, fussY);
}

// ---------- Statistik-Bild-Viewer öffnen (12 Monate + 1 Jahresbild) ----------

export function oeffneWrapped(buecher, jahr, lokalFortschritt = {}, startMonat = 'alle', ziele = {}) {
  schliesseWrapped();
  let aktiverMonat = (jahr !== 'alle' && startMonat !== 'alle' && Number(startMonat) >= 1 && Number(startMonat) <= 12)
    ? Number(startMonat)
    : 'alle';
  let teilStil = 'bento';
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
          <button type="button" class="wr-pill ${teilStil === 'bento' ? 'aktiv' : ''}" data-wr-stil="bento">Bento</button>
          <button type="button" class="wr-pill ${teilStil === 'poster' ? 'aktiv' : ''}" data-wr-stil="poster">Poster</button>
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
    if (teilStil === 'poster') zeichnePosterCanvas(canvas, d, teilFormat);
    else zeichneStatistikCanvas(canvas, d, teilFormat);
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
    const sBtn = e.target.closest('[data-wr-stil]');
    if (sBtn) { teilStil = sBtn.dataset.wrStil; render(); return; }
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
