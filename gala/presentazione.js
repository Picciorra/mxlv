// Gran Galà MXLV: motore della presentazione.
// Le slide sono definite in SLIDES. Ogni slide ha un titolo (lo vede anche il telecomando),
// un numero di step (click dentro la stessa slide) e una funzione che la disegna.
// Telecomando e votazioni passano da Supabase: serve il PIN regia, inserito all'avvio.
(() => {
  'use strict';

  const SB_URL = 'https://kzxufyulcxsocvtdvget.supabase.co';
  const SB_KEY = 'sb_publishable_f046qLhQ1n5Wqu3DKkwGDA_1kFCdSc_';
    const PIN_STORE = 'mxlv-regia-pin';
  const POS_STORE = 'mxlv-gala-pos';
  
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const firstName = (n) => n.split(' ')[0];
  const slug = (n) => firstName(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const initials = (n) => n.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const avatar = (name) => `<img src="img/foto/${slug(name)}.jpg?v=2" alt="" onerror="this.outerHTML='<span class=&quot;initials&quot;>${esc(initials(name))}</span>'">`;
  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* niente */ } }
  };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // I 10 del registro, per le votazioni con i nomi (es. MVP)
  const REMBRANDTS = ['Simone', 'Gianluca', 'Fabrizio', 'Filippo', 'Davide', 'Mattia', 'Elia', 'Giacomo', 'Lorenzo', 'Cesare'];

  // ===================================================================
  // Slide
  // ===================================================================

  // Ogni testo con data-edit="slide.campo" si può riscrivere dalla modalità modifica.
  const E = (id, html, tag = 'span', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-edit="${id}">${html}</${tag}>`;

    const cover = (id, eyebrow = 'Rembrandts presents', extra = '') => () => `<div class="glow" aria-hidden="true"></div>
    <div class="inner">
      ${extra}
      ${E(id + '.eyebrow', eyebrow, 'div', 'eyebrow')}
      <div>
        <h1>${E(id + '.titolo', 'Gran Galà')}<span class="l2" data-edit="${id}.titolo2">MXLV 2026</span></h1>
        <div class="sub">${E(id + '.sub1', 'Mercoledì x la Vita')}<span class="dot" aria-hidden="true"></span>${E(id + '.sub2', '23 dicembre 2026')}</div>
      </div>
    </div>`;

  const divider = (id, num, title) => () => `<div class="inner">${num ? E(id + '.num', esc(num), 'div', 'num') : ''}${E(id + '.titolo', esc(title), 'h2')}<div class="bar"></div></div>`;

  const todo = (id, act, title, note) => () => `<div class="inner">
    ${E(id + '.eyebrow', esc(act), 'div', 'eyebrow accent')}
    ${E(id + '.titolo', esc(title), 'h2')}
    <span class="tag">Da preparare</span>
    ${note ? E(id + '.nota', esc(note), 'p') : ''}
  </div>`;

  const video = (src, label) => () => `<video src="${src}" playsinline preload="auto"></video>
    <div class="missing" hidden><b>${esc(label)}</b><span>Manca il file video: va caricato in <code>${esc(src)}</code></span></div>`;

  // Verdetto a voce (chi risponde non è nell'app): clic o tasto S = Sì, tasto N = No.
  const verdict = (id, eyebrow, q, sub, opts) => () => `<div class="inner">
      <div class="vote-head"><span class="live"><span class="ldot" aria-hidden="true"></span><span class="live-txt">${esc(sub)}</span></span></div>
      <div class="q-block">${E(id + '.eyebrow', esc(eyebrow), 'div', 'q-tag')}${E(id + '.domanda', esc(q), 'h2', 'question')}</div>
      <div class="opts verdict-opts">${opts.map((o, i) => `<div class="opt" data-i="${i}"><div class="bar"></div><span class="lbl">${esc(o)}</span><span class="win-badge">${i === 0 ? 'Benvenuto' : 'Niente da fare'}</span></div>`).join('')}</div>
      <div class="vote-foot"><div></div><div class="vote-note"></div></div>
    </div>
    <canvas class="fx" width="1920" height="1080" aria-hidden="true"></canvas>`;

  const FIN = window.GALA_FINALE({ E, esc, avatar });

  const ATTO2 = window.GALA_ATTO2 ? window.GALA_ATTO2({ E, esc, avatar }) : [];

  const SLIDES = [
    // Sezione: Apertura
    { id: 'copertina', title: 'Copertina', kind: 'cover', render: cover('copertina') },
    { id: 'inno', title: 'Inno ufficiale', kind: 'video', black: true, video: true, render: video('gala/media/inno.mp4', 'Inno ufficiale') },
    { id: 'brindisi', title: 'Brindisi ai Rembrandts', kind: 'cover', render: cover('brindisi', 'Brindisi ai Rembrandts', '<div class="cheers" aria-hidden="true"><span>🥂</span><span>🍾</span><span>🥂</span></div>') },

    // Sezione: La stagione
    { id: 'atto2', title: 'La stagione', kind: 'divider', render: divider('atto2', '', 'La stagione') },
    ...ATTO2.filter((s) => !s.late),

    // Sezione: L'app
    { id: 'novita', title: 'La grande novità', kind: 'keynote', black: true, steps: 3, render: () => `
      <div class="lines">
        <p class="kl small" data-at="1" data-edit="novita.riga1">Prima di andare avanti.</p>
        <p class="kl" data-at="2" data-edit="novita.riga2">Quest'anno c'è stata <em>una grande novità</em>.</p>
      </div>
      <div class="mystery" data-at="3" aria-hidden="true"><span>?</span></div>
      <div class="mystery-cap" data-at="3" data-edit="novita.didascalia">Spegnete le luci</div>` },
    { id: 'showcase', title: 'Video dell\'app MXLV', kind: 'video', black: true, video: true, render: video('gala/media/app-showcase.mp4', 'L\'app MXLV') },
    { id: 'comevota', title: 'Come si vota', kind: 'howto', render: () => `<div class="inner">
      <div>
        ${E('comevota.titolo', 'Tirate fuori il telefono', 'h2')}
        <ol>
          <li>${E('comevota.passo1', 'Apri l\'app MXLV, <b>Utility</b>, <b>Gran Galà</b>')}</li>
          <li>${E('comevota.passo2', 'Scegli il tuo nome, una volta sola')}</li>
          <li>${E('comevota.passo3', 'Quando compare la domanda, vota')}</li>
        </ol>
      </div>
      <div class="room">
        <div class="room-faces" data-room></div>
        <div class="room-label"><span class="room-count" data-room-count></span>${E('comevota.collegati', 'collegati')}</div>
      </div>
    </div>` },
    { id: 'prova', title: 'Votazione di prova', kind: 'poll', poll: { q: 'Siete pronti a votare?', options: ['Sì', 'Sì, ma ho già bevuto', 'Non ho capito niente'] } },
    { id: 'regolamento', title: 'Votazioni sul regolamento', kind: 'divider', render: () => divider('regolamento', 'Si vota', 'Il regolamento 2027')().replace('<div class="bar"></div>', `<div class="bar"></div><div class="div-audio">${window.GALA_AUDIO.btn('regolamento', 'Mercoledì nessuno scherza')}</div>`), onEnter: (el) => window.GALA_AUDIO.bind(el) },
    { id: 'malese', title: 'Fuori Malese? (vota solo Gianluca)', kind: 'poll', only: 'Gianluca', good: 1, poll: { q: 'Fuori Malese?', options: ['Sì, fuori', 'No, resto'], tag: 'Il caso Malese', e: '🚪', ctx: 'Vota solo Gianluca. Se dice sì, scattano le conseguenze:', cons: ['Tolto dalla turnazione', 'Odiato a buco da tutti', 'Vietato partecipare alle serate'] } },
    { id: 'peppe', title: 'Dentro Peppe? (vota solo Peppe)', kind: 'poll', only: 'Peppe', good: 0, poll: { q: 'Dentro Peppe?', options: ['Sì, dentro', 'No, resto fuori'], tag: 'Il caso Peppe', e: '🚪', ctx: 'Vota solo Peppe, dal suo telefono.' } },
    { id: 'reg1', title: 'Regolamento: Presenza', kind: 'poll', poll: { q: 'Quanto devi restare perché valga la presenza?', options: ['Basta farsi vedere', 'Almeno un\'ora', 'Almeno metà attività', 'Decide chi chiama'], tag: 'Presenza', e: '⏱️', ctx: 'Oggi non c\'è nessuna regola: uno arriva, saluta e va via dopo 5 minuti. È ✅?' } },
    { id: 'reg2', title: 'Regolamento: Salute', kind: 'poll', poll: { q: 'Sei presente ma non puoi fare l\'attività: vale ✅?', options: ['Sì, conta esserci', 'Sì, ma solo con un motivo di salute', 'No, è ❌'], tag: 'Salute', e: '🩼', ctx: 'Esempio: infortunato a una serata di beach volley.' } },
    { id: 'reg3', title: 'Regolamento: Mister X', kind: 'poll', poll: { q: 'Mancano giocatori ma arrivano abbastanza Mister X: si gioca?', options: ['Si gioca', 'Si annulla', 'Decide chi chiama'], tag: 'Mister X', e: '🕵️', ctx: 'Oggi sotto i 3 Rembrandts la serata si annulla.' } },
    { id: 'reg4', title: 'Regolamento: Mister X', kind: 'poll', poll: { q: 'Mister X conta come giocatore per arrivare a 3?', options: ['Sì, sempre', 'Al massimo uno', 'No, contano solo i Rembrandts'], tag: 'Mister X', e: '🕵️' } },
    { id: 'reg5', title: 'Regolamento: Ritardo', kind: 'poll', poll: { q: 'Aggiungiamo un\'emoji per il ritardo?', options: ['Sì, nuova emoji ⏰', 'No, oltre i 15 minuti resta ❌', 'No, il ritardo non si punisce'], tag: 'Ritardo', e: '⏰', ctx: 'Oggi un ritardo oltre i 15 minuti vale ❌.' } },
    { id: 'reg6', title: 'Regolamento: Malattia', kind: 'poll', poll: { q: 'Aggiungiamo un\'emoji per la malattia?', options: ['Sì 🤒, con una prova', 'Sì 🤒, sulla parola', 'No, vale solo 🚑'], tag: 'Malattia', e: '🤒', ctx: 'Oggi 🚑 vale solo per ricoveri, ustioni gravi o fratture.' } },
    { id: 'reg7', title: 'Regolamento: Lavoro', kind: 'poll', poll: { q: 'Sveglia prestissimo per lavoro il giorno dopo: vale ✈️?', options: ['Sì, è lavoro', 'No, è ❌', 'Solo con una prova'], tag: 'Lavoro', e: '✈️' } },
    { id: 'reg8', title: 'Regolamento: Ritiro', kind: 'poll', poll: { q: 'Se qualcuno si ritira dal gioco, cosa succede?', options: ['Esce dal gruppo', 'Esce e si prende una penitenza personalizzata scelta dal gruppo', 'Viene rotto di mazzate'], tag: 'Ritiro', e: '🏳️' } },
    { id: 'reg10', title: 'Regolamento: Novità 2027', kind: 'poll', poll: { q: 'Nel 2027 conta anche chi vince l\'attività?', options: ['Sì, e si guadagnano bonus', 'Sì, ma con un premio a parte', 'No, conta solo esserci'], tag: 'Novità 2027', e: '🏆', ctx: 'Esempio: chi vince a basket o fa più punti a VR Zombie.' } },

    // Sezione: Rembrandt Awards
    { id: 'atto5', title: 'Rembrandt Awards', kind: 'divider', render: divider('atto5', '', 'Rembrandt Awards') },
    FIN.awards('awards1', 'Rembrandt Awards', 'Rembrandt Awards · senza premio', [
      { c: 'Sesso con ragazza morta' },
      { c: 'Ubriacone dell\'anno' },
      { c: 'Fumatore dell\'anno' },
      { c: 'Puttaniere dell\'anno' },
      { c: 'Violento dell\'anno' },
      { c: 'Stupratore dell\'anno' },
      { c: 'Il Blackatore dell\'anno' },
      { c: 'Il più Threesommato' }
    ]),
    { id: 'frociata', title: 'Award da votare: Top frociata', kind: 'poll', people: true, poll: { q: 'Top frociata dell\'anno', options: REMBRANDTS, tag: 'Rembrandt Awards · da votare', e: '🏳️‍🌈', ctx: 'In palio la Gay Card 🏳️‍🌈' } },
    FIN.awards('awards2', 'Rembrandt Awards', 'Rembrandt Awards · con premio', [
      { c: 'Fidanzato dell\'anno', prize: '🏆 Coppa', note: 'Dal 2027 si chiamerà Premio Emanuele Borghi', song: 'titanium' }
    ]),
    { id: 'topchiamata', title: 'Award da votare: Top chiamata', kind: 'poll', poll: { q: 'Top chiamata dell\'anno', options: ['Rap Battle @Red Lion', 'Escape Room Clown Decapitati', 'Basket @Corlo Arena', 'Corn Hole @Laguna Lou', 'VR Zombie', 'Lezione Aikido', 'SCAB Celtica'], tag: 'Rembrandt Awards · da votare', e: '📞', ctx: 'Qual è stata la serata più bella del 2026? In palio 2 giustificazioni 🟠 per il 2027 per chi l\'ha chiamata.' } },
    FIN.rap,
    { id: 'mvp', title: 'MVP della stagione', kind: 'poll', hideLive: true, people: true, poll: { q: 'Chi è l\'MVP della stagione?', options: REMBRANDTS, ctx: 'In palio l\'Arbre Magique 🌲' } },

    // Sezione: Premiazione
    { id: 'atto6', title: 'Premiazione', kind: 'divider', render: divider('atto6', '', 'La classifica') },
    FIN.premiazione,
    FIN.luci,
    FIN.podio,
    FIN.primo,
    ...ATTO2.filter((s) => s.late),

    // Sezione: Fioretti
    { id: 'atto7', title: 'Fioretti', kind: 'divider', render: divider('atto7', '', 'I fioretti') },
    FIN.scrivi,
    FIN.lettura,
    FIN.loop,
    FIN.ultima,
    FIN.programma,

    // Chiusura
    { id: 'riepilogo', title: 'Riepilogo delle votazioni', kind: 'recap', render: () => `<div class="inner">${E('riepilogo.eyebrow', 'Gran Galà 2026', 'div', 'eyebrow accent')}${E('riepilogo.titolo', 'Cosa abbiamo deciso', 'h2')}<div class="bento-view"><div class="bento-track" id="recap"></div></div></div>` },
    { id: 'chiusura', title: 'Chiusura', kind: 'end', render: () => `<div class="inner">${E('chiusura.eyebrow', 'Stagione 2026, chiusa', 'div', 'eyebrow accent')}<h2>${E('chiusura.riga1', 'Ci vediamo')}<br><span data-edit="chiusura.riga2">mercoledì.</span></h2>${E('chiusura.saluto', 'Buon Natale, Rembrandts.', 'p')}</div>` }
  ];
  SLIDES.forEach((s, i) => { s.index = i; s.steps = s.steps || (s.kind === 'poll' ? 1 : 0); });

  // ===================================================================
  // Stato e collegamento
  // ===================================================================

  const stage = document.getElementById('stage');
  const st = { i: 0, step: 0, pin: '', linked: false, active: false, sb: null, voters: [], polls: [], votes: [], lastSeq: null, el: null, texts: {}, editing: false, devs: new Map() };
  st.session = Math.random().toString(36).slice(2) + Date.now().toString(36);

  // Nome del dispositivo, per far sapere al telefono dove gira la presentazione
  function deviceLabel() {
    const ua = navigator.userAgent;
    const os = /iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1 ? 'iPad'
      : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
      : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows'
      : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Computer';
    const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'browser';
    return `${os}, ${br}`;
  }

  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `translate(-50%, -50%) scale(${s})`;
  }
  addEventListener('resize', fit); fit();

  const sb = () => st.sb || (st.sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null);
  const pollRow = (slide) => slide.poll && st.polls.find((p) => p.question === slide.poll.q);

  async function checkPin(pin) {
    const c = sb(); if (!c) return false;
    const { data, error } = await c.rpc('regia_check', { p_key: pin });
    return !error && data === true;
  }

  async function loadData() {
    const c = sb(); if (!c) return;
    const [v, p, vt, r, tx] = await Promise.all([
      c.from('voters').select('name').order('ord'),
      c.from('polls').select('id,question,options,status'),
      c.from('votes').select('poll_id,voter,choice'),
      c.from('gala_remote').select('seq').eq('id', 1).maybeSingle(),
      c.from('gala_texts').select('id,html')
    ]);
    if (!tx.error) st.texts = Object.fromEntries(tx.data.map((t) => [t.id, t.html]));
    if (!v.error) st.voters = v.data.map((x) => x.name);
    if (!p.error) st.polls = p.data;
    if (!vt.error) st.votes = vt.data;
    if (!r.error && r.data && st.lastSeq === null) st.lastSeq = r.data.seq;
  }

  // Le domande vivono nelle slide: quelle che mancano nel database vengono create all'avvio.
  async function syncPolls() {
    if (!st.linked) return;
    const missing = SLIDES.filter((s) => s.poll && !pollRow(s));
    for (const s of missing) {
      await sb().rpc('regia_create', { p_key: st.pin, p_question: s.poll.q, p_options: s.poll.options, p_ord: s.index });
    }
    if (missing.length) await loadData();
  }

  function subscribe() {
    const c = sb(); if (!c) return;
    c.channel('presentazione-' + Date.now())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'polls' }, onPolls)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'votes' }, onVotes)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'gala_remote' }, (e) => onRemote(e.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gala_texts' }, onTexts)
      .subscribe((status) => setLink(status === 'SUBSCRIBED' ? (st.active || !st.linked ? 'on' : '') : (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') ? 'err' : ''));
  }

  // Chi apre Gran Galà nell'app si accende nella slide 'Come si vota'
  function subscribePresence() {
    const c = sb(); if (!c) return;
    const ch = c.channel('gala-presenza', { config: { presence: { key: 'tv-' + st.session } } });
    ch.on('broadcast', { event: 'who' }, ({ payload: m }) => {
      if (!m || !m.dev) return;
      if (m.name) st.devs.set(m.dev, m.name); else st.devs.delete(m.dev);
      paintRoom(st.el);
    });
    ch.on('presence', { event: 'sync' }, () => {
      // Ogni telefono conta per un nome solo; chi si è collegato resta acceso anche se poi blocca il telefono.
      Object.values(ch.presenceState()).forEach((metas) => metas.forEach((m) => {
        if (!m || !m.dev) return;
        if (m.name) st.devs.set(m.dev, m.name); else st.devs.delete(m.dev);
      }));
      paintRoom(st.el);
    }).subscribe((status) => {
      // Il server manda la lista dei presenti solo a chi è a sua volta "presente": la TV si annuncia.
      if (status === 'SUBSCRIBED') ch.track({ tv: true }).catch(() => {});
    });
  }

  // Chi ha scelto il nome sul telefono (o ha riaperto l'app) nelle ultime ore si accende:
  // lo dice il database, quindi funziona anche se il telefono si blocca o la presenza in tempo reale non arriva.
  async function pollRoom() {
    const c = sb();
    if (!c || !st.el || !st.el.querySelector('[data-room]')) return;
    const { data, error } = await c.rpc('room_voters');
    if (error) return;
    st.room = (data || []).map((x) => (typeof x === 'string' ? x : x.room_voters));
    paintRoom(st.el);
  }
  setInterval(pollRoom, 2500);

  function paintRoom(root) {
    const box = root && root.querySelector('[data-room]');
    if (!box) return;
    const names = st.voters;
    box.closest('.room').hidden = !names.length;
    if (box.dataset.names !== names.join('|')) {
      box.dataset.names = names.join('|');
      box.innerHTML = names.map((n) => `<div class="room-face" data-n="${esc(n)}"><span class="rf-img">${avatar(n)}</span><span class="rf-name">${esc(firstName(n))}</span></div>`).join('');
    }
    let on = 0;
    const lit = new Set([...st.devs.values(), ...(st.room || [])]);
    box.querySelectorAll('.room-face').forEach((f) => { const on1 = lit.has(f.dataset.n); f.classList.toggle('on', on1); if (on1) on++; });
    const cnt = root.querySelector('[data-room-count]');
    if (cnt) cnt.textContent = `${on} su ${names.length}`;
    box.closest('.room').classList.toggle('full', on === names.length && on > 0);
  }

  async function onTexts() {
    const { data, error } = await sb().from('gala_texts').select('id,html');
    if (error) return;
    st.texts = Object.fromEntries(data.map((t) => [t.id, t.html]));
    if (st.el && !(document.activeElement && document.activeElement.isContentEditable)) applyTexts(st.el);
  }

  async function onPolls() {
    const { data, error } = await sb().from('polls').select('id,question,options,status');
    if (error) return;
    const cur = SLIDES[st.i];
    const before = pollRow(cur);
    st.polls = data;
    const after = pollRow(cur);
    if (cur.kind === 'poll') {
      if (before && after && before.status !== 'closed' && after.status === 'closed') { st.step = 1; paintPoll(); reveal(); }
      else if (after && after.status === 'open' && st.step === 1) { st.step = 0; }
      paintPoll();
      reportState();
    }
    if (cur.kind === 'recap') paintRecap();
  }
  async function onVotes() {
    const { data, error } = await sb().from('votes').select('poll_id,voter,choice');
    if (error) return;
    st.votes = data;
    const cur = SLIDES[st.i];
    if (cur.kind === 'poll') paintPoll();
    if (cur.kind === 'recap') paintRecap();
  }
  function onRemote(row) {
    if (!row) return;
    if (st.active && row.session && row.session !== st.session) loseControl(row.device);
    if (!st.active) { st.lastSeq = row.seq; return; }
    if (st.lastSeq === null) { st.lastSeq = row.seq; return; }
    if (row.seq <= st.lastSeq) return;
    st.lastSeq = row.seq;
    const cmd = row.cmd || '';
    if (cmd === 'next') next();
    else if (cmd === 'prev') prev();
    else if (cmd === 'first') go(0);
    else if (cmd.startsWith('goto:')) go(+cmd.slice(5));
    else if (cmd === 'muto') { if (window.GALA_MUTE) window.GALA_MUTE(); setTimeout(reportState, 400); }
    else if (cmd === 'audio') { if (window.GALA_TOGGLE) window.GALA_TOGGLE(); setTimeout(reportState, 600); }
    else if (cmd.startsWith('jingle:') && st.el) {
      const b = st.el.querySelector(`[data-jingle="${cmd.slice(7)}"]`);
      if (b && !b.classList.contains('missing')) b.click();
      setTimeout(reportState, 700);
    }
    else if (cmd === 'video' && st.el) {
      const v = st.el.querySelector('video:not([data-bg])');
      if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); }
      setTimeout(reportState, 400);
    }
    else if (cmd === 'ricarica') { st.devs.clear(); st.room = []; loadData().then(() => show(st.i, st.step, 0)).catch(() => {}); }
    else if ((cmd === 'si' || cmd === 'no') && SLIDES[st.i].isVerdict && st.el) { st.step = 1; pickVerdict(st.el, cmd); reportState(); }
    else if (['giusto', 'sbagliato', 'sigla'].includes(cmd) && SLIDES[st.i].onCmd && st.el) SLIDES[st.i].onCmd(st.el, cmd);
  }

  async function claim() {
    if (!st.linked) return;
    const { data, error } = await sb().rpc('regia_claim', { p_key: st.pin, p_session: st.session, p_device: deviceLabel() });
    if (error || data !== true) { setLink('err'); return; }
    st.active = true;
    document.getElementById('taken').hidden = true;
    reportState();
    sendSlides();
  }

  // Elenco delle slide per il selettore del telecomando: titolo e sezione.
  function sendSlides() {
    if (!st.linked || !st.active) return;
    const secs = typeof SEZIONI !== 'undefined' ? SEZIONI : [];
    const list = SLIDES.map((s, i) => { const sec = secs.filter((x) => x.k <= i).pop(); return { t: String(s.title || '').slice(0, 80), s: sec ? sec.name : '' }; });
    sb().rpc('regia_slides', { p_key: st.pin, p_session: st.session, p_slides: list }).then(() => {}, () => {});
  }

  function loseControl(device) {
    st.active = false;
    document.getElementById('taken-dev').textContent = device || 'un altro dispositivo';
    document.getElementById('taken').hidden = false;
    setLink('');
  }

  function reportState() {
    if (!st.linked || !st.active) return;
    const s = SLIDES[st.i];
    const n = SLIDES[st.i + 1];
    const row = pollRow(s);
    let title = s.title;
    if (s.steps) title += ` (${st.step}/${s.steps})`;
    // Tutto quello che si può toccare sulla slide va anche sul telecomando.
    const actions = [];
    if (st.el) {
      st.el.querySelectorAll('[data-jingle]').forEach((b) => {
        const l = b.querySelector('.jg-l');
        actions.push({ cmd: 'jingle:' + b.dataset.jingle, label: (l ? l.textContent : b.textContent).trim(), on: b.classList.contains('on') });
      });
      const v = st.el.querySelector('video:not([data-bg])');
      if (v) actions.push({ cmd: 'video', label: 'Video', on: !v.paused });
    }
    st.playing = !!(window.GALA_PLAYING && window.GALA_PLAYING());
    if (st.playing) actions.push({ cmd: 'audio', label: 'Musica', on: true });
    else if (window.GALA_CAN_RESUME && window.GALA_CAN_RESUME()) actions.push({ cmd: 'audio', label: 'Riprendi', on: false });
    sb().rpc('regia_state', { p_key: st.pin, p_session: st.session, p_slide: st.i, p_total: SLIDES.length, p_title: title, p_next: n ? n.title : 'Fine', p_poll: row ? row.id : null, p_actions: actions.length ? actions : null })
      .then(({ data, error }) => { if (!error && data === false && st.active) loseControl(''); }, () => {});
  }

  function setLink(cls) {
    const el = document.getElementById('hud-link');
    el.className = 'hud-link' + (cls ? ' ' + cls : '');
    el.title = cls === 'on' ? 'Collegata al telecomando' : cls === 'err' ? 'Collegamento perso' : 'Non collegata';
  }

  // ===================================================================
  // Testi modificabili
  // ===================================================================

  // Nei testi restano solo corsivo, grassetto e a capo.
  function clean(html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    const walk = (node) => [...node.childNodes].map((n) => {
      if (n.nodeType === 3) return esc(n.textContent);
      if (n.nodeType !== 1) return '';
      const tag = n.tagName.toLowerCase();
      if (tag === 'br') return '<br>';
      if (tag === 'em' || tag === 'i') return `<em>${walk(n)}</em>`;
      if (tag === 'b' || tag === 'strong') return `<b>${walk(n)}</b>`;
      if (tag === 'div' || tag === 'p') return '<br>' + walk(n);
      return walk(n);
    }).join('');
    return walk(t.content).replace(/^(<br>)+|(<br>)+$/g, '').replace(/&nbsp;|\u00a0/g, ' ').trim();
  }

  function applyTexts(root) {
    root.querySelectorAll('[data-edit]').forEach((el) => {
      if (el.dataset.default === undefined) el.dataset.default = el.innerHTML;
      const v = st.texts[el.dataset.edit];
      el.innerHTML = v !== undefined ? clean(v) : el.dataset.default;
    });
  }

  function makeEditable(root) {
    root.querySelectorAll('[data-edit]').forEach((el) => {
      el.contentEditable = st.editing ? 'true' : 'false';
      el.spellcheck = false;
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('focus', () => { el.dataset.before = el.innerHTML; });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.blur(); }
        if (e.key === 'Escape') { el.innerHTML = el.dataset.before; el.blur(); }
        e.stopPropagation();
      });
      el.addEventListener('blur', async () => {
        if (!st.editing || el.innerHTML === el.dataset.before) return;
        let html = clean(el.innerHTML);
        if (!html || html === clean(el.dataset.default)) html = '';
        el.innerHTML = html || el.dataset.default;
        if (html) st.texts[el.dataset.edit] = html; else delete st.texts[el.dataset.edit];
        toast('Salvataggio...');
        const { data, error } = await sb().rpc('regia_text', { p_key: st.pin, p_id: el.dataset.edit, p_html: html });
        toast(!error && data === true ? (html ? 'Salvato' : 'Tornato al testo originale') : 'Non salvato: controlla la connessione');
      });
    });
  }

  function setEditing(on) {
    if (on && !st.linked) { toast('Per modificare i testi serve il PIN: ricarica e inseriscilo'); return; }
    st.editing = on;
    document.body.classList.toggle('editing', on);
    document.getElementById('hud-edit').textContent = on ? 'Fine modifica' : 'Modifica testi';
    if (st.el) makeEditable(st.el);
    if (!on && document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
    if (on) toast('Clicca un testo per riscriverlo. Invio salva, Esc annulla, testo vuoto torna all\'originale.');
  }

  let toastTimer;
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ===================================================================
  // Vista d'insieme
  // ===================================================================

  const overview = document.getElementById('overview');
  function openOverview() {
    const grid = overview.querySelector('.ov-grid');
    grid.innerHTML = SLIDES.map((s, i) => `<button type="button" class="ov-card${i === st.i ? ' current' : ''}" data-i="${i}">
      <span class="ov-frame"><span class="ov-stage"><span class="slide in thumb ${s.kind}${s.kind === 'poll' || s.isVerdict ? ' vote' : ''}${s.black ? ' black' : ''}">${
        s.video ? `<span class="ov-video">Video: ${esc(s.title)}</span>` : s.kind === 'poll' ? renderPoll(s) : s.render()
      }</span></span></span>
      <span class="ov-label"><b>${i + 1}</b>${esc(s.title)}</span>
    </button>`).join('');
    grid.querySelectorAll('.thumb').forEach((t) => { applyTexts(t); paintRoom(t); t.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id')); });
    grid.querySelectorAll('.ov-card').forEach((b) => b.addEventListener('click', () => { closeOverview(); go(+b.dataset.i); }));
    overview.hidden = false;
    fitThumbs();
    const cur = grid.querySelector('.current'); if (cur) cur.scrollIntoView({ block: 'center' });
  }
  function fitThumbs() {
    overview.querySelectorAll('.ov-frame').forEach((f) => { f.firstElementChild.style.transform = `scale(${f.clientWidth / 1920})`; });
  }
  addEventListener('resize', () => { if (!overview.hidden) fitThumbs(); });
  function closeOverview() { overview.hidden = true; overview.querySelector('.ov-grid').innerHTML = ''; }
  document.getElementById('hud-ov').addEventListener('click', () => (overview.hidden ? openOverview() : closeOverview()));
  document.getElementById('ov-close').addEventListener('click', closeOverview);
  document.getElementById('hud-edit').addEventListener('click', () => setEditing(!st.editing));

  // ===================================================================
  // Votazioni
  // ===================================================================

  // Una votazione con "only" conta solo il voto di quella persona (per nome).
  const allowed = (s) => (s.only ? st.voters.filter((v) => firstName(v) === s.only) : st.voters);
  const votersOf = (s) => (s.only ? (allowed(s).length ? allowed(s) : [s.only]) : (st.voters.length ? st.voters : []));
  const totalOf = (s) => (s.only ? 1 : st.voters.length || 10);

  function renderPoll(s) {
    const many = s.poll.options.length > 5;
    const P = s.poll;
    return `<div class="inner${P.cons ? ' has-cons' : ''}">
      <div class="vote-head">
        <span class="live"><span class="ldot" aria-hidden="true"></span><span class="live-txt">Votazione aperta</span></span>
        <span class="count"><b class="n">0</b> su <span class="tot">${totalOf(s)}</span> ${s.only ? 'ha votato' : 'hanno votato'}</span>
      </div>
      <div class="q-block">
        ${P.tag ? `<div class="q-tag">${P.e ? `<span class="q-e">${P.e}</span>` : ''}${esc(P.tag)}</div>` : ''}
        <h2 class="question">${esc(P.q)}</h2>
        ${P.ctx ? `<p class="q-ctx">${esc(P.ctx)}</p>` : ''}
        ${P.cons ? `<ul class="q-cons">${P.cons.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      </div>
      <div class="opts${many ? ' many' : ''}">
        ${s.poll.options.map((o, i) => `<div class="opt" data-i="${i}"><div class="bar"></div>${s.people ? `<span class="oface">${avatar(o)}</span>` : ''}<span class="lbl">${esc(o)}</span><span class="win-badge">Vince</span><span class="pct">0%</span><span class="num">0</span></div>`).join('')}
      </div>
      <div class="vote-foot">
        <div class="voters">${votersOf(s).map((v) => `<div class="voter" data-v="${esc(v)}" title="${esc(firstName(v))}">${avatar(v)}</div>`).join('')}</div>
        <div class="vote-note"></div>
      </div>
    </div>
    <canvas class="fx" width="1920" height="1080" aria-hidden="true"></canvas>`;
  }

  function tally(row, s) {
    const counts = row ? row.options.map(() => 0) : [];
    const mine = row ? st.votes.filter((v) => v.poll_id === row.id && (!s || !s.only || firstName(v.voter) === s.only)) : [];
    mine.forEach((v) => { if (counts[v.choice] !== undefined) counts[v.choice]++; });
    return { counts, voters: mine.map((v) => v.voter), n: mine.length };
  }

  function paintPoll() {
    const s = SLIDES[st.i];
    const el = st.el;
    if (!el || s.kind !== 'poll') return;
    const row = pollRow(s);
    const { counts, voters, n } = tally(row, s);
    const status = row ? row.status : 'none';
    const closed = status === 'closed';
    const max = Math.max(0, ...counts);
    el.classList.toggle('closed', closed);
    el.classList.toggle('waiting', status === 'draft' || status === 'none');
    el.classList.toggle('hidden-live', !!s.hideLive);
    el.querySelector('.live-txt').textContent = closed ? 'Votazione chiusa' : status === 'open' ? 'Votazione aperta' : 'In attesa';
    el.querySelector('.n').textContent = n;
    el.querySelector('.tot').textContent = totalOf(s);
    if (s.good !== undefined) {
      const w = closed && n > 0 ? counts.indexOf(max) : -1;
      el.classList.toggle('verdict-good', w === s.good);
      el.classList.toggle('verdict-bad', w >= 0 && w !== s.good);
    }
    el.querySelectorAll('.opt').forEach((o, i) => {
      const c = counts[i] || 0;
      o.querySelector('.bar').style.width = (n ? c / n * 100 : 0) + '%';
      o.querySelector('.num').textContent = c;
      o.querySelector('.pct').textContent = (n ? Math.round(c / n * 100) : 0) + '%';
      const win = closed && n > 0 && c === max;
      o.classList.toggle('winner', win);
      o.classList.toggle('loser', closed && !win);
    });
    el.querySelectorAll('.voter').forEach((v) => v.classList.toggle('in', voters.includes(v.dataset.v)));
    const note = el.querySelector('.vote-note');
    note.textContent = !st.linked ? 'Non collegata: inserisci il PIN regia per aprire la votazione.'
      : !st.active ? 'La regia è su un altro dispositivo.'
      : !row ? 'Domanda non ancora nel database.'
      : s.hideLive && !closed ? 'I risultati compaiono alla chiusura.' : '';
  }

  async function enterPoll(s) {
    const row = pollRow(s);
    if (!row) { paintPoll(); return; }
    // Chiusa senza nessun voto (es. ci si è solo passati sopra durante una prova): si riapre da sola.
    const empty = row.status === 'closed' && !st.votes.some((v) => v.poll_id === row.id);
    if (row.status === 'closed' && !(empty && st.active)) { st.step = 1; paintPoll(); return; }
    if ((row.status === 'draft' || empty) && st.active && st.step === 0) {
      await sb().rpc('regia_open', { p_key: st.pin, p_poll: row.id });
      row.status = 'open';
    }
    paintPoll();
  }

  async function closePoll(s) {
    const row = pollRow(s);
    if (!row || row.status !== 'open') { paintPoll(); return; }
    row.status = 'closed';
    paintPoll(); reveal();
    if (st.active) await sb().rpc('regia_close', { p_key: st.pin, p_poll: row.id });
  }

  function reveal() {
    const el = st.el; if (!el) return;
    el.classList.remove('reveal'); void el.offsetWidth; el.classList.add('reveal');
    const s = SLIDES[st.i];
    const fx = window.GALA_SFX;
    if (el.classList.contains('verdict-bad')) { if (fx) { fx.thud(); setTimeout(() => fx.womp(), 350); } return; }
    if ((s.good !== undefined || s.isVerdict) && fx) fx.fanfare();
    if (reduced()) return;
    const canvas = el.querySelector('canvas.fx'); const win = el.querySelector('.opt.winner');
    if (!canvas || !win) return;
    const ctx = canvas.getContext('2d');
    const sr = stage.getBoundingClientRect(), wr = win.getBoundingClientRect();
    const k = 1080 / sr.height;
    const y = (wr.top + wr.height / 2 - sr.top) * k;
    const x0 = (wr.left - sr.left) * k, x1 = (wr.right - sr.left) * k;
    const cols = ['#C6F24E', '#F3F5F7', '#E8C15A', '#3DDC84'];
    const ps = Array.from({ length: 170 }, () => ({
      x: x0 + Math.random() * (x1 - x0), y, vx: (Math.random() - .5) * 14, vy: -Math.random() * 22 - 6,
      s: 8 + Math.random() * 10, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[Math.floor(Math.random() * cols.length)]
    }));
    let t = 0;
    (function frame() {
      ctx.clearRect(0, 0, 1920, 1080);
      ps.forEach((p) => {
        p.vy += .6; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      });
      if (++t < 150) requestAnimationFrame(frame); else ctx.clearRect(0, 0, 1920, 1080);
    })();
  }

  function pickVerdict(el, v) {
    el.dataset.v = v;
    const i = v === 'si' ? 0 : v === 'no' ? 1 : -1;
    el.classList.toggle('closed', i >= 0);
    el.classList.toggle('verdict-good', i === 0);
    el.classList.toggle('verdict-bad', i === 1);
    el.querySelector('.live-txt').textContent = i === 0 ? 'Peppe ha detto sì' : i === 1 ? 'Peppe ha detto no' : 'Risponde solo Peppe, a voce';
    el.querySelectorAll('.opt').forEach((o, k) => { o.classList.toggle('winner', k === i); o.classList.toggle('loser', i >= 0 && k !== i); o.querySelector('.bar').style.width = k === i ? '100%' : '0'; });
    if (i >= 0) reveal();
  }

  // ?demo nell'indirizzo: dati finti per provare il riepilogo senza votazioni vere
  if (/[?&]demo\b/.test(location.search)) {
    window.GALA_DEMO_RECAP = () => {
      let id = 1; st.polls = []; st.votes = [];
      const names = ['Simone', 'Gianluca', 'Fabrizio', 'Filippo', 'Davide', 'Mattia', 'Elia', 'Giacomo', 'Lorenzo', 'Cesare'];
      SLIDES.filter((x) => x.poll).forEach((x) => {
        const row = { id: id++, question: x.poll.q, options: x.poll.options, status: 'closed' }; st.polls.push(row);
        names.forEach((v, k) => { if (x.only && v !== x.only) return; st.votes.push({ poll_id: row.id, voter: v, choice: (k * 7 + row.id) % 3 % x.poll.options.length }); });
      });
      paintRecap();
    };
  }
  // Riepilogo a bento: una card per votazione chiusa, la griglia scorre a nastro senza fermarsi.
  function paintRecap() {
    const box = document.getElementById('recap'); if (!box) return;
    const items = SLIDES.filter((s) => s.poll && s.id !== 'prova').map((s) => {
      const row = pollRow(s);
      if (!row || row.status !== 'closed') return null;
      const { counts, n } = tally(row, s);
      const base = { s, q: s.poll.q, tag: s.people ? 'Rembrandt Awards' : (s.poll.tag || 'Votazione'), e: s.poll.e || (s.id === 'mvp' ? '👑' : '🗳️') };
      if (!n) return { ...base, a: 'Nessun voto', none: true, n: 0, pct: 0 };
      const max = Math.max(...counts);
      const top = row.options.filter((_, i) => counts[i] === max);
      return { ...base, a: top.length > 1 ? 'Pareggio: ' + top.join(' e ') : top[0], tie: top.length > 1, who: top.length === 1 && s.people ? top[0] : null, n, max, pct: Math.round((max / n) * 100) };
    }).filter(Boolean);
    if (!items.length) { if (box._anim) box._anim.cancel(); box._html = ''; box.innerHTML = '<p class="recap-empty">Nessuna votazione chiusa, per ora.</p>'; return; }
    const cards = items.map((it, k) => {
      const size = it.s.id === 'mvp' ? 'hero' : it.who ? 'tall' : it.a.length > 22 ? 'wide' : '';
      return `<article class="bc ${size}${it.none ? ' none' : ''}" style="--d:${k * 70}ms">
        <header class="bc-h"><span class="bc-e">${it.e}</span><span class="bc-tag">${esc(it.tag)}</span></header>
        <p class="bc-q">${esc(it.q)}</p>
        ${it.who ? `<div class="bc-face">${avatar(it.who)}</div>` : ''}
        <b class="bc-a">${esc(it.a)}</b>
        ${it.n ? `<div class="bc-meter"><i style="width:${it.pct}%"></i></div><span class="bc-n">${it.tie ? '' : it.pct + '% · '}${it.max} su ${it.n} voti</span>` : ''}
      </article>`;
    }).join('');
    if (box._html === cards && box._anim) return; // niente da cambiare: lo scorrimento continua senza scatti
    box._html = cards;
    // scorrimento continuo a nastro, senza fine: la griglia è ripetuta e il nastro avanza sempre nello stesso verso
    const view = box.parentElement;
    if (box._anim) box._anim.cancel();
    box.innerHTML = `<div class="bento">${cards}</div>`;
    requestAnimationFrame(() => {
      const first = box.firstElementChild; if (!first) return;
      const gap = 22; const w = first.offsetWidth + gap;
      const copies = Math.max(2, Math.ceil(view.clientWidth / w) + 1);
      box.innerHTML = Array.from({ length: copies }, (_, i) => `<div class="bento${i ? ' copy' : ''}">${cards}</div>`).join('');
      box._anim = box.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-w}px)` }],
        { duration: (w / 70) * 1000, iterations: Infinity, easing: 'linear' });
    });
  }

  // ===================================================================
  // Navigazione
  // ===================================================================

  function applySteps(from) {
    const s = SLIDES[st.i]; const el = st.el; if (!el) return;
    if (s.onStep) {
      el.querySelectorAll('[data-at]').forEach((x) => x.classList.toggle('show', st.step >= +x.dataset.at));
      s.onStep(el, st.step, from === undefined ? st.step : from);
    } else if (s.kind === 'keynote') {
      el.querySelectorAll('[data-at]').forEach((x) => {
        const at = +x.dataset.at;
        const isLine = x.classList.contains('kl');
        x.classList.toggle('show', st.step >= at && !(isLine && st.step >= s.steps));
        x.classList.toggle('gone', isLine && st.step >= s.steps);
      });
    }
  }

  // Barra discreta attaccata al bordo basso: dove siamo, con i punti delle sezioni (per nome)
  const SEZIONI = [['copertina', 'Apertura'], ['atto2', 'La stagione'], ['novita', 'L\'app'], ['regolamento', 'Regolamento'], ['atto5', 'Rembrandt Awards'], ['atto6', 'Classifica'], ['atto7', 'Fioretti']]
    .map(([id, name]) => ({ k: SLIDES.findIndex((x) => x.id === id), name })).filter((x) => x.k >= 0);
  const rail = document.createElement('div');
  rail.className = 'rail'; rail.setAttribute('aria-hidden', 'true');
  const railPct = (k) => ((k / Math.max(1, SLIDES.length - 1)) * 100).toFixed(2) + '%';
  rail.innerHTML = `<div class="rail-fill"></div>${SEZIONI.map((x) => `<span class="rail-pt" style="left:${railPct(x.k)}"><b>${esc(x.name)}</b></span>`).join('')}`;
  stage.appendChild(rail);
  function paintRail(i) {
    const s = SLIDES[i];
    rail.classList.toggle('off', !!s.black || s.kind === 'cover' || s.kind === 'win');
    rail.querySelector('.rail-fill').style.width = railPct(i);
    const cur = SEZIONI.filter((x) => x.k <= i).pop();
    rail.querySelectorAll('.rail-pt').forEach((p, j) => { p.classList.toggle('done', SEZIONI[j].k <= i); p.classList.toggle('now', SEZIONI[j] === cur); });
  }

  function show(i, step = 0, dir = 1) {
    const prevSlide = SLIDES[st.i];
    if (prevSlide && prevSlide.kind === 'video' && st.el) { const v = st.el.querySelector('video'); if (v) v.pause(); }
    if (prevSlide && prevSlide.onLeave && st.i !== i) prevSlide.onLeave(st.el);
    // Andando avanti oltre una votazione aperta, la votazione si chiude.
    if (dir > 0 && prevSlide && prevSlide.kind === 'poll' && st.i !== i) {
      const row = pollRow(prevSlide);
      if (row && row.status === 'open' && st.active) { row.status = 'closed'; sb().rpc('regia_close', { p_key: st.pin, p_poll: row.id }); }
    }
    st.i = Math.max(0, Math.min(SLIDES.length - 1, i));
    st.step = step;
    const s = SLIDES[st.i];
    // Prima esce la slide vecchia, poi entra la nuova: mai due slide visibili insieme.
    // Se si va avanti veloce, quelle ancora in uscita spariscono subito.
    stage.querySelectorAll('.slide').forEach((o) => {
      o.querySelectorAll('video, audio').forEach((m) => { try { m.pause(); m.removeAttribute('src'); m.load(); } catch (e) { /* niente */ } });
      if (o.classList.contains('leaving')) { o.remove(); return; }
      o.classList.remove('in');
      o.classList.add('leaving');
      setTimeout(() => o.remove(), 400);
    });
    const el = document.createElement('section');
    el.className = `slide ${s.kind}${s.kind === 'poll' || s.isVerdict ? ' vote' : ''}${s.black ? ' black' : ''}`;
    el.setAttribute('aria-label', s.title);
    el.innerHTML = s.kind === 'poll' ? renderPoll(s) : s.render();
    applyTexts(el);
    paintRoom(el);
    makeEditable(el);
    stage.insertBefore(el, rail);
    st.el = el;
    paintRail(st.i);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));

    if (s.kind === 'video') {
      const v = el.querySelector('video');
      v.addEventListener('error', () => { v.hidden = true; el.querySelector('.missing').hidden = false; });
      setTimeout(() => { if (st.el === el) v.play().catch(() => {}); }, 350);
    }
    if (s.kind === 'poll') enterPoll(s).then(reportState);
    if (s.kind === 'recap') paintRecap();
    if (s.onEnter) s.onEnter(el, st.step);
    applySteps();
    syncJump();
    store.set(POS_STORE, String(st.i));
    if (s.kind !== 'poll') reportState();
  }

  function next() {
    const s = SLIDES[st.i];
    if (st.step < s.steps) {
      const from = st.step;
      st.step++;
      if (s.kind === 'poll' && st.step === 1) closePoll(s);
      applySteps(from); reportState();
    } else if (st.i < SLIDES.length - 1) show(st.i + 1, 0, 1);
  }
  function prev() {
    const s = SLIDES[st.i];
    if (st.step > 0 && s.kind !== 'poll') { const from = st.step; st.step--; applySteps(from); reportState(); }
    else if (st.i > 0) { const p = SLIDES[st.i - 1]; show(st.i - 1, p.kind === 'poll' ? 0 : p.steps, -1); }
  }
  function go(i) { if (i >= 0 && i < SLIDES.length) show(i, 0, i > st.i ? 1 : -1); }

  // ===================================================================
  // Controlli
  // ===================================================================

  const jump = document.getElementById('hud-jump');
  jump.innerHTML = SLIDES.map((s, i) => `<option value="${i}">${i + 1}. ${esc(s.title)}</option>`).join('');
  jump.addEventListener('change', () => { go(+jump.value); jump.blur(); });
  function syncJump() {
    jump.value = String(st.i);
    const pct = SLIDES.length > 1 ? Math.round((st.i / (SLIDES.length - 1)) * 100) : 100;
    const f = document.getElementById('hud-prog-fill'); if (f) f.style.width = pct + '%';
    const c = document.getElementById('hud-count'); if (c) c.textContent = `${st.i + 1}/${SLIDES.length}`;
  }

  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-jingle]')) setTimeout(reportState, 700); }, true);
  document.addEventListener('ended', () => setTimeout(reportState, 200), true);
  // Le canzoni automatiche non sono nel DOM: se la musica parte o si ferma da sola, il telecomando lo sa
  setInterval(() => { if (st.linked && st.active && window.GALA_PLAYING && !!window.GALA_PLAYING() !== !!st.playing) reportState(); }, 1500);
  document.addEventListener('pause', () => setTimeout(reportState, 200), true);
  document.addEventListener('play', () => setTimeout(reportState, 200), true);
  document.getElementById('hud-next').addEventListener('click', next);
  document.getElementById('hud-prev').addEventListener('click', prev);
  function toggleFs() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    } catch (e) { /* niente */ }
  }
  document.getElementById('hud-fs').addEventListener('click', toggleFs);

  addEventListener('keydown', (e) => {
    if (!document.getElementById('start').hidden) return;
    if (e.target.isContentEditable || (e.target.closest && e.target.closest('select, input'))) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (!overview.hidden) closeOverview(); else if (st.editing) setEditing(false); return; }
    if (k === 'o') { if (overview.hidden) openOverview(); else closeOverview(); return; }
    if (!overview.hidden) return;
    if (['arrowright', 'arrowdown', ' ', 'pagedown', 'enter'].includes(k)) { e.preventDefault(); next(); }
    else if (['arrowleft', 'arrowup', 'pageup', 'backspace'].includes(k)) { e.preventDefault(); prev(); }
    else if (k === 'f') toggleFs();
    else if ((k === 'g' || k === 'x') && SLIDES[st.i].onCmd && st.el) SLIDES[st.i].onCmd(st.el, k === 'g' ? 'giusto' : 'sbagliato');
    else if ((k === 's' || k === 'n') && SLIDES[st.i].isVerdict && st.el) { st.step = 1; pickVerdict(st.el, k === 's' ? 'si' : 'no'); reportState(); }
    else if (k === 'home') go(0);
  });
  stage.addEventListener('click', () => { if (document.getElementById('start').hidden && !st.editing) next(); });

  let idle;
  const wake = () => {
    document.body.classList.add('awake'); stage.classList.remove('cursorless');
    clearTimeout(idle);
    idle = setTimeout(() => { document.body.classList.remove('awake'); stage.classList.add('cursorless'); }, 2500);
  };
  addEventListener('mousemove', wake);
  addEventListener('touchstart', wake, { passive: true });

  // ===================================================================
  // Avvio
  // ===================================================================

  const startEl = document.getElementById('start');
  const pinEl = document.getElementById('pin');
  const msg = document.getElementById('start-msg');
  const goBtn = document.getElementById('start-go');
  pinEl.value = store.get(PIN_STORE);

  async function begin(withPin) {
    goBtn.disabled = true;
    msg.classList.remove('err');
    if (withPin) {
      const pin = pinEl.value.trim();
      msg.textContent = 'Controllo il PIN...';
      let ok = false;
      try { ok = await checkPin(pin); } catch (e) { ok = false; }
      if (!ok) {
        goBtn.disabled = false;
        msg.textContent = 'PIN sbagliato o connessione assente. Riprova, oppure continua senza collegamento.';
        msg.classList.add('err');
        return;
      }
      st.pin = pin; st.linked = true; store.set(PIN_STORE, pin);
      // Chiave per la musica cifrata (FE!N, Milionario)
      sb().rpc('regia_media_key', { p_key: pin }).then(({ data }) => { if (data && window.GALA_MEDIA) window.GALA_MEDIA.setKey(data); }).catch(() => {});
    }
    toggleFs();
    startEl.hidden = true;
    try { await loadData(); await syncPolls(); subscribe(); subscribePresence(); await claim(); } catch (e) { setLink('err'); }
    if (st.linked) {
      setInterval(reportState, 20000);
      addEventListener('pagehide', () => {
        if (!st.active) return;
        try {
          fetch(SB_URL + '/rest/v1/rpc/regia_bye', {
            method: 'POST', keepalive: true,
            headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
            body: JSON.stringify({ p_key: st.pin, p_session: st.session })
          });
        } catch (e) { /* niente */ }
      });
    }
    const saved = parseInt(store.get(POS_STORE), 10);
    show(Number.isFinite(saved) && saved > 0 && saved < SLIDES.length ? saved : 0);
  }
  // Prova audio: un accordo a sinistra, a destra o su tutte e due le casse, senza toccare l'inno
  let actx;
  function chime(pan) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const t0 = actx.currentTime + 0.02;
      const out = actx.createStereoPanner ? actx.createStereoPanner() : actx.createGain();
      if (out.pan) out.pan.value = pan;
      out.connect(actx.destination);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => {
        const o = actx.createOscillator(); const g = actx.createGain();
        o.type = 'triangle'; o.frequency.value = f;
        const t = t0 + k * 0.14;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.2);
      });
    } catch (e) { /* niente */ }
  }
  document.querySelectorAll('[data-chime]').forEach((b) => b.addEventListener('click', () => chime(+b.dataset.chime)));

  document.getElementById('taken-go').addEventListener('click', claim);
  goBtn.addEventListener('click', () => begin(true));
  pinEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') begin(true); });
  document.getElementById('start-skip').addEventListener('click', () => begin(false));
})();
