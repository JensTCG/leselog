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

export async function sucheHoerbuchKapitel(cfg, buch) {
  return sendeAktion(cfg, {
    action: 'kapitelSuchen',
    titel: buch?.titel || '',
    autor: buch?.autor || '',
    reihe: buch?.reihe || '',
    band: buch?.band || '',
    sprache: buch?.sprache || '',
    dauerMinuten: Number(buch?.dauerMinuten) || 0,
  });
}

// ---------- Buchsuche (Apple Books/Hörbücher, Google Books & Open Library) ----------

const SPRACHEN = {
  de: 'Deutsch',
  ger: 'Deutsch',
  deu: 'Deutsch',
  en: 'Englisch',
  eng: 'Englisch',
  fr: 'Französisch',
  fre: 'Französisch',
  fra: 'Französisch',
  es: 'Spanisch',
  spa: 'Spanisch',
  it: 'Italienisch',
  ita: 'Italienisch',
  ja: 'Japanisch',
  jpn: 'Japanisch',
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

export function erkenneReiheUndBand(titel) {
  const s = String(titel || '').trim();
  if (!s) return { reihe: '', band: '' };

  // Explizite Marker: "One Piece, Band 105", "Berserk Vol. 3", "Chainsaw Man #12", "Titel (Bd. 2)"
  const explizit = s.match(/^(.+?)\s*[-–—:,(\[]*\s*(?:Band|Bd\.?|Vol\.?|Volume|Teil|Buch|Nr\.?|#)\s*0*(\d{1,3})\s*[)\]]?(?:\s*[-–—:]\s*.*)?$/i);
  if (explizit) {
    const reihe = explizit[1].replace(/[-–—:,(\[.]+$/g, '').trim();
    if (/[a-zA-ZäöüÄÖÜß]{2}/.test(reihe)) {
      return { reihe, band: explizit[2] };
    }
  }

  // Zahl am Ende oder vor einem Untertitel (": ..."): "BLAME! Master Edition 4", "Bakuman.01", "Bakuman. 01: Traum und Realität"
  const haupt = s.split(/\s*[:]\s*/)[0].trim();
  const ende = haupt.match(/^(.+?)(?:\s+|[.\-_]+)\s*0*(\d{1,3})$/);
  if (ende) {
    const reihe = ende[1].replace(/[-–—:,.\s]+$/g, '').trim();
    if (/[a-zA-ZäöüÄÖÜß]{2}/.test(reihe)) {
      return { reihe, band: ende[2] };
    }
  }

  return { reihe: '', band: '' };
}

function bereinigeSuchbegriff(text) {
  return String(text || '')
    .replace(/([a-zA-ZäöüÄÖÜß])[.\-_#]+(\d)/g, '$1 $2')
    .replace(/\b0+(\d+)\b/g, '$1')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GENRE_DE = {
  'fiction': 'Belletristik',
  'literary fiction': 'Literatur',
  'science fiction': 'Sci-Fi',
  'fantasy': 'Fantasy',
  'comics & graphic novels': 'Comic / Manga',
  'juvenile fiction': 'Jugendbuch',
  'young adult fiction': 'Young Adult',
  'biography & autobiography': 'Biografie',
  'history': 'Geschichte',
  'self-help': 'Ratgeber',
  'business & economics': 'Wirtschaft',
  'psychology': 'Psychologie',
  'philosophy': 'Philosophie',
  'cooking': 'Kochen',
  'travel': 'Reisen',
  'true crime': 'True Crime',
  'thrillers': 'Thriller',
  'mystery & detective': 'Krimi',
  'romance': 'Liebesroman',
  'horror': 'Horror',
};

function normalisiereGenre(genre, format = '') {
  const g = String(genre || '').trim();
  if (!g) return '';
  const low = g.toLowerCase();
  if (format === 'Manga' && (low.includes('comic') || low.includes('graphic novel'))) return 'Manga';
  if (format === 'Comic' && (low.includes('comic') || low.includes('graphic novel'))) return 'Comic';
  if (GENRE_DE[low]) return GENRE_DE[low];
  // Google Books nutzt manchmal "Fiction / Fantasy / General"
  const teile = g.split('/').map(s => s.trim()).filter(Boolean);
  if (teile.length > 1) {
    for (let i = teile.length - 1; i >= 0; i--) {
      const tLow = teile[i].toLowerCase();
      if (tLow === 'general') continue;
      if (format === 'Manga' && (tLow.includes('comic') || tLow.includes('graphic novel'))) return 'Manga';
      if (format === 'Comic' && (tLow.includes('comic') || tLow.includes('graphic novel'))) return 'Comic';
      if (GENRE_DE[tLow]) return GENRE_DE[tLow];
      return teile[i];
    }
  }
  return g;
}

function extrahiereSeitenAusText(text) {
  const s = String(text || '').replace(/<[^>]+>/g, ' ');
  const m = s.match(/\b(\d{2,4})\s*(?:Seiten|pages)\b/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return n >= 10 && n <= 5000 ? n : 0;
}

function waehleItunesGenre(r, format = '') {
  const ignorieren = new Set(['books', 'bücher', 'ebooks', 'audiobooks', 'hörbücher']);
  if (Array.isArray(r.genres)) {
    const manga = r.genres.find(g => /^manga$/i.test(String(g || '').trim()));
    if (manga) return 'Manga';
    const spezifisch = r.genres.find(g => g && !ignorieren.has(String(g).toLowerCase()));
    if (spezifisch) return normalisiereGenre(spezifisch, format);
  }
  return normalisiereGenre(r.primaryGenreName || (Array.isArray(r.genres) ? r.genres[0] : '') || '', format);
}

function normalisiereReleaseDatum(wert) {
  const s = String(wert || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (de) return `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}`;
  return '';
}

function erkenneItunesSprache(r, country) {
  const titel = String(r.trackName || r.collectionName || '');
  const desc = String(r.description || '').slice(0, 400);
  if (/\((?:unabridged|abridged)\)|\bbook\s+\d+\b|\benglish edition\b/i.test(titel)) return 'Englisch';
  if (/\((?:ungekürzt|gekürzt|hörbuch)\)|\b(?:band|staffel|folge|teil)\s+\d+\b|\b(?:gelesen von|übersetzt von|hörbuch)\b/i.test(titel + ' ' + desc)) return 'Deutsch';
  const enTreffer = (desc.match(/\b(?:the|and|with|from|that|this|into|their|about)\b/gi) || []).length;
  const deTreffer = (desc.match(/\b(?:und|der|die|das|ein|eine|mit|von|für|nicht|sich)\b/gi) || []).length;
  if (enTreffer >= 4 && enTreffer > deTreffer * 2) return 'Englisch';
  if (deTreffer >= 3 && deTreffer >= enTreffer) return 'Deutsch';
  return country === 'de' ? 'Deutsch' : 'Englisch';
}

async function sucheItunes(abfrage, media = 'ebook', country = 'de', format = '') {
  const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(abfrage)
    + '&media=' + encodeURIComponent(media)
    + '&country=' + encodeURIComponent(country)
    + '&limit=8';
  const d = await jsonp(url);
  if (!d || !Array.isArray(d.results)) return [];

  return d.results.map(r => {
    const rohCover = r.artworkUrl100 || r.artworkUrl60 || '';
    const cover = rohCover ? normalisiereCoverUrl(rohCover.replace(/\d+x\d+bb/, '600x600bb')) : '';
    const titel = r.trackName || r.collectionName || '';
    const { reihe, band } = erkenneReiheUndBand(titel);
    return {
      quelle: media === 'audiobook' ? 'Apple Hörbücher' : 'Apple Books',
      titel,
      untertitel: '',
      autor: r.artistName || '',
      reihe,
      band,
      seiten: extrahiereSeitenAusText(r.description),
      genre: waehleItunesGenre(r, format),
      sprache: erkenneItunesSprache(r, country),
      jahr: r.releaseDate ? String(r.releaseDate).slice(0, 4) : '',
      releasedatum: normalisiereReleaseDatum(r.releaseDate),
      verlag: '',
      cover,
    };
  }).filter(b => b.titel);
}

async function sucheGoogleBooks(abfrage, format = '') {
  const istIsbn = /^[\dXx-]{10,17}$/.test(abfrage.replace(/\s+/g, ''));
  const q = istIsbn ? 'isbn:' + abfrage.replace(/[-\s]/g, '') : abfrage;
  const url = 'https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(q) + '&maxResults=10&printType=books';
  const r = await fetch(url);
  if (!r.ok) return [];
  const d = await r.json();
  if (!Array.isArray(d.items)) return [];

  return d.items.map(item => {
    const v = item.volumeInfo || {};
    const imgs = v.imageLinks || {};
    const cover = normalisiereCoverUrl(imgs.thumbnail || imgs.smallThumbnail || '');
    const titel = v.title || '';
    const { reihe, band } = erkenneReiheUndBand(titel);
    const seitenRoh = Number(v.pageCount) || 0;
    const seiten = (seitenRoh >= 10 && seitenRoh <= 5000) ? seitenRoh : extrahiereSeitenAusText(v.description);
    return {
      quelle: 'Google Books',
      titel,
      untertitel: v.subtitle || '',
      autor: Array.isArray(v.authors) ? v.authors.join(', ') : '',
      reihe,
      band,
      seiten,
      genre: normalisiereGenre(Array.isArray(v.categories) ? v.categories[0] : '', format),
      sprache: SPRACHEN[v.language] || '',
      jahr: v.publishedDate ? String(v.publishedDate).slice(0, 4) : '',
      releasedatum: normalisiereReleaseDatum(v.publishedDate),
      verlag: v.publisher || '',
      cover,
    };
  }).filter(b => b.titel);
}

function waehleOpenLibraryGenre(subjects, format = '') {
  if (!Array.isArray(subjects) || !subjects.length) return '';
  if (subjects.some(s => /\bmanga\b/i.test(String(s || '')))) return 'Manga';
  if (subjects.some(s => /\bcomics?\b|graphic novel/i.test(String(s || '')))) return format === 'Manga' ? 'Manga' : 'Comic';
  const muell = /:|bestseller|daisy|accessible|in library|overdrive|reading level|large type|award|winner|translations into/i;
  const gut = subjects.find(s => {
    const t = String(s || '').trim();
    return t && t.length <= 36 && !muell.test(t);
  });
  return gut ? normalisiereGenre(gut, format) : '';
}

async function sucheOpenLibrary(abfrage, format = '') {
  const sauber = bereinigeSuchbegriff(abfrage) || String(abfrage || '').trim();
  const url = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(sauber) + '&limit=8&fields=title,author_name,number_of_pages_median,subject,language,first_publish_year,cover_i,publisher';
  const r = await fetch(url);
  if (!r.ok) return [];
  const d = await r.json();
  if (!Array.isArray(d.docs)) return [];

  return d.docs.map(doc => {
    const langCode = Array.isArray(doc.language)
      ? (doc.language.includes('ger') ? 'de' : doc.language.includes('eng') ? 'en' : '')
      : '';
    const titel = doc.title || '';
    const { reihe, band } = erkenneReiheUndBand(titel);
    const seitenRoh = Number(doc.number_of_pages_median) || 0;
    return {
      quelle: 'Open Library',
      titel,
      untertitel: '',
      autor: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(', ') : '',
      reihe,
      band,
      seiten: (seitenRoh >= 10 && seitenRoh <= 5000) ? seitenRoh : 0,
      genre: waehleOpenLibraryGenre(doc.subject, format),
      sprache: SPRACHEN[langCode] || '',
      jahr: doc.first_publish_year ? String(doc.first_publish_year) : '',
      releasedatum: '',
      verlag: Array.isArray(doc.publisher) ? doc.publisher[0] : '',
      cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg?default=false` : '',
    };
  }).filter(b => b.titel);
}

function dreheAutorName(name) {
  const s = String(name || '').replace(/,\s*$/, '').trim();
  const m = s.match(/^([^,]+),\s*(.+)$/);
  return m ? `${m[2].trim()} ${m[1].trim()}` : s;
}

function parseDnbRecords(xml) {
  const decodeXml = s => String(s || '')
    // DNB-Steuerzeichen für Nichtsortierzeichen (&#152; ... &#156; / U+0098 ... U+009C) entfernen
    .replace(/&#(?:152|156|x0*98|x0*9c);|[\u0098\u009c]/gi, '')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code >= 32 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return code >= 32 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  const bloecke = String(xml || '').split('<recordData>').slice(1).map(s => s.split('</recordData>')[0]);
  return bloecke.map(rec => {
    const felder = [];
    const dfRe = /<datafield\s+tag="(\d+)"[^>]*>([\s\S]*?)<\/datafield>/g;
    let m;
    while ((m = dfRe.exec(rec))) {
      const sub = {};
      const sfRe = /<subfield\s+code="([^"]+)">([\s\S]*?)<\/subfield>/g;
      let sm;
      while ((sm = sfRe.exec(m[2]))) {
        const k = sm[1];
        const v = decodeXml(sm[2]).trim();
        if (!sub[k]) sub[k] = [];
        sub[k].push(v);
      }
      felder.push({ tag: m[1], sub });
    }
    return felder;
  });
}

async function sucheDnb(abfrage, format = '') {
  const q = String(abfrage || '').trim();
  if (!q) return [];
  const istIsbn = /^[\dXx-]{10,17}$/.test(q.replace(/\s+/g, ''));
  const sruQ = istIsbn ? `num=${q.replace(/[-\s]/g, '')}` : q.replace(/[=<>"]/g, ' ');
  const url = 'https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query='
    + encodeURIComponent(sruQ)
    + '&recordSchema=MARC21-xml&maximumRecords=8';
  const r = await fetch(url);
  if (!r.ok) return [];
  const xml = await r.text();
  const records = parseDnbRecords(xml);

  const ergebnis = [];
  for (const felder of records) {
    const alle = tag => felder.filter(f => f.tag === tag);
    const eins = (tag, code) => alle(tag)[0]?.sub[code]?.[0] || '';

    const bereinigeDnbFeld = s => String(s || '')
      .split(/\s+\/\s+/)[0]
      .replace(/\s*[/:;.,]+\s*$/, '')
      .trim();
    const titelRoh = bereinigeDnbFeld(eins('245', 'a'));
    if (!titelRoh) continue;
    const bandTeilRoh = bereinigeDnbFeld(eins('245', 'n'));
    const bandTeil = /^\[?\s*(?:\.{2,3}|…)\s*\]?$/.test(bandTeilRoh) ? '' : bandTeilRoh;
    const teilTitel = bereinigeDnbFeld(eins('245', 'p'));
    let titel = bandTeil && !titelRoh.includes(bandTeil) ? `${titelRoh} ${bandTeil}` : titelRoh;
    if (teilTitel && !titel.toLowerCase().includes(teilTitel.toLowerCase())) {
      titel = `${titel}: ${teilTitel}`;
    }
    const untertitel = bereinigeDnbFeld(eins('245', 'b'));

    const autoren = [];
    const sprecher = [];
    for (const f of [...alle('100'), ...alle('700')]) {
      const name = dreheAutorName(f.sub.a?.[0] || '');
      if (!name) continue;
      const rollen = (f.sub['4'] || []).map(x => x.toLowerCase());
      if (rollen.includes('trl') || rollen.includes('nrt')) {
        if (!sprecher.includes(name)) sprecher.push(name);
      } else if (!rollen.length || rollen.includes('aut') || rollen.includes('ill') || f.tag === '100') {
        if (!autoren.includes(name)) autoren.push(name);
      }
    }

    const umfang = alle('300').map(f => f.sub.a?.[0] || '').join(' ');
    const seitenMatch = umfang.match(/(?:^|[\s\[])(\d{2,4})\]?\s*(?:Seiten|S\.)/i);
    const seitenRoh = seitenMatch ? Number(seitenMatch[1]) : 0;
    const seiten = (seitenRoh >= 10 && seitenRoh <= 5000) ? seitenRoh : 0;

    const erkannt = erkenneReiheUndBand(titel);
    const reihe490 = (eins('490', 'a') || eins('830', 'a')).replace(/[;.\s]+$/, '').trim();
    const band490Raw = (eins('490', 'v') || eins('830', 'v')).trim();
    const band490Match = band490Raw.match(/0*(\d{1,3})/);
    const reihe = reihe490 || erkannt.reihe;
    const band = band490Match ? band490Match[1] : erkannt.band;

    const langCode = eins('041', 'a').toLowerCase();
    const origLang = eins('041', 'h').toLowerCase();
    const ddc = eins('082', 'a');

    let genre = '';
    if (ddc.startsWith('741.5') && origLang === 'jpn') {
      genre = 'Manga';
    } else if (ddc.startsWith('741.5')) {
      genre = format === 'Manga' ? 'Manga' : 'Comic';
    } else {
      const gattungen = [...alle('655'), ...alle('650')].map(f => f.sub.a?.[0] || '').filter(Boolean);
      if (gattungen.some(g => /\bmanga\b/i.test(g))) genre = 'Manga';
      else if (gattungen.some(g => /\bcomic/i.test(g))) genre = format === 'Manga' ? 'Manga' : 'Comic';
      else if (gattungen.length) genre = normalisiereGenre(gattungen[0], format);
    }

    const verlag = (eins('264', 'b') || eins('260', 'b')).replace(/[,;\s]+$/, '').trim();
    const jahrRoh = eins('264', 'c') || eins('260', 'c');
    const jahrMatch = jahrRoh.match(/\b(19|20)\d{2}\b/);
    const isbnRoh = (eins('020', 'a') || eins('020', '9')).replace(/[^0-9Xx]/g, '');
    const isbn = /^(?:\d{13}|\d{9}[\dXx])$/.test(isbnRoh) ? isbnRoh : '';
    const cover = isbn ? `https://www.kulturkaufhaus.de/annotstream/${isbn}/COPL/cover.jpg` : '';
    const dnbCover = isbn ? `https://portal.dnb.de/opac/mvb/cover?isbn=${isbn}` : '';
    const coverOptionen = [];
    if (cover) coverOptionen.push({ url: cover, quelle: 'DNB / Buchhandel', jahr: jahrMatch ? jahrMatch[0] : '' });
    if (dnbCover) coverOptionen.push({ url: dnbCover, quelle: 'DNB', jahr: jahrMatch ? jahrMatch[0] : '' });

    ergebnis.push({
      quelle: 'DNB',
      titel,
      untertitel,
      autor: autoren.slice(0, 2).join(', '),
      sprecher: sprecher.slice(0, 2).join(', '),
      reihe,
      band,
      seiten,
      genre,
      sprache: SPRACHEN[langCode] || 'Deutsch',
      jahr: jahrMatch ? jahrMatch[0] : '',
      releasedatum: normalisiereReleaseDatum(jahrRoh),
      verlag,
      cover,
      coverOptionen,
    });
  }
  return ergebnis;
}

function normalisiereSchluessel(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/([a-zäöüß])[.\-_#]+(\d)/g, '$1 $2')
    .replace(/\b(?:band|bd|vol|volume|teil|nr)\.?\s*/g, '')
    .replace(/\b0+(\d+)\b/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function fuegeCoverOptionHinzu(ziel, url, quelle = '', jahr = '') {
  const sauber = normalisiereCoverUrl(url);
  if (!sauber) return;
  if (!Array.isArray(ziel.coverOptionen)) ziel.coverOptionen = [];
  if (!ziel.coverOptionen.some(c => c.url === sauber)) {
    ziel.coverOptionen.push({ url: sauber, quelle, jahr });
  }
}

function fuehreTrefferZusammen(ziel, quelle) {
  // DNB-Seitenzahlen (exakte deutsche Ausgabe) bevorzugen, falls vorhanden
  if (quelle.seiten && (!ziel.seiten || quelle.quelle === 'DNB')) ziel.seiten = quelle.seiten;
  fuegeCoverOptionHinzu(ziel, ziel.cover, ziel.quelle, ziel.jahr);
  if (Array.isArray(quelle.coverOptionen)) {
    for (const opt of quelle.coverOptionen) fuegeCoverOptionHinzu(ziel, opt.url, opt.quelle, opt.jahr);
  }
  fuegeCoverOptionHinzu(ziel, quelle.cover, quelle.quelle, quelle.jahr);
  if (!ziel.cover && quelle.cover) ziel.cover = quelle.cover;
  if (!ziel.autor && quelle.autor) ziel.autor = quelle.autor;
  if (!ziel.sprecher && quelle.sprecher) ziel.sprecher = quelle.sprecher;
  if (!ziel.genre && quelle.genre) ziel.genre = quelle.genre;
  if (!ziel.sprache && quelle.sprache) ziel.sprache = quelle.sprache;
  if (!ziel.jahr && quelle.jahr) ziel.jahr = quelle.jahr;
  if (!ziel.releasedatum && quelle.releasedatum) ziel.releasedatum = quelle.releasedatum;
  if (!ziel.verlag && quelle.verlag) ziel.verlag = quelle.verlag;
  if (!ziel.reihe && quelle.reihe) ziel.reihe = quelle.reihe;
  if (!ziel.band && quelle.band) ziel.band = quelle.band;
}

export async function sucheBuecher(abfrage, format = '') {
  const q = String(abfrage || '').trim();
  if (!q) return [];
  const itunesMedia = format === 'Hörbuch' ? 'audiobook' : 'ebook';
  const quellen = await Promise.allSettled([
    sucheItunes(q, itunesMedia, 'de', format),
    sucheDnb(q, format),
    sucheOpenLibrary(q, format),
    sucheGoogleBooks(q, format),
  ]);
  const alle = quellen.flatMap(r => (r.status === 'fulfilled' ? r.value : []));

  // Gleiche Bücher aus verschiedenen Quellen zusammenführen (z. B. Cover von Apple + Seitenzahl von Open Library / Google)
  const nachKey = new Map();
  for (const item of alle) {
    const titelKey = normalisiereSchluessel(item.titel);
    const autorKey = normalisiereSchluessel(item.autor);
    // Erst nach exaktem Titel + passendem Autor suchen (fängt auch "Obata & Ohba" vs "Ohba, Obata" ab)
    let vorhanden = null;
    for (const v of nachKey.values()) {
      if (normalisiereSchluessel(v.titel) === titelKey && autorPasst(v.autor, item.autor)) {
        vorhanden = v;
        break;
      }
    }
    if (vorhanden) {
      fuehreTrefferZusammen(vorhanden, item);
    } else {
      const neu = { ...item };
      fuegeCoverOptionHinzu(neu, neu.cover, neu.quelle, neu.jahr);
      nachKey.set(titelKey + '|' + autorKey + '|' + nachKey.size, neu);
    }
  }

  const ergebnis = Array.from(nachKey.values());
  // Treffer mit Cover UND Seitenzahl bevorzugen
  const punktzahl = t => (t.cover ? 2 : 0) + (t.seiten ? 2 : 0) + (t.autor ? 1 : 0) + (t.genre ? 1 : 0);
  ergebnis.sort((a, b) => punktzahl(b) - punktzahl(a));
  return ergebnis.slice(0, 8);
}

function autorPasst(a, b) {
  const na = normalisiereSchluessel(a);
  const nb = normalisiereSchluessel(b);
  if (!na || !nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  // Nachname vergleichen (hilft bei "Tsutomu Nihei" vs. "Nihei, Tsutomu")
  const wa = na.split(' ').filter(w => w.length >= 3);
  const wb = nb.split(' ').filter(w => w.length >= 3);
  return wa.some(w => wb.includes(w));
}

export async function ergaenzeBuchinfos(buch) {
  const titel = String(buch?.titel || '').trim();
  if (!titel) return {};
  const autor = String(buch?.autor || '').trim();
  const format = String(buch?.format || '').trim();
  const erkannt = erkenneReiheUndBand(titel);
  const zielBand = String(buch?.band || erkannt.band || '').trim();
  const hauptTitel = titel.split(/\s*[:]\s*/)[0].trim();
  const zielNorm = normalisiereSchluessel(hauptTitel || titel);
  const sauberTitel = bereinigeSuchbegriff(hauptTitel || titel) || titel;
  const qMitAutor = autor ? `${sauberTitel} ${bereinigeSuchbegriff(autor)}` : sauberTitel;
  const media = format === 'Hörbuch' ? 'audiobook' : 'ebook';

  // DNB (exakte deutsche Ausgaben) + Open Library + Google Books parallel abfragen
  const anfragen = [
    sucheDnb(hauptTitel || titel, format),
    sucheOpenLibrary(sauberTitel, format),
    sucheGoogleBooks(sauberTitel, format),
  ];
  if (!buch?.cover || !buch?.autor || !buch?.genre || !buch?.releasedatum) {
    anfragen.push(sucheItunes(qMitAutor, media, 'de', format));
  }
  const quellen = await Promise.allSettled(anfragen);
  let kandidaten = quellen.flatMap(r => (r.status === 'fulfilled' ? r.value : []));

  const passt = k => {
    const kn = normalisiereSchluessel(k.titel);
    const exakt = kn === zielNorm;
    const titelAehnlich = exakt || kn.includes(zielNorm) || zielNorm.includes(kn);
    if (!titelAehnlich) return false;
    if (zielBand && k.band && String(k.band) !== zielBand) return false;
    // Wenn Bandnummer gesucht wird, Sammelboxen ("#1-20") ausschließen
    if (zielBand && /\b\d+\s*[-–]\s*\d+\b/.test(k.titel)) return false;
    // Bei exaktem Titel-Treffer auch andere Schreibweisen des Autors (z. B. japanisch) zulassen
    if (!exakt && !autorPasst(autor, k.autor)) return false;
    return true;
  };

  let passend = kandidaten.filter(passt);

  // Fallback: Falls noch keine Seitenzahl da ist, auch mit bereinigtem Titel bei DNB & Titel+Autor bei Open Library suchen
  if (!passend.some(k => k.seiten)) {
    const extra = await Promise.allSettled([
      sauberTitel !== (hauptTitel || titel) ? sucheDnb(sauberTitel, format) : Promise.resolve([]),
      autor ? sucheOpenLibrary(qMitAutor, format) : Promise.resolve([]),
    ]);
    kandidaten = kandidaten.concat(extra.flatMap(r => (r.status === 'fulfilled' ? r.value : [])));
    passend = kandidaten.filter(passt);
  }

  const erg = {};
  if (erkannt.reihe) erg.reihe = erkannt.reihe;
  if (erkannt.band) erg.band = erkannt.band;

  // DNB (exakte deutsche Ausgabe) & exakte Titel-Treffer zuerst
  passend.sort((a, b) => {
    const aDnb = Number(a.quelle === 'DNB');
    const bDnb = Number(b.quelle === 'DNB');
    if (aDnb !== bDnb) return bDnb - aDnb;
    const aExakt = Number(normalisiereSchluessel(a.titel) === zielNorm);
    const bExakt = Number(normalisiereSchluessel(b.titel) === zielNorm);
    if (aExakt !== bExakt) return bExakt - aExakt;
    return Number(b.sprache === 'Deutsch') - Number(a.sprache === 'Deutsch');
  });

  for (const k of passend) {
    if (!erg.autor && k.autor) erg.autor = k.autor;
    if (!erg.sprecher && k.sprecher) erg.sprecher = k.sprecher;
    if (!erg.seiten && k.seiten) erg.seiten = k.seiten;
    if (!erg.genre && k.genre) erg.genre = k.genre;
    if (!erg.sprache && k.sprache) erg.sprache = k.sprache;
    if (!erg.cover && k.cover) erg.cover = k.cover;
    if (!erg.releasedatum && k.releasedatum) erg.releasedatum = k.releasedatum;
    if (!erg.verlag && k.verlag) erg.verlag = k.verlag;
    if (!erg.reihe && k.reihe) erg.reihe = k.reihe;
    if (!erg.band && k.band) erg.band = k.band;
  }

  return erg;
}

export async function sucheCoverAuswahl(buch) {
  const titel = String(buch?.titel || '').trim();
  if (!titel) return [];
  const autor = String(buch?.autor || '').trim();
  const sprache = String(buch?.sprache || '').trim();
  const istDeutsch = !sprache || /deutsch/i.test(sprache);
  const istHoerbuch = buch?.format === 'Hörbuch';
  const erkannt = erkenneReiheUndBand(titel);
  const zielBand = String(buch?.band || erkannt.band || '').trim();
  const zielNorm = normalisiereSchluessel(titel);
  const hauptNorm = normalisiereSchluessel(titel.split(/\s*[:]\s*/)[0]);
  const q = autor ? `${titel} ${autor}` : titel;

  const passtCover = t => {
    if (!t?.cover) return false;
    const kn = normalisiereSchluessel(t.titel);
    if (!kn || kn.length < 2) return false;
    const exakt = kn === zielNorm || kn === hauptNorm;
    const titelAehnlich = exakt || kn.includes(zielNorm) || zielNorm.includes(kn) || (hauptNorm.length >= 4 && (kn.includes(hauptNorm) || hauptNorm.includes(kn)));
    if (!titelAehnlich) return false;
    if (zielBand) {
      if (t.band && String(t.band) !== zielBand) return false;
      if (!t.band && !new RegExp(`\\b${zielBand}\\b`).test(kn)) return false;
      if (/\b\d+\s*[-–]\s*\d+\b/.test(t.titel)) return false;
    }
    if (autor && !exakt && !autorPasst(autor, t.autor)) return false;
    return true;
  };

  const media = istHoerbuch ? 'audiobook' : 'ebook';
  const anfragen = [
    sucheItunes(q, media, istDeutsch ? 'de' : 'us', buch?.format || ''),
    sucheGoogleBooks(q, buch?.format || ''),
    sucheOpenLibrary(q, buch?.format || ''),
  ];
  if (istDeutsch && !istHoerbuch) {
    anfragen.push(sucheDnb(titel, buch?.format || ''));
  }
  if (autor) {
    anfragen.push(sucheItunes(titel, media, istDeutsch ? 'de' : 'us', buch?.format || ''));
    anfragen.push(sucheGoogleBooks(titel, buch?.format || ''));
  }

  const quellen = await Promise.allSettled(anfragen);
  const passend = quellen
    .flatMap(r => (r.status === 'fulfilled' ? r.value : []))
    .filter(passtCover);

  passend.sort((a, b) => {
    if (istDeutsch) {
      const aDe = Number(/deutsch/i.test(a.sprache || ''));
      const bDe = Number(/deutsch/i.test(b.sprache || ''));
      if (aDe !== bDe) return bDe - aDe;
      const aEn = Number(/engl/i.test(a.sprache || '') || /\(unabridged\)/i.test(a.titel || ''));
      const bEn = Number(/engl/i.test(b.sprache || '') || /\(unabridged\)/i.test(b.titel || ''));
      if (aEn !== bEn) return aEn - bEn;
    }
    const aExakt = Number(normalisiereSchluessel(a.titel) === zielNorm);
    const bExakt = Number(normalisiereSchluessel(b.titel) === zielNorm);
    if (aExakt !== bExakt) return bExakt - aExakt;
    return 0;
  });

  const gesehen = new Set();
  const auswahl = [];
  const addOpt = (rawUrl, quelle, jahr) => {
    const url = normalisiereCoverUrl(rawUrl);
    if (!url || gesehen.has(url) || auswahl.length >= 12) return;
    gesehen.add(url);
    auswahl.push({ url, quelle: quelle || '', jahr: jahr || '' });
  };
  for (const t of passend) {
    if (Array.isArray(t.coverOptionen) && t.coverOptionen.length) {
      for (const opt of t.coverOptionen) addOpt(opt.url, opt.quelle || t.quelle, opt.jahr || t.jahr);
    } else {
      addOpt(t.cover, t.quelle, t.jahr);
    }
    if (auswahl.length >= 12) break;
  }
  return auswahl;
}

export async function sucheCover(buch) {
  const titel = String(buch?.titel || '').trim();
  if (!titel) return '';
  const autor = String(buch?.autor || '').trim();
  const sprache = String(buch?.sprache || '').trim();
  const istDeutsch = !sprache || /deutsch/i.test(sprache);
  const istHoerbuch = buch?.format === 'Hörbuch';
  const erkannt = erkenneReiheUndBand(titel);
  const zielBand = String(buch?.band || erkannt.band || '').trim();
  const zielNorm = normalisiereSchluessel(titel);
  const hauptNorm = normalisiereSchluessel(titel.split(/\s*[:]\s*/)[0]);
  const q = autor ? `${titel} ${autor}` : titel;

  const passtCover = t => {
    if (!t?.cover) return false;
    const kn = normalisiereSchluessel(t.titel);
    if (!kn || kn.length < 2) return false;
    const exakt = kn === zielNorm || kn === hauptNorm;
    const titelAehnlich = exakt || kn.includes(zielNorm) || zielNorm.includes(kn) || (hauptNorm.length >= 4 && (kn.includes(hauptNorm) || hauptNorm.includes(kn)));
    if (!titelAehnlich) return false;
    if (zielBand) {
      if (t.band && String(t.band) !== zielBand) return false;
      if (!t.band && !new RegExp(`\\b${zielBand}\\b`).test(kn)) return false;
      if (/\b\d+\s*[-–]\s*\d+\b/.test(t.titel)) return false;
    }
    if (autor && !exakt && !autorPasst(autor, t.autor)) return false;
    return true;
  };

  const waehleBestes = liste => {
    const passend = (liste || []).filter(passtCover);
    if (!passend.length) return '';
    // Deutsche Ausgaben bei deutschen Titeln immer vor englischen bevorzugen
    passend.sort((a, b) => {
      if (istDeutsch) {
        const aDe = Number(/deutsch/i.test(a.sprache || ''));
        const bDe = Number(/deutsch/i.test(b.sprache || ''));
        if (aDe !== bDe) return bDe - aDe;
        const aEn = Number(/engl/i.test(a.sprache || '') || /\(unabridged\)/i.test(a.titel || ''));
        const bEn = Number(/engl/i.test(b.sprache || '') || /\(unabridged\)/i.test(b.titel || ''));
        if (aEn !== bEn) return aEn - bEn;
      }
      const aExakt = Number(normalisiereSchluessel(a.titel) === zielNorm);
      const bExakt = Number(normalisiereSchluessel(b.titel) === zielNorm);
      if (aExakt !== bExakt) return bExakt - aExakt;
      return 0;
    });
    return passend[0].cover;
  };

  // 1. Zuerst Apple DE (bzw. bei englischen Büchern auch US) im passenden Katalog
  const mediaReihenfolge = istHoerbuch ? ['audiobook', 'ebook'] : ['ebook', 'audiobook'];
  const laender = istDeutsch ? ['de'] : ['us', 'de'];
  for (const media of mediaReihenfolge) {
    for (const country of laender) {
      try {
        const hit = waehleBestes(await sucheItunes(q, media, country));
        if (hit) return hit;
      } catch {}
    }
  }

  // 2. Bei deutschen Print-Büchern/Comics/Manga: Deutsche Nationalbibliothek (offizielle Verlagscover)
  if (istDeutsch && !istHoerbuch) {
    try {
      const hit = waehleBestes(await sucheDnb(titel));
      if (hit) return hit;
    } catch {}
  }

  // 3. Danach Google Books & Open Library (ebenfalls nur exakte/passende Treffer)
  const rest = await Promise.allSettled([
    sucheGoogleBooks(q),
    sucheOpenLibrary(q),
  ]);
  for (const r of rest) {
    if (r.status === 'fulfilled') {
      const hit = waehleBestes(r.value);
      if (hit) return hit;
    }
  }

  // 4. Fallback nur mit Titel auf Apple DE (falls Autor abweicht), aber weiterhin strikt geprüft
  if (autor) {
    try {
      const hit = waehleBestes(await sucheItunes(titel, mediaReihenfolge[0], istDeutsch ? 'de' : 'us'));
      if (hit) return hit;
    } catch {}
  }
  return '';
}
