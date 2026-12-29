// Leselog – Einheitliches Statistikblatt (12 Monate + 1 Jahresbild, 9:16 Story & 4:5 Karte).
// Klare Typografie-Hierarchie (nur 3 Schriftgrößen), exakte vertikale Zentrierung, keine Cover, keine abgeschnittenen Namen.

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

  const jahresZiel = jahr !== 'alle' ? Number(ziele?.[jahr] || 0) : 0;
  const kumuliertBisMonat = istMonat
    ? jahrListe.filter(b => {
        if (b.status !== 'Beendet') return false;
        const m = monatVonBuch(b, lokalFortschritt);
        return m >= 1 && m <= monatNr;
      }).length
    : jahrListe.filter(b => b.status === 'Beendet').length;

  const aktiveFormate = FORMAT_LABELS.map(([id, sing, plur]) => {
    const n = beendet.filter(b => b.format === id).length;
    return { id, anzahl: n, text: `${n} ${n === 1 ? sing : plur}` };
  }).filter(f => f.anzahl > 0);
  const formatZeile = aktiveFormate.map(f => f.text).join('  ·  ');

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
  const sterneVerteilung = [5, 4, 3, 2, 1].map(s => {
    const n = bewertet.filter(b => Math.round(b.bewertung) === s).length;
    return { sterne: s, anzahl: n, pct: bewertet.length ? Math.round((n / bewertet.length) * 100) : 0 };
  });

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
      bg: '#09080F',
      card: '#151324',
      text: varVal('--text', '#FAF6EC'),
      muted: varVal('--muted', '#B8B1CC'),
      accent: varVal('--accent', '#FFC72C'),
      line: 'rgba(255, 199, 44, 0.22)',
      barTrack: 'rgba(255, 255, 255, 0.12)',
    };
  }
  if (istDark) {
    return {
      modus: 'dark',
      bg: varVal('--bg', '#111111'),
      card: '#1C1C1C',
      text: varVal('--text', '#FFFFFF'),
      muted: varVal('--muted', '#B8B8B8'),
      accent: varVal('--accent', '#E5483B'),
      line: 'rgba(255, 255, 255, 0.14)',
      barTrack: 'rgba(255, 255, 255, 0.12)',
    };
  }
  return {
    modus: 'light',
    bg: '#F5F4F0',
    card: '#FFFFFF',
    text: varVal('--text', '#141414'),
    muted: varVal('--muted', '#5A5A5A'),
    accent: varVal('--accent', '#D7372B'),
    line: 'rgba(20, 20, 20, 0.12)',
    barTrack: 'rgba(20, 20, 20, 0.10)',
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

function zeichneBox(ctx, x, y, w, h, fill, border, radius = 22) {
  ctx.fillStyle = fill;
  rundeEcken(ctx, x, y, w, h, radius);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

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

function zeichneZeilenMittig(ctx, zeilen, x, mitteY, zeilenAbstand, align = 'left') {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const gesamtH = (zeilen.length - 1) * zeilenAbstand;
  const startY = mitteY - gesamtH / 2;
  zeilen.forEach((z, i) => ctx.fillText(z, x, startY + i * zeilenAbstand));
}

// Einheitliche Typografie-Skala (nur 3 klare Größen + Haupttitel)
function typo(istStory) {
  return istStory
    ? {
        titel: 72,
        label: 24,   // einheitliche Überschrift in jeder Box
        zahl: 62,    // große Kennzahl
        text: 27,    // einheitlicher Fließtext & Werte
        klein: 22,   // Monats-Labels & Unterzeile
      }
    : {
        titel: 58,
        label: 21,
        zahl: 50,
        text: 23,
        klein: 19,
      };
}

// KPI-Kachel: Überschrift OBEN, Zahl DARUNTER, sauber zentriert
function zeichneKpiKachel(ctx, x, y, w, h, label, wert, unterzeile, theme, T, hervorheben = false) {
  zeichneBox(ctx, x, y, w, h, theme.card, hervorheben ? theme.accent : theme.line, 22);
  const cx = x + w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (unterzeile) {
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${T.label}px sans-serif`;
    ctx.fillText(label, cx, y + h * 0.24);

    ctx.fillStyle = hervorheben ? theme.accent : theme.text;
    ctx.font = `900 ${T.zahl}px sans-serif`;
    ctx.fillText(wert, cx, y + h * 0.56);

    ctx.fillStyle = theme.muted;
    ctx.font = `500 ${T.klein}px sans-serif`;
    ctx.fillText(unterzeile, cx, y + h * 0.84);
  } else {
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${T.label}px sans-serif`;
    ctx.fillText(label, cx, y + h * 0.30);

    ctx.fillStyle = hervorheben ? theme.accent : theme.text;
    ctx.font = `900 ${T.zahl}px sans-serif`;
    ctx.fillText(wert, cx, y + h * 0.66);
  }
}

// ---------- Monatsblatt (zeigt ausschließlich den gewählten Monat) ----------

function zeichneMonatsBlatt(ctx, W, H, d, theme, istStory) {
  const T = typo(istStory);
  const pad = 60;
  const innerW = W - pad * 2;
  const gap = istStory ? 24 : 18;
  let y = istStory ? 84 : 60;

  // 1. Kopfzeile (sauber zentriert, kein dicker Balken oben)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.accent;
  ctx.font = `700 ${T.label}px sans-serif`;
  ctx.fillText('MONATSSTATISTIK', W / 2, y);

  y += istStory ? 62 : 48;
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${T.titel}px sans-serif`;
  ctx.fillText(d.titel, W / 2, y);
  y += istStory ? 54 : 42;

  // 2. Jahresziel (kumulativ bis Ende des Monats)
  if (d.jahresZiel > 0) {
    const zH = istStory ? 128 : 104;
    zeichneBox(ctx, pad, y, innerW, zH, theme.card, theme.line, 22);
    const stand = d.kumuliertBisMonat;
    const pct = Math.round((stand / d.jahresZiel) * 100);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${T.label}px sans-serif`;
    ctx.fillText(`Jahresziel ${d.jahr} (bis ${d.monatName})`, pad + 30, y + zH * 0.34);

    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accent;
    ctx.font = `800 ${T.text}px sans-serif`;
    ctx.fillText(`${zahl(stand)} / ${zahl(d.jahresZiel)} (${pct} %)`, W - pad - 30, y + zH * 0.34);

    const barX = pad + 30;
    const barW = innerW - 60;
    const barH = 18;
    const barY = y + zH * 0.68 - barH / 2;
    ctx.fillStyle = theme.barTrack;
    rundeEcken(ctx, barX, barY, barW, barH, 9);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = theme.accent;
      rundeEcken(ctx, barX, barY, Math.max(18, Math.round((Math.min(100, pct) / 100) * barW)), barH, 9);
      ctx.fill();
    }
    y += zH + gap;
  }

  // 3. 2x2 Kernzahlen – Überschrift OBEN, Zahl DARUNTER, alles zentriert
  const kW = Math.floor((innerW - gap) / 2);
  const kH = istStory ? 190 : 146;
  zeichneKpiKachel(ctx, pad, y, kW, kH, 'Bücher beendet', zahl(d.beendetAnzahl), '', theme, T, true);
  zeichneKpiKachel(ctx, pad + kW + gap, y, kW, kH, 'Seiten gelesen', zahl(d.seiten), '', theme, T);
  zeichneKpiKachel(
    ctx, pad, y + kH + gap, kW, kH,
    'Hörbuch gehört',
    `${dez(d.hoerStd)} Std.`,
    `${zahl(d.hoerMin)} Minuten`,
    theme, T
  );
  zeichneKpiKachel(
    ctx, pad + kW + gap, y + kH + gap, kW, kH,
    'Ø Bewertung',
    d.schnitt ? `${dez(d.schnitt)} ★` : '–',
    `${zahl(d.autoren)} ${d.autoren === 1 ? 'Autor' : 'Autoren'}`,
    theme, T
  );
  y += 2 * kH + gap * 2;

  // 4. Nach Format + Meistgelesene(r) Autor/Autoren (zentriert, volle Breite, nichts abgeschnitten)
  const fmtText = d.formatZeile || (d.angefangenAnzahl ? `${d.angefangenAnzahl} Titel aktuell am Lesen / Hören` : 'Noch keine beendeten Titel');
  const fmtInfo = bereiteTextAuf(ctx, fmtText, innerW - 64, '700', T.text, 20, 'sans-serif', 2);
  const fmtH = (istStory ? 96 : 78) + (fmtInfo.zeilen.length - 1) * (fmtInfo.size + 10);
  zeichneBox(ctx, pad, y, innerW, fmtH, theme.card, theme.line, 22);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.muted;
  ctx.font = `700 ${T.label}px sans-serif`;
  ctx.fillText('Nach Format', W / 2, y + (istStory ? 34 : 28));
  ctx.fillStyle = theme.text;
  ctx.font = fmtInfo.font;
  zeichneZeilenMittig(ctx, fmtInfo.zeilen, W / 2, y + (istStory ? 34 : 28) + (fmtH - (istStory ? 34 : 28)) / 2, fmtInfo.size + 10, 'center');
  y += fmtH + gap;

  if (d.topAutor) {
    const autText = `${d.topAutor[0]} · ${d.topAutor[1]} ${d.topAutor[1] === 1 ? 'Titel' : 'Titel'}`;
    const autInfo = bereiteTextAuf(ctx, autText, innerW - 64, '700', T.text, 20, 'sans-serif', 2);
    const autH = (istStory ? 96 : 78) + (autInfo.zeilen.length - 1) * (autInfo.size + 10);
    zeichneBox(ctx, pad, y, innerW, autH, theme.card, theme.line, 22);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${T.label}px sans-serif`;
    ctx.fillText('Meistgelesen (Autor / Autoren)', W / 2, y + (istStory ? 34 : 28));
    ctx.fillStyle = theme.text;
    ctx.font = autInfo.font;
    zeichneZeilenMittig(ctx, autInfo.zeilen, W / 2, y + (istStory ? 34 : 28) + (autH - (istStory ? 34 : 28)) / 2, autInfo.size + 10, 'center');
    y += autH + gap;
  }

  // 5. Nebeneinander: Links = Genres im Monat, Rechts = Bewertungen (50/50!)
  const fussY = H - 54;
  const splitH = Math.max(220, Math.min(istStory ? 390 : 280, fussY - y - 24));
  const halfW = Math.floor((innerW - gap) / 2);

  // Links: Genres im Monat
  zeichneBox(ctx, pad, y, halfW, splitH, theme.card, theme.line, 22);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.muted;
  ctx.font = `700 ${T.label}px sans-serif`;
  ctx.fillText('Genres im Monat', pad + 26, y + 38);

  const gListe = d.genresMitPct.slice(0, istStory ? 5 : 4);
  if (gListe.length > 0) {
    const gAreaTop = y + 70;
    const gAreaH = splitH - 86;
    const gRowH = gAreaH / gListe.length;
    gListe.forEach((g, idx) => {
      const cy = gAreaTop + gRowH * (idx + 0.5);
      const pctTxt = `${g.pct} %`;
      ctx.font = `700 ${T.text - 2}px sans-serif`;
      const pw = ctx.measureText(pctTxt).width;
      const gInfo = bereiteTextAuf(ctx, g.name, halfW - 68 - pw, '600', T.text - 2, 18, 'sans-serif', 2);
      ctx.fillStyle = theme.text;
      ctx.font = gInfo.font;
      zeichneZeilenMittig(ctx, gInfo.zeilen, pad + 26, cy, gInfo.size + 4, 'left');

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${T.text - 2}px sans-serif`;
      ctx.fillText(pctTxt, pad + halfW - 26, cy);
    });
  } else {
    ctx.fillStyle = theme.muted;
    ctx.font = `500 ${T.text - 2}px sans-serif`;
    ctx.fillText('–', pad + 26, y + splitH / 2);
  }

  // Rechts: Bewertungen (5★ bis 1★)
  const rx = pad + halfW + gap;
  zeichneBox(ctx, rx, y, halfW, splitH, theme.card, theme.line, 22);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.muted;
  ctx.font = `700 ${T.label}px sans-serif`;
  ctx.fillText('Bewertungen', rx + 26, y + 38);

  const sAreaTop = y + 70;
  const sAreaH = splitH - 86;
  const sRowH = sAreaH / 5;
  d.sterneVerteilung.forEach((st, idx) => {
    const cy = sAreaTop + sRowH * (idx + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = st.anzahl > 0 ? theme.accent : theme.muted;
    ctx.font = `700 ${T.klein}px sans-serif`;
    ctx.fillText('★'.repeat(st.sterne), rx + 26, cy);

    const bX = rx + 148;
    const bW = halfW - 244;
    const bH = 12;
    ctx.fillStyle = theme.barTrack;
    rundeEcken(ctx, bX, cy - bH / 2, bW, bH, 6);
    ctx.fill();
    if (st.pct > 0) {
      ctx.fillStyle = theme.accent;
      rundeEcken(ctx, bX, cy - bH / 2, Math.max(12, Math.round((st.pct / 100) * bW)), bH, 6);
      ctx.fill();
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = theme.text;
    ctx.font = `700 ${T.klein}px sans-serif`;
    ctx.fillText(`${st.pct} %`, rx + halfW - 26, cy);
  });
}

// ---------- Jahresblatt (das 13. Bild: klar, zentriert, einheitliche Schriftgrößen) ----------

function zeichneJahresBlatt(ctx, W, H, d, theme, istStory) {
  const T = typo(istStory);
  const pad = 60;
  const innerW = W - pad * 2;
  const gap = istStory ? 22 : 14;
  let y = istStory ? 80 : 54;

  // 1. Kopfzeile zentriert
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.accent;
  ctx.font = `700 ${T.label}px sans-serif`;
  ctx.fillText('JAHRESSTATISTIK', W / 2, y);

  y += istStory ? 60 : 44;
  ctx.fillStyle = theme.text;
  ctx.font = `900 ${T.titel}px sans-serif`;
  const kopfTitel = d.jahresZiel > 0
    ? `${d.titel}  ·  ${zahl(d.beendetAnzahl)} / ${zahl(d.jahresZiel)}`
    : d.titel;
  ctx.fillText(kopfTitel, W / 2, y);
  y += istStory ? 50 : 38;

  // 2. 2x2 Kernzahlen – Überschrift OBEN, Zahl DARUNTER, alles sauber zentriert
  const kW = Math.floor((innerW - gap) / 2);
  const kH = istStory ? 174 : 124;
  zeichneKpiKachel(ctx, pad, y, kW, kH, 'Bücher beendet', zahl(d.beendetAnzahl), '', theme, T, true);
  zeichneKpiKachel(ctx, pad + kW + gap, y, kW, kH, 'Seiten gelesen', zahl(d.seiten), '', theme, T);
  zeichneKpiKachel(
    ctx, pad, y + kH + gap, kW, kH,
    'Hörbuch gehört',
    `${dez(d.hoerStd)} Std.`,
    `${zahl(d.hoerMin)} Minuten`,
    theme, T
  );
  zeichneKpiKachel(
    ctx, pad + kW + gap, y + kH + gap, kW, kH,
    'Ø Bewertung',
    d.schnitt ? `${dez(d.schnitt)} ★` : '–',
    `${zahl(d.autoren)} ${d.autoren === 1 ? 'Autor' : 'Autoren'}`,
    theme, T
  );
  y += 2 * kH + gap * 2;

  // 3. Nach Format & Meistgelesen – zentriert in einer sauberen Box
  const fmtText = d.formatZeile || 'Keine beendeten Titel';
  const autText = d.topAutor ? `Meistgelesen: ${d.topAutor[0]} (${d.topAutor[1]} Titel)` : '';
  const fmtInfo = bereiteTextAuf(ctx, fmtText, innerW - 64, '700', T.text, 19, 'sans-serif', 2);
  const autInfo = autText ? bereiteTextAuf(ctx, autText, innerW - 64, '500', T.text - 2, 18, 'sans-serif', 2) : null;
  const zH = fmtInfo.size + 8;
  const aH = autInfo ? autInfo.size + 8 : 0;
  const infoH = (istStory ? 44 : 32) + fmtInfo.zeilen.length * zH + (autInfo ? 14 + autInfo.zeilen.length * aH : 0);

  zeichneBox(ctx, pad, y, innerW, infoH, theme.card, theme.line, 22);
  const gesTextH = fmtInfo.zeilen.length * zH + (autInfo ? 14 + autInfo.zeilen.length * aH : 0);
  let ty = y + (infoH - gesTextH) / 2 + zH / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.text;
  ctx.font = fmtInfo.font;
  fmtInfo.zeilen.forEach(z => {
    ctx.fillText(z, W / 2, ty);
    ty += zH;
  });
  if (autInfo) {
    ty += 14 - zH / 2 + aH / 2;
    ctx.fillStyle = theme.muted;
    ctx.font = autInfo.font;
    autInfo.zeilen.forEach(z => {
      ctx.fillText(z, W / 2, ty);
      ty += aH;
    });
  }
  y += infoH + gap;

  // 4. Rekorde (volle Breite, einheitliche Schriftgröße, EXAKT vertikal mittig zwischen den Trennlinien!)
  const rekordZeilen = [];
  if (d.rekorde.buch) {
    rekordZeilen.push(['Längstes Buch', `${d.rekorde.buch.lang.titel} · ${zahl(d.rekorde.buch.lang.seiten)} S.`]);
    if (!d.rekorde.buch.einzel) rekordZeilen.push(['Kürzestes Buch', `${d.rekorde.buch.kurz.titel} · ${zahl(d.rekorde.buch.kurz.seiten)} S.`]);
  }
  if (d.rekorde.manga) {
    rekordZeilen.push(['Längster Manga', `${d.rekorde.manga.lang.titel} · ${zahl(d.rekorde.manga.lang.seiten)} S.`]);
    if (!d.rekorde.manga.einzel) rekordZeilen.push(['Kürzester Manga', `${d.rekorde.manga.kurz.titel} · ${zahl(d.rekorde.manga.kurz.seiten)} S.`]);
  }
  if (d.rekorde.comic) {
    rekordZeilen.push(['Längster Comic', `${d.rekorde.comic.lang.titel} · ${zahl(d.rekorde.comic.lang.seiten)} S.`]);
    if (!d.rekorde.comic.einzel) rekordZeilen.push(['Kürzester Comic', `${d.rekorde.comic.kurz.titel} · ${zahl(d.rekorde.comic.kurz.seiten)} S.`]);
  }
  if (d.rekorde.hoerbuch) {
    rekordZeilen.push(['Längstes Hörbuch', `${d.rekorde.hoerbuch.lang.titel} · ${minZuHm(d.rekorde.hoerbuch.lang.dauerMinuten)} Std.`]);
    if (!d.rekorde.hoerbuch.einzel) rekordZeilen.push(['Kürzestes Hörbuch', `${d.rekorde.hoerbuch.kurz.titel} · ${minZuHm(d.rekorde.hoerbuch.kurz.dauerMinuten)} Std.`]);
  }

  if (rekordZeilen.length > 0) {
    const labelW = istStory ? 260 : 230;
    const valMaxW = innerW - 60 - labelW;
    const zeilenDaten = rekordZeilen.map(([lbl, val]) => {
      const info = bereiteTextAuf(ctx, val, valMaxW, '600', T.text - 2, 18, 'sans-serif', 2);
      const rowH = Math.max(istStory ? 66 : 48, info.zeilen.length * (info.size + 6) + (istStory ? 26 : 16));
      return { lbl, info, rowH };
    });
    const kopfH = istStory ? 64 : 50;
    const recH = kopfH + zeilenDaten.reduce((s, r) => s + r.rowH, 0) + 12;

    zeichneBox(ctx, pad, y, innerW, recH, theme.card, theme.line, 22);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${T.label}px sans-serif`;
    ctx.fillText('Rekorde', pad + 30, y + kopfH / 2 + 4);

    let rowTop = y + kopfH;
    zeilenDaten.forEach((r, idx) => {
      // Trennlinie exakt oben an der Zeile – Text exakt mittig in der Zeile!
      ctx.strokeStyle = theme.line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pad + 30, rowTop);
      ctx.lineTo(W - pad - 30, rowTop);
      ctx.stroke();

      const midY = rowTop + r.rowH / 2;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.muted;
      ctx.font = `700 ${T.klein}px sans-serif`;
      ctx.fillText(r.lbl, pad + 30, midY);

      ctx.fillStyle = theme.text;
      ctx.font = r.info.font;
      zeichneZeilenMittig(ctx, r.info.zeilen, pad + 30 + labelW, midY, r.info.size + 6, 'left');

      rowTop += r.rowH;
    });
    y += recH + gap;
  }

  // 5. Monatsverlauf – einheitliche Überschrift, gut lesbare Zahlen & Monatsnamen
  const fussY = H - 50;
  const chartH = fussY - y - 22;
  if (chartH >= 165) {
    zeichneBox(ctx, pad, y, innerW, chartH, theme.card, theme.line, 22);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${T.label}px sans-serif`;
    ctx.fillText('Monatsverlauf', pad + 30, y + 36);

    if (d.besterMonatIdx >= 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${T.label}px sans-serif`;
      ctx.fillText(`Stärkster Monat: ${MONAT_LANG[d.besterMonatIdx]} (${d.besterMonatAnzahl})`, W - pad - 30, y + 36);
    }

    const areaTop = y + 84;
    const areaBottom = y + chartH - 46;
    const maxBarH = Math.max(40, areaBottom - areaTop);
    const maxVal = Math.max(1, ...d.proMonat);
    const bGap = 12;
    const bW = Math.floor((innerW - 60 - bGap * 11) / 12);

    d.proMonat.forEach((val, i) => {
      const bx = pad + 30 + i * (bW + bGap);
      const bh = val > 0 ? Math.max(18, Math.round((val / maxVal) * maxBarH)) : 6;
      const by = areaBottom - bh;

      ctx.fillStyle = val > 0 ? theme.accent : theme.barTrack;
      rundeEcken(ctx, bx, by, bW, bh, 7);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (val > 0) {
        ctx.fillStyle = theme.text;
        ctx.font = `700 ${T.klein}px sans-serif`;
        ctx.fillText(String(val), bx + bW / 2, by - 16);
      }

      ctx.fillStyle = theme.muted;
      ctx.font = `600 ${T.klein - 1}px sans-serif`;
      ctx.fillText(MONAT_KURZ[i], bx + bW / 2, areaBottom + 24);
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

  // Ruhiger, sauberer Hintergrund – kein dicker Balken oben
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  if (d.istMonat) {
    zeichneMonatsBlatt(ctx, W, H, d, theme, istStory);
  } else {
    zeichneJahresBlatt(ctx, W, H, d, theme, istStory);
  }

  // Dezente Fußzeile
  const pad = 60;
  const fussY = H - 28;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.muted;
  ctx.font = '700 22px sans-serif';
  ctx.fillText('Leselog', pad, fussY);

  ctx.textAlign = 'right';
  const rechts = d.istMonat ? `${d.monatName} ${d.jahr}` : (d.jahr === 'alle' ? 'Alle Jahre' : `Jahresübersicht ${d.jahr}`);
  ctx.font = '500 20px sans-serif';
  ctx.fillText(rechts, W - pad, fussY);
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
