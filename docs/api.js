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

// ---------- Buchsuche (Google Books + Open Library Fallback) ----------

const SPRACHEN = {
  de: 'Deutsch',
  en: 'Englisch',
  fr: 'Französisch',
  es: 'Spanisch',
  it: 'Italienisch',
  ja: 'Japanisch',
};

function sauberesCover(url) {
  if (!url) return '';
  return String(url)
    .replace(/^http:\/\//i, 'https://')
    .replace('&edge=curl', '');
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
    const cover = sauberesCover(imgs.thumbnail || imgs.smallThumbnail || '');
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
      cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : '',
    };
  }).filter(b => b.titel);
}

export async function sucheBuecher(abfrage) {
  const q = String(abfrage || '').trim();
  if (!q) return [];
  try {
    const treffer = await sucheGoogleBooks(q);
    if (treffer.length >= 3) return treffer;
    const extra = await sucheOpenLibrary(q).catch(() => []);
    return [...treffer, ...extra].slice(0, 8);
  } catch {
    return sucheOpenLibrary(q).catch(() => []);
  }
}
