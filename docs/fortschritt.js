// Leselog – Fortschritts-Tracking & Lese-Logbuch für Bücher, Hörbücher, Comics & Manga.

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

const MAX_LOG = 60;

export function heuteIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function deDatum(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

export function dauerZuMin(s) {
  const m = String(s || '').trim().match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return 0;
  return Math.round(Number(m[1]) * 60 + Number(m[2]) + Number(m[3] || 0) / 60);
}

export function minZuHm(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${String(h).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function hmZuMin(str) {
  const s = String(str || '').trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^(\d+)\s*[:.,h]\s*(\d{1,2})$/i);
  if (!m) return 0;
  return Number(m[1]) * 60 + Math.min(59, Number(m[2]));
}

export function buchFortschrittSchluessel(b) {
  return `${b.jahr || ''}:${String(b.titel || '').trim().toLowerCase()}`;
}

export function parseFortschritt(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return normalisiereFortschritt(raw);
  try {
    const obj = JSON.parse(String(raw));
    if (obj && typeof obj === 'object') return normalisiereFortschritt(obj);
  } catch {}
  return null;
}

function normalisiereFortschritt(obj) {
  return {
    einheit: obj.einheit || 'seite',
    wert: Math.max(0, Number(obj.wert) || 0),
    gesamtKapitel: Math.max(0, Number(obj.gesamtKapitel) || 0),
    prozent: Math.max(0, Math.min(100, Math.round(Number(obj.prozent) || 0))),
    aktualisiert: String(obj.aktualisiert || ''),
    log: Array.isArray(obj.log) ? obj.log.slice(-MAX_LOG) : [],
  };
}

export function holeFortschritt(buch, lokalMap = {}) {
  const sheetF = parseFortschritt(buch?.fortschritt);
  const lokalF = parseFortschritt(lokalMap[buchFortschrittSchluessel(buch)]);
  if (sheetF && lokalF) {
    return (lokalF.aktualisiert || '') > (sheetF.aktualisiert || '') ? lokalF : sheetF;
  }
  return sheetF || lokalF || null;
}

export function standardEinheit(buch) {
  if (buch?.format === 'Hörbuch') {
    return 'kapitel';
  }
  return Number(buch?.seiten) > 0 ? 'seite' : 'prozent';
}

export function erlaubteEinheiten(buch) {
  if (buch?.format === 'Hörbuch') {
    return [
      { id: 'kapitel', label: 'Kapitel' },
      { id: 'zeit', label: 'Std : Min' },
      { id: 'rest', label: 'Restlaufzeit' },
      { id: 'prozent', label: '%' },
    ];
  }
  return [
    { id: 'seite', label: 'Seite' },
    { id: 'prozent', label: '%' },
    { id: 'kapitel', label: 'Kapitel' },
  ];
}

export function berechneProzent(buch, draft) {
  const einheit = draft.einheit || standardEinheit(buch);
  const wert = Math.max(0, Number(draft.wert) || 0);
  const seiten = Number(buch?.seiten) || 0;
  const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);
  const kapitel = Math.max(0, Number(draft.gesamtKapitel) || 0);

  let pct = 0;
  if (einheit === 'prozent') {
    pct = wert;
  } else if (einheit === 'seite') {
    pct = seiten > 0 ? (wert / seiten) * 100 : 0;
  } else if (einheit === 'kapitel') {
    pct = kapitel > 0 ? (wert / kapitel) * 100 : 0;
  } else if (einheit === 'zeit') {
    pct = dauerMin > 0 ? (wert / dauerMin) * 100 : 0;
  } else if (einheit === 'rest') {
    pct = dauerMin > 0 ? ((dauerMin - wert) / dauerMin) * 100 : 0;
  }
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function konvertiereWertBeiEinheitWechsel(buch, draft, neueEinheit) {
  const pct = berechneProzent(buch, draft);
  const seiten = Number(buch?.seiten) || 0;
  const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);
  const kapitel = Math.max(0, Number(draft.gesamtKapitel) || 0);

  if (neueEinheit === 'prozent') return pct;
  if (neueEinheit === 'seite') return seiten > 0 ? Math.round((pct / 100) * seiten) : 0;
  if (neueEinheit === 'kapitel') return kapitel > 0 ? Math.round((pct / 100) * kapitel) : 0;
  if (neueEinheit === 'zeit') return dauerMin > 0 ? Math.round((pct / 100) * dauerMin) : 0;
  if (neueEinheit === 'rest') return dauerMin > 0 ? Math.max(0, Math.round(dauerMin - (pct / 100) * dauerMin)) : 0;
  return 0;
}

export function formatiereFortschrittKurz(buch, state) {
  if (!state) {
    if (buch?.format === 'Hörbuch') {
      const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);
      return { text: dauerMin ? `00:00 / ${minZuHm(dauerMin)}` : '0 %', prozent: 0 };
    }
    const seiten = Number(buch?.seiten) || 0;
    return { text: seiten ? `Seite 0 / ${seiten}` : '0 %', prozent: 0 };
  }

  const pct = berechneProzent(buch, state);
  const e = state.einheit;
  const w = Math.max(0, Number(state.wert) || 0);
  const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);

  if (e === 'zeit') {
    return { text: minZuHm(w), prozent: pct };
  }
  if (e === 'rest') {
    const gehoert = dauerMin > 0 ? Math.max(0, dauerMin - w) : 0;
    return { text: dauerMin > 0 ? `${minZuHm(gehoert)} (−${minZuHm(w)})` : `−${minZuHm(w)}`, prozent: pct };
  }
  if (e === 'kapitel') {
    const ges = Number(state.gesamtKapitel) || 0;
    return { text: ges ? `Kap. ${w} / ${ges}` : `Kapitel ${w}`, prozent: pct };
  }
  if (e === 'seite') {
    return { text: `Seite ${w}`, prozent: pct };
  }
  return { text: `${pct} %`, prozent: pct };
}

export function formatiereLogEintrag(eintrag) {
  const datum = deDatum(eintrag.d) || eintrag.d || '';
  const pct = typeof eintrag.p === 'number' ? `${eintrag.p} %` : '';
  let stand = '';
  if (eintrag.u === 'zeit') stand = minZuHm(eintrag.v);
  else if (eintrag.u === 'rest') stand = `Rest ${minZuHm(eintrag.v)}`;
  else if (eintrag.u === 'kapitel') stand = `Kapitel ${eintrag.v}`;
  else if (eintrag.u === 'seite') stand = `Seite ${eintrag.v}`;
  else stand = `${eintrag.v} %`;

  let deltaText = '';
  if (typeof eintrag.delta === 'number' && eintrag.delta !== 0) {
    const vorz = eintrag.delta > 0 ? '+' : '−';
    const abs = Math.abs(eintrag.delta);
    if (eintrag.u === 'zeit' || eintrag.u === 'rest') deltaText = `${vorz}${abs} Min.`;
    else if (eintrag.u === 'seite') deltaText = `${vorz}${abs} S.`;
    else if (eintrag.u === 'kapitel') deltaText = `${vorz}${abs} Kap.`;
    else deltaText = `${vorz}${abs} %`;
  }
  return { datum, stand, pct, deltaText };
}

export function erstelleAktualisiertenFortschritt(buch, altState, draft, datum) {
  const einheit = draft.einheit || standardEinheit(buch);
  const wert = Math.max(0, Number(draft.wert) || 0);
  const gesamtKapitel = Math.max(0, Number(draft.gesamtKapitel) || 0);
  const prozent = berechneProzent(buch, { einheit, wert, gesamtKapitel });

  let delta = 0;
  if (altState) {
    if (altState.einheit === einheit) {
      delta = einheit === 'rest' ? (altState.wert - wert) : (wert - altState.wert);
    } else {
      const altPct = berechneProzent(buch, altState);
      const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);
      const seiten = Number(buch?.seiten) || 0;
      if ((einheit === 'zeit' || einheit === 'rest') && dauerMin > 0) {
        delta = Math.round(((prozent - altPct) / 100) * dauerMin);
      } else if (einheit === 'seite' && seiten > 0) {
        delta = Math.round(((prozent - altPct) / 100) * seiten);
      } else {
        delta = prozent - altPct;
      }
    }
  } else {
    const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);
    delta = einheit === 'rest' && dauerMin > 0 ? Math.max(0, dauerMin - wert) : wert;
  }

  const altLog = Array.isArray(altState?.log) ? altState.log.slice() : [];
  const logEintrag = {
    d: datum || heuteIso(),
    u: einheit,
    v: wert,
    p: prozent,
    delta: Math.round(delta),
  };
  altLog.push(logEintrag);

  return {
    einheit,
    wert,
    gesamtKapitel,
    prozent,
    aktualisiert: new Date().toISOString(),
    log: altLog.slice(-MAX_LOG),
  };
}

export function sliderKonfig(buch, draft) {
  const e = draft.einheit || standardEinheit(buch);
  const dauerMin = Number(buch?.dauerMinuten) || dauerZuMin(buch?.dauer);
  const seiten = Number(buch?.seiten) || 0;
  const kapitel = Math.max(0, Number(draft.gesamtKapitel) || 0);
  const wert = Math.max(0, Number(draft.wert) || 0);

  if (e === 'prozent') {
    return { max: 100, val: Math.min(100, wert), links: '0 %', rechts: '100 %', aktiv: true };
  }
  if (e === 'kapitel') {
    const max = kapitel > 0 ? kapitel : Math.max(30, wert);
    return { max, val: Math.min(max, wert), links: 'Kap. 0', rechts: kapitel > 0 ? `Kap. ${kapitel}` : `Kap. ${max}`, aktiv: true };
  }
  if (e === 'seite') {
    const max = seiten > 0 ? seiten : Math.max(300, wert);
    return { max, val: Math.min(max, wert), links: 'S. 0', rechts: `S. ${max}`, aktiv: true };
  }
  if (e === 'zeit') {
    const max = dauerMin > 0 ? dauerMin : Math.max(600, wert);
    return { max, val: Math.min(max, wert), links: '00:00', rechts: minZuHm(max), aktiv: true };
  }
  if (e === 'rest') {
    const max = dauerMin > 0 ? dauerMin : Math.max(600, wert);
    const gehoert = Math.max(0, Math.min(max, max - wert));
    return { max, val: gehoert, links: minZuHm(max), rechts: '00:00', aktiv: true };
  }
  return { max: 100, val: 0, links: '0', rechts: '100', aktiv: false };
}

export function unterZeileText(buch, draft) {
  const e = draft.einheit || standardEinheit(buch);
  const pct = berechneProzent(buch, draft);
  const istHoerbuch = buch.format === 'Hörbuch';
  const dauerMin = Number(buch.dauerMinuten) || dauerZuMin(buch.dauer);
  const seiten = Number(buch.seiten) || 0;

  if (e === 'zeit') {
    return dauerMin > 0
      ? `von ${minZuHm(dauerMin)} · Rest ${minZuHm(Math.max(0, dauerMin - (Number(draft.wert) || 0)))}`
      : 'Gesamtlaufzeit unten eintragen für %';
  }
  if (e === 'rest') {
    const gehoert = dauerMin > 0 ? Math.max(0, dauerMin - (Number(draft.wert) || 0)) : 0;
    return dauerMin > 0
      ? `Restlaufzeit · gehört: ${minZuHm(gehoert)} von ${minZuHm(dauerMin)}`
      : 'Gesamtlaufzeit unten eintragen für %';
  }
  if (e === 'kapitel') {
    const ges = Number(draft.gesamtKapitel) || 0;
    let zeitHinweis = '';
    if (istHoerbuch && dauerMin > 0 && ges > 0) {
      zeitHinweis = ` (≈ ${minZuHm(Math.round((pct / 100) * dauerMin))})`;
    }
    return ges > 0 ? `von ${ges} Kapiteln${zeitHinweis}` : 'Gesamtzahl Kapitel unten eintragen';
  }
  if (e === 'seite') {
    return seiten > 0 ? `von ${seiten} Seiten` : 'Seitenanzahl unten eintragen für %';
  }
  return 'Fortschritt in Prozent';
}

export function renderFortschrittOverlayHtml(buch, state, draft, coverHtml) {
  const einheiten = erlaubteEinheiten(buch);
  const e = draft.einheit || standardEinheit(buch);
  const pct = berechneProzent(buch, draft);
  const istHoerbuch = buch.format === 'Hörbuch';
  const dauerMin = Number(buch.dauerMinuten) || dauerZuMin(buch.dauer);
  const seiten = Number(buch.seiten) || 0;
  const log = Array.isArray(state?.log) ? state.log.slice().reverse() : [];
  const slider = sliderKonfig(buch, draft);

  let wertAnzeige = String(Math.round(Number(draft.wert) || 0));
  const unterZeile = unterZeileText(buch, draft);
  let inputTyp = 'number';
  let schritt = 1;

  if (e === 'zeit' || e === 'rest') {
    wertAnzeige = minZuHm(draft.wert);
    inputTyp = 'text';
    schritt = 15;
  }

  return `
    <div class="ft-buch-kopf">
      <div class="ft-thumb${istHoerbuch ? ' quadrat' : ''}">${coverHtml}</div>
      <div class="ft-buch-info">
        <div class="ft-buch-titel">${esc(buch.titel)}</div>
        <div class="ft-buch-sub">${esc(buch.autor || 'Unbekannt')} · ${esc(buch.format)}</div>
        <div class="ft-bar-wrap">
          <div class="ft-bar"><div class="ft-bar-fill" style="width:${pct}%"></div></div>
          <span class="ft-pct">${pct} %</span>
        </div>
      </div>
    </div>

    <div class="feld">
      <label>Einheit wählen</label>
      <div class="wahl-zeile">
        ${einheiten.map(opt => `<button type="button" class="chip ${e === opt.id ? 'aktiv' : ''}" data-ft-einheit="${esc(opt.id)}">${esc(opt.label)}</button>`).join('')}
      </div>
    </div>

    <div class="ft-stepper-box">
      <button type="button" class="ft-step-btn" data-ft-step="${e === 'rest' ? schritt : -schritt}" aria-label="Weniger">−</button>
      <div class="ft-wert-mitte">
        <input id="ft-wert-input" class="ft-wert-input" type="${inputTyp}" ${inputTyp === 'number' ? 'inputmode="numeric" min="0"' : 'inputmode="text"'} value="${esc(wertAnzeige)}" aria-label="Aktueller Fortschritt">
        <div class="ft-unter" id="ft-unter">${esc(unterZeile)}</div>
      </div>
      <button type="button" class="ft-step-btn" data-ft-step="${e === 'rest' ? -schritt : schritt}" aria-label="Mehr">+</button>
    </div>

    ${slider.aktiv ? `
      <div class="ft-slider-box">
        <input id="ft-slider" class="ft-slider" type="range" min="0" max="${slider.max}" step="1" value="${slider.val}" aria-label="Fortschritt per Schieberegler">
        <div class="ft-slider-labels">
          <span>${esc(slider.links)}</span>
          <strong id="ft-slider-pct">${pct} %</strong>
          <span>${esc(slider.rechts)}</span>
        </div>
      </div>
    ` : ''}

    ${e === 'zeit' || e === 'rest' ? `
      <div class="ft-schnell">
        <button type="button" class="chip" data-ft-step="${e === 'rest' ? -5 : 5}">+5 Min</button>
        <button type="button" class="chip" data-ft-step="${e === 'rest' ? -15 : 15}">+15 Min</button>
        <button type="button" class="chip" data-ft-step="${e === 'rest' ? -30 : 30}">+30 Min</button>
        <button type="button" class="chip" data-ft-step="${e === 'rest' ? -60 : 60}">+1 Std</button>
      </div>
    ` : e === 'seite' ? `
      <div class="ft-schnell">
        <button type="button" class="chip" data-ft-step="10">+10 S.</button>
        <button type="button" class="chip" data-ft-step="25">+25 S.</button>
        <button type="button" class="chip" data-ft-step="50">+50 S.</button>
      </div>
    ` : ''}

    <div class="ft-meta-zeile">
      ${e === 'kapitel' ? `
        <div class="feld">
          <label for="ft-gesamt-kap">Kapitel gesamt</label>
          <input id="ft-gesamt-kap" type="number" inputmode="numeric" min="1" value="${esc(draft.gesamtKapitel || '')}" placeholder="z. B. 29">
        </div>
      ` : ''}
      ${(e === 'seite' && !seiten) ? `
        <div class="feld">
          <label for="ft-gesamt-seiten">Seitenanzahl gesamt</label>
          <input id="ft-gesamt-seiten" type="number" inputmode="numeric" min="1" value="${esc(draft.gesamtSeiten || '')}" placeholder="z. B. 320">
        </div>
      ` : ''}
      ${((e === 'zeit' || e === 'rest') && !dauerMin) ? `
        <div class="feld">
          <label for="ft-gesamt-dauer">Laufzeit gesamt (HH:MM)</label>
          <input id="ft-gesamt-dauer" type="text" value="${esc(draft.gesamtDauer || '')}" placeholder="z. B. 12:09">
        </div>
      ` : ''}
      <div class="feld">
        <label for="ft-datum">Datum</label>
        <div class="heute-zeile">
          <input id="ft-datum" type="date" value="${esc(draft.datum || heuteIso())}">
          <button type="button" class="chip" id="btn-ft-heute">Heute</button>
        </div>
      </div>
    </div>

    <div class="ft-aktionen">
      <button type="button" class="btn-haupt" id="btn-ft-speichern">Fortschritt aktualisieren</button>
      <button type="button" class="btn-zweit" id="btn-ft-beenden">Als Beendet markieren ✓</button>
    </div>

    <div class="stat-box ft-log-box">
      <h3>Logbuch (${log.length} ${log.length === 1 ? 'Eintrag' : 'Einträge'})</h3>
      ${log.length ? `
        <div class="ft-log-liste">
          ${log.slice(0, 15).map((item, idx) => {
            const f = formatiereLogEintrag(item);
            const origIdx = (state.log.length - 1) - idx;
            return `<div class="ft-log-item">
              <span class="ft-log-datum">${esc(f.datum)}</span>
              <span class="ft-log-stand">${esc(f.stand)}${f.pct ? ` <span class="klein">(${esc(f.pct)})</span>` : ''}</span>
              <span class="ft-log-delta">${esc(f.deltaText)}</span>
              <button type="button" class="ft-log-del" data-ft-del-log="${origIdx}" aria-label="Eintrag löschen">×</button>
            </div>`;
          }).join('')}
        </div>
      ` : '<p class="klein" style="margin:0">Noch keine Fortschritts-Einträge. Jedes Update wird hier mit Datum festgehalten.</p>'}
    </div>
  `;
}
