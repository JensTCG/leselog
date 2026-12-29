// Leselog – Statistik-Bild-Export 1:1 nach Canva-Entwurf (4:5 & 9:16, Bisher Jahr + 12 Monate mit KW-Vergleich & Lesekalender).
// Alle Farben passen sich automatisch an das aktive App-Theme (Hell, Dunkel, Special) an.

import { berechneDashboardDaten, kurzSeiten, MONAT_KURZ, MONAT_LANG } from './stats.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

let aktiverContainer = null;
let keyHandler = null;

function leseThemePalette() {
  const root = document.documentElement;
  const attr = root.dataset.theme || '';
  const istSpecial = attr === 'special';
  const istDark = attr === 'dark' || (!attr && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);

  if (istSpecial) {
    return {
      modus: 'special',
      bg: '#050508',
      cardA: '#1E1529',      // zart Pink-getönt
      cardB: '#181624',      // neutral-dunkel
      cardC: '#111D29',      // zart Cyan-getönt
      cardNeutral: '#141220',
      pillBg: '#FFC72C',
      pillText: '#050508',
      text: '#FAF6EC',
      muted: '#B2ABC4',
      subNum: '#9B93B0',
      accent: '#FFC72C',
      gelesenTop: '#00E5FF',
      gelesenBar: '#2A6A7A',
      gehoertTop: '#FF007F',
      gehoertBar: '#7A2454',
      beides: '#FFC72C',
      beidesText: '#050508',
      gelesenText: '#050508',
      gehoertText: '#FFFFFF',
      barLeer: '#242136',
      kalLeer: '#221F33',
      kalLeerText: '#7D7694',
      footer: '#FFC72C',
    };
  }
  if (istDark) {
    return {
      modus: 'dark',
      bg: '#111111',
      cardA: '#241A1B',
      cardB: '#1D1B1C',
      cardC: '#1A202B',
      cardNeutral: '#1B1C20',
      pillBg: '#E5483B',
      pillText: '#FFFFFF',
      text: '#FFFFFF',
      muted: '#A3A8B3',
      subNum: '#8A8F99',
      accent: '#E5483B',
      gelesenTop: '#5B8DEF',
      gelesenBar: '#344973',
      gehoertTop: '#E5483B',
      gehoertBar: '#7A3530',
      beides: '#9B72CF',
      beidesText: '#FFFFFF',
      gelesenText: '#FFFFFF',
      gehoertText: '#FFFFFF',
      barLeer: '#2B2D35',
      kalLeer: '#262830',
      kalLeerText: '#767B87',
      footer: '#E5483B',
    };
  }
  // Hell (Papier & Tinte + sanfte Pastell-Kacheln nach Canva-Entwurf)
  return {
    modus: 'light',
    bg: '#FFFFFF',
    cardA: '#F7D7DC',
    cardB: '#F3E7EA',
    cardC: '#C4CFE2',
    cardNeutral: '#E9ECF2',
    pillBg: '#273469',
    pillText: '#FFFFFF',
    text: '#141824',
    muted: '#7B8294',
    subNum: '#9A979B',
    accent: '#D7372B',
    gelesenTop: '#273469',
    gelesenBar: '#B7C4DC',
    gehoertTop: '#D7372B',
    gehoertBar: '#E9A6B0',
    beides: '#6D4C9E',
    beidesText: '#FFFFFF',
    gelesenText: '#FFFFFF',
    gehoertText: '#FFFFFF',
    barLeer: '#CFD7E6',
    kalLeer: '#D7DCE6',
    kalLeerText: '#6B7280',
    footer: '#D7372B',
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

function zeichneKarte(ctx, x, y, w, h, fill, radius, stroke = '', strokeWidth = 4) {
  ctx.fillStyle = fill;
  rundeEcken(ctx, x, y, w, h, radius);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();
  }
}

// Monats-Export (01/2027 – 12/2027) exakt nach deinem neuen Canva-Entwurf (weiß + schwarzer Rahmen + rote Zahlen im Hell-Theme)
function zeichneMonatExportCanvas(ctx, W, H, d, pal, monatAnsicht) {
  const istLight = pal.modus === 'light';
  const boxFill = istLight ? '#FFFFFF' : pal.cardNeutral;
  const boxStroke = istLight ? '#000000' : (pal.modus === 'special' ? '#FFC72C' : '#FFFFFF');
  const zahlFarbe = istLight ? '#FF3131' : pal.accent;
  const barGelesen = istLight ? '#000000' : pal.gelesenTop;
  const barGehoert = istLight ? '#FF3131' : pal.gehoertTop;

  const pad = 80;
  const innerW = W - pad * 2;
  const gap = 30;
  const rCard = 40;

  // 1. Zentrierte Zeitraum-Pill oben
  const pillW = 734;
  const pillH = 102;
  const pillX = Math.round((W - pillW) / 2);
  const pillY = 32;
  zeichneKarte(ctx, pillX, pillY, pillW, pillH, boxFill, rCard, boxStroke, 4);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = '900 52px sans-serif';
  ctx.fillText(d.zeitraumLabel, W / 2, pillY + pillH / 2);

  // 2. Reihe 1: 3 Kacheln (Gelesene Bücher | Seiten gelesen | Streak)
  let y = 160;
  const w3 = 460;
  const h1 = 300;
  const x2 = pad + w3 + gap;
  const x3 = pad + (w3 + gap) * 2;

  // Gelesene Bücher (Zahl in Rot + "/100" in Schwarz)
  zeichneKarte(ctx, pad, y, w3, h1, boxFill, rCard, boxStroke, 4);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = '800 36px sans-serif';
  ctx.fillText('Gelesene Bücher', pad + w3 / 2, y + 66);

  const numStr = zahl(d.beendetAnzahl);
  const slashStr = d.jahresZiel > 0 ? `/${zahl(d.jahresZiel)}` : '';
  ctx.font = '900 84px sans-serif';
  const wNum = ctx.measureText(numStr).width;
  const wSlash = slashStr ? ctx.measureText(slashStr).width : 0;
  const sx1 = pad + (w3 - (wNum + wSlash)) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = zahlFarbe;
  ctx.fillText(numStr, sx1, y + 194);
  if (slashStr) {
    ctx.fillStyle = pal.text;
    ctx.fillText(slashStr, sx1 + wNum, y + 194);
  }

  // Seiten gelesen
  zeichneKarte(ctx, x2, y, w3, h1, boxFill, rCard, boxStroke, 4);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = '800 36px sans-serif';
  ctx.fillText('Seiten gelesen', x2 + w3 / 2, y + 66);
  ctx.fillStyle = zahlFarbe;
  ctx.font = '900 92px sans-serif';
  ctx.fillText(kurzSeiten(d.seiten), x2 + w3 / 2, y + 194);

  // Streak
  zeichneKarte(ctx, x3, y, w3, h1, boxFill, rCard, boxStroke, 4);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = '800 36px sans-serif';
  ctx.fillText('Streak', x3 + w3 / 2, y + 66);
  ctx.fillStyle = zahlFarbe;
  ctx.font = '900 82px sans-serif';
  ctx.fillText(`${zahl(d.streak)} Tage`, x3 + w3 / 2, y + 194);

  // 3. Reihe 2: 2 Kacheln (Hörbücher gehört | Im Ø gehört pro Tag)
  y = 490;
  const w2 = 705;
  const x2R = pad + w2 + gap;
  zeichneKarte(ctx, pad, y, w2, h1, boxFill, rCard, boxStroke, 4);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = '800 36px sans-serif';
  ctx.fillText('Hörbücher gehört', pad + w2 / 2, y + 66);
  ctx.fillStyle = zahlFarbe;
  ctx.font = '900 88px sans-serif';
  ctx.fillText(`${dez(d.hoerStd)} Std.`, pad + w2 / 2, y + 194);

  zeichneKarte(ctx, x2R, y, w2, h1, boxFill, rCard, boxStroke, 4);
  ctx.fillStyle = pal.text;
  ctx.font = '800 36px sans-serif';
  ctx.fillText('Im Ø gehört pro Tag', x2R + w2 / 2, y + 66);
  ctx.fillStyle = zahlFarbe;
  ctx.font = '900 88px sans-serif';
  ctx.fillText(`${dez(d.hoerStdProTag)} Std.`, x2R + w2 / 2, y + 194);

  // 4. Reihe 3: 4 Format-Kacheln (Hörbücher | Bücher | Manga | Comics)
  y = 820;
  const gap4 = 28;
  const w4 = Math.floor((innerW - gap4 * 3) / 4);
  const fmt4 = [
    { lbl: 'Hörbücher', val: zahl(d.anzahlHoerbuecher) },
    { lbl: 'Bücher', val: zahl(d.anzahlBuecherPrint) },
    { lbl: 'Manga', val: zahl(d.anzahlManga) },
    { lbl: 'Comics', val: zahl(d.anzahlComics) },
  ];
  fmt4.forEach((it, i) => {
    const fx = pad + i * (w4 + gap4);
    zeichneKarte(ctx, fx, y, w4, h1, boxFill, rCard, boxStroke, 4);
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.text;
    ctx.font = '800 36px sans-serif';
    ctx.fillText(it.lbl, fx + w4 / 2, y + 66);
    ctx.fillStyle = zahlFarbe;
    ctx.font = '900 92px sans-serif';
    ctx.fillText(it.val, fx + w4 / 2, y + 194);
  });

  // 5. Reihe 4 (unten): KW-Vergleich ODER Lesekalender
  y = 1150;
  const hBot = 684;
  if (monatAnsicht === 'kalender' && d.kalender) {
    zeichneKarte(ctx, pad, y, innerW, hBot, boxFill, rCard, boxStroke, 4);
    const kal = d.kalender;
    const inPad = 52;
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.text;
    ctx.font = '800 40px sans-serif';
    ctx.fillText('Lesekalender', pad + inPad, y + 54);
    ctx.fillStyle = pal.muted;
    ctx.font = '600 26px sans-serif';
    ctx.fillText(`${d.monatName} ${d.jahr} · ${kal.tageImMonat} Tage`, pad + inPad, y + 96);

    const legItems = [
      { label: 'Gelesen', color: barGelesen },
      { label: 'Gehört', color: barGehoert },
      { label: 'Beides', color: pal.beides },
    ];
    let lx = W - pad - inPad;
    ctx.font = '700 25px sans-serif';
    for (let i = legItems.length - 1; i >= 0; i--) {
      const it = legItems[i];
      const tw = ctx.measureText(it.label).width;
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.text;
      ctx.fillText(it.label, lx, y + 62);
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(lx - tw - 21, y + 62, 11, 0, Math.PI * 2);
      ctx.fill();
      lx -= tw + 64;
    }

    const cGap = 18;
    const cellW = Math.floor((innerW - inPad * 2 - cGap * 6) / 7);
    const gridStartX = pad + Math.floor((innerW - (cellW * 7 + cGap * 6)) / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.muted;
    ctx.font = '700 25px sans-serif';
    WOCHENTAGE.forEach((w, i) => ctx.fillText(w, gridStartX + i * (cellW + cGap) + cellW / 2, y + 156));

    const rows = Math.ceil((kal.ersterWochentag + kal.tageImMonat) / 7);
    const gridTop = y + 196;
    const cellH = Math.min(92, Math.floor((hBot - 236 - cGap * (rows - 1)) / rows));
    kal.tage.forEach(t => {
      const idx = kal.ersterWochentag + (t.tag - 1);
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = gridStartX + col * (cellW + cGap);
      const cy = gridTop + row * (cellH + cGap);
      let bg = pal.kalLeer;
      let fg = pal.kalLeerText;
      if (t.typ === 'gelesen') { bg = barGelesen; fg = istLight ? '#FFFFFF' : pal.gelesenText; }
      else if (t.typ === 'gehoert') { bg = barGehoert; fg = '#FFFFFF'; }
      else if (t.typ === 'beides') { bg = pal.beides; fg = pal.beidesText; }
      zeichneKarte(ctx, cx, cy, cellW, cellH, bg, 20);
      ctx.fillStyle = fg;
      ctx.font = '800 32px sans-serif';
      ctx.fillText(String(t.tag), cx + cellW / 2, cy + cellH / 2);
    });
  } else {
    zeichneKarte(ctx, pad, y, w2, hBot, boxFill, rCard, boxStroke, 4);
    zeichneKarte(ctx, x2R, y, w2, hBot, boxFill, rCard, boxStroke, 4);

    const bPad = 40;
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.text;
    ctx.font = '800 38px sans-serif';
    ctx.fillText('Gelesen', pad + bPad, y + 56);
    ctx.font = '700 25px sans-serif';
    ctx.fillText('Seiten pro Woche', pad + bPad, y + 98);

    ctx.textAlign = 'right';
    ctx.font = '800 38px sans-serif';
    ctx.fillText('Gehört', x2R + w2 - bPad, y + 56);
    ctx.font = '700 25px sans-serif';
    ctx.fillText('Stunden pro Woche', x2R + w2 - bPad, y + 98);

    const rows = d.kwZeilen;
    const maxS = Math.max(1, ...rows.map(k => k.seiten));
    const maxH = Math.max(0.1, ...rows.map(k => k.hoerStd));
    const listTop = y + 158;
    const listH = hBot - 196;
    const rowStep = listH / Math.max(1, rows.length);
    const barH = Math.min(44, Math.round(rowStep * 0.5));
    const lblW = 108;
    const valW = 114;
    const maxBarW = Math.max(60, w2 - bPad * 2 - lblW - valW - 24);

    rows.forEach((k, i) => {
      const cy = listTop + rowStep * (i + 0.5);

      ctx.textAlign = 'left';
      ctx.fillStyle = pal.text;
      ctx.font = '800 25px sans-serif';
      ctx.fillText(k.label, pad + bPad, cy);

      const bwL = k.seiten > 0 ? Math.max(30, Math.round((k.seiten / maxS) * maxBarW)) : 26;
      const bxL = pad + bPad + lblW;
      zeichneKarte(ctx, bxL, cy - barH / 2, bwL, barH, barGelesen, 14);
      ctx.fillStyle = pal.text;
      ctx.font = '800 25px sans-serif';
      ctx.fillText(k.seiten > 0 ? kurzSeiten(k.seiten) : '0', bxL + bwL + 14, cy);

      ctx.textAlign = 'right';
      ctx.fillStyle = pal.text;
      ctx.font = '800 25px sans-serif';
      ctx.fillText(k.label, x2R + w2 - bPad, cy);

      const bwR = k.hoerStd > 0 ? Math.max(30, Math.round((k.hoerStd / maxH) * maxBarW)) : 26;
      const rightEdge = x2R + w2 - bPad - lblW;
      const bxR = rightEdge - bwR;
      zeichneKarte(ctx, bxR, cy - barH / 2, bwR, barH, barGehoert, 14);
      ctx.fillStyle = pal.text;
      ctx.font = '800 25px sans-serif';
      ctx.fillText(k.hoerStd > 0 ? `${dez(k.hoerStd)} Std` : '0 Std', bxR - 14, cy);
    });
  }

  // Fußzeile in Rot
  ctx.textAlign = 'center';
  ctx.fillStyle = zahlFarbe;
  ctx.font = '800 32px sans-serif';
  ctx.fillText(`Leselog  ·  ${d.jahr}`, W / 2, H - 68);
}

function zeichneExportCanvas(canvas, d, monatAnsicht) {
  const W = 1600;
  const H = 2000;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const pal = leseThemePalette();

  // Hintergrund
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  if (d.istMonat) {
    zeichneMonatExportCanvas(ctx, W, H, d, pal, monatAnsicht);
    return;
  }

  // Exaktes 1600×2000 (4:5) Canva-Raster (Gesamt 2027 – bleibt vorerst wie gehabt)
  const S = 1;
  const pad = 80;
  const innerW = W - pad * 2;
  const gap = 30;
  const rCard = 40;

  let y = 76;

  // 1. Header: STATS links, Zeitraum-Pill rechts
  const pillW = Math.round(460 * S);
  const pillH = Math.round(100 * S);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.text;
  ctx.font = `900 ${Math.round(66 * S)}px sans-serif`;
  ctx.fillText('STATS', pad, y + pillH / 2);

  zeichneKarte(ctx, W - pad - pillW, y, pillW, pillH, pal.pillBg, pillH / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.pillText;
  ctx.font = `700 ${Math.round(38 * S)}px sans-serif`;
  ctx.fillText(d.zeitraumLabel, W - pad - pillW / 2, y + pillH / 2);

  y += pillH + Math.round(54 * S);

  // 2. Reihe 1: 3 Kacheln (Gelesene Bücher | Seiten gelesen | Streak)
  const w3 = Math.floor((innerW - gap * 2) / 3);
  const h1 = Math.round(264 * S);

  // Kachel 1: Gelesene Bücher (fett + "von 100" dezent)
  zeichneKarte(ctx, pad, y, w3, h1, pal.cardA, rCard);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = `700 ${Math.round(34 * S)}px sans-serif`;
  ctx.fillText('Gelesene Bücher', pad + w3 / 2, y + h1 * 0.27);

  const numStr = zahl(d.beendetAnzahl);
  const subStr = d.jahresZiel > 0 ? ` von ${zahl(d.jahresZiel)}` : '';
  ctx.font = `900 ${Math.round(68 * S)}px sans-serif`;
  const wNum = ctx.measureText(numStr).width;
  ctx.font = `800 ${Math.round(54 * S)}px sans-serif`;
  const wSub = subStr ? ctx.measureText(subStr).width : 0;
  const startX1 = pad + (w3 - (wNum + wSub)) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.text;
  ctx.font = `900 ${Math.round(68 * S)}px sans-serif`;
  ctx.fillText(numStr, startX1, y + h1 * 0.66);
  if (subStr) {
    ctx.fillStyle = pal.subNum;
    ctx.font = `800 ${Math.round(54 * S)}px sans-serif`;
    ctx.fillText(subStr, startX1 + wNum, y + h1 * 0.68);
  }

  // Kachel 2: Seiten gelesen
  const x2 = pad + w3 + gap;
  zeichneKarte(ctx, x2, y, w3, h1, pal.cardB, rCard);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = `700 ${Math.round(34 * S)}px sans-serif`;
  ctx.fillText('Seiten gelesen', x2 + w3 / 2, y + h1 * 0.27);
  ctx.font = `900 ${Math.round(74 * S)}px sans-serif`;
  ctx.fillText(kurzSeiten(d.seiten), x2 + w3 / 2, y + h1 * 0.66);

  // Kachel 3: Streak
  const x3 = pad + (w3 + gap) * 2;
  zeichneKarte(ctx, x3, y, w3, h1, pal.cardC, rCard);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = `700 ${Math.round(34 * S)}px sans-serif`;
  ctx.fillText('Streak', x3 + w3 / 2, y + h1 * 0.27);
  ctx.font = `900 ${Math.round(64 * S)}px sans-serif`;
  ctx.fillText(`${zahl(d.streak)} Tage`, x3 + w3 / 2, y + h1 * 0.66);

  y += h1 + Math.round(34 * S);

  // 3. Reihe 2: 2 breite Kacheln (Hörbücher gehört | Im Ø gehört pro Tag)
  const w2 = Math.floor((innerW - gap) / 2);
  const h2 = Math.round(220 * S);

  zeichneKarte(ctx, pad, y, w2, h2, pal.cardB, rCard);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = `700 ${Math.round(34 * S)}px sans-serif`;
  ctx.fillText('Hörbücher gehört', pad + w2 / 2, y + h2 * 0.28);
  ctx.font = `900 ${Math.round(66 * S)}px sans-serif`;
  ctx.fillText(`${dez(d.hoerStd)} Std.`, pad + w2 / 2, y + h2 * 0.68);

  const x2R = pad + w2 + gap;
  zeichneKarte(ctx, x2R, y, w2, h2, pal.cardNeutral, rCard);
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = `700 ${Math.round(34 * S)}px sans-serif`;
  ctx.fillText('Im Ø gehört pro Tag', x2R + w2 / 2, y + h2 * 0.28);
  ctx.font = `900 ${Math.round(66 * S)}px sans-serif`;
  ctx.fillText(`${dez(d.hoerStdProTag)} Std.`, x2R + w2 / 2, y + h2 * 0.68);

  y += h2 + Math.round(36 * S);

  // 4. Mittelteil:
  //    - Bisher Jahr: 12-Monats-Balkendiagramm (Seiten gelesen / Dieses Jahr)
  //    - Monat (kw): Spiegel-KW-Vergleich (Gelesen links -> | <- Gehört rechts)
  //    - Monat (kalender): Lesekalender (28/29/30/31 Tage + Farblegende)
  const hMid = 680;

  if (!d.istMonat) {
    zeichneKarte(ctx, pad, y, innerW, hMid, pal.cardNeutral, Math.round(44 * S));
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.text;
    ctx.font = `800 ${Math.round(42 * S)}px sans-serif`;
    ctx.fillText('Seiten gelesen', pad + Math.round(48 * S), y + Math.round(64 * S));
    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(30 * S)}px sans-serif`;
    ctx.fillText(d.jahr === 'alle' ? 'Gesamt' : 'Dieses Jahr', pad + Math.round(48 * S), y + Math.round(112 * S));

    const barAreaTop = y + Math.round(220 * S);
    const barAreaBottom = y + hMid - Math.round(104 * S);
    const maxBarH = Math.max(80, barAreaBottom - barAreaTop);
    const bGap = Math.round(24 * S);
    const bW = Math.floor((innerW - Math.round(96 * S) - bGap * 11) / 12);
    const bStartX = pad + Math.round(48 * S);

    d.seitenProMonat.forEach((val, i) => {
      const bx = bStartX + i * (bW + bGap);
      const bh = val > 0 ? Math.max(Math.round(30 * S), Math.round((val / d.maxSeitenMonat) * maxBarH)) : Math.round(14 * S);
      const by = barAreaBottom - bh;
      const top = i === d.staerksterMonatIdx && val > 0;
      zeichneKarte(ctx, bx, by, bW, bh, top ? pal.gelesenTop : val > 0 ? pal.gelesenBar : pal.barLeer, Math.round(14 * S));

      ctx.textAlign = 'center';
      if (val > 0) {
        ctx.fillStyle = pal.text;
        ctx.font = `${top ? '800' : '600'} ${Math.round(25 * S)}px sans-serif`;
        ctx.fillText(kurzSeiten(val), bx + bW / 2, by - Math.round(24 * S));
      }
      ctx.fillStyle = top ? pal.text : pal.muted;
      ctx.font = `${top ? '800' : '500'} ${Math.round(26 * S)}px sans-serif`;
      ctx.fillText(MONAT_KURZ[i], bx + bW / 2, barAreaBottom + Math.round(38 * S));
    });
  } else if (monatAnsicht === 'kalender' && d.kalender) {
    // Lesekalender
    zeichneKarte(ctx, pad, y, innerW, hMid, pal.cardNeutral, Math.round(44 * S));
    const kal = d.kalender;
    const inPad = Math.round(52 * S);

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.text;
    ctx.font = `800 ${Math.round(40 * S)}px sans-serif`;
    ctx.fillText('Lesekalender', pad + inPad, y + Math.round(54 * S));
    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(26 * S)}px sans-serif`;
    ctx.fillText(`${d.monatName} ${d.jahr} · ${kal.tageImMonat} Tage`, pad + inPad, y + Math.round(96 * S));

    // Legende rechts oben
    const legItems = [
      { label: 'Gelesen', color: pal.gelesenTop },
      { label: 'Gehört', color: pal.gehoertTop },
      { label: 'Beides', color: pal.beides },
    ];
    let lx = W - pad - inPad;
    ctx.font = `700 ${Math.round(25 * S)}px sans-serif`;
    for (let i = legItems.length - 1; i >= 0; i--) {
      const it = legItems[i];
      const tw = ctx.measureText(it.label).width;
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.text;
      ctx.fillText(it.label, lx, y + Math.round(62 * S));
      const dotR = Math.round(11 * S);
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(lx - tw - dotR - Math.round(10 * S), y + Math.round(62 * S), dotR, 0, Math.PI * 2);
      ctx.fill();
      lx -= tw + dotR * 2 + Math.round(42 * S);
    }

    // Wochentags-Header + Grid
    const cGap = Math.round(18 * S);
    const cellW = Math.floor((innerW - inPad * 2 - cGap * 6) / 7);
    const gridStartX = pad + Math.floor((innerW - (cellW * 7 + cGap * 6)) / 2);
    const weekY = y + Math.round(156 * S);
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.muted;
    ctx.font = `700 ${Math.round(25 * S)}px sans-serif`;
    WOCHENTAGE.forEach((w, i) => {
      ctx.fillText(w, gridStartX + i * (cellW + cGap) + cellW / 2, weekY);
    });

    const totalCells = kal.ersterWochentag + kal.tageImMonat;
    const rows = Math.ceil(totalCells / 7);
    const gridTop = y + Math.round(196 * S);
    const availH = hMid - Math.round(236 * S);
    const cellH = Math.min(Math.round(92 * S), Math.floor((availH - cGap * (rows - 1)) / rows));

    kal.tage.forEach(t => {
      const idx = kal.ersterWochentag + (t.tag - 1);
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = gridStartX + col * (cellW + cGap);
      const cy = gridTop + row * (cellH + cGap);

      let bg = pal.kalLeer;
      let fg = pal.kalLeerText;
      if (t.typ === 'gelesen') { bg = pal.gelesenTop; fg = pal.gelesenText; }
      else if (t.typ === 'gehoert') { bg = pal.gehoertTop; fg = pal.gehoertText; }
      else if (t.typ === 'beides') { bg = pal.beides; fg = pal.beidesText; }

      zeichneKarte(ctx, cx, cy, cellW, cellH, bg, Math.round(20 * S));
      ctx.fillStyle = fg;
      ctx.font = `800 ${Math.round(32 * S)}px sans-serif`;
      ctx.fillText(String(t.tag), cx + cellW / 2, cy + cellH / 2);
    });
  } else {
    // Spiegel-KW-Vergleich (Links: Gelesen -> | Rechts: <- Gehört)
    zeichneKarte(ctx, pad, y, w2, hMid, pal.cardB, rCard);
    zeichneKarte(ctx, x2R, y, w2, hMid, pal.cardNeutral, rCard);

    const bPad = Math.round(40 * S);
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.text;
    ctx.font = `800 ${Math.round(38 * S)}px sans-serif`;
    ctx.fillText('Gelesen', pad + bPad, y + Math.round(56 * S));
    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(25 * S)}px sans-serif`;
    ctx.fillText('Seiten pro Woche', pad + bPad, y + Math.round(100 * S));

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.text;
    ctx.font = `800 ${Math.round(38 * S)}px sans-serif`;
    ctx.fillText('Gehört', x2R + w2 - bPad, y + Math.round(56 * S));
    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(25 * S)}px sans-serif`;
    ctx.fillText('Stunden pro Woche', x2R + w2 - bPad, y + Math.round(100 * S));

    const rows = d.kwZeilen;
    const maxS = Math.max(1, ...rows.map(k => k.seiten));
    const maxH = Math.max(0.1, ...rows.map(k => k.hoerStd));
    const topS = rows.reduce((a, b) => (b.seiten > a ? b.seiten : a), 0);
    const topH = rows.reduce((a, b) => (b.hoerStd > a ? b.hoerStd : a), 0);

    const listTop = y + Math.round(160 * S);
    const listH = hMid - Math.round(196 * S);
    const rowStep = listH / Math.max(1, rows.length);
    const barH = Math.min(Math.round(44 * S), Math.round(rowStep * 0.5));
    const lblW = Math.round(106 * S);
    const valW = Math.round(104 * S);
    const maxBarW = Math.max(60, w2 - bPad * 2 - lblW - valW - Math.round(24 * S));

    rows.forEach((k, i) => {
      const cy = listTop + rowStep * (i + 0.5);
      const isTopS = k.seiten > 0 && k.seiten === topS;
      const isTopH = k.hoerStd > 0 && k.hoerStd === topH;

      // Links: KW -> Balken -> Wert
      ctx.textAlign = 'left';
      ctx.fillStyle = isTopS ? pal.text : pal.muted;
      ctx.font = `${isTopS ? '800' : '600'} ${Math.round(25 * S)}px sans-serif`;
      ctx.fillText(k.label, pad + bPad, cy);

      const bwL = k.seiten > 0 ? Math.max(Math.round(28 * S), Math.round((k.seiten / maxS) * maxBarW)) : Math.round(24 * S);
      const bxL = pad + bPad + lblW;
      zeichneKarte(ctx, bxL, cy - barH / 2, bwL, barH, isTopS ? pal.gelesenTop : k.seiten > 0 ? pal.gelesenBar : pal.barLeer, Math.round(13 * S));

      ctx.fillStyle = k.seiten > 0 ? pal.text : pal.muted;
      ctx.font = `${isTopS ? '800' : '500'} ${Math.round(25 * S)}px sans-serif`;
      ctx.fillText(k.seiten > 0 ? kurzSeiten(k.seiten) : '0', bxL + bwL + Math.round(14 * S), cy);

      // Rechts: Wert <- Balken <- KW
      ctx.textAlign = 'right';
      ctx.fillStyle = isTopH ? pal.text : pal.muted;
      ctx.font = `${isTopH ? '800' : '600'} ${Math.round(25 * S)}px sans-serif`;
      ctx.fillText(k.label, x2R + w2 - bPad, cy);

      const bwR = k.hoerStd > 0 ? Math.max(Math.round(28 * S), Math.round((k.hoerStd / maxH) * maxBarW)) : Math.round(24 * S);
      const rightEdge = x2R + w2 - bPad - lblW;
      const bxR = rightEdge - bwR;
      zeichneKarte(ctx, bxR, cy - barH / 2, bwR, barH, isTopH ? pal.gehoertTop : k.hoerStd > 0 ? pal.gehoertBar : pal.barLeer, Math.round(13 * S));

      ctx.fillStyle = k.hoerStd > 0 ? pal.text : pal.muted;
      ctx.font = `${isTopH ? '800' : '500'} ${Math.round(25 * S)}px sans-serif`;
      ctx.fillText(k.hoerStd > 0 ? `${dez(k.hoerStd)} h` : '0 h', bxR - Math.round(14 * S), cy);
    });
  }

  y += hMid + Math.round(36 * S);

  // 5. Reihe 4: 3 Format-Kacheln (Anzahl Manga | Anzahl Comics | Anzahl Hörbücher)
  const h4 = Math.round(300 * S);
  const fmtItems = [
    { x: pad, bg: pal.cardA, lbl: 'Anzahl Manga', val: zahl(d.anzahlManga) },
    { x: x2, bg: pal.cardNeutral, lbl: 'Anzahl Comics', val: zahl(d.anzahlComics) },
    { x: x3, bg: pal.cardC, lbl: 'Anzahl Hörbücher', val: zahl(d.anzahlHoerbuecher) },
  ];
  fmtItems.forEach(it => {
    zeichneKarte(ctx, it.x, y, w3, h4, it.bg, rCard);
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.text;
    ctx.font = `700 ${Math.round(34 * S)}px sans-serif`;
    ctx.fillText(it.lbl, it.x + w3 / 2, y + h4 * 0.28);
    ctx.font = `900 ${Math.round(86 * S)}px sans-serif`;
    ctx.fillText(it.val, it.x + w3 / 2, y + h4 * 0.67);
  });

  // 6. Fußzeile zentriert in Akzentfarbe (wie in Canva)
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.footer;
  ctx.font = `800 ${Math.round(32 * S)}px sans-serif`;
  const fussTxt = d.jahr === 'alle' ? 'Leselog' : `Leselog  ·  ${d.jahr}`;
  ctx.fillText(fussTxt, W / 2, H - Math.round(64 * S));
}

// ---------- Export-Viewer öffnen ----------

export function oeffneWrapped(buecher, jahr, lokalFortschritt = {}, startMonat = 'alle', ziele = {}, startAnsicht = 'kw') {
  schliesseWrapped();
  let aktiverMonat = (jahr !== 'alle' && startMonat !== 'alle' && Number(startMonat) >= 1 && Number(startMonat) <= 12)
    ? Number(startMonat)
    : 'alle';
  let monatAnsicht = startAnsicht === 'kalender' ? 'kalender' : 'kw';

  const wrap = document.createElement('div');
  wrap.id = 'wrapped-overlay';
  wrap.className = 'wr-overlay';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  document.body.append(wrap);
  aktiverContainer = wrap;

  function render() {
    const d = berechneDashboardDaten(buecher, jahr, lokalFortschritt, aktiverMonat, ziele);
    wrap.innerHTML = `
      <div class="wr-share-sheet">
        <div class="wr-share-top">
          <strong>Statistik-Bild · ${esc(d.zeitraumLabel)}</strong>
          <button type="button" class="wr-close" id="wr-close" aria-label="Schließen">×</button>
        </div>
        ${jahr !== 'alle' ? `
          <div class="wr-monat-tabs" aria-label="Zeitraum wählen">
            <button type="button" class="wr-pill ${aktiverMonat === 'alle' ? 'aktiv' : ''}" data-wr-monat="alle">Bisher ${esc(jahr)}</button>
            ${MONAT_KURZ.map((lbl, idx) => {
              const nr = idx + 1;
              return `<button type="button" class="wr-pill ${aktiverMonat === nr ? 'aktiv' : ''}" data-wr-monat="${nr}">${lbl}</button>`;
            }).join('')}
          </div>
        ` : ''}
        <div class="wr-canvas-wrap">
          <canvas id="wr-canvas"></canvas>
        </div>
        ${d.istMonat ? `
          <div class="wr-share-tabs">
            <button type="button" class="wr-pill ${monatAnsicht === 'kw' ? 'aktiv' : ''}" data-wr-ansicht="kw">KW-Vergleich</button>
            <button type="button" class="wr-pill ${monatAnsicht === 'kalender' ? 'aktiv' : ''}" data-wr-ansicht="kalender">Lesekalender</button>
          </div>
        ` : ''}
        <div class="wr-share-btns">
          <button type="button" class="wr-action-btn" id="wr-download">Als Bild speichern</button>
          ${typeof navigator.share === 'function' ? '<button type="button" class="wr-action-btn sekund" id="wr-native-share">Teilen …</button>' : ''}
        </div>
      </div>
    `;
    const canvas = wrap.querySelector('#wr-canvas');
    zeichneExportCanvas(canvas, d, monatAnsicht);
  }

  function dateiname() {
    if (aktiverMonat === 'alle') return `leselog-${jahr}-gesamt.png`;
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
    const aBtn = e.target.closest('[data-wr-ansicht]');
    if (aBtn) { monatAnsicht = aBtn.dataset.wrAnsicht === 'kalender' ? 'kalender' : 'kw'; render(); return; }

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
          await navigator.share({ files: [file], title: 'Leselog Statistik' });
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
