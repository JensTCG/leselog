// Leselog – API-Anbindung (Google Apps Script, Offline-Warteschlange & Buchsuche).

export const URL_MUSTER = /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/;

export async function holeJson(url, opts) {
  let r;
  try {
    r = await fetch(url, opts);
  } catch {
    throw new Error('Keine Verbindung zur Tabelle (Script-Adresse aus „Bereitstellungen verwalten“ prüfen und sicherstellen, dass Zugriff auf „Jeder“ steht).');
  }
  const text = await r.text();
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('Antwort der Tabelle war kein gültiges JSON (Script-Zugriff auf „Jeder“ gestellt?).');
  }
  if (!d.ok) throw new Error(d.error || 'Unbekannter Fehler der Tabelle.');
  return d;
}

export async function ladeDaten(cfg) {
  const url = cfg.url + '?key=' + encodeURIComponent(cfg.key);
  const d = await holeJson(url);
  if (!Array.isArray(d.buecher) || !Array.isArray(d.jahre)) {
    throw new Error('Das Script liefert unvollständige Daten.');
  }
  return d;
}

export async function sendeAktion(cfg, nutzlast) {
  // text/plain vermeidet CORS-Preflight bei Google Apps Script Web-Apps
  return holeJson(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...nutzlast, key: cfg.key }),
  });
}

// ---------- Buchsuche (Apple Books/Hörbücher, Google Books & Open Library) ----------

const SPRACHEN = {
  de: 'Deutsch',
  en: 'Englisch',
  fr: 'Französisch',
  es: 'Spanisch',
  it: 'Italienisch',
  ja: 'Japanisch',
};

export function normalisiereCoverUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  // Google-Drive-Freigabelinks in direkte Bild-URLs umwandeln
  const driveMatch = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]+)/);
  if (driveMatch) return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
  return s
    .replace(/^http:\/\//i, 'https://')
    .replace('&edge=curl', '');
}

let jsonpZaehler = 0;
function jsonp(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const cb = `__leselogJsonp_${++jsonpZaehler}_${Math.random().toString(36).slice(2, 7)}`;
    const script = document.createElement('script');
    let fertig = false;
    const aufraeumen = () => {
      fertig = true;
      clearTimeout(timer);
      delete window[cb];
      script.remove();
    };
    const timer = setTimeout(() => {
      if (!fertig) { aufraeumen(); reject(new Error('Zeitüberschreitung')); }
    }, timeoutMs);
    window[cb] = daten => {
      if (!fertig) { aufraeumen(); resolve(daten); }
    };
    script.onerror = () => {
      if (!fertig) { aufraeumen(); reject(new Error('Ladefehler')); }
    };
    script.async = true;
    script.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
    document.head.append(script);
  });
}

async function sucheItunes(abfrage, media = 'ebook', country = 'de') {
  const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(abfrage)
    + '&media=' + encodeURIComponent(media)
    + '&country=' + encodeURIComponent(country)
    + '&limit=6';
  const d = await jsonp(url);
  if (!d || !Array.isArray(d.results)) return [];

  return d.results.map(r => {
    const rohCover = r.artworkUrl100 || r.artworkUrl60 || '';
    const cover = rohCover ? normalisiereCoverUrl(rohCover.replace(/\d+x\d+bb/, '600x600bb')) : '';
    return {
      quelle: media === 'audiobook' ? 'Apple Hörbücher' : 'Apple Books',
      titel: r.trackName || r.collectionName || '',
      untertitel: '',
      autor: r.artistName || '',
      seiten: 0,
      genre: r.primaryGenreName || (Array.isArray(r.genres) ? r.genres[0] : '') || '',
      sprache: country === 'de' ? 'Deutsch' : '',
      jahr: r.releaseDate ? String(r.releaseDate).slice(0, 4) : '',
      verlag: '',
      cover,
    };
  }).filter(b => b.titel);
}

async function sucheGoogleBooks(abfrage) {
  const istIsbn = /^[\dXx-]{10,17}$/.test(abfrage.replace(/\s+/g, ''));
  const q = istIsbn ? 'isbn:' + abfrage.replace(/[-\s]/g, '') : abfrage;
  const url = 'https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(q) + '&maxResults=8&printType=books';
  const r = await fetch(url);
  if (!r.ok) return [];
  const d = await r.json();
  if (!Array.isArray(d.items)) return [];

  return d.items.map(item => {
    const v = item.volumeInfo || {};
    const imgs = v.imageLinks || {};
    const cover = normalisiereCoverUrl(imgs.thumbnail || imgs.smallThumbnail || '');
    return {
      quelle: 'Google Books',
      titel: v.title || '',
      untertitel: v.subtitle || '',
      autor: Array.isArray(v.authors) ? v.authors.join(', ') : '',
      seiten: Number(v.pageCount) || 0,
      genre: Array.isArray(v.categories) ? v.categories[0] : '',
      sprache: SPRACHEN[v.language] || '',
      jahr: v.publishedDate ? String(v.publishedDate).slice(0, 4) : '',
      verlag: v.publisher || '',
      cover,
    };
  }).filter(b => b.titel);
}

async function sucheOpenLibrary(abfrage) {
  const url = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(abfrage) + '&limit=6&fields=title,author_name,number_of_pages_median,subject,language,first_publish_year,cover_i';
  const r = await fetch(url);
  if (!r.ok) return [];
  const d = await r.json();
  if (!Array.isArray(d.docs)) return [];

  return d.docs.map(doc => {
    const langCode = Array.isArray(doc.language)
      ? (doc.language.includes('ger') ? 'de' : doc.language.includes('eng') ? 'en' : '')
      : '';
    return {
      quelle: 'Open Library',
      titel: doc.title || '',
      untertitel: '',
      autor: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(', ') : '',
      seiten: Number(doc.number_of_pages_median) || 0,
      genre: Array.isArray(doc.subject) ? doc.subject[0] : '',
      sprache: SPRACHEN[langCode] || '',
      jahr: doc.first_publish_year ? String(doc.first_publish_year) : '',
      verlag: '',
      cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg?default=false` : '',
    };
  }).filter(b => b.titel);
}

export async function sucheBuecher(abfrage, format = '') {
  const q = String(abfrage || '').trim();
  if (!q) return [];
  const itunesMedia = format === 'Hörbuch' ? 'audiobook' : 'ebook';
  const quellen = await Promise.allSettled([
    sucheItunes(q, itunesMedia, 'de'),
    sucheGoogleBooks(q),
    sucheOpenLibrary(q),
  ]);
  const alle = quellen.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
  const gesehen = new Set();
  const ergebnis = [];
  // Treffer mit Cover zuerst, doppelte Titel+Autor ausblenden
  alle.sort((a, b) => Number(Boolean(b.cover)) - Number(Boolean(a.cover)));
  for (const item of alle) {
    const key = (item.titel + '|' + item.autor).toLowerCase().replace(/\s+/g, ' ').trim();
    if (gesehen.has(key)) continue;
    gesehen.add(key);
    ergebnis.push(item);
    if (ergebnis.length >= 8) break;
  }
  return ergebnis;
}

export async function sucheCover(buch) {
  const titel = String(buch?.titel || '').trim();
  if (!titel) return '';
  const autor = String(buch?.autor || '').trim();
  const q = autor ? `${titel} ${autor}` : titel;
  const istHoerbuch = buch?.format === 'Hörbuch';
  const titelNorm = titel.toLowerCase();

  const waehleBestes = liste => {
    const mitCover = (liste || []).filter(t => t.cover);
    if (!mitCover.length) return '';
    const exakt = mitCover.find(t => t.titel.toLowerCase().includes(titelNorm) || titelNorm.includes(t.titel.toLowerCase()));
    return (exakt || mitCover[0]).cover;
  };

  // Zuerst gezielt im passenden Katalog (Apple Hörbücher / Apple Books) suchen
  const mediaReihenfolge = istHoerbuch ? ['audiobook', 'ebook'] : ['ebook', 'audiobook'];
  for (const media of mediaReihenfolge) {
    for (const country of ['de', 'us']) {
      try {
        const hit = waehleBestes(await sucheItunes(q, media, country));
        if (hit) return hit;
      } catch {}
    }
  }

  // Danach Open Library & Google Books prüfen
  const rest = await Promise.allSettled([
    sucheOpenLibrary(q),
    sucheGoogleBooks(q),
  ]);
  for (const r of rest) {
    if (r.status === 'fulfilled') {
      const hit = waehleBestes(r.value);
      if (hit) return hit;
    }
  }

  // Fallback nur mit Titel, falls Autor abweicht
  if (autor) {
    try {
      const hit = waehleBestes(await sucheItunes(titel, mediaReihenfolge[0], 'de'));
      if (hit) return hit;
    } catch {}
  }
  return '';
}
