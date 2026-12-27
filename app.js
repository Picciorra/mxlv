'use strict';

// Fonte dati: il Google Sheet "Mercoledì 2026" pubblicato sul web.
// Tutti i calcoli li fa il foglio: qui si leggono e si mostrano.
// Il riferimento al foglio non sta nel repo: arriva da config.js, che viene
// generato al momento della pubblicazione partendo da un segreto di GitHub.
const CONFIG = window.MXLV_CONFIG || {};
const SHEET_ID = CONFIG.sheetId || '';
const SHEET = `https://docs.google.com/spreadsheets/d/e/${SHEET_ID}/pub?single=true&output=csv&gid=`;
const GID = {
  leaderboard: CONFIG.gidLeaderboard || '',
  storicoLeaderboard: CONFIG.gidStoricoLeaderboard || '',
  registro: CONFIG.gidRegistro || ''
};
const REGISTRO_URL = `https://docs.google.com/spreadsheets/d/e/${SHEET_ID}/pubhtml?gid=${GID.registro}&single=true`;
const CACHE_KEY = 'mxlv-data-v4';
const START_HOUR = 20; // le attività iniziano dalle 20:00
const END_HOUR = 1;    // e finiscono entro l'1:00 del giovedì

const $content = document.getElementById('content');
const $refresh = document.getElementById('refresh');
const $tabs = [...document.querySelectorAll('.tabbar a')];

// =====================================================================
// CSV
// =====================================================================

function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; }
      } else { cell += c; }
    } else if (c === '"') { quoted = true; }
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') { cell += c; }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Toglie spazi e il selettore di variante delle emoji, cosi' "✈️" e "✈" coincidono.
const norm = (s) => (s || '').replace(/️/g, '').trim();

async function fetchTab(gid) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(SHEET + gid + '&t=' + Date.now(), { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return parseCSV(await res.text());
  } finally {
    clearTimeout(timer);
  }
}

// =====================================================================
// Lettura dei tab
// =====================================================================

// Tab "Leaderboard": riga d'intestazione con PLAYER, ATTENDANCE RATE, ✅ ❌ ✈️ 🟠.
// L'ordine delle righe e' gia' quello giusto (spareggi compresi).
function readLeaderboard(rows) {
  const h = rows.findIndex((r) => r.some((c) => norm(c) === 'PLAYER'));
  if (h < 0) throw new Error('Intestazione PLAYER non trovata nel tab Leaderboard');
  const head = rows[h].map(norm);
  const col = {
    name: head.indexOf('PLAYER'),
    ar: head.findIndex((c) => c.toUpperCase().startsWith('ATTENDANCE')),
    present: head.indexOf('✅'),
    absent: head.indexOf('❌'),
    work: head.indexOf(norm('✈️')),
    bonus: head.indexOf('🟠')
  };
  const players = [];
  for (const r of rows.slice(h + 1)) {
    const name = norm(r[col.name]);
    if (!name) continue;
    players.push({
      name,
      pos: players.length + 1,
      ar: norm(r[col.ar]),
      present: norm(r[col.present]),
      absent: norm(r[col.absent]),
      work: norm(r[col.work]),
      bonus: norm(r[col.bonus])
    });
  }
  return players;
}

// Tab "Storico Leaderboard": una riga per mercoledì, una colonna per persona con "1°", "2°"...
function readHistory(rows) {
  const head = rows[0].map(norm);
  return rows.slice(1)
    .filter((r) => /^\d{1,2}\/\d{1,2}/.test(norm(r[0])) && head.some((n, i) => i > 0 && /^\d+\s*°?$/.test(norm(r[i]))))
    .map((r) => {
      const pos = {};
      head.forEach((n, i) => { if (i > 0 && n) { const p = parseInt(r[i], 10); if (!isNaN(p)) pos[n] = p; } });
      return { date: norm(r[0]), pos };
    });
}

// Tab "Registro": una riga per mercoledì (Data, Attività, Chiamata, una colonna per persona, Mister X),
// e in fondo le righe di riepilogo per persona (Presenze, Assenze, Streak Max, Streak Attuale, Bonus...).
const NOT_PLAYERS = new Set(['', 'Data', 'Attività', 'Chiamata', 'Senza Malese', 'Mister X', 'AI']);
const PRESENT = new Set(['✅', '🟠']);

function readRegistro(rows) {
  const head = rows[0].map(norm);
  const col = {
    date: head.indexOf('Data'),
    activity: head.indexOf('Attività'),
    caller: head.indexOf('Chiamata'),
    std: head.indexOf('Senza Malese'),
    mrx: head.indexOf('Mister X')
  };
  const roster = head.map((n, i) => ({ n, i })).filter(({ n }) => !NOT_PLAYERS.has(n));

  const nights = [];
  const stats = {};
  roster.forEach(({ n }) => { stats[n] = {}; });

  for (const r of rows.slice(1)) {
    const m = norm(r[col.date]).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) {
      const rawCaller = norm(r[col.caller]);
      const caller = cleanName(rawCaller);
      // Senza Malese = turno previsto, Chiamata = chi chiama davvero
      const std = col.std >= 0 ? cleanName(norm(r[col.std])) : '';
      const marks = {};
      roster.forEach(({ n, i }) => { const v = norm(r[i]); if (v) marks[n] = v; });
      const vals = Object.values(marks);
      nights.push({
        key: `${pad(m[1])}-${pad(m[2])}`,
        y: +m[3], mo: +m[2], d: +m[1],
        activity: norm(r[col.activity]),
        caller,
        insteadOf: std && caller && std !== caller ? std : '',
        dinner: rawCaller.includes('🍴'),
        swap: /[\u2B06\u2B07\u{1F500}]/u.test(rawCaller),
        mrx: col.mrx >= 0 ? norm(r[col.mrx]) : '',
        marks,
        present: vals.filter((v) => PRESENT.has(v)).length,
        recorded: vals.length > 0,
        cancelled: vals.length > 0 && vals.every((v) => v === '🚫')
      });
      continue;
    }
    // Riga di riepilogo: etichetta in una delle prime colonne, numeri sotto ogni persona.
    const label = norm(r.slice(0, Math.min(4, r.length)).find((c) => norm(c)));
    if (!label || label === 'Progresso:') continue;
    roster.forEach(({ n, i }) => { const v = norm(r[i]); if (v) stats[n][label] = v; });
  }

  return { nights, stats, roster: roster.map(({ n }) => n) };
}

// "🍴 Davide Molinaro ⬆️" -> "Davide Molinaro"
function cleanName(s) {
  return s.replace(/[^\p{L}\p{M}\s'.-]/gu, '').replace(/\s+/g, ' ').trim();
}

async function loadData() {
  const [lb, hist, reg] = await Promise.all([
    fetchTab(GID.leaderboard),
    fetchTab(GID.storicoLeaderboard),
    fetchTab(GID.registro)
  ]);
  const players = readLeaderboard(lb);
  const history = readHistory(hist);
  const registro = readRegistro(reg);
  const prev = history.length > 1 ? history[history.length - 2] : null;
  for (const p of players) {
    const before = prev && prev.pos[p.name];
    p.delta = before ? before - p.pos : null;
  }
  return {
    players,
    history,
    nights: registro.nights,
    stats: registro.stats,
    roster: registro.roster,
    fetchedAt: Date.now()
  };
}

// =====================================================================
// Utilità
// =====================================================================

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const firstName = (n) => n.split(' ')[0];
const slug = (n) => firstName(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const initials = (n) => n.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
function pad(n) { return String(n).padStart(2, '0'); }

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MON3 = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];

// Orari della serata, nell'ora locale del telefono.
const startOf = (n) => new Date(n.y, n.mo - 1, n.d, START_HOUR, 0, 0);
const endOf = (n) => new Date(n.y, n.mo - 1, n.d + 1, END_HOUR, 0, 0);

// Indice del prossimo mercoledì (quello non ancora finito); le serate prima sono passate.
const nextIndex = (nights) => {
  const now = new Date();
  const i = nights.findIndex((n) => now < endOf(n));
  return i < 0 ? nights.length : i;
};

function avatar(name, cls = '') {
  // Se la foto manca si vedono le iniziali.
  return `<img class="${cls}" src="img/foto/${slug(name)}.jpg?v=2" alt="" loading="lazy" onerror="this.outerHTML='<span class=&quot;initials ${cls}&quot;>${esc(initials(name))}</span>'">`;
}

// "Gags @Bollicine" -> { title: "Gags", place: "Bollicine" }
function splitActivity(s) {
  const at = s.indexOf('@');
  if (at < 0) return { title: s, place: '' };
  const title = s.slice(0, at).replace(/[\s-]+$/, '').trim();
  const place = s.slice(at + 1).trim();
  return title ? { title, place } : { title: place, place: '' };
}

const stat = (data, name, prefix) => {
  const s = data.stats[name] || {};
  const k = Object.keys(s).find((key) => norm(key).toLowerCase().startsWith(prefix.toLowerCase()));
  return k ? s[k] : null;
};
const num = (v) => { const n = parseInt(v, 10); return isNaN(n) ? null : n; };

function backLink(fallbackHash, label) {
  return `<a class="back" href="${fallbackHash}" data-back>${icons.chevronLeft}${esc(label)}</a>`;
}

const icons = {
  fork: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 2c-2 2-3 5-3 8h3v12"/></svg>',
  pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  chevronLeft: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  chevronRight: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>',
  play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  pause: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>',
  chevronDown: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  userPlus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/></svg>',
  pencil: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  external: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg>'
};

// =====================================================================
// Vista: Prossimo mercoledì
// =====================================================================

let countdownTimer = null;

// Scambio di turno: informazione secondaria, in piccolo
function insteadHTML(n) {
  return n.insteadOf ? `<span class="instead">al posto di ${esc(n.insteadOf)}</span>` : '';
}

function nightCard(n) {
  const title = n.cancelled ? 'Annullata' : (n.activity ? n.activity.replace(/\s*@\s*/, ' @ ') : 'Serata');
  return `<a class="card night" href="#serata/${n.key}">
    <div class="night-date"><span class="nd-day">${n.d}</span><span class="nd-mon">${MON3[n.mo - 1]}</span></div>
    <div class="night-main">
      <span class="night-title${n.cancelled ? ' faded' : ''}">${esc(title)}</span>
      <div class="night-meta">
        <span>${esc(n.caller)}${n.insteadOf ? `<span class="instead"> · al posto di ${esc(n.insteadOf.split(' ').slice(1).join(' ') || n.insteadOf)}</span>` : ''}</span>
        ${n.dinner ? '<span class="tag dinner">CENA</span>' : ''}
        ${n.mrx ? '<span class="tag mrx">MISTER X</span>' : ''}
      </div>
    </div>
    ${n.recorded && !n.cancelled ? `<span class="night-count${n.present >= 7 ? ' hi' : ''}">${n.present}/${Object.keys(n.marks).length}</span>` : ''}
    <span class="chev">${icons.chevronRight}</span>
  </a>`;
}

// =====================================================================
// Vista: Stagione chiusa (al posto di Prossimo mercoledì)
// Si accende da sola quando nel registro non resta nessuna serata da giocare
// e si spegne da sola appena il foglio contiene i mercoledì della stagione nuova.
// =====================================================================

// Annullata nel registro: tutti 🚫, oppure "Annullato" scritto al posto dell'attività.
const isOff = (n) => n.cancelled || /^annullat/i.test(n.activity);
const seasonOver = (nights, idx) => nights.slice(idx).every(isOff);

// Esiti del Gran Galà del 23/12/2026: non stanno nel foglio, quindi sono scritti qui.
// Si vedono solo quando la stagione chiusa è quella indicata in "year".
const GALA_ESITI = {
  year: 2026,
  premi: [
    { p: 'Giacomo Tacconi', items: [['🟠', '1 bonus'], ['💀', 'Malus del Campione: trasforma una ✅ in assenza']] },
    { p: 'Davide Molinaro', items: [['🟠', '1 bonus'], ['🍽️', 'Una cena del mercoledì offerta']] },
    { p: 'Elia Salardi', items: [['🟠', '1 bonus']] },
    { p: 'Gianluca Brunello', items: [['🟠', '2 bonus per la Top chiamata: Basket @Corlo Arena']] }
  ],
  penitenze: [
    { p: 'Cesare Zanichelli', items: [['🌶️', 'Napalm Bear']] },
    { p: 'Gianluca Brunello', items: [['🦗', 'Mix Rembrandts: vodka e insetti']] }
  ],
  cambia: [
    ['Durata minima', 'Quanto devi restare perché valga ✅ lo decide chi chiama.'],
    ['Presente ma non giochi', 'Vale ✅ solo con un motivo di salute.'],
    ['Chi si ritira', 'Esce e si prende una penitenza personalizzata scelta dal gruppo.'],
    ['Chi vince l\'attività', 'Conta anche quello, con un premio a parte.']
  ],
  resta: [
    ['Mister X', 'Non conta per arrivare a 3: contano solo i Rembrandts.'],
    ['Ritardo', 'Nessuna emoji nuova: oltre il limite è ❌.'],
    ['Malattia', 'Nessuna emoji nuova: vale solo 🚑.'],
    ['Sveglia presto per lavoro', 'Non vale ✈️: è ❌.']
  ]
};

function galaEsitiHTML(year) {
  const g = GALA_ESITI;
  if (g.year !== year) return '';
  const people = (list) => list.map((x) => `<div class="end-prize">
          ${avatar(x.p)}
          <div class="who"><span class="name">${esc(x.p)}</span>${x.items.map(([e, t]) => `<span class="end-item"><span aria-hidden="true">${e}</span><span>${esc(t)}</span></span>`).join('')}</div>
        </div>`).join('');
  const rules = (list) => list.map(([t, d]) => `<div class="end-rule"><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('');
  return `
    <section class="section">
      <h2 class="section-title">Bonus e malus per il ${year + 1}</h2>
      <div class="card end-group">${people(g.premi)}</div>
    </section>

    <section class="section">
      <h2 class="section-title">Penitenze</h2>
      <div class="card end-group">${people(g.penitenze)}</div>
    </section>

    <section class="section">
      <h2 class="section-title">Regolamento ${year + 1}: cosa cambia</h2>
      <div class="card end-group">${rules(g.cambia)}</div>
    </section>

    <section class="section">
      <h2 class="section-title">Votato, ma resta com'era</h2>
      <div class="card end-group quiet">${rules(g.resta)}</div>
    </section>`;
}

function renderFineStagione(data) {
  const ps = data.players;
  const year = data.nights.length ? data.nights[data.nights.length - 1].y : new Date().getFullYear();
  const win = ps[0];
  const shark = ps.length > 3 ? ps[ps.length - 1] : null;
  const presenze = (p) => num(stat(data, p.name, 'Presenze')) ?? num(p.present);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const winAbs = win ? num(win.absent) : null;

  // Record dell'anno: Streak più lungo e serate con tutti presenti
  const streaks = ps.map((p) => ({ p, n: num(stat(data, p.name, 'Streak Max')) || 0 }));
  const topStreak = Math.max(0, ...streaks.map((x) => x.n));
  const streakWho = streaks.filter((x) => x.n === topStreak).map((x) => firstName(x.p.name)).join(' e ');
  const full = data.nights.filter((n) => n.recorded && !isOff(n) && n.present === data.roster.length).length;

  $content.innerHTML = `
    <div class="title-block"><h1>Stagione ${year} chiusa</h1><p class="muted">Che tu vinca o che tu perda, il mercoledì nessuno scherza.</p></div>

    ${win ? `<section class="end-top" aria-label="Vincitore e squalo marcio">
      <a class="card end-win" href="#profilo/${slug(win.name)}">
        ${avatar(win.name)}
        <span class="end-tag">Campione ${year}</span>
        <span class="end-name">${esc(win.name)}</span>
        <span class="end-ar">${esc(win.ar)}</span>
        <span class="end-sub">${plural(presenze(win), 'presenza', 'presenze')}${winAbs === null ? '' : ` · ${winAbs === 1 ? 'una sola assenza' : plural(winAbs, 'assenza', 'assenze')}`}</span>
      </a>
      ${shark ? `<a class="card end-shark" href="#profilo/${slug(shark.name)}">
        ${avatar(shark.name)}
        <div class="who"><span class="label">Squalo marcio</span><span class="caller-name">${esc(shark.name)}</span></div>
        <span class="end-fish" aria-hidden="true">🦈</span>
      </a>` : ''}
    </section>` : ''}

    <section class="section">
      <h2 class="section-title">Classifica finale</h2>
      <div class="podium" aria-label="Podio">
        ${podiumItem(ps[1], 'second', false)}
        ${podiumItem(ps[0], 'first', false)}
        ${podiumItem(ps[2], 'third', false)}
      </div>
      <div class="list" aria-label="Resto della classifica">
        ${ps.slice(3).map((p) => rankRow(data, p, false)).join('')}
      </div>
    </section>

    ${galaEsitiHTML(year)}

    ${topStreak || full ? `<section class="section">
      <h2 class="section-title">Record dell'anno</h2>
      <div class="stat-grid two">
        ${topStreak ? `<div class="card stat end-rec"><span class="label">Streak più lungo</span><span class="stat-num xl">${topStreak}</span><span class="small">${esc(streakWho)}, ${topStreak} presenze di fila</span></div>` : ''}
        ${full ? `<div class="card stat end-rec"><span class="label">Serate al completo</span><span class="stat-num xl">${full}</span><span class="small">Tutti e ${data.roster.length} presenti</span></div>` : ''}
      </div>
    </section>` : ''}

    <section class="card end-next">
      <h2>Il ${year + 1} sta arrivando</h2>
      <p>Il nuovo gioco è in preparazione. Appena è pronto, qui torna il prossimo mercoledì.</p>
    </section>`;
}

function renderMercoledi(data) {
  const now = new Date();
  const nights = data.nights;
  const idx = nextIndex(nights);

  if (seasonOver(nights, idx)) { renderFineStagione(data); return; }

  const next = nights[idx];
  const start = startOf(next);
  const live = now >= start;
  const { title, place } = splitActivity(next.activity);
  const upcoming = nights.slice(idx + 1, idx + 3);
  const last = [...nights.slice(0, idx)].reverse().find((n) => n.activity || n.recorded);

  const activityBlock = next.activity
    ? `<div class="activity">
        <span class="label">Attività</span>
        <span class="act-title">${esc(title)}</span>
        ${place ? `<span class="act-place">${icons.pin}${esc(place)}</span>` : ''}
      </div>`
    : '';

  const timeBlock = live
    ? `<div class="countdown">
        <div class="live"><span class="live-dot"></span>Si gioca stasera</div>
        <span class="muted small">Che tu vinca o che tu perda, il mercoledì nessuno scherza.</span>
        <a class="live-cta" href="#classifica">Controlla la classifica ${icons.chevronRight}</a>
      </div>`
    : `<div class="countdown">
        <span class="label">Mancano</span>
        <div class="cd-digits" id="cd"></div>
        <span class="muted small">${next.activity ? 'Alle 20:00 di mercoledì.' : "Alle 20:00 di mercoledì. L'attività arriva entro le 19:00."}</span>
      </div>`;

  $content.innerHTML = `
    <div class="title-block"><h1>Prossimo mercoledì</h1><p class="muted">Mercoledì ${idx + 1} di ${nights.length}</p></div>

    <section class="card hero">
      <div class="hero-top">
        <span class="hero-date">${next.d} ${MONTHS[next.mo - 1].toUpperCase()}</span>
        ${next.dinner ? `<span class="chip dinner">${icons.fork}Cena Stirata</span>` : ''}
      </div>
      ${activityBlock}
      ${timeBlock}
      ${next.caller ? `<div class="divider"></div>
      <a class="caller" href="#profilo/${slug(next.caller)}">
        ${avatar(next.caller)}
        <div class="who"><span class="label">Chiama</span><span class="caller-name">${esc(next.caller)}</span>${insteadHTML(next)}</div>
      </a>` : ''}
    </section>

    ${last ? `<section class="section">
      <h2 class="section-title">Ultima serata</h2>
      ${nightCard(last)}
    </section>` : ''}

    ${upcoming.length ? `<section class="section">
      <div class="section-head"><h2 class="section-title">Prossimi turni</h2><a class="see-all" href="#calendario" data-cal="next">Vedi tutti ${icons.chevronRight}</a></div>
      ${upcoming.map((n) => `<div class="card turn">
        <span class="turn-date">${pad(n.d)} ${MON3[n.mo - 1]}</span>
        ${avatar(n.caller)}
        <span class="turn-who"><span class="turn-name">${esc(n.caller)}</span>${insteadHTML(n)}</span>
        ${n.dinner ? `<span class="turn-fork" aria-label="Cena Stirata">${icons.fork}</span>` : ''}
      </div>`).join('')}
    </section>` : ''}`;

  if (!live) startCountdown(start);
}

function startCountdown(target) {
  const el = document.getElementById('cd');
  const tick = () => {
    const ms = target - new Date();
    if (ms <= 0) { clearInterval(countdownTimer); render(); return; }
    const mins = Math.floor(ms / 60000);
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    const parts = d > 0 ? [[d, 'G'], [pad(h), 'H'], [pad(m), 'M']] : [[pad(h), 'H'], [pad(m), 'M']];
    el.innerHTML = parts.map(([v, u]) => `<span class="cd-num">${v}</span><span class="cd-unit">${u}</span>`).join('');
    el.setAttribute('aria-label', `Mancano ${d} giorni, ${h} ore e ${m} minuti`);
  };
  tick();
  countdownTimer = setInterval(tick, 15000);
}

// =====================================================================
// Vista: Serata passata
// =====================================================================

const MARK_INFO = {
  '✅': { label: 'presente', cls: 'ok' },
  '🟠': { label: 'bonus', cls: 'bonus' },
  '❌': { label: 'assente', cls: 'ko' },
  [norm('✈️')]: { label: 'lavoro', cls: 'off' },
  '🚑': { label: 'salute', cls: 'off' },
  '💀': { label: 'malus del campione', cls: 'ko' },
  '🚫': { label: 'annullata', cls: 'off' }
};

function renderSerata(data, key) {
  const nights = data.nights;
  const i = nights.findIndex((n) => n.key === key);
  const n = nights[i];
  if (!n || i >= nextIndex(nights)) {
    $content.innerHTML = `${backLink('#calendario', 'Calendario')}<div class="note">Serata non trovata.</div>`;
    return;
  }
  const { title, place } = splitActivity(n.activity || (n.cancelled ? 'Annullata' : 'Serata'));
  const people = data.roster.map((name) => ({ name, mark: n.marks[name] || '' }));
  const total = people.filter((p) => p.mark).length;

  $content.innerHTML = `
    ${backLink('#calendario', 'Indietro')}
    <section class="night-head">
      <span class="hero-date">MERCOLEDÌ ${n.d} ${MONTHS[n.mo - 1].toUpperCase()} · N. ${i + 1}</span>
      <h1 class="night-h1">${esc(title)}</h1>
      ${place ? `<span class="act-place">${icons.pin}${esc(place)}</span>` : ''}
      ${n.dinner ? `<span class="chip dinner">${icons.fork}Cena Stirata</span>` : ''}
    </section>

    <a class="card caller-card" href="#profilo/${slug(n.caller)}">
      ${avatar(n.caller)}
      <div class="who"><span class="label">Ha chiamato</span><span class="caller-name">${esc(n.caller)}</span>${insteadHTML(n)}</div>
      <span class="chev">${icons.chevronRight}</span>
    </a>

    ${n.recorded ? `<section class="card presence">
      <div class="presence-head">
        <span class="label caps">Presenze</span>
        <span class="presence-count"><span class="hi">${n.present}</span> / ${total}</span>
      </div>
      <div class="presence-grid">
        ${people.map((p) => {
          const info = MARK_INFO[p.mark] || { label: 'non registrato', cls: 'off' };
          const here = PRESENT.has(p.mark);
          return `<a class="person${here ? '' : ' away'}" href="#profilo/${slug(p.name)}" aria-label="${esc(p.name)}: ${info.label}">
            <span class="person-pic">${avatar(p.name)}<span class="mark ${info.cls}" aria-hidden="true">${esc(p.mark || '·')}</span></span>
            <span class="person-name">${esc(firstName(p.name))}</span>
          </a>`;
        }).join('')}
      </div>
    </section>` : '<div class="note">Presenze non ancora registrate.</div>'}

    ${n.mrx ? `<section class="card mrx-card">
      <span class="mrx-icon">${icons.userPlus}</span>
      <div class="who"><span class="label caps mrx-label">Mister X</span><span class="mrx-name">${esc(n.mrx)}</span></div>
      <span class="muted small">Svelato</span>
    </section>` : ''}`;
}

// =====================================================================
// Vista: Classifica
// =====================================================================

function delta(p) {
  if (p.delta === null || p.delta === undefined) return '';
  if (p.delta === 0) return '<span class="delta" aria-label="Posizione invariata">=</span>';
  const up = p.delta > 0;
  const n = Math.abs(p.delta);
  const label = (up ? 'Salito di ' : 'Sceso di ') + n + (n === 1 ? ' posizione' : ' posizioni');
  const arrow = up
    ? '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1l4 7H1z" fill="currentColor"/></svg>'
    : '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 9L1 2h8z" fill="currentColor"/></svg>';
  return `<span class="delta ${up ? 'up' : 'down'}" aria-label="${label}">${arrow}${n}</span>`;
}

function podiumItem(p, cls, arrows = true) {
  if (!p) return '<div></div>';
  return `<a class="pod ${cls}" href="#profilo/${slug(p.name)}">
    ${avatar(p.name)}
    <span class="name">${esc(firstName(p.name))}</span>
    <span class="ar">${esc(p.ar)}</span>
    ${arrows ? delta(p) : ''}
    <div class="block">${p.pos}</div>
  </a>`;
}

function rankRow(data, p, arrows = true) {
  const presenze = num(stat(data, p.name, 'Presenze')) ?? num(p.present);
  return `
      <a class="row" href="#profilo/${slug(p.name)}">
        <div class="col-pos"><span class="pos">${p.pos}</span>${arrows ? delta(p) : ''}</div>
        <div class="col-name">${avatar(p.name)}<div class="who"><span class="name">${esc(p.name)}</span>${presenze !== null ? `<span class="sub">${presenze} ${presenze === 1 ? 'presenza' : 'presenze'}</span>` : ''}</div></div>
        <span class="col-ar">${esc(p.ar)}</span>
      </a>`;
}

const clsState = { view: 'now', sel: null };

function renderClassifica(data) {
  const ps = data.players;
  const h = data.history;
  const last = h[h.length - 1], prev = h[h.length - 2];
  const isNow = clsState.view === 'now';
  const subtitle = last
    ? `Aggiornata al ${last.date}` + (isNow && prev ? ` · frecce rispetto al ${prev.date}` : '')
    : 'Ordinata per Attendance Rate';

  let body;
  if (isNow) {
    const rows = ps.slice(3).map((p) => rankRow(data, p)).join('');
    body = `
      <section class="podium" aria-label="Podio">
        ${podiumItem(ps[1], 'second')}
        ${podiumItem(ps[0], 'first')}
        ${podiumItem(ps[2], 'third')}
      </section>
      <section class="list" aria-label="Resto della classifica">
        <div class="list-head" aria-hidden="true">
          <span class="col-pos">POS</span>
          <span class="col-name">GIOCATORE</span>
          <span class="col-ar">A.R.</span>
        </div>
        ${rows}
      </section>`;
  } else {
    const names = ps.map((p) => p.name);
    if (!clsState.sel || !names.includes(clsState.sel)) clsState.sel = names[0];
    const sel = clsState.sel;
    const s = rankSummary(h, sel);
    body = `
      <div class="player-picker" role="group" aria-label="Scegli chi evidenziare">
        ${data.roster.filter((n) => names.includes(n)).map((n) => `
          <button type="button" class="pick${n === sel ? ' on' : ''}" data-pick="${esc(n)}" aria-pressed="${n === sel}">
            ${avatar(n)}<span>${esc(firstName(n))}</span>
          </button>`).join('')}
      </div>
      ${rankChartCard(h, names, sel)}
      <section class="stat-grid three">
        <div class="card stat"><span class="stat-num hi">${s.now ?? '-'}${s.now ? '°' : ''}</span><span class="label">Oggi</span></div>
        <div class="card stat"><span class="stat-num">${s.best ?? '-'}${s.best ? '°' : ''}</span><span class="label">Miglior posizione</span></div>
        <div class="card stat"><span class="stat-num">${s.top}</span><span class="label">Settimane in testa</span></div>
      </section>`;
  }

  $content.innerHTML = `
    <div class="title-block"><h1>Classifica</h1><p class="muted">${esc(subtitle)}</p></div>
    <div class="segmented" role="tablist" aria-label="Vista classifica">
      <button type="button" role="tab" data-seg="now" aria-selected="${isNow}" class="${isNow ? 'on' : ''}">Oggi</button>
      <button type="button" role="tab" data-seg="time" aria-selected="${!isNow}" class="${!isNow ? 'on' : ''}">Nel tempo</button>
    </div>
    ${body}`;

  $content.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    clsState.view = b.dataset.seg; render();
  }));
  $content.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    clsState.sel = b.dataset.pick; render();
  }));
  bindChartRange();
}

// =====================================================================
// Grafico posizioni nel tempo
// =====================================================================

function rankChart(history, names, selected, { height = 280, compact = false, rivals = [], allDates = false } = {}) {
  const W = 320, H = height, padY = 10;
  const maxRank = Math.max(names.length, 2);
  const n = history.length;
  const x = (i) => (n > 1 ? (i / (n - 1)) * W : W / 2);
  const y = (r) => padY + ((r - 1) / (maxRank - 1)) * (H - 2 * padY);
  const pathFor = (name) => {
    let d = '', pen = false;
    history.forEach((w, i) => {
      const r = w.pos[name];
      if (!r) { pen = false; return; }
      d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(r).toFixed(1) + ' ';
      pen = true;
    });
    return d.trim();
  };
  const others = (compact ? [] : names.filter((nm) => nm !== selected)).filter((nm) => !rivals.includes(nm));
  const lastPos = n ? history[n - 1].pos[selected] : null;
  const labels = !n ? [] : (allDates ? history : [history[0], history[Math.floor((n - 1) / 2)], history[n - 1]]).map((w) => w.date);
  const axis = compact ? [1, Math.ceil(maxRank / 2), maxRank] : Array.from({ length: maxRank }, (_, i) => i + 1);

  return `<div class="chart">
    <div class="chart-body">
      <div class="chart-axis" style="height:${H}px" aria-hidden="true">${axis.map((v) => `<span>${v}</span>`).join('')}</div>
      <div class="chart-plot" style="height:${H}px" role="img" aria-label="Posizione in classifica di ${esc(selected)} mercoledì per mercoledì${lastPos ? `, oggi ${lastPos}°` : ''}">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          ${others.map((nm) => `<path d="${pathFor(nm)}" class="line-other" vector-effect="non-scaling-stroke"/>`).join('')}
          ${rivals.map((nm) => `<path d="${pathFor(nm)}" class="line-rival" vector-effect="non-scaling-stroke"/>`).join('')}
          <path d="${pathFor(selected)}" class="line-sel" vector-effect="non-scaling-stroke"/>
        </svg>
        ${rivals.map((nm) => { const r = n ? history[n - 1].pos[nm] : null; return r ? `<span class="chart-rival" style="top:${(y(r) / H * 100).toFixed(2)}%">${esc(firstName(nm))}</span>` : ''; }).join('')}
        ${lastPos ? `<span class="chart-dot" style="top:${(y(lastPos) / H * 100).toFixed(2)}%"></span>` : ''}
      </div>
    </div>
    <div class="chart-x" aria-hidden="true">${labels.map((l) => `<span>${esc(l)}</span>`).join('')}</div>
  </div>`;
}

// Finestra del grafico: tutta la stagione o solo le ultime settimane
const RECENT_WEEKS = 5;
let chartRange = 'all';
try { chartRange = localStorage.getItem('mxlv-chart-range') === 'recent' ? 'recent' : 'all'; } catch (e) { /* niente */ }

// Sorpassi tra una settimana e la successiva, dal più recente
function overtakes(history, sel) {
  const out = [];
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1].pos, b = history[i].pos;
    if (!a[sel] || !b[sel]) continue;
    Object.keys(b).forEach((nm) => {
      if (nm === sel || !a[nm]) return;
      if (a[nm] < a[sel] && b[nm] > b[sel]) out.push({ up: true, who: nm, date: history[i].date });
      if (a[nm] > a[sel] && b[nm] < b[sel]) out.push({ up: false, who: nm, date: history[i].date });
    });
  }
  return out.reverse();
}

function rankChartCard(history, names, sel, { compact = false, height = 280, best = null } = {}) {
  const recent = chartRange === 'recent' && history.length > 2;
  const h = recent ? history.slice(-(RECENT_WEEKS + 1)) : history;
  const moves = recent ? overtakes(h, sel) : [];
  const rivals = [...new Set(moves.map((m) => m.who))];
  const me = firstName(sel);
  return `<section class="card chart-card">
    <div class="ar-top chart-head">
      <span class="label caps">Posizione nel tempo</span>
      <div class="mini-seg" role="group" aria-label="Periodo del grafico">
        <button type="button" data-range="all" aria-pressed="${!recent}" class="${!recent ? 'on' : ''}">Stagione</button>
        <button type="button" data-range="recent" aria-pressed="${recent}" class="${recent ? 'on' : ''}">Ultime ${RECENT_WEEKS}</button>
      </div>
    </div>
    ${rankChart(h, names, sel, { height: recent ? Math.max(height, 180) : height, compact, rivals, allDates: recent })}
    ${recent ? (moves.length
      ? `<ul class="moves">${moves.map((m) => `<li class="${m.up ? 'up' : 'down'}"><span class="mv-ico">${m.up ? '▲' : '▼'}</span><span>${m.up ? `${esc(me)} supera ${esc(firstName(m.who))}` : `${esc(firstName(m.who))} supera ${esc(me)}`}</span><span class="mv-date">${esc(m.date)}</span></li>`).join('')}</ul>`
      : '<p class="muted small moves-empty">Nessun sorpasso nelle ultime settimane.</p>')
      : (best ? `<p class="muted small moves-empty">Miglior posizione: ${best}°</p>` : '')}
  </section>`;
}

function bindChartRange() {
  $content.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    chartRange = b.dataset.range;
    try { localStorage.setItem('mxlv-chart-range', chartRange); } catch (e) { /* niente */ }
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }));
}

function rankSummary(history, name) {
  const ranks = history.map((w) => w.pos[name]).filter(Boolean);
  return {
    now: ranks[ranks.length - 1] ?? null,
    best: ranks.length ? Math.min(...ranks) : null,
    top: ranks.filter((r) => r === 1).length
  };
}

// =====================================================================
// Vista: Calendario (prossimi turni e serate fatte)
// =====================================================================

const calState = { view: 'next', sel: null };

function turnRow(n, sel) {
  const mine = sel && n.caller === sel;
  const dim = sel && !mine;
  return `<div class="card turn cal-turn${mine ? ' mine' : ''}${dim ? ' dim' : ''}">
    <div class="night-date"><span class="nd-day">${n.d}</span><span class="nd-mon">${MON3[n.mo - 1]}</span></div>
    ${avatar(n.caller)}
    <span class="turn-who"><span class="turn-name">${esc(n.caller || 'Da definire')}</span>${insteadHTML(n)}</span>
    <span class="turn-tags">
      ${n.dinner ? `<span class="tag dinner">${icons.fork}CENA</span>` : ''}
    </span>
  </div>`;
}

function renderCalendario(data) {
  const idx = nextIndex(data.nights);
  const future = data.nights.slice(idx);
  const past = data.nights.slice(0, idx).filter((n) => n.activity || n.recorded).reverse();
  const callers = data.roster.filter((n) => future.some((f) => f.caller === n));
  if (calState.sel && !callers.includes(calState.sel)) calState.sel = null;
  const sel = calState.sel;
  const isNext = calState.view === 'next';

  let nextView;
  if (!future.length) {
    nextView = '<div class="note">Nessun altro mercoledì in calendario per questa stagione.</div>';
  } else {
    const months = [];
    future.forEach((n) => {
      const key = `${n.y}-${n.mo}`;
      let m = months[months.length - 1];
      if (!m || m.key !== key) { m = { key, label: `${MONTHS[n.mo - 1]} ${n.y}`, items: [] }; months.push(m); }
      m.items.push(n);
    });
    let summary = '';
    if (sel) {
      const turns = future.filter((n) => n.caller === sel);
      const first = turns[0];
      summary = `<div class="cal-summary">
        ${avatar(sel)}
        <div class="who">
          <span class="caller-name">${esc(sel)}</span>
          <span class="small muted">${first ? `Prossimo turno ${first.d} ${MONTHS[first.mo - 1]} · ${turns.length === 1 ? 'ne resta 1' : `ne restano ${turns.length}`}` : 'Nessun turno rimasto'}</span>
        </div>
        <button type="button" class="cal-clear" data-pick="" aria-label="Mostra tutti">${icons.close}</button>
      </div>`;
    }
    nextView = `
      <div class="player-picker" role="group" aria-label="Filtra per chi chiama">
        ${callers.map((n) => `
          <button type="button" class="pick${n === sel ? ' on' : ''}${sel && n !== sel ? ' off' : ''}" data-pick="${esc(n)}" aria-pressed="${n === sel}">
            ${avatar(n)}<span>${esc(firstName(n))}</span>
          </button>`).join('')}
      </div>
      ${summary}
      ${months.map((m) => `<section class="section">
        <h2 class="section-title">${esc(m.label)}</h2>
        ${m.items.map((n) => turnRow(n, sel)).join('')}
      </section>`).join('')}`;
  }

  const pastView = past.length
    ? `<div class="night-list">${past.map(nightCard).join('')}</div>`
    : '<div class="note">Nessuna serata ancora.</div>';

  $content.innerHTML = `
    <div class="title-block"><h1>Calendario</h1><p class="muted">${future.length} mercoledì in arrivo · ${past.length} serate fatte</p></div>
    <div class="segmented" role="tablist" aria-label="Vista calendario">
      <button type="button" role="tab" data-seg="next" aria-selected="${isNext}" class="${isNext ? 'on' : ''}">Prossimi turni</button>
      <button type="button" role="tab" data-seg="past" aria-selected="${!isNext}" class="${!isNext ? 'on' : ''}">Serate fatte</button>
    </div>
    ${isNext ? nextView : pastView}`;

  $content.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    calState.view = b.dataset.seg; render();
  }));
  $content.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.pick;
    calState.sel = !v || calState.sel === v ? null : v;
    render();
  }));
}

// =====================================================================
// Vista: Profilo (con la figurina)
// =====================================================================

let figurinaCleanup = null;
let motionAsked = false;

// Rarità della carta in base alla posizione in classifica.
function figurinaMaterial(p, data) {
  const pos = num(p.pos);
  if (!pos) return 'base';
  if (pos === 1) return 'oro';
  if (pos === 2) return 'argento';
  if (pos === 3) return 'bronzo';
  const all = [...new Set(data.players.map((pl) => num(pl.pos)).filter(Boolean))].sort((a, b) => b - a);
  if (all.length > 4 && pos === all[0]) return 'ruggine';
  if (all.length > 5 && pos === all[1]) return 'piccante';
  return 'base';
}

const FIG_LABEL = { oro: 'ORO', argento: 'ARGENTO', bronzo: 'BRONZO', base: 'BASE', piccante: 'PICCANTE', ruggine: 'RUGGINE' };

const FIG_WEB = (paths) => `<g fill="none" stroke="rgba(255,255,255,.75)" stroke-width="0.8"><path d="M100 0 L0 0 M100 0 L8 38 M100 0 L34 70 M100 0 L66 92 M100 0 L100 100"></path>${paths}</g>`;

function figurinaHTML(p, d, data) {
  const [nome, ...cognome] = p.name.split(' ');
  const surname = cognome.join(' ') || nome;
  const firstname = cognome.length ? nome : '';
  const mat = figurinaMaterial(p, data);
  const top = (d.streakNow || 0) >= 10;
  const rust = mat === 'ruggine';
  const storm = mat === 'piccante';
  const chip = top ? 'TOP STREAK' : (['oro', 'argento', 'bronzo'].includes(mat) ? FIG_LABEL[mat] : '');
  const dash = (v) => (v === null || v === undefined ? '-' : v);

  const dl = num(p.delta);
  const deltaHTML = dl ? `<i class="${dl > 0 ? 'up' : 'down'}">${dl > 0 ? '▲' : '▼'}${Math.abs(dl)}</i>` : '';

  // Andamento della posizione nella stagione
  const ranks = data.history.map((w) => w.pos[p.name]).filter(Boolean);
  const maxRank = Math.max(data.players.length, 2);
  const W = 200, H = 48;
  let spark = '';
  if (ranks.length > 1) {
    const pts = ranks.map((r, i) => [(i / (ranks.length - 1)) * W, 4 + ((r - 1) / (maxRank - 1)) * (H - 8)]);
    const line = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
    spark = `<div class="fb-spark">
      <span class="fb-lbl">ANDAMENTO 2026</span>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <path d="${line} L${W} ${H} L0 ${H} Z" class="spark-area"/>
        <path d="${line}" class="spark-line" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>`;
  }

  const nBars = Math.min(d.streakMax || 0, 24);
  const bars = Array.from({ length: nBars }, (_, i) => `<span class="${i < (d.streakNow || 0) ? 'on' : ''}"></span>`).join('');

  const rustBack = rust ? `
          <svg class="fig-abs" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="opacity:.18"><path d="M8 78 C 30 70, 40 52, 52 30 C 58 46, 70 62, 92 74 Z" fill="#2A170B"></path></svg>` : '';
  const stormFx = storm ? `
          <svg class="fig-bolt b1" viewBox="0 0 100 160" aria-hidden="true"><path d="M58 0 L20 82 L46 82 L30 160 L84 58 L56 58 L74 0 Z" fill="#E3121B" stroke="#7A0005" stroke-width="2"></path></svg>
          <svg class="fig-bolt b2" viewBox="0 0 100 160" aria-hidden="true"><path d="M42 0 L80 82 L54 82 L70 160 L16 58 L44 58 L26 0 Z" fill="#FF3B30" stroke="#7A0005" stroke-width="2"></path></svg>
          <span class="fig-storm s1" aria-hidden="true"></span>
          <span class="fig-storm s2" aria-hidden="true"></span>` : '';
  const rustFront = rust ? `
          <svg class="fig-web w1" viewBox="0 0 100 100" aria-hidden="true">${FIG_WEB('<path d="M78 0 Q82 10 92 9 Q96 16 100 22"></path><path d="M54 0 Q60 14 72 18 Q80 30 90 36 Q96 44 100 46"></path><path d="M30 0 Q40 18 52 28 Q60 44 76 54 Q86 66 100 70"></path><path d="M10 0 Q22 24 32 38 Q42 58 58 72 Q70 86 82 100"></path>')}</svg>
          <svg class="fig-abs" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="mix-blend-mode:multiply;opacity:.7"><g fill="#7A3A12"><circle cx="12" cy="20" r="9" opacity=".55"></circle><circle cx="80" cy="64" r="12" opacity=".45"></circle><circle cx="30" cy="88" r="10" opacity=".55"></circle><circle cx="66" cy="12" r="6" opacity=".5"></circle><circle cx="92" cy="90" r="8" opacity=".5"></circle></g></svg>` : '';
  const rustCracks = rust ? `
          <svg class="fig-abs" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M62 0 L58 18 L66 26 L60 44 L70 58 M58 18 L46 24 L40 38 M66 26 L80 30 M0 64 L14 60 L22 70 L36 66" fill="none" stroke="rgba(30,15,6,.55)" stroke-width="1.1" vector-effect="non-scaling-stroke"></path></svg>` : '';

  return `
  <div class="fig-stage" id="fig-stage">
    <button type="button" class="fig m-${mat}${top ? ' top-streak' : ''}" id="fig" aria-label="Figurina di ${esc(p.name)}${chip ? ', ' + chip : ''}. Tocca per girarla." aria-pressed="false">

      <div class="fig-face fig-front">
        <div class="fig-window">
          <span class="fig-stripe s1" aria-hidden="true"></span>
          <span class="fig-stripe s2" aria-hidden="true"></span>${rustBack}${stormFx}
          ${avatar(p.name, 'fig-photo')}${rustFront}
          ${p.pos ? `<div class="fig-badge"><span>${p.pos}°</span>${deltaHTML}</div>` : ''}
          ${top ? `<span class="fig-tag">TOP STREAK ${d.streakNow}</span>` : ''}${rustCracks}
        </div>
        <div class="fig-band">
          <div class="fig-names"><span class="fig-surname">${esc(surname)}</span><span class="fig-name">${esc(firstname)}</span></div>
          <div class="fig-ar"><span>${esc(p.ar || '-')}</span><small>${dash(d.presenze)} PRESENZE</small></div>
        </div>
        ${rust ? `<svg class="fig-web w2" viewBox="0 0 100 100" aria-hidden="true">${FIG_WEB('<path d="M70 0 Q76 14 88 16 Q94 24 100 30"></path><path d="M40 0 Q50 20 64 30 Q76 46 100 56"></path><path d="M14 0 Q26 26 40 44 Q54 66 76 80 Q86 92 100 100"></path>')}</svg>` : ''}
        <span class="fig-sheen" aria-hidden="true"></span>
        ${top ? `<div class="fig-flames" aria-hidden="true"><span class="f1"></span><span class="f2"></span><span class="f3"></span></div>` : ''}
        <span class="fig-flash" aria-hidden="true"></span>
      </div>

      <div class="fig-face fig-back">
        <div class="fb-head">
          <div class="fb-id"><span class="fb-surname">${esc(surname)}</span><span class="fb-name">${esc(firstname)}</span></div>
          ${chip ? `<span class="fb-rar">${chip}</span>` : ''}
        </div>
        <div class="fb-three">
          <div><b>${dash(d.presenze)}</b><small>PRESENZE</small></div>
          <div><b>${dash(d.assenze)}</b><small>ASSENZE</small></div>
          <div><b>${dash(d.lavoro)}</b><small>LAVORO</small></div>
        </div>
        <div>
          <div class="fb-row"><span class="fb-lbl">STREAK</span><span><b>${dash(d.streakNow)}</b> di fila · record ${dash(d.streakMax)}</span></div>
          ${nBars ? `<div class="fb-bars">${bars}</div>` : ''}
        </div>
        <div class="fb-row"><span class="fb-lbl">BONUS RESIDUI</span><b>${dash(d.bonusRes)}</b></div>
        ${spark}
        <span class="fig-sheen" aria-hidden="true"></span>
        <span class="fig-flash" aria-hidden="true"></span>
      </div>

    </button>
  </div>
  <p class="muted small center fig-hint" id="fig-hint">Inclina il telefono per muoverla, tocca per girarla</p>`;
}

// Movimento della figurina: giroscopio sul telefono, dito o mouse come ripiego.
function setupFigurina() {
  const stage = document.getElementById('fig-stage');
  const fig = document.getElementById('fig');
  if (!stage || !fig) return null;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IDLE = { rx: 5, ry: -12, gx: 30, gy: 20 };
  let target = { ...IDLE }, cur = { ...IDLE }, raf = 0, base = null, usingMotion = false;

  const apply = () => {
    cur.rx += (target.rx - cur.rx) * 0.18;
    cur.ry += (target.ry - cur.ry) * 0.18;
    cur.gx += (target.gx - cur.gx) * 0.18;
    cur.gy += (target.gy - cur.gy) * 0.18;
    fig.style.setProperty('--rx', cur.rx.toFixed(2) + 'deg');
    fig.style.setProperty('--ry', cur.ry.toFixed(2) + 'deg');
    fig.style.setProperty('--gx', cur.gx.toFixed(1) + '%');
    fig.style.setProperty('--gy', cur.gy.toFixed(1) + '%');
    fig.style.setProperty('--ga', ((cur.gx - 50) * 1.2).toFixed(1) + 'deg');
    fig.style.setProperty('--edge', Math.min(1, (Math.abs(cur.rx) + Math.abs(cur.ry)) / 22).toFixed(3));
    const moving = Math.abs(target.rx - cur.rx) + Math.abs(target.ry - cur.ry) + Math.abs(target.gx - cur.gx) > 0.05;
    raf = moving ? requestAnimationFrame(apply) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(apply); };
  const clamp = (v, a) => Math.max(-a, Math.min(a, v));

  const onPointer = (e) => {
    if (usingMotion) return;
    const r = stage.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    target = { rx: (0.5 - py) * 22, ry: (px - 0.5) * 28, gx: px * 100, gy: py * 100 };
    kick();
  };
  const onLeave = () => { if (!usingMotion) { target = { ...IDLE }; kick(); } };
  const onOrient = (e) => {
    if (e.beta === null || e.gamma === null) return;
    usingMotion = true;
    if (!base) base = { beta: e.beta, gamma: e.gamma };
    const rx = clamp(-(e.beta - base.beta) * 0.7, 20);
    const ry = clamp((e.gamma - base.gamma) * 0.8, 24);
    target = { rx: rx + 4, ry, gx: 50 + ry * 2, gy: 50 - rx * 2 };
    kick();
  };

  const startMotion = () => {
    if (reduce || !('DeviceOrientationEvent' in window)) return;
    window.addEventListener('deviceorientation', onOrient);
  };

  // Giro con effetto lente
  const flip = () => {
    const flipped = !fig.classList.contains('flipped');
    fig.classList.add('flipping');
    fig.classList.toggle('flipped', flipped);
    fig.setAttribute('aria-pressed', String(flipped));
    fig.querySelectorAll('.fig-flash').forEach((el) => {
      el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    });
    clearTimeout(fig._t);
    fig._t = setTimeout(() => fig.classList.remove('flipping'), 650);
  };
  const onClick = () => {
    // Su iPhone il permesso per il giroscopio va chiesto dentro un tocco.
    const DOE = window.DeviceOrientationEvent;
    if (!reduce && !motionAsked && DOE && typeof DOE.requestPermission === 'function') {
      motionAsked = true;
      DOE.requestPermission().then((r) => { if (r === 'granted') startMotion(); }).catch(() => {});
    }
    flip();
  };

  if (!reduce) {
    stage.addEventListener('pointermove', onPointer);
    stage.addEventListener('pointerleave', onLeave);
    const DOE = window.DeviceOrientationEvent;
    if (!(DOE && typeof DOE.requestPermission === 'function')) startMotion();
    else if (motionAsked) startMotion();
  }
  fig.addEventListener('click', onClick);
  apply();

  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(fig._t);
    stage.removeEventListener('pointermove', onPointer);
    stage.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('deviceorientation', onOrient);
  };
}

function renderProfilo(data, key) {
  let p = data.players.find((pl) => slug(pl.name) === key);
  if (!p) {
    const name = data.roster.find((n) => slug(n) === key);
    if (name) p = { name, pos: null, ar: stat(data, name, 'Attendance Rate'), delta: null };
  }
  if (!p) {
    $content.innerHTML = `${backLink('#classifica', 'Classifica')}<div class="note">Giocatore non trovato.</div>`;
    return;
  }
  const name = p.name;
  const d = {
    presenze: num(stat(data, name, 'Presenze')) ?? num(p.present),
    assenze: num(stat(data, name, 'Assenze')) ?? num(p.absent),
    lavoro: num(stat(data, name, '✈')) ?? num(p.work),
    sospesi: num(stat(data, name, 'Giorni Sospesi')),
    streakNow: num(stat(data, name, 'Streak Attuale')),
    streakMax: num(stat(data, name, 'Streak Max')),
    bonusAcc: num(stat(data, name, 'Bonus accumulati')),
    bonusRes: num(stat(data, name, 'Bonus residui'))
  };
  const s = rankSummary(data.history, name);
  const dash = (v) => (v === null || v === undefined ? '-' : v);
  const idx = nextIndex(data.nights);
  // Comprende anche la serata di stasera, se è già iniziata
  const now = new Date();
  const begun = data.nights.filter((n) => startOf(n) <= now);
  const calls = begun.filter((n, i) => n.caller === name && (n.activity || n.recorded || n.cancelled || i >= idx)).reverse();
  const covered = calls.filter((n) => n.insteadOf).length;
  const nextCall = data.nights.filter((n) => startOf(n) > now).find((n) => n.caller === name);

  $content.innerHTML = `
    ${backLink('#classifica', 'Classifica')}
    <h1 class="sr-only">${esc(name)}</h1>

    ${figurinaHTML(p, d, data)}

    <section class="stat-grid four" aria-label="Numeri principali">
      <div class="card stat"><span class="stat-num">${dash(d.presenze)}</span><span class="label">Presenze</span></div>
      <div class="card stat"><span class="stat-num">${dash(d.assenze)}</span><span class="label">Assenze</span></div>
      <div class="card stat"><span class="stat-num">${dash(d.lavoro)}</span><span class="label">Lavoro</span></div>
      <div class="card stat"><span class="stat-num">${dash(d.sospesi)}</span><span class="label">Sospesi</span></div>
    </section>

    <section class="card duo-card">
      <div class="who"><span class="label caps">Streak</span><span class="small">Attuale ${dash(d.streakNow)} · record ${dash(d.streakMax)}</span></div>
      <div class="who right"><span class="label caps">Bonus</span><span class="small">${dash(d.bonusAcc)} accumulati · ${dash(d.bonusRes)} residui</span></div>
    </section>

    ${data.history.length > 1 && s.best ? rankChartCard(data.history, data.players.map((pl) => pl.name), name, { compact: true, height: 140, best: s.best }) : ''}

    <section class="section">
      <div class="section-head"><h2 class="section-title">Le sue chiamate</h2><span class="label">${calls.length ? `${calls.length} ${calls.length === 1 ? 'serata' : 'serate'}${covered ? ` · ${covered} al posto di altri` : ''}` : ''}</span></div>
      ${calls.length ? `<div class="night-list">${calls.map(nightCard).join('')}</div>` : '<div class="note">Non ha ancora chiamato nessuna serata.</div>'}
      ${nextCall ? `<p class="muted small">Prossimo turno: ${nextCall.d} ${MONTHS[nextCall.mo - 1]}${nextCall.insteadOf ? `, al posto di ${esc(nextCall.insteadOf)}` : ''}</p>` : ''}
    </section>`;

  figurinaCleanup = setupFigurina();
  bindChartRange();
}

// =====================================================================
// Mercoledì Anthem: continua a suonare anche cambiando scheda
// =====================================================================

let anthem = null;
let anthemErr = '';
let anthemBlob = null;
let anthemLoading = null;
const ANTHEM_SRC = 'audio/mercoledi-anthem.mp3?v=2';
const fmtTime = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-:--');

// Scarica la canzone intera in memoria: su iPhone, dall'app sulla home,
// l'audio letto direttamente dal sito a volte non parte.
function preloadAnthem() {
  if (anthemBlob || anthemLoading) return anthemLoading;
  anthemLoading = fetch(ANTHEM_SRC)
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
    .then((blob) => {
      anthemBlob = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'audio/mpeg' }));
      if (anthem && anthem.paused && !anthem.currentTime) anthem.src = anthemBlob;
      syncAnthem();
    })
    .catch(() => { anthemLoading = null; });
  return anthemLoading;
}

function anthemAudio() {
  if (anthem) return anthem;
  anthem = new Audio();
  anthem.preload = 'auto';
  anthem.setAttribute('playsinline', '');
  anthem.src = anthemBlob || ANTHEM_SRC;
  ['play', 'playing', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'waiting'].forEach((ev) => anthem.addEventListener(ev, syncAnthem));
  anthem.addEventListener('error', () => {
    const e = anthem.error;
    anthemErr = 'Errore audio ' + (e ? e.code : '?');
    syncAnthem();
  });
  return anthem;
}

function playAnthem() {
  const a = anthemAudio();
  anthemErr = '';
  const p = a.play();
  if (p && p.catch) p.catch((e) => { anthemErr = (e && e.name) || 'Non parte'; syncAnthem(); });
  syncAnthem();
}

function syncAnthem() {
  const box = document.getElementById('anthem');
  if (!box) return;
  const a = anthem;
  const playing = !!a && !a.paused && !a.ended;
  const dur = a && isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
  const t = a ? a.currentTime : 0;
  box.classList.toggle('playing', playing);
  const btn = box.querySelector('.anthem-btn');
  btn.innerHTML = playing ? icons.pause : icons.play;
  btn.setAttribute('aria-label', playing ? 'Metti in pausa' : 'Fai partire il Mercoledì Anthem');
  const seek = box.querySelector('.anthem-seek');
  if (dur) { seek.max = dur; seek.disabled = false; }
  if (!seek._drag) seek.value = t;
  seek.style.setProperty('--p', dur ? `${(t / dur) * 100}%` : '0%');
  box.querySelector('.anthem-time').textContent = anthemErr ? anthemErr : (playing || t ? fmtTime(t) : fmtTime(dur || 158));
  box.classList.toggle('err', !!anthemErr);
}

function anthemHTML() {
  return `<section class="anthem" id="anthem" aria-label="Mercoledì Anthem">
    <button type="button" class="anthem-btn" aria-label="Fai partire il Mercoledì Anthem">${icons.play}</button>
    <div class="anthem-main">
      <div class="anthem-head"><span class="anthem-title">Mercoledì Anthem</span><span class="anthem-time">2:38</span></div>
      <input type="range" class="anthem-seek" min="0" max="158" step="0.1" value="0" disabled aria-label="Posizione nella canzone">
    </div>
  </section>`;
}

function setupAnthem() {
  const box = document.getElementById('anthem');
  if (!box) return;
  box.querySelector('.anthem-btn').addEventListener('click', () => {
    if (!anthem || anthem.paused || anthem.ended) playAnthem(); else anthem.pause();
  });
  const seek = box.querySelector('.anthem-seek');
  seek.addEventListener('input', () => {
    seek._drag = true;
    seek.style.setProperty('--p', `${(seek.value / seek.max) * 100}%`);
  });
  seek.addEventListener('change', () => {
    seek._drag = false;
    if (anthem) anthem.currentTime = Number(seek.value);
  });
  preloadAnthem();
  syncAnthem();
}

// =====================================================================
// Vista: Regolamento
// =====================================================================

const RULES = [
  { num: 1, title: 'Periodo di validità', groups: [
    { lines: ['Valido dal 01/01/2026 al 31/12/2026.'] }
  ] },
  { num: 2, title: 'Registrazione presenze', groups: [
    { title: 'Emoji', lines: [
      '✅  Presenza confermata',
      '❌  Assenza non giustificata',
      '🟠  Bonus: assenza giustificata con un bonus accumulato',
      '✈️  Assenza per motivi di lavoro documentabili',
      '🚑  Gravi motivi di salute: ricovero, gravi ustioni, fratture agli arti',
      '💀  Malus del Campione: presenza trasformata in assenza dal vincitore dell’edizione precedente',
      '🚫  Evento annullato per mancato numero minimo'
    ] },
    { title: 'Casi speciali', lines: [
      'Paternità nel giorno dell’evento: presente ✅',
      'Decesso: vincitore simbolico dell’edizione, la serata successiva è dedicata alla sua memoria ✅',
      'Matrimonio proprio: assenza ❌ con riconoscimento negativo simbolico',
      'Viaggi di piacere e malattia ordinaria: assenza ❌'
    ] },
    { title: 'Bonus', lines: [
      'Il primo bonus 🟠 si guadagna con 10 presenze ✅ nell’anno, poi uno ogni 10 presenze successive.',
      'I bonus non usati decadono il 31/12/2026 e non passano all’edizione successiva.',
      'Usare un bonus interrompe lo streak.'
    ] },
    { title: 'Ritardi', lines: [
      'Massimo 20 minuti dall’orario di inizio comunicato dall’organizzatore, poi la presenza diventa ❌.',
      'La regola è sempre attiva e l’organizzatore non può modificarla.'
    ] }
  ] },
  { num: 3, title: 'Effetti sullo streak', groups: [
    { title: 'Interrotto da', lines: ['❌ assenza o ritardo oltre 20 minuti', '🟠 uso di un bonus', '✈️ lavoro'] },
    { title: 'Mantenuto da', lines: ['✅ presenza', '🚑 gravi motivi di salute', '🚫 evento annullato', 'Paternità e decesso'] }
  ] },
  { num: 4, title: 'Organizzazione delle attività', groups: [
    { title: 'Rotazione', lines: ['Il chiamante segue l’ordine alfabetico a partire dal primo mercoledì dell’anno.'] },
    { title: 'Requisiti', lines: ['Massimo 25 km da Piazza Grande, Modena, su strada (non in linea d’aria).', 'Massimo 25€ a persona.', 'Inizio non prima delle 20:00, fine entro l’1:00 del giorno dopo.'] },
    { title: 'Comunicazione', lines: ['Luogo, orario e costo stimato entro le 19:00 del mercoledì stesso.'] },
    { title: 'Cena Stirata', lines: ['Una volta al mese, con budget fino a 30€ a persona.', 'Preferibilmente il terzo mercoledì del mese.', 'Valgono comunque distanza e orari.'] },
    { title: 'Regola della minoranza', lines: ['Servono almeno 3 partecipanti confermati: altrimenti la serata è annullata e tutti ricevono 🚫.'] },
    { title: 'Pagamenti anticipati', lines: ['Se serve un pagamento unico anticipato (es. bowling), anticipa il chiamante per tutti, salvo accordi diversi.'] }
  ] },
  { num: 5, title: 'Canali di comunicazione', link: true, groups: [
    { lines: ['Il gruppo WhatsApp "I rembrandt 🎨" è il canale ufficiale.', 'Le presenze sono registrate nel foglio Google condiviso, con le statistiche aggiornate.'] }
  ] },
  { num: 6, title: 'Classifiche e premiazioni', groups: [
    { title: 'Attendance Rate', lines: ['Presenze effettive (✅ + 🟠) diviso giorni giocabili.', 'Le serate 🚫, ✈️ e 🚑 non contano.'] },
    { title: 'Spareggi', lines: ['1. Più presenze ✅', '2. Meno assenze ❌', '3. Meno assenze per lavoro ✈️', '4. Meno bonus usati 🟠', '5. Ordine alfabetico'] },
    { title: 'Premi', lines: [
      '🥇 Regalo personalizzato (5€ a partecipante), un bonus 🟠 e il Malus del Campione 💀 per l’edizione successiva',
      '🥈 Una cena del mercoledì offerta dagli altri',
      '🥉 Un bonus 🟠 per l’edizione successiva'
    ] },
    { title: 'Penalità', lines: ['Penultimo: la patatina più piccante del mondo, all’ultima serata dell’anno.', 'Ultimo 🦈: lo squalo marcio (Surstromming) in una serata designata.'] }
  ] },
  { num: 7, title: 'Disposizioni finali', groups: [
    { title: 'Modifiche', lines: ['A fine edizione per quella successiva, oppure in corso d’anno con votazione a maggioranza.'] },
    { title: 'Controversie', lines: ['Si risolvono con votazione a maggioranza semplice nel gruppo ufficiale.'] }
  ] }
];

const ruleState = { open: 2 };
const waLink = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);

const UTIL_ITEMS = [
  { href: '#regolamento', title: 'Regolamento MXLV 2026', sub: 'Regole in breve e i 7 articoli', icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14z"></path><path d="M6.5 17A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"></path></svg>' },
  { href: '#gala', title: 'Gran Galà', sub: 'Le votazioni in diretta della serata', icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.9 6.26L22 9.27l-5.2 4.87L18.18 22 12 18.56 5.82 22 7.2 14.14 2 9.27l7.1-1.01L12 2z"></path></svg>' },
  { href: '#telecomando', title: 'Telecomando', sub: 'Regia della presentazione, serve il PIN', icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="3"></rect><circle cx="12" cy="8" r="2"></circle><path d="M12 14v.01M12 17.5v.01"></path></svg>' }
];

const utilItem = (it) => `<a class="card util-item" href="${it.href}">
        <span class="util-ico">${it.icon}</span>
        <span class="util-txt"><span class="util-name">${esc(it.title)}</span><span class="util-sub">${esc(it.sub)}</span></span>
        <span class="chev">${icons.chevronRight}</span>
      </a>`;

function renderUtility() {
  $content.innerHTML = `
    <div class="title-block"><h1>Utility</h1><p class="muted">Inno, regolamento e Gran Galà</p></div>

    ${anthemHTML()}

    <nav class="util-menu" aria-label="Utility">
      ${UTIL_ITEMS.filter((it) => it.href !== '#telecomando').map(utilItem).join('')}
    </nav>`;
  setupAnthem();
}

// =====================================================================
// Gran Galà: votazioni in diretta collegate alla presentazione
// =====================================================================

const SUPABASE_URL = 'https://kzxufyulcxsocvtdvget.supabase.co';
const SUPABASE_KEY = 'sb_publishable_f046qLhQ1n5Wqu3DKkwGDA_1kFCdSc_'; // chiave pubblica: il database accetta solo voti validi
const VOTER_KEY = 'mxlv-voter';
let sbClient = null;
let sbLoading = null;
let pageCleanup = null;
const gala = { voters: [], taken: [], poll: null, votes: [], error: false, loaded: false, sending: false, picking: false, msg: '', changing: false };

function loadSupabase() {
  if (sbClient) return Promise.resolve(sbClient);
  if (!sbLoading) {
    sbLoading = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = 'lib/supabase.js?v=2.45.4';
      sc.onload = () => { sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY); resolve(sbClient); };
      sc.onerror = () => { sbLoading = null; reject(new Error('supabase')); };
      document.head.appendChild(sc);
    });
  }
  return sbLoading;
}

function getVoter() { try { return localStorage.getItem(VOTER_KEY) || ''; } catch (e) { return ''; } }
function setVoter(v) { try { if (v) localStorage.setItem(VOTER_KEY, v); else localStorage.removeItem(VOTER_KEY); } catch (e) { /* niente */ } }
// Codice segreto di questo telefono: non esce mai dal telefono se non verso il database (che ne tiene solo l'hash).
// Ogni nome appartiene a un solo telefono: così nessuno può votare al posto di un altro.
function voteToken() {
  try {
    let t = localStorage.getItem('mxlv-vtoken');
    if (!t) {
      const a = new Uint8Array(24); crypto.getRandomValues(a);
      t = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('mxlv-vtoken', t);
    }
    return t;
  } catch (e) { return ''; }
}

async function galaFetch() {
  const sb = await loadSupabase();
  let mineR = null; let takenR = null;
  const [vr, pr] = await Promise.all([
    gala.voters.length ? Promise.resolve({ data: gala.voters }) : sb.from('voters').select('name').order('ord'),
    sb.from('polls').select('id,question,options,status,only_voter').eq('status', 'open').maybeSingle(),
    sb.rpc('my_voter', { p_token: voteToken() }),
    sb.rpc('taken_voters')
  ]).then(([a, b, c, d]) => { mineR = c; takenR = d; return [a, b]; });
  if (vr.error || pr.error || mineR.error) throw new Error('fetch');
  gala.voters = vr.data;
  gala.taken = (takenR.data || []).map((x) => (typeof x === 'string' ? x : x.taken_voters));
  // Il database decide chi sei: se la regia ha liberato il nome, si torna a scegliere.
  setVoter(mineR.data || '');
  gala.poll = pr.data;
  if (gala.poll) {
    const { data, error } = await sb.from('votes').select('voter,choice').eq('poll_id', gala.poll.id);
    if (error) throw error;
    gala.votes = data;
  } else {
    gala.votes = [];
  }
  gala.error = false;
  gala.loaded = true;
}

function galaBody() {
  const me = getVoter();
  if (!gala.loaded && !gala.error) return '<div class="skeleton row-skel"></div><div class="skeleton row-skel"></div>';
  if (gala.error) return '<div class="note"><span>Non riesco a collegarmi alle votazioni. Controlla la connessione e riprova.</span><button type="button" id="gala-retry">Riprova</button></div>';
  if (!me || gala.changing || !gala.voters.some((v) => v.name === me)) {
    return `<section class="section">
      <h2 class="section-title">Chi sei?</h2>
      ${gala.compact ? '<p class="muted small gala-p">Anche chi presenta vota: scegli il tuo nome, resta legato a questo telefono.</p>' : `<p class="muted small gala-p">Scegli il tuo nome: resta legato a questo telefono, un voto a testa. I nomi già presi da un altro telefono sono spenti. Se cambi nome, i voti delle votazioni aperte fatti col nome vecchio si cancellano.</p>`}
      ${gala.msg ? `<p class="gala-msg">${esc(gala.msg)}</p>` : ''}
      <div class="player-picker gala-who" role="group" aria-label="Scegli il tuo nome">
        ${gala.voters.map((v) => { const t = v.name !== me && gala.taken.includes(v.name); return `<button type="button" class="pick${t ? ' taken' : ''}${v.name === me ? ' on' : ''}" data-voter="${esc(v.name)}" ${t || gala.picking ? 'disabled' : ''}>${avatar(v.name)}<span>${esc(firstName(v.name))}</span></button>`; }).join('')}
      </div>
    </section>`;
  }
  const meBar = `<div class="gala-me">${avatar(me)}<span>Voti come <b>${esc(firstName(me))}</b></span><button type="button" class="gala-change" data-voter="">Cambia</button></div>${gala.msg ? `<p class="gala-msg">${esc(gala.msg)}</p>` : ''}`;
  // Sul telecomando la scheda segue la slide in onda: se la slide non è quella della votazione, sparisce.
  const p = gala.compact && !(remote.row && remote.row.poll_id === (gala.poll && gala.poll.id)) ? null : gala.poll;
  if (!p && gala.compact) return meBar;
  if (!p) {
    return `${meBar}
    <div class="card gala-wait">
      <span class="live-dot" aria-hidden="true"></span>
      <div><b>In attesa della prossima domanda</b><p class="muted small">Quando parte una votazione sulla TV, la domanda compare qui da sola.</p></div>
    </div>`;
  }
  if (p.only_voter && p.only_voter !== me) {
    return `${meBar}
  <section class="card gala-poll" aria-live="polite">
    <span class="gala-live"><span class="live-dot" aria-hidden="true"></span>Votazione aperta</span>
    <h2 class="gala-q">${esc(p.question)}</h2>
    <p class="muted gala-p">Questa la decide solo <b>${esc(firstName(p.only_voter))}</b>. Tu goditi lo spettacolo.</p>
  </section>`;
  }
  const mine = gala.votes.find((v) => v.voter === me);
  const total = p.only_voter ? 1 : gala.voters.length;
  return `${meBar}
  <section class="card gala-poll" aria-live="polite">
    <span class="gala-live"><span class="live-dot" aria-hidden="true"></span>Votazione aperta</span>
    <h2 class="gala-q">${esc(p.question)}</h2>
    <div class="gala-opts">
      ${p.options.map((o, i) => `<button type="button" class="gala-opt${mine && mine.choice === i ? ' on' : ''}" data-choice="${i}" aria-pressed="${!!(mine && mine.choice === i)}" ${gala.sending ? 'disabled' : ''}>
        <span>${esc(o)}</span>${mine && mine.choice === i ? `<span class="gala-check" aria-hidden="true">✓</span>` : ''}
      </button>`).join('')}
    </div>
    <p class="muted small gala-p">${mine ? 'Hai votato. Puoi cambiare idea finché la votazione è aperta.' : 'Tocca una risposta per votare.'}</p>
    <p class="gala-count"><b>${gala.votes.length}</b> su ${total} hanno votato</p>
  </section>`;
}

function paintGala() {
  const box = document.getElementById('gala-body');
  if (!box) return;
  box.innerHTML = galaBody();
  box.querySelectorAll('[data-voter]').forEach((b) => b.addEventListener('click', async () => {
    const name = b.dataset.voter;
    gala.msg = '';
    if (!name) { gala.changing = true; paintGala(); return; } // "Cambia": torna alla scelta, il nome resta tuo finché non ne prendi un altro
    if (gala.picking) return;
    gala.picking = true; paintGala();
    try {
      const { data, error } = await sbClient.rpc('claim_voter', { p_voter: name, p_token: voteToken() });
      if (error) throw error;
      if (data === 'ok') { setVoter(name); gala.changing = false; }
      else if (data === 'taken') gala.msg = `${firstName(name)} è già preso da un altro telefono. Se è il tuo nome, chiedi alla regia di liberarlo.`;
      else if (String(data).startsWith('locked:')) { const was = String(data).slice(7); setVoter(was); gala.changing = false; gala.msg = `Hai già votato come ${firstName(was)}: da questo telefono voti solo come ${firstName(was)}.`; }
    } catch (e) { gala.msg = 'Non riesco a salvare il nome. Riprova.'; }
    gala.picking = false;
    await galaFetch().catch(() => {});
    trackMe(); paintGala();
  }));
  const retry = box.querySelector('#gala-retry');
  if (retry) retry.addEventListener('click', () => { gala.error = false; paintGala(); galaFetch().then(paintGala).catch(() => { gala.error = true; paintGala(); }); });
  box.querySelectorAll('[data-choice]').forEach((b) => b.addEventListener('click', async () => {
    if (!gala.poll || gala.sending) return;
    const me = getVoter();
    const choice = +b.dataset.choice;
    gala.sending = true;
    const prev = gala.votes;
    gala.votes = [...gala.votes.filter((v) => v.voter !== me), { voter: me, choice }]; // si vede subito
    paintGala();
    try {
      const { error } = await sbClient.rpc('cast_vote', { p_poll: gala.poll.id, p_voter: me, p_choice: choice, p_token: voteToken() });
      if (error) throw error;
    } catch (e) {
      gala.votes = prev;
      await galaFetch().catch(() => {});
    }
    gala.sending = false;
    paintGala();
  }));
}

let presence = null;
// Ogni telefono ha un suo codice fisso: se cambia nome, sulla TV si sostituisce invece di sommarsi.
function deviceId() {
  try {
    let id = localStorage.getItem('mxlv-device');
    if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('mxlv-device', id); }
    return id;
  } catch (e) { return 'tmp-' + Math.random().toString(36).slice(2); }
}
function trackMe() {
  if (!presence) return;
  const who = { dev: deviceId(), name: getVoter() || null };
  presence.track(who).catch(() => {});
  // La presenza può metterci qualche secondo a fare il giro dei server: questo messaggio arriva subito.
  presence.send({ type: 'broadcast', event: 'who', payload: who }).catch(() => {});
}

function renderGala() {
  gala.compact = false;
  $content.innerHTML = `
    ${backLink('#utility', 'Utility')}
    <div class="title-block"><h1>Gran Galà</h1><p class="muted">Votazioni in diretta</p></div>
    <div id="gala-body" class="gala-body"></div>`;
  paintGala();

  let channel = null;
  let alive = true;
  const reload = () => galaFetch().then(() => alive && paintGala()).catch(() => { if (alive) { gala.error = true; paintGala(); } });
  const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
  reload().then(() => {
    if (!alive || !sbClient) return;
    // Presenza: chi è su questa pagina si accende sulla copertina della presentazione
    presence = sbClient.channel('gala-presenza', { config: { presence: { key: 'app-' + deviceId() } } });
    presence.subscribe((status) => { if (status === 'SUBSCRIBED') trackMe(); });
    channel = sbClient.channel('gala-' + Date.now())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'polls' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'votes' }, reload)
      .subscribe();
  });
  document.addEventListener('visibilitychange', onVisible);
  pageCleanup = () => {
    alive = false;
    document.removeEventListener('visibilitychange', onVisible);
    if (channel && sbClient) sbClient.removeChannel(channel);
    if (presence && sbClient) { sbClient.removeChannel(presence); presence = null; }
  };
}

// =====================================================================
// Telecomando: regia della presentazione dal telefono, protetta dal PIN
// =====================================================================

const PIN_KEY = 'mxlv-regia-pin';
const remote = { pin: '', row: null, poll: null, votes: 0, error: false, checking: false, pinErr: '', busy: false, confirmReset: false, taken: [], confirmFree: '' };

function getPin() { try { return localStorage.getItem(PIN_KEY) || ''; } catch (e) { return ''; } }
function setPin(v) { try { if (v) localStorage.setItem(PIN_KEY, v); else localStorage.removeItem(PIN_KEY); } catch (e) { /* niente */ } }

async function remoteFetch() {
  const sb = await loadSupabase();
  const { data, error } = await sb.from('gala_remote').select('slide,total,title,next_title,poll_id,state_at,device,actions,slides').eq('id', 1).maybeSingle();
  if (error) throw error;
  remote.row = data;
  remote.poll = null; remote.votes = 0;
  const tk = await sb.rpc('taken_voters');
  if (!tk.error) remote.taken = (tk.data || []).map((x) => (typeof x === 'string' ? x : x.taken_voters));
  if (data && data.poll_id) {
    const [p, v] = await Promise.all([
      sb.from('polls').select('id,question,status').eq('id', data.poll_id).maybeSingle(),
      sb.from('votes').select('voter', { count: 'exact', head: true }).eq('poll_id', data.poll_id)
    ]);
    if (!p.error) remote.poll = p.data;
    if (!v.error) remote.votes = v.count || 0;
  }
  remote.error = false;
}

function remoteBody() {
  if (!remote.pin) {
    return `<section class="card remote-lock">
      <p class="muted small gala-p">La regia della presentazione è riservata. Inserisci il PIN a 4 cifre.</p>
      <form id="remote-pin-form" class="remote-pin-row">
        <input id="remote-pin" class="remote-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="PIN" aria-label="PIN regia">
        <button type="submit" class="remote-unlock" ${remote.checking ? 'disabled' : ''}>${remote.checking ? 'Controllo...' : 'Sblocca'}</button>
      </form>
      ${remote.pinErr ? `<p class="remote-err">${esc(remote.pinErr)}</p>` : ''}
    </section>`;
  }
  if (remote.error) return '<div class="note"><span>Non riesco a collegarmi alla presentazione. Controlla la connessione e riprova.</span><button type="button" id="remote-retry">Riprova</button></div>';
  const r = remote.row;
  if (!r) return '<div class="skeleton row-skel"></div><div class="skeleton row-skel"></div>';
  // La presentazione aggiorna lo stato ogni 20 secondi: oltre un minuto di silenzio vuol dire che non è aperta.
  const fresh = r.state_at && (Date.now() - new Date(r.state_at).getTime()) < 60e3;
  const p = fresh ? remote.poll : null;
  if (!fresh) {
    return `<section class="card remote-off" aria-live="polite">
      <span class="remote-off-dot" aria-hidden="true"></span>
      <div><b>Nessuna presentazione in corso</b><p class="muted small">Apri la presentazione sul portatile e inserisci il PIN: il telecomando si collega da solo.</p></div>
    </section>
    <div class="remote-pad">
      <button type="button" class="remote-big prev" disabled>Indietro</button>
      <button type="button" class="remote-big next" disabled>Avanti</button>
    </div>
    <div class="remote-foot">
      <span></span>
      <button type="button" class="btn-ghost" id="remote-logout">Esci dalla regia</button>
    </div>`;
  }
  const pollCard = p ? `<section class="card remote-poll">
      <span class="gala-live"><span class="live-dot${p.status === 'open' ? '' : ' off'}" aria-hidden="true"></span>${p.status === 'open' ? 'Votazione aperta' : p.status === 'closed' ? 'Votazione chiusa' : 'Votazione in attesa'}</span>
      <b class="remote-q">${esc(p.question)}</b>
      <p class="gala-count"><b>${remote.votes}</b> voti</p>
      <div class="remote-poll-btns">
        ${p.status === 'open'
          ? `<button type="button" class="remote-btn accent" data-poll="close" ${remote.busy ? 'disabled' : ''}>Chiudi votazione</button>`
          : `<button type="button" class="remote-btn" data-poll="open" ${remote.busy ? 'disabled' : ''}>${p.status === 'closed' ? 'Riapri' : 'Apri'} votazione</button>`}
        <button type="button" class="remote-btn danger" data-poll="reset" ${remote.busy ? 'disabled' : ''}>Azzera voti</button>
      </div>
    </section>` : '';
  // Un solo play/pausa per tutta la presentazione, sempre nello stesso punto (come il tasto M).
  const list = Array.isArray(r.actions) ? r.actions : [];
  const acts = list.filter((a) => a.cmd !== 'audio');
  const playing = list.some((a) => a.on);
  const resume = list.some((a) => a.cmd === 'audio' && a.label === 'Riprendi');
  const audioLabel = playing ? '❚❚ Pausa' : resume ? '▶ Riprendi' : acts.length ? '▶ ' + acts[0].label : '▶ Play';
  // Selettore delle slide: un menu nativo a altezza fissa, così Avanti, Indietro e play/pausa non si spostano mai.
  const sl = Array.isArray(r.slides) ? r.slides : [];
  let curSec = null;
  const gotoSel = sl.length ? `<label class="remote-goto-wrap"><span class="remote-label">Vai alla slide</span>
      <select id="remote-goto" class="remote-goto" aria-label="Vai alla slide">${sl.map((x, i) => {
        const head = x.s !== curSec ? (curSec !== null ? '</optgroup>' : '') + `<optgroup label="${esc(x.s || 'Slide')}">` : '';
        curSec = x.s;
        return `${head}<option value="${i}"${i === r.slide ? ' selected' : ''}>${i + 1}. ${esc(x.t)}</option>`;
      }).join('')}</optgroup></select></label>` : '';
  const audioBtn = `<button type="button" class="remote-btn remote-mute${playing ? ' accent' : ''}" data-cmd="audio" ${playing || resume || acts.length ? '' : 'disabled'}>${esc(audioLabel)}</button>`;
  return `<section class="card remote-now" aria-live="polite">
      <span class="remote-label">In onda, ${r.slide + 1} di ${r.total}</span>
      <b class="remote-title">${esc(r.title || '')}</b>
      <span class="remote-next">Dopo: ${esc(r.next_title || '')}</span>
      <span class="remote-dev"><span class="live-dot" aria-hidden="true"></span>Presentazione su ${esc(r.device || 'un dispositivo')}</span>
    </section>
    <div class="remote-pad">
      <button type="button" class="remote-big prev" data-cmd="prev" aria-label="Slide precedente">Indietro</button>
      <button type="button" class="remote-big next" data-cmd="next" aria-label="Slide successiva">Avanti</button>
    </div>
    ${audioBtn}
    ${gotoSel}
    ${/^La lettura dei fioretti/.test(r.title || '') ? `<section class="card remote-quiz">
      <span class="remote-label">Fioretti</span>
      <div class="remote-quiz-btns">
        <button type="button" class="remote-btn" data-cmd="sigla">🎵 Sigla</button>
        <button type="button" class="remote-btn quiz-ok" data-cmd="giusto">✅ Giusto</button>
        <button type="button" class="remote-btn quiz-ko" data-cmd="sbagliato">❌ Sbagliato</button>
      </div>
    </section>` : ''}
    <!--rest-->
    ${pollCard}
    <section class="card remote-names">
      <span class="remote-label">Nomi presi dai telefoni (${remote.taken.length})</span>
      <p class="muted small">Se qualcuno ha preso il nome sbagliato o ha cambiato telefono, tocca due volte il suo nome per liberarlo.</p>
      <div class="remote-names-list">
        ${remote.taken.length ? remote.taken.map((n) => `<button type="button" class="remote-btn" data-free="${esc(n)}">${remote.confirmFree === n ? 'Libero ' + esc(firstName(n)) + '?' : esc(firstName(n))}</button>`).join('') : '<span class="muted small">Nessuno, per ora.</span>'}
      </div>
    </section>
    <section class="card remote-names">
      <span class="remote-label">Qualcosa non va?</span>
      <p class="muted small">Libera tutti i nomi (ognuno lo risceglie), chiude le votazioni rimaste aperte fuori dalla slide in onda, riapre quelle senza voti e ricarica la presentazione. I voti dati restano.</p>
      <button type="button" class="remote-btn" id="remote-fix" ${remote.busy ? 'disabled' : ''}>🛠 Sistema tutto</button>
    </section>
    <div class="remote-foot">
      <button type="button" class="btn-ghost" data-cmd="first">Torna all'inizio</button>
      <button type="button" class="btn-ghost" id="remote-logout">Esci dalla regia</button>
    </div>`;
}

async function remoteCall(fn, args) {
  const { data, error } = await sbClient.rpc(fn, { p_key: remote.pin, ...args });
  if (error) throw error;
  return data;
}

function paintRemote() {
  const box = document.getElementById('remote-body');
  if (!box) return;
  // Mentre il menu delle slide è aperto non ridisegno, se no si chiude da solo.
  const openSel = document.activeElement && document.activeElement.id === 'remote-goto';
  if (openSel) { remote.pendingPaint = true; return; }
  remote.pendingPaint = false;
  const rest = document.getElementById('remote-rest');
  const [topHtml, restHtml] = remoteBody().split('<!--rest-->');
  box.innerHTML = topHtml;
  if (rest) rest.innerHTML = restHtml || '';
  const all = (sel) => [...box.querySelectorAll(sel), ...(rest ? rest.querySelectorAll(sel) : [])];
  const one = (sel) => box.querySelector(sel) || (rest && rest.querySelector(sel));
  const vbox = document.getElementById('gala-body');
  if (vbox) {
    const show = !!remote.pin;
    const pid = remote.row ? remote.row.poll_id : null;
    if (show && (vbox.hidden || vbox.dataset.pid !== String(pid))) { vbox.hidden = false; vbox.dataset.pid = String(pid); paintGala(); }
    else if (!show) vbox.hidden = true;
  }
  const form = box.querySelector('#remote-pin-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = box.querySelector('#remote-pin').value.trim();
      if (!pin) return;
      remote.checking = true; remote.pinErr = ''; paintRemote();
      try {
        await loadSupabase();
        const { data, error } = await sbClient.rpc('regia_check', { p_key: pin });
        if (error || data !== true) throw new Error('pin');
        remote.pin = pin; setPin(pin);
        remote.checking = false; paintRemote();
        remoteStart();
      } catch (err) {
        remote.checking = false; remote.pinErr = 'PIN sbagliato. Riprova tra qualche secondo.'; paintRemote();
      }
    });
    const input = box.querySelector('#remote-pin'); if (input) input.focus();
  }
  const sel = box.querySelector('#remote-goto');
  if (sel) {
    sel.addEventListener('change', async () => {
      const n = +sel.value;
      sel.blur();
      if (navigator.vibrate) navigator.vibrate(15);
      try { await remoteCall('regia_cmd', { p_cmd: 'goto:' + n }); } catch (e) { remote.error = true; }
      paintRemote();
    });
    sel.addEventListener('blur', () => { if (remote.pendingPaint) setTimeout(paintRemote, 0); });
  }
  const retry = box.querySelector('#remote-retry');
  if (retry) retry.addEventListener('click', () => { remote.error = false; paintRemote(); remoteReload(); });
  all('[data-cmd]').forEach((b) => b.addEventListener('click', async () => {
    b.classList.add('sent');
    setTimeout(() => b.classList.remove('sent'), 300);
    if (navigator.vibrate) navigator.vibrate(15);
    try {
      const ok = await remoteCall('regia_cmd', { p_cmd: b.dataset.cmd });
      if (ok === false) { remote.pin = ''; setPin(''); remote.pinErr = 'Il PIN non è più valido.'; paintRemote(); }
    } catch (e) { remote.error = true; paintRemote(); }
  }));
  all('[data-poll]').forEach((b) => b.addEventListener('click', async () => {
    const act = b.dataset.poll;
    if (!remote.poll) return;
    if (act === 'reset' && !window.confirm('Azzero tutti i voti di questa votazione? Non si può annullare.')) return;
    remote.busy = true; paintRemote();
    try { await remoteCall('regia_' + act, { p_poll: remote.poll.id }); } catch (e) { /* lo stato si riallinea sotto */ }
    remote.busy = false;
    await remoteReload();
  }));
  all('[data-free]').forEach((b) => b.addEventListener('click', async () => {
    const n = b.dataset.free;
    if (remote.confirmFree !== n) { remote.confirmFree = n; paintRemote(); setTimeout(() => { if (remote.confirmFree === n) { remote.confirmFree = ''; paintRemote(); } }, 4000); return; }
    remote.confirmFree = '';
    try { await remoteCall('regia_unclaim', { p_voter: n }); } catch (e) { /* si riallinea sotto */ }
    await remoteReload();
  }));
  const fix = one('#remote-fix');
  if (fix) fix.addEventListener('click', async () => {
    if (!window.confirm('Sistemo tutto? Tutti i nomi vengono liberati e ognuno dovrà risceglierlo. I voti restano.')) return;
    remote.busy = true; paintRemote();
    try { await remoteCall('regia_fix', {}); } catch (e) { /* si riallinea sotto */ }
    remote.busy = false;
    gala.changing = false;
    await remoteReload();
  });
  const out = one('#remote-logout');
  if (out) out.addEventListener('click', () => { remote.pin = ''; setPin(''); paintRemote(); });
}

let remoteReload = () => Promise.resolve();
let remoteStart = () => {};

function renderTelecomando() {
  $content.innerHTML = `
    ${backLink('#utility', 'Utility')}
    <div class="title-block"><h1>Telecomando</h1><p class="muted">Regia della presentazione del Galà</p></div>
    <div id="remote-body" class="remote-body remote-neutral"></div>
    <div id="gala-body" class="gala-body remote-vote" hidden></div>
    <div id="remote-rest" class="remote-body remote-neutral"></div>`;
  gala.compact = true; gala.changing = false; gala.msg = '';
  remote.pin = getPin();
  remote.row = null; remote.pinErr = ''; remote.confirmReset = false;

  let channel = null;
  let alive = true;
  // Anche chi tiene il telecomando vota: la scheda col suo nome sta sotto i comandi della slide, con i colori dell'app.
  const galaReload = () => galaFetch().then(() => alive && paintGala()).catch(() => { if (alive) { gala.error = true; paintGala(); } });
  // Presenza: anche chi tiene il telecomando si accende sulla copertina "tirate fuori il telefono".
  const joinPresence = () => {
    if (presence || !sbClient || !alive) return;
    presence = sbClient.channel('gala-presenza', { config: { presence: { key: 'app-' + deviceId() } } });
    presence.subscribe((status) => { if (status === 'SUBSCRIBED') trackMe(); });
  };
  remoteReload = () => {
    if (remote.pin) galaReload().then(joinPresence);
    return remoteFetch().then(() => alive && paintRemote()).catch(() => { if (alive) { remote.error = true; paintRemote(); } });
  };
  remoteStart = () => {
    remoteReload().then(() => {
      if (!alive || !sbClient || channel) return;
      channel = sbClient.channel('remote-' + Date.now())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'gala_remote' }, remoteReload)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'polls' }, remoteReload)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'votes' }, remoteReload)
        .subscribe();
    });
  };
  paintRemote();
  if (remote.pin) remoteStart();
  const tick = setInterval(() => { if (remote.pin && remote.row && !remote.busy && !document.querySelector('#remote-pin:focus')) paintRemote(); }, 10000);
  const onVisible = () => { if (document.visibilityState === 'visible' && remote.pin) remoteReload(); };
  document.addEventListener('visibilitychange', onVisible);
  pageCleanup = () => {
    alive = false;
    clearInterval(tick);
    document.removeEventListener('visibilitychange', onVisible);
    if (channel && sbClient) sbClient.removeChannel(channel);
    if (presence && sbClient) { sbClient.removeChannel(presence); presence = null; }
  };
}

function renderRegolamento() {
  $content.innerHTML = `
    ${backLink('#utility', 'Utility')}
    <div class="title-block"><h1>Regolamento</h1><p class="muted">MXLV, edizione 2026</p></div>

    <section class="stat-grid two" aria-label="Regole in breve">
      <div class="card quick"><span class="quick-num">25 km</span><span class="label">da Piazza Grande, su strada</span></div>
      <div class="card quick"><span class="quick-num">25€</span><span class="label">a testa, 30€ Cena Stirata</span></div>
      <div class="card quick"><span class="quick-num">20:00-01:00</span><span class="label">inizio e fine attività</span></div>
      <div class="card quick"><span class="quick-num">20 min</span><span class="label">ritardo massimo, poi ❌</span></div>
    </section>

    <section class="rules">
      ${RULES.map((a) => {
        const open = ruleState.open === a.num;
        return `<div class="card rule">
          <button type="button" class="rule-head" data-rule="${a.num}" aria-expanded="${open}" aria-controls="rule-${a.num}">
            <span class="rule-num">ART.${a.num}</span>
            <span class="rule-title">${esc(a.title)}</span>
            <span class="rule-chev${open ? ' open' : ''}">${icons.chevronDown}</span>
          </button>
          <div class="rule-body" id="rule-${a.num}" ${open ? '' : 'hidden'}>
            ${a.groups.map((g) => `<div class="rule-group">
              ${g.title ? `<span class="rule-gtitle">${esc(g.title)}</span>` : ''}
              ${g.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
            </div>`).join('')}
            ${a.link ? `<a class="btn-ghost accent" href="${REGISTRO_URL}" target="_blank" rel="noopener">Apri il registro ${icons.external}</a>` : ''}
            <a class="btn-ghost" href="${waLink(`Proposta di modifica al regolamento MXLV, Art. ${a.num} (${a.title}): `)}" target="_blank" rel="noopener">${icons.pencil}Proponi modifica</a>
          </div>
        </div>`;
      }).join('')}
    </section>

    <a class="btn-primary" href="${waLink('Proposta di nuova regola MXLV: ')}" target="_blank" rel="noopener">${icons.plus}Proponi una nuova regola</a>
    <p class="muted small center">Si apre WhatsApp con il messaggio pronto da mandare nel gruppo.</p>`;

  $content.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => {
    const n = +b.dataset.rule;
    ruleState.open = ruleState.open === n ? null : n;
    render();
  }));
}

// =====================================================================
// Classifica secretata fino al Galà: sfocata, si apre con la password.
// Nel repo c'e' solo l'impronta SHA-256 della password, non la password.
// Dopo la fine del Galà (GALA_END) si sblocca da sola per tutti.
// =====================================================================

const LOCK_HASH = 'de1bc151d58836684c5dc3c719d9649ab7e4e47ec00dd9fc33870267e932de33';
const LOCK_KEY = 'mxlv-classifica-sbloccata';

function clsLocked() {
  if (new Date() >= GALA_END) return false;
  try { return localStorage.getItem(LOCK_KEY) !== LOCK_HASH; } catch { return true; }
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function shuffle(a) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

function startLockTimer() {
  const cd = document.getElementById('lock-cd');
  if (!cd) return;
  const tick = () => {
    const ms = GALA_AT - new Date();
    if (ms <= 0) { cd.innerHTML = '<span class="lock-live">Il Galà è iniziato</span>'; return; }
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    cd.innerHTML = [[d, 'G'], [pad(h), 'H'], [pad(m), 'M'], [pad(sec), 'S']].map(([v, u]) => `<span class="lock-num">${v}</span><span class="lock-unit">${u}</span>`).join('');
    cd.setAttribute('aria-label', `Mancano ${d} giorni, ${h} ore e ${m} minuti al Galà`);
  };
  tick();
  countdownTimer = setInterval(() => { if (!document.getElementById('lock-cd')) { clearInterval(countdownTimer); return; } tick(); }, 1000);
}

function renderLock(data) {
  // Dietro la sfocatura ci sono le facce in ordine casuale e numeri finti: niente spoiler nemmeno a strizzare gli occhi.
  const people = shuffle(data && data.roster && data.roster.length ? data.roster : Array.from({ length: 9 }, (_, i) => String(i)));
  const face = (n) => (data && data.roster && data.roster.includes(n) ? avatar(n) : '<span class="initials">?</span>');
  const pod = (n, cls, pos) => `<div class="pod ${cls}">${face(n)}<span class="name">?????</span><span class="ar">??,?%</span><div class="block">${pos}</div></div>`;
  const rows = people.slice(3).map((n, i) => `
    <div class="row"><div class="col-pos"><span class="pos">${i + 4}</span></div>
      <div class="col-name">${face(n)}<div class="who"><span class="name">??????? ?????</span><span class="sub">?? presenze</span></div></div>
      <span class="col-ar">??,?%</span></div>`).join('');

  $content.innerHTML = `
    <div class="title-block"><h1>Classifica</h1><p class="muted">Secretata fino al Gran Galà</p></div>
    <div class="lock-wrap">
      <div class="lock-ghost" aria-hidden="true">
        <section class="podium">${pod(people[1], 'second', 2)}${pod(people[0], 'first', 1)}${pod(people[2], 'third', 3)}</section>
        <section class="list">${rows}</section>
      </div>
      <section class="lock-card" aria-labelledby="lock-title">
        <div class="lock-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg></div>
        <span class="lock-kicker">Top secret</span>
        <h2 class="lock-title" id="lock-title">Il verdetto si svela al Galà</h2>
        <p class="lock-text">La stagione è chiusa, la classifica pure. Si apre il 23 dicembre al MISHA, davanti a tutti.</p>
        <div class="lock-cd" id="lock-cd" role="timer"></div>
        <form class="lock-form" id="lock-form" autocomplete="off">
          <input class="lock-input" id="lock-pass" type="password" placeholder="Password" aria-label="Password" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
          <button class="lock-btn" type="submit">Sblocca</button>
        </form>
        <p class="lock-err" id="lock-err" role="alert"></p>
      </section>
    </div>`;

  startLockTimer();

  const form = document.getElementById('lock-form');
  const input = document.getElementById('lock-pass');
  const err = document.getElementById('lock-err');
  const card = $content.querySelector('.lock-card');
  const fails = ['Password sbagliata.', 'Ancora no.', 'Neanche.', 'Fidati, aspetta il 23.', 'Ok, ci stai provando davvero.'];
  let tries = 0;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const guess = input.value.trim().toLowerCase();
    if (!guess) return;
    let h = '';
    try { h = await sha256(guess); } catch { /* crypto non disponibile */ }
    if (h === LOCK_HASH) {
      try { localStorage.setItem(LOCK_KEY, LOCK_HASH); } catch { /* modalita' privata: vale solo finche' resti qui */ }
      unlockedNow = true;
      input.blur();
      render();
      return;
    }
    err.textContent = fails[Math.min(tries++, fails.length - 1)];
    input.value = '';
    card.classList.remove('ga-shake'); void card.offsetWidth; card.classList.add('ga-shake');
    try { navigator.vibrate && navigator.vibrate([200, 80, 200]); } catch { /* niente */ }
  });
}
let unlockedNow = false;

// =====================================================================
// Navigazione e stato
// =====================================================================

// Ogni rotta indica la sua scheda nella barra in basso.
const ROUTES = {
  mercoledi: { tab: 'mercoledi', view: renderMercoledi, title: 'Mercoledì' },
  classifica: { tab: 'classifica', view: renderClassifica, title: 'Classifica' },
  calendario: { tab: 'calendario', view: renderCalendario, title: 'Calendario' },
  utility: { tab: 'utility', view: renderUtility, title: 'Utility', static: true },
  regolamento: { tab: 'utility', view: renderRegolamento, title: 'Regolamento', static: true },
  gala: { tab: 'utility', view: renderGala, title: 'Gran Galà', static: true },
  telecomando: { tab: 'utility', view: renderTelecomando, title: 'Telecomando', static: true },
  profilo: { tab: 'classifica', view: renderProfilo, title: 'Profilo' },
  serata: { tab: 'calendario', view: renderSerata, title: 'Serata' }
};
let state = { data: null, stale: false, error: null };
let inAppNavs = 0;

function currentRoute() {
  let [name, arg] = location.hash.slice(1).split('/');
  if (name === 'storico') { name = 'calendario'; calState.view = 'past'; }
  return ROUTES[name] ? { name, arg: decodeURIComponent(arg || ''), ...ROUTES[name] } : { name: 'mercoledi', arg: '', ...ROUTES.mercoledi };
}

function render() {
  clearInterval(countdownTimer);
  if (figurinaCleanup) { figurinaCleanup(); figurinaCleanup = null; }
  if (pageCleanup) { pageCleanup(); pageCleanup = null; }
  const route = currentRoute();
  document.title = `MXLV - ${route.title}`;
  $tabs.forEach((a) => {
    const on = a.dataset.view === route.tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  paintGalaAlert(route);
  // Nella schermata Utility, al posto di Aggiorna c'è la scorciatoia per il Telecomando.
  const onUtil = route.name === 'utility';
  $refresh.hidden = onUtil;
  document.getElementById('remote-link').hidden = !onUtil;

  if (route.tab === 'classifica' && clsLocked() && !unlockedNow) {
    // Gia' a schermo: non ridisegnare, se no si perde quello che stai scrivendo.
    if (!$content.querySelector('.lock-wrap')) { renderLock(state.data); }
    else startLockTimer();
    return;
  }

  if (route.static) { route.view(state.data, route.arg); return; }

  if (state.data) {
    route.view(state.data, route.arg);
    if (state.stale) {
      $content.insertAdjacentHTML('afterbegin', `<p class="stale">Dati salvati il ${new Date(state.data.fetchedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}, non riesco ad aggiornarli adesso.</p>`);
    }
  } else if (state.error) {
    $content.innerHTML = `<div class="title-block"><h1>${esc(route.title)}</h1></div>
    <div class="note">
      <span>Non riesco a leggere il foglio in questo momento. Controlla la connessione e riprova.</span>
      <button type="button" id="retry">Riprova</button>
    </div>`;
    document.getElementById('retry').addEventListener('click', refresh);
  }
}

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY));
    return c && Array.isArray(c.nights) ? c : null;
  } catch { return null; }
}
function writeCache(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* spazio pieno o modalita' privata */ }
}

// =====================================================================
// Alert Galà: banner rosso fino al 23/12 e popup "sei sicuro?" sulla X
// Non si salva niente: a ogni apertura dell'app il banner ricompare.
// =====================================================================

const GALA_AT = new Date(2026, 11, 23, 20, 0);   // 23 dicembre, ore 20:00
const GALA_END = new Date(2026, 11, 24, 1, 0);   // sparisce all'1:00 del 24
const GALA_ICS = 'gala/gala-misha-23-dicembre.ics';
const $galaAlert = document.getElementById('gala-alert');
let galaDismissed = false;
let galaHiddenAt = 0;

function galaWhen() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(2026, 11, 23) - today) / 86400000);
  if (days <= 0) return 'È STASERA';
  if (days === 1) return 'È DOMANI';
  return `MANCANO ${days} GIORNI`;
}

function paintGalaAlert(route) {
  if (!$galaAlert) return;
  const off = galaDismissed || new Date() >= GALA_END || route.name === 'gala' || route.name === 'telecomando';
  if (off) { $galaAlert.innerHTML = ''; return; }
  const full = route.name === 'mercoledi';
  $galaAlert.innerHTML = `
  <section class="ga ${full ? 'ga-full' : 'ga-mini'}" role="alert">
    <button class="ga-x" type="button" aria-label="Chiudi l'avviso">✕</button>
    <div class="ga-head"><span class="ga-siren" aria-hidden="true"></span>ALLARME GALÀ · ${galaWhen()}</div>
    ${full ? `
    <h2 class="ga-title">23 DICEMBRE<br>ORE 20:00<br>@ MISHA</h2>
    <p class="ga-text">Cena di Natale + Gran Galà dei Rembrandts. Tieniti libero. Non è un mercoledì qualsiasi: è IL mercoledì.</p>
    <div class="ga-actions">
      <a class="ga-cal" href="${GALA_ICS}">Segnalo in calendario</a>
    </div>` : `
    <a class="ga-line" href="#mercoledi">23/12 ore 20:00 @ MISHA · tieniti libero</a>`}
  </section>`;
  $galaAlert.querySelector('.ga-x').addEventListener('click', openGalaPopup);
}

function galaBuzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* niente */ } }

function openGalaPopup() {
  galaBuzz([120, 60, 120, 60, 240]);
  const box = document.createElement('div');
  box.className = 'ga-modal';
  box.innerHTML = `
  <div class="ga-card" role="alertdialog" aria-modal="true" aria-labelledby="ga-q">
    <div class="ga-head"><span class="ga-siren" aria-hidden="true"></span>ALT</div>
    <div class="ga-body"></div>
  </div>`;
  document.body.appendChild(box);
  document.body.classList.add('ga-lock');
  const card = box.querySelector('.ga-card');
  const body = box.querySelector('.ga-body');
  const close = () => { box.remove(); document.body.classList.remove('ga-lock'); };
  const shake = () => { card.classList.remove('ga-shake'); void card.offsetWidth; card.classList.add('ga-shake'); galaBuzz([200, 80, 200]); };

  // 1) Sei sicuro? Il "Sì" scappa tre volte prima di farsi premere
  const step1 = () => {
    body.innerHTML = `
      <h2 id="ga-q" class="ga-q">Ehi. Dove cazzo vai?</h2>
      <p class="ga-text">Sei sicuro di aver capito?</p>
      <p class="ga-taunt" aria-live="polite"></p>
      <div class="ga-arena">
        <button type="button" class="ga-yes">Sì, ho capito</button>
        <button type="button" class="ga-no">No, scusa</button>
      </div>`;
    const yes = body.querySelector('.ga-yes');
    const arena = body.querySelector('.ga-arena');
    const taunt = body.querySelector('.ga-taunt');
    const TAUNTS = ['Troppo lento.', 'Ritenta, campione.', 'Va bene, va bene. Premilo.'];
    let escapes = 0;
    const flee = (e) => {
      if (escapes >= 3) return;
      e.preventDefault();
      const a = arena.getBoundingClientRect();
      const b = yes.getBoundingClientRect();
      const maxX = Math.max(0, a.width - b.width);
      const maxY = Math.max(0, a.height - b.height);
      const cur = { x: b.left - a.left, y: b.top - a.top };
      let x, y, n = 0;
      do { x = Math.random() * maxX; y = Math.random() * maxY; n++; }
      while (n < 20 && Math.hypot(x - cur.x, y - cur.y) < Math.min(maxX, 140));
      yes.classList.add('ga-run');
      yes.style.left = `${x}px`;
      yes.style.top = `${y}px`;
      taunt.textContent = TAUNTS[escapes];
      escapes++;
      galaBuzz(40);
    };
    yes.addEventListener('pointerdown', flee);
    yes.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') flee(e); });
    yes.addEventListener('click', (e) => { if (escapes < 3) { e.preventDefault(); return; } step2(); });
    body.querySelector('.ga-no').addEventListener('click', () => {
      close();
      const s = $galaAlert.querySelector('.ga');
      if (s) { s.classList.remove('ga-shake'); void s.offsetWidth; s.classList.add('ga-shake'); }
    });
  };

  // 2) Quiz: se sbagli torni al banner, se indovini si chiude (fino alla prossima apertura)
  const step2 = () => {
    const opts = ['22 dicembre', '23 dicembre', '24 dicembre'].sort(() => Math.random() - 0.5);
    body.innerHTML = `
      <h2 id="ga-q" class="ga-q">Allora dimmi: quando è il Galà?</h2>
      <p class="ga-text">Una risposta. Senza guardare.</p>
      <div class="ga-quiz">${opts.map((o) => `<button type="button" data-a="${o}">${o}</button>`).join('')}</div>`;
    body.querySelectorAll('.ga-quiz button').forEach((btn) => btn.addEventListener('click', () => {
      if (btn.dataset.a === '23 dicembre') {
        body.innerHTML = `
          <h2 id="ga-q" class="ga-q ga-ok">Ok. Ti credo.</h2>
          <p class="ga-text">Per stavolta. 23 dicembre, ore 20:00, al MISHA. Se non ti presenti ti veniamo a prendere.</p>
          <div class="ga-actions"><button type="button" class="ga-done">Ricevuto</button></div>`;
        body.querySelector('.ga-done').addEventListener('click', () => {
          close();
          galaDismissed = true;
          $galaAlert.innerHTML = '';
        });
      } else {
        shake();
        body.innerHTML = `
          <h2 id="ga-q" class="ga-q">${btn.dataset.a.slice(0, 2)}?! MA SEI SERIO?</h2>
          <p class="ga-text">Ecco perché esiste questo avviso. Torna su e rileggi. Lentamente.</p>
          <div class="ga-actions"><button type="button" class="ga-done">Scusa, rileggo</button></div>`;
        body.querySelector('.ga-done').addEventListener('click', close);
      }
    }));
  };

  step1();
}

// Se l'app torna in primo piano dopo un po' (10 minuti) conta come una nuova apertura
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { galaHiddenAt = Date.now(); return; }
  if (galaDismissed && galaHiddenAt && Date.now() - galaHiddenAt > 10 * 60 * 1000) {
    galaDismissed = false;
    paintGalaAlert(currentRoute());
  }
});

let loading = false;
// =====================================================================
// Easter egg: tira giù dall'alto e piovono ✅ ❌ ✈️ (e intanto aggiorna)
// =====================================================================

const RAIN = ['✅', '✅', '✅', '❌', '❌', '✈️'];
let rainAt = 0;

function emojiRain() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'rain';
  box.setAttribute('aria-hidden', 'true');
  document.body.appendChild(box);
  const W = window.innerWidth, H = window.innerHeight;
  let longest = 0;
  for (let i = 0; i < 70; i++) {
    const el = document.createElement('span');
    el.textContent = RAIN[Math.floor(Math.random() * RAIN.length)];
    const size = 20 + Math.random() * 22;
    el.style.fontSize = size + 'px';
    box.appendChild(el);
    // Esplode dall'alto al centro, poi ricade a cascata
    const x0 = W / 2 + (Math.random() - 0.5) * 60;
    const peakX = x0 + (Math.random() - 0.5) * W * 1.1;
    const peakY = 40 + Math.random() * H * 0.25;
    const endX = peakX + (Math.random() - 0.5) * 80;
    const spin = (Math.random() - 0.5) * 720;
    const dur = 1700 + Math.random() * 1300;
    const delay = Math.random() * 450;
    longest = Math.max(longest, dur + delay);
    el.animate([
      { transform: `translate(${x0}px, -40px) rotate(0deg) scale(.4)`, opacity: 0 },
      { transform: `translate(${peakX}px, ${peakY}px) rotate(${spin * 0.3}deg) scale(1)`, opacity: 1, offset: 0.22, easing: 'ease-in' },
      { transform: `translate(${endX}px, ${H + 60}px) rotate(${spin}deg) scale(1)`, opacity: 1 }
    ], { duration: dur, delay, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' });
  }
  setTimeout(() => box.remove(), longest + 100);
}

(() => {
  let startY = null, pulled = 0;
  const PULL = 110;
  const hint = document.createElement('div');
  hint.className = 'pull-hint';
  hint.setAttribute('aria-hidden', 'true');
  document.body.appendChild(hint);
  const showHint = (d) => {
    if (d <= 30) { hint.classList.remove('show', 'ready'); return; }
    const ready = d > PULL;
    hint.textContent = ready ? 'Lascia per aggiornare' : 'Tira per aggiornare';
    hint.classList.add('show');
    hint.classList.toggle('ready', ready);
  };
  window.addEventListener('touchstart', (e) => {
    if (window.scrollY > 0 || e.touches.length !== 1 || e.target.closest('.fig, input')) { startY = null; return; }
    startY = e.touches[0].clientY; pulled = 0;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    pulled = e.touches[0].clientY - startY;
    showHint(window.scrollY <= 0 ? pulled : 0);
  }, { passive: true });
  window.addEventListener('touchend', () => {
    showHint(0);
    if (startY !== null && pulled > PULL && window.scrollY <= 0 && Date.now() - rainAt > 2500) {
      rainAt = Date.now();
      emojiRain();
      refresh();
    }
    startY = null; pulled = 0;
  }, { passive: true });
})();

async function refresh() {
  if (loading) return;
  loading = true;
  $refresh.classList.add('spinning');
  try {
    const data = await loadData();
    writeCache(data);
    state = { data, stale: false, error: null };
  } catch (err) {
    console.error(err);
    const cached = readCache();
    state = cached ? { data: cached, stale: true, error: null } : { data: null, stale: false, error: err };
  } finally {
    loading = false;
    $refresh.classList.remove('spinning');
    render();
  }
}

// "Indietro" torna alla schermata precedente se si e' arrivati da dentro l'app,
// altrimenti va alla scheda di riferimento.
document.addEventListener('click', (e) => {
  const cal = e.target.closest('a[data-cal]');
  if (cal) calState.view = cal.dataset.cal;
  const a = e.target.closest('a[data-back]');
  if (a && inAppNavs > 0) { e.preventDefault(); history.back(); }
});

// Su iPhone, passando da una lista lunga a una pagina corta, Safari a volte
// ignora il ritorno in cima e lascia la pagina spostata: lo ripetiamo.
// Su iPhone gli stati premuti (:active) funzionano solo se la pagina ascolta il tocco.
document.addEventListener('touchstart', () => {}, { passive: true });

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const toTop = () => { window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; };
window.addEventListener('hashchange', () => {
  inAppNavs++;
  toTop();
  render();
  toTop();
  requestAnimationFrame(() => { toTop(); setTimeout(toTop, 60); });
});
$refresh.addEventListener('click', refresh);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});

const cached = readCache();
if (cached) state.data = cached;
render();
refresh();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
}
