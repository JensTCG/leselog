// Leselog – Jahresstatistik (passend zum Tabellenblatt „Zusammenfassung“).

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const zahl = n => Number(n || 0).toLocaleString('de-DE');
const dez = (n, stellen = 1) => Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits: stellen });

const FORMATE = ['Buch Analog', 'Buch Digital', 'Hörbuch', 'Comic', 'Manga'];
const MONATE = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export function renderStatistik(buecher, jahr) {
  const liste = jahr === 'alle' ? buecher : buecher.filter(b => b.jahr === jahr);
  const beendet = liste.filter(b => b.status === 'Beendet');
  const amLesen = liste.filter(b => b.status === 'Am Lesen');

  const nachFormat = Object.fromEntries(FORMATE.map(f => [f, beendet.filter(b => b.format === f).length]));
  const maxFormat = Math.max(1, ...Object.values(nachFormat));

  const autoren = new Set(beendet.map(b => b.autor.trim()).filter(Boolean)).size;
  const seitenBuecherManga = beendet
    .filter(b => b.format !== 'Hörbuch')
    .reduce((s, b) => s + (b.seiten || 0), 0);
  const hoerbuchMin = beendet
    .filter(b => b.format === 'Hörbuch')
    .reduce((s, b) => s + (b.dauerMinuten || 0), 0);
  const hoerbuchStd = hoerbuchMin / 60;

  const bewertet = beendet.filter(b => b.bewertung > 0);
  const schnitt = bewertet.length
    ? bewertet.reduce((s, b) => s + b.bewertung, 0) / bewertet.length
    : 0;

  // Rekorde (analog zur Zusammenfassung)
  const buecherMitSeiten = beendet.filter(b => b.seiten > 0 && b.format !== 'Manga' && b.format !== 'Comic');
  const comicMitSeiten = beendet.filter(b => b.seiten > 0 && b.format === 'Comic');
  const mangaMitSeiten = beendet.filter(b => b.seiten > 0 && b.format === 'Manga');
  const laengstesBuch = buecherMitSeiten.reduce((a, b) => (!a || b.seiten > a.seiten ? b : a), null);
  const kuerzestesBuch = buecherMitSeiten.reduce((a, b) => (!a || b.seiten < a.seiten ? b : a), null);
  const laengsterComic = comicMitSeiten.reduce((a, b) => (!a || b.seiten > a.seiten ? b : a), null);
  const kuerzesterComic = comicMitSeiten.reduce((a, b) => (!a || b.seiten < a.seiten ? b : a), null);
  const laengsterManga = mangaMitSeiten.reduce((a, b) => (!a || b.seiten > a.seiten ? b : a), null);
  const kuerzesterManga = mangaMitSeiten.reduce((a, b) => (!a || b.seiten < a.seiten ? b : a), null);

  // Monatsverteilung nach Enddatum
  const proMonat = Array(12).fill(0);
  beendet.forEach(b => {
    const m = b.enddatum ? Number(b.enddatum.slice(5, 7)) : 0;
    if (m >= 1 && m <= 12) proMonat[m - 1]++;
  });
  const maxMonat = Math.max(1, ...proMonat);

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

  const titel = jahr === 'alle' ? 'Alle Jahre' : 'Jahresübersicht ' + jahr;

  if (!beendet.length && !amLesen.length) {
    return `<div class="leer">
      <p><strong>${esc(titel)}</strong></p>
      <p class="klein">Noch keine beendeten Bücher in diesem Zeitraum.</p>
    </div>`;
  }

  return `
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
        <div class="kpi-label">Seiten (Bücher, Comic &amp; Manga)</div>
      </div>
      <div class="kpi">
        <div class="kpi-wert">${dez(hoerbuchStd)} h</div>
        <div class="kpi-label">Hörbücher (${zahl(hoerbuchMin)} Min.)</div>
      </div>
      <div class="kpi">
        <div class="kpi-wert">${zahl(autoren)}</div>
        <div class="kpi-label">Eindeutige Autoren${schnitt ? ' · Ø ' + dez(schnitt) + ' ★' : ''}</div>
      </div>
    </div>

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

    <div class="stat-box">
      <h3>Rekorde (Seiten)</h3>
      <table class="info-tabelle" style="margin:0;border-top:0">
        <tr><th>Längstes Buch</th><td>${laengstesBuch ? `${zahl(laengstesBuch.seiten)} S. <span class="klein">(${esc(laengstesBuch.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzestes Buch</th><td>${kuerzestesBuch ? `${zahl(kuerzestesBuch.seiten)} S. <span class="klein">(${esc(kuerzestesBuch.titel)})</span>` : '–'}</td></tr>
        <tr><th>Längster Comic</th><td>${laengsterComic ? `${zahl(laengsterComic.seiten)} S. <span class="klein">(${esc(laengsterComic.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzester Comic</th><td>${kuerzesterComic ? `${zahl(kuerzesterComic.seiten)} S. <span class="klein">(${esc(kuerzesterComic.titel)})</span>` : '–'}</td></tr>
        <tr><th>Längster Manga</th><td>${laengsterManga ? `${zahl(laengsterManga.seiten)} S. <span class="klein">(${esc(laengsterManga.titel)})</span>` : '–'}</td></tr>
        <tr><th>Kürzester Manga</th><td>${kuerzesterManga ? `${zahl(kuerzesterManga.seiten)} S. <span class="klein">(${esc(kuerzesterManga.titel)})</span>` : '–'}</td></tr>
      </table>
    </div>

    ${topGenres.length ? `<div class="stat-box">
      <h3>Top Genres</h3>
      ${topGenres.map(([g, n]) => `
        <div class="balken-zeile">
          <div class="balken-kopf"><span>${esc(g)}</span><strong>${n}</strong></div>
          <div class="balken-spur"><div class="balken-fuell" style="width:${Math.round((n / topGenres[0][1]) * 100)}%"></div></div>
        </div>
      `).join('')}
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
