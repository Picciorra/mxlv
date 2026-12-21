// Gran Galà MXLV: Rembrandt Awards, classifica e fioretti (Rembrandt Awards, MC Manu, premiazione, fioretti).
// Le canzoni protette non stanno nel repo: si scelgono dal computer la sera stessa e restano salvate nel browser.
(() => {
  'use strict';

  // ---------------------------------------------------------------
  // Audio della serata: file scelti dal computer, salvati in IndexedDB
  // ---------------------------------------------------------------
  // Musica e foto "riservate": stanno nel repo cifrate (AES-GCM). La chiave arriva da Supabase
  // solo dopo il PIN regia, così la presentazione è autonoma ma i file non sono leggibili da fuori.
  const media = (() => {
    const FILES = {
      fein: ['gala/media/x/fein.bin', 'audio/mpeg'],
      milionario: ['gala/media/x/sigla.bin', 'audio/mpeg'],
      esatta: ['gala/media/x/esatta.bin', 'audio/mpeg'],
      rap: ['gala/media/x/rap.bin', 'audio/mpeg'],
      invincible: ['gala/media/x/invincible.bin', 'audio/mpeg'],
      sicko: ['gala/media/x/sicko.bin', 'audio/mpeg'],
      champions: ['gala/media/x/champions.bin', 'audio/mpeg'],
      tarantella: ['gala/media/x/tarantella.bin', 'audio/mp4'],
      titanium: ['gala/media/x/titanium.bin', 'audio/mpeg'],
    };
    let keyP = null; let resolveKey; const waitKey = new Promise((r) => { resolveKey = r; });
    const cache = {};
    function setKey(b64) {
      if (!b64 || keyP) return;
      try {
        const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        keyP = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
        resolveKey(keyP);
        Object.keys(FILES).forEach((n) => url(n)); // le scarica e decifra subito, così sono pronte
      } catch (e) { /* niente */ }
    }
    const has = (n) => !!FILES[n];
    const ready = () => !!keyP;
    function url(n, { wait = false } = {}) {
      if (!FILES[n]) return Promise.resolve(null);
      if (cache[n]) return cache[n];
      if (!keyP && !wait) return Promise.resolve(null);
      cache[n] = (async () => {
        const k = await (keyP || waitKey);
        const buf = await (await fetch(FILES[n][0], { cache: 'force-cache' })).arrayBuffer();
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, k, buf.slice(12));
        return URL.createObjectURL(new Blob([plain], { type: FILES[n][1] }));
      })().catch(() => { delete cache[n]; return null; });
      return cache[n];
    }
    return { setKey, url, has, ready };
  })();
  window.GALA_MEDIA = media;

  const jingles = (() => {
    const urls = {}; const players = {};
    // Canzoni nostre (Suno): stanno nel repo e partono senza sceglierle
    const BUNDLED = { regolamento: 'gala/media/mercoledi-nessuno-scherza.mp3' };
    const db = () => new Promise((ok, ko) => {
      try {
        const r = indexedDB.open('gala-audio', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('f');
        r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
      } catch (e) { ko(e); }
    });
    const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction('f', mode); const q = fn(t.objectStore('f')); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error); }); };
    async function load(key) {
      if (urls[key]) return urls[key];
      if (media.has(key) && media.ready()) { const u = await media.url(key); if (u) return (urls[key] = u); }
      try { const blob = await tx('readonly', (s) => s.get(key)); if (blob) urls[key] = URL.createObjectURL(blob); } catch (e) { /* niente */ }
      if (urls[key]) return urls[key];
      if (BUNDLED[key]) return BUNDLED[key];
      if (media.has(key)) { const u = await media.url(key); if (u) urls[key] = u; }
      return urls[key] || null;
    }
    function pick(key) {
      return new Promise((ok) => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'audio/*';
        inp.onchange = async () => {
          const f = inp.files && inp.files[0]; if (!f) return ok(null);
          try { await tx('readwrite', (s) => s.put(f, key)); } catch (e) { /* resta solo in memoria */ }
          if (urls[key]) URL.revokeObjectURL(urls[key]);
          urls[key] = URL.createObjectURL(f); ok(urls[key]);
        };
        inp.click();
      });
    }
    const LOOP = { milionario: true };
    async function play(key, { restart = true } = {}) {
      const u = await load(key); if (!u) return false;
      const a = players[key] || (players[key] = new Audio(u));
      a.loop = !!LOOP[key];
      if (a.src !== new URL(u, location.href).href) a.src = u;
      if (restart) a.currentTime = 0;
      a.play().catch(() => {});
      return true;
    }
    function stop(key) { const a = players[key]; if (a) a.pause(); }
    function stopAll() { Object.keys(players).forEach(stop); }
    const playing = (key) => !!(players[key] && !players[key].paused);
    const anyPlaying = () => Object.keys(players).some(playing);
    const playingKeys = () => Object.keys(players).filter(playing);
    const time = (key) => (players[key] ? players[key].currentTime : 0);
    return { load, pick, play, stop, stopAll, playing, anyPlaying, playingKeys, time };
  })();
  window.GALA_JINGLES = jingles;

  const fx = () => window.GALA_SFX || { tick() {}, pop() {}, ding() {}, whoosh() {}, up() {}, thud() {}, fanfare() {}, womp() {} };
  const later = (el, ms, fn) => setTimeout(() => { if (el.isConnected) fn(); }, ms);

  // Pulsante audio dentro una slide: un clic sceglie il file (la prima volta) o fa partire/ferma la musica.
  const audioBtn = (key, label) => `<button type="button" class="jingle" data-jingle="${key}"><span class="jg-ic" aria-hidden="true">▶</span><span class="jg-l">${label}</span><span class="jg-s"></span></button>`;
  async function bindAudio(el) {
    for (const b of el.querySelectorAll('[data-jingle]')) {
      const key = b.dataset.jingle;
      const paint = async () => {
        const has = !!(await jingles.load(key));
        b.classList.toggle('missing', !has);
        b.classList.toggle('on', jingles.playing(key));
        b.querySelector('.jg-ic').textContent = jingles.playing(key) ? '❚❚' : '▶';
        b.querySelector('.jg-s').textContent = has ? 'tasto M' : (media.has(key) ? 'Serve il PIN regia' : 'Scegli il file audio');
      };
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!(await jingles.load(key))) { if (!media.has(key)) await jingles.pick(key); paint(); return; }
        if (jingles.playing(key)) jingles.stop(key); else await jingles.play(key);
        paint();
      });
      b.addEventListener('contextmenu', async (e) => { e.preventDefault(); e.stopPropagation(); await jingles.pick(key); paint(); });
      paint();
      const iv = setInterval(() => { if (!el.isConnected) { clearInterval(iv); return; } paint(); }, 700);
    }
  }
  // Un solo play/pausa per tutta la presentazione (tasto M e telecomando):
  // se suona qualcosa lo mette in pausa; se no riprende quello messo in pausa su questa slide; se no fa partire l'audio della slide.
  let held = { slide: null, list: [] };
  const liveMedia = () => [...document.querySelectorAll('.slide audio, .slide video:not([data-bg])')].filter((m) => !m.paused);
  function mute() {
    const media = liveMedia();
    const keys = jingles.playingKeys();
    if (!media.length && !keys.length) return false;
    held = { slide: document.querySelector('.slide.in'), list: [...keys.map((k) => ({ k })), ...media.map((m) => ({ m }))] };
    jingles.stopAll();
    media.forEach((m) => m.pause());
    return true;
  }
  const canResume = () => !!(held.list.length && held.slide && held.slide.isConnected && held.slide.classList.contains('in'));
  function toggle() {
    if (mute()) return 'pausa';
    if (canResume()) {
      held.list.forEach((p) => (p.k ? jingles.play(p.k, { restart: false }) : p.m.play().catch(() => {})));
      held = { slide: null, list: [] };
      return 'riprende';
    }
    held = { slide: null, list: [] };
    const b = document.querySelector('.slide.in [data-jingle]:not(.missing)');
    if (b) { b.click(); return 'parte'; }
    const v = document.querySelector('.slide.in video:not([data-bg]), .slide.in audio');
    if (v) { v.play().catch(() => {}); return 'parte'; }
    return null;
  }
  window.GALA_MUTE = mute;
  window.GALA_TOGGLE = toggle;
  window.GALA_CAN_RESUME = canResume;
  window.GALA_PLAYING = () => jingles.anyPlaying() || liveMedia().length > 0;
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'm' || (e.target && (e.target.isContentEditable || (e.target.closest && e.target.closest('input, select'))))) return;
    toggle();
  });

  window.GALA_AUDIO = { btn: audioBtn, bind: bindAudio };

  window.GALA_FINALE = ({ E, esc, avatar }) => {
    const first = (n) => n.split(' ')[0];

    // ---------------------------------------------------------------
    // Rembrandt Awards: a ogni clic la categoria, al clic dopo il vincitore
    // ---------------------------------------------------------------
    // I vincitori non sono scritti: si dicono a voce. Al primo clic la categoria entra sfocata,
    // al secondo si mette a fuoco (con l'eventuale immagine).
    const awards = (id, title, eyebrow, list) => ({
      id, title, kind: 'aw', steps: list.length * 2,
      render: () => `<div class="aw">
        <header class="aw-head">${E(id + '.eyebrow', esc(eyebrow), 'div', 'eyebrow accent')}${E(id + '.titolo', esc(title), 'h2')}</header>
        <div class="aw-stage">
          <div class="aw-intro">🏆</div>
          ${list.map((a, i) => `<div class="aw-card" data-k="${i}">
            <div class="aw-num">${i + 1} di ${list.length}${a.prize ? `<span class="aw-prize">${typeof a.prize === 'string' ? esc(a.prize) : '🎁 Con premio'}</span>` : ''}</div>
            ${E(`${id}.c${i}`, esc(a.c), 'h3', 'aw-cat')}
            ${a.note ? E(`${id}.n${i}`, esc(a.note), 'div', 'aw-note') : ''}
          </div>`).join('')}
        </div>
        <div class="aw-strip">${list.map((a, i) => `<div class="aw-chip" data-k="${i}"><b>${esc(a.c)}</b></div>`).join('')}</div>
      </div>`,
      onStep: (el, step, from) => {
        const k = Math.ceil(step / 2) - 1; const open = step > 0 && step % 2 === 0;
        el.querySelector('.aw-intro').classList.toggle('gone', step > 0);
        el.querySelectorAll('.aw-card').forEach((c) => { const i = +c.dataset.k; c.classList.toggle('on', i === k); c.classList.toggle('open', i === k && open); });
        el.querySelectorAll('.aw-chip').forEach((c) => { const i = +c.dataset.k; c.classList.toggle('show', i < k || (i === k && open)); });
        // Canzone dell'award (es. Mr. Consistenza): parte quando il premio si mette a fuoco
        list.forEach((a, i) => { if (a.song && !(i === k && open)) jingles.stop(a.song); });
        if (step === from + 1) {
          if (open && list[k].song) jingles.play(list[k].song);
          else if (open) { fx().fanfare(); } else { fx().whoosh(); let n = 0; const iv = setInterval(() => { if (!el.isConnected || ++n > 8) { clearInterval(iv); return; } fx().tick(); }, 90); }
        }
      },
      onLeave: () => list.forEach((a) => { if (a.song) jingles.stop(a.song); })
    });

    // ---------------------------------------------------------------
    // Oscar del Mercoledì: premi dai numeri del registro, senza regali.
    // Primo clic: l'Oscar e cosa premia. Secondo clic: i vincitori e il numero, con fanfara.
    // ---------------------------------------------------------------
    const OSCAR = [
      { c: 'Il Pifferaio Magico', d: 'Chi porta più gente alle sue chiamate', w: ['Fabrizio Fontana'], f: '8,6 presenti in media alle sue 5 chiamate del 2026: nessuno con almeno 3 chiamate ha fatto meglio.' },
      { c: 'Frequent Flyer', d: 'Più ✈️ in tre anni', w: ['Fabrizio Fontana', 'Lorenzo Vaccari'], f: '17 ✈️ a testa dal 2024 a oggi. Pari, in volo.' },
      { c: 'Assenti alla Propria Festa', d: 'Assenti alla serata che avevano chiamato', w: ['Elia Salardi', 'Mattia Piccinelli', 'Filippo Fontanesi'], f: 'Elia (INT-MIL, 2025), Mattia (Compleanno Briscola, 2025), Filippo due volte nel 2026: Spider-Man e Laguna Lou.' },
      { c: 'Le Serate Intime', d: 'Le chiamate più deserte', w: ['Davide Molinaro'], f: 'Misha Sushi e Poke a casa Sallah: due serate in 3. Le più vuote degli ultimi due anni.' },
      { c: 'Lo Chef', d: 'Più Cene Stirate chiamate nel 2026', w: ['Davide Molinaro'], f: '3 Cene Stirate su 9: Misha Sushi, Poke ed Encuentro.' },
      { c: 'Gli Inseparabili', d: 'Sempre insieme', w: ['Davide Molinaro', 'Giacomo Tacconi'], f: 'Insieme a 81 serate su 94 in cui erano entrambi in gioco: l\'86%.' },
      { c: 'Gli Sconosciuti', d: 'Si incrociano meno di tutti', w: ['Gianluca Brunello', 'Fabrizio Fontana'], f: 'Solo 58 serate insieme su 135 in tre anni: il 43%.' },
      { c: 'L\'Undicesimo Uomo', d: 'Il Mister X più presente', w: ['Manu'], f: '15 apparizioni come Mister X nel 2026.' }
    ];
    const oscar = {
      id: 'oscar', title: 'Oscar del Mercoledì', kind: 'aw', steps: OSCAR.length * 2,
      render: () => `<div class="aw osc">
        <header class="aw-head">${E('oscar.eyebrow', 'Oscar del Mercoledì · senza premi', 'div', 'eyebrow accent')}${E('oscar.titolo', 'Gli Oscar', 'h2')}</header>
        <div class="aw-stage">
          <div class="aw-intro">🎬</div>
          ${OSCAR.map((a, i) => `<div class="aw-card" data-k="${i}">
            <div class="aw-num">Oscar ${i + 1} di ${OSCAR.length}</div>
            ${E(`oscar.c${i}`, esc(a.c), 'h3', 'aw-cat')}
            ${E(`oscar.d${i}`, esc(a.d), 'p', 'os-d')}
            <div class="os-win">
              <div class="os-faces">${a.w.map((p) => `<div class="os-p"><span class="os-face">${avatar(p)}</span><b>${esc(first(p))}</b></div>`).join('')}</div>
              ${E(`oscar.f${i}`, esc(a.f), 'p', 'os-f')}
            </div>
          </div>`).join('')}
        </div>
        <div class="aw-strip">${OSCAR.map((a, i) => `<div class="aw-chip" data-k="${i}"><b>${esc(a.c)}</b><span>${a.w.map((p) => esc(first(p))).join(', ')}</span></div>`).join('')}</div>
      </div>`,
      onStep: (el, step, from) => {
        const k = Math.ceil(step / 2) - 1; const open = step > 0 && step % 2 === 0;
        el.querySelector('.aw-intro').classList.toggle('gone', step > 0);
        el.querySelectorAll('.aw-card').forEach((c) => { const i = +c.dataset.k; c.classList.toggle('on', i === k); c.classList.toggle('open', i === k && open); });
        el.querySelectorAll('.aw-chip').forEach((c) => { const i = +c.dataset.k; c.classList.toggle('show', i < k || (i === k && open)); });
        if (step === from + 1) { if (open) fx().fanfare(); else fx().whoosh(); }
      }
    };

    // ---------------------------------------------------------------
    // MC Manu: le parole chiave galleggiano, a ogni clic ne esce una in grande
    // ---------------------------------------------------------------
    const RAP = ['Baccalà', 'Seghe', 'Zietto', 'Pompino', 'Polizia', 'Gallo Belotti', 'Malese', 'Badabim Badabum', 'Beltrans', 'Maurizio', 'Gian Giacomo Magnani', 'Peppe Amara', 'Figa', 'Pieve Nonantola', 'Fottuto', 'Sborra'];
    // Posizioni a mano (x, y in %), così le parole lunghe non si sovrappongono
    const RAP_POS = [[2, 0], [70, 40], [64, 0], [6, 20], [34, 20], [56, 20], [46, 40], [2, 40], [8, 60], [14, 80], [22, 0], [30, 60], [86, 0], [62, 60], [44, 80], [72, 80]];
    const ORDER = RAP.map((_, i) => i); // escono nell'ordine scelto da Mattia
    const rap = {
      id: 'manurap', title: 'MC Manu', kind: 'rap', steps: RAP.length,
      render: () => `<div class="rap">
        <header class="aw-head">${E('manurap.eyebrow', 'Rembrandt Awards', 'div', 'eyebrow accent')}${E('manurap.titolo', 'MC Manu', 'h2')}</header>
        <div class="rap-cloud">${RAP.map((w, i) => `<span class="rw" data-i="${i}" style="--x:${RAP_POS[i][0]}%;--y:${RAP_POS[i][1]}%;--d:${(i % 5) * 0.7}s;--s:${0.8 + (i % 4) * 0.18}">${esc(w)}</span>`).join('')}</div>
        <div class="rap-big" aria-live="polite"></div>
        <div class="rap-foot">${audioBtn('rap', 'La base')}</div>
      </div>`,
      onEnter: (el) => bindAudio(el),
      onStep: (el, step, from) => {
        const cur = step ? ORDER[step - 1] : -1;
        el.querySelectorAll('.rw').forEach((w) => { const i = +w.dataset.i; w.classList.toggle('on', i === cur); w.classList.toggle('used', ORDER.slice(0, Math.max(0, step - 1)).includes(i)); });
        el.querySelector('.rap').classList.toggle('focus', cur >= 0);
        const big = el.querySelector('.rap-big');
        big.textContent = cur >= 0 ? RAP[cur] : '';
        big.classList.remove('pop'); void big.offsetWidth; if (cur >= 0) big.classList.add('pop');
        if (step === from + 1) fx().pop();
      }
    };

    // ---------------------------------------------------------------
    // Premiazione: dal decimo al primo, con premi e penitenze
    // ---------------------------------------------------------------
    const CLASSIFICA = [ // definitiva (Leaderboard 2026)
      { pos: 10, p: 'Gianluca Brunello', zona: 'flop', items: [['🦗', 'Penitenza', 'Mix Rembrandts: vodka e insetti']] },
      { pos: 9, p: 'Cesare Zanichelli', zona: 'flop', items: [['🌶️', 'Penitenza', 'Napalm Bear']] },
      { pos: 8, p: 'Filippo Fontanesi', zona: 'mid' },
      { pos: 7, p: 'Fabrizio Fontana', zona: 'mid' },
      { pos: 6, p: 'Mattia Piccinelli', zona: 'mid' },
      { pos: 5, p: 'Simone Biondo', zona: 'mid' },
      { pos: 4, p: 'Lorenzo Vaccari', zona: 'mid' },
      { pos: 3, p: 'Elia Salardi', zona: 'podio', song: 'sicko', items: [['🥉', 'Premio', 'Medaglia'], ['🟠', 'Premio', 'Una giustificazione']] },
      { pos: 2, p: 'Davide Molinaro', zona: 'podio', song: 'invincible', items: [['🥈', 'Premio', 'Medaglia'], ['🍽️', 'Premio', 'Una cena del mercoledì offerta'], ['🟠', 'Premio', 'Una giustificazione']] },
      { pos: 1, p: 'Giacomo Tacconi', zona: 'podio', items: [['🏆', 'Premio', 'La coppa'], ['👕', 'Premio', 'La maglietta del campione'], ['💀', 'Premio', 'Il malus del campione'], ['🟠', 'Premio', 'Una giustificazione']] }
    ];
    // La classifica in due tempi: dal 10° al 4°, poi (dopo "Spegnete le luci") 3° e 2°.
    // Il primo ha una slide tutta sua, al buio, con FE!N.
    const ladder = (upto) => `<div class="prem-ladder">${[...CLASSIFICA].reverse().map((r) => `<div class="pl z-${r.zona}${CLASSIFICA.indexOf(r) < upto ? ' show' : ''}" data-pos="${r.pos}"><b>${r.pos}°</b><span class="pl-f">${avatar(r.p)}</span><span class="pl-n">${esc(first(r.p))}</span></div>`).join('')}</div>`;
    const card = (r, i) => `<div class="pc z-${r.zona}" data-k="${i}">
            <div class="pc-pos">${r.pos}°</div>
            <div class="pc-face">${avatar(r.p)}</div>
            <div class="pc-name">${esc(r.p)}</div>
            ${r.items ? `<div class="pc-items">${r.items.map(([e, t, l], j) => `<div class="pci ${t === 'Penitenza' ? 'pen' : 'pre'}" style="--dl:${0.9 + j * 0.45}s"><span class="pci-e">${e}</span><span class="pci-t">${t}</span>${E(`premiazione.i${CLASSIFICA.indexOf(r)}_${j}`, esc(l), 'span', 'pci-l')}</div>`).join('')}</div>` : ''}
          </div>`;
    const tappa = (id, title, eyebrow, h2, from, to) => {
      const part = CLASSIFICA.slice(from, to);
      return {
        id, title, kind: 'prem', steps: part.length,
        render: () => `<div class="prem">
          <header class="aw-head">${E(id + '.eyebrow', esc(eyebrow), 'div', 'eyebrow accent')}${E(id + '.titolo', esc(h2), 'h2')}</header>
          ${ladder(from)}
          <div class="prem-stage">
            <div class="prem-zone" data-zone="mid">⚔️ La battaglia dall'8° al 4°</div>
            ${part.map((r, i) => card(r, i + 1)).join('')}
          </div>
        </div>`,
        onStep: (el, step, from2) => {
          el.querySelectorAll('.pc').forEach((c) => c.classList.toggle('on', +c.dataset.k === step));
          const shown = CLASSIFICA.slice(0, from + step).map((r) => r.pos);
          el.querySelectorAll('.pl').forEach((p) => p.classList.toggle('show', shown.includes(+p.dataset.pos)));
          const r = part[step - 1];
          el.querySelector('.prem-zone').classList.toggle('show', !!r && r.zona === 'mid');
          // Canzone del podio: parte da sola quando esce il nome (3° Sicko Mode, 2° Invincible)
          part.forEach((x) => { if (x.song && x !== r) jingles.stop(x.song); });
          if (r && r.song && step === from2 + 1) { jingles.play(r.song); return; }
          if (step !== from2 + 1 || !r) return;
          if (r.zona === 'flop') { fx().thud(); later(el, 400, () => fx().womp()); }
          else if (r.zona === 'mid') { fx().whoosh(); later(el, 300, () => fx().pop()); }
          else { fx().up(); later(el, 500, () => fx().fanfare()); }
        },
        onLeave: () => part.forEach((x) => { if (x.song) jingles.stop(x.song); })
      };
    };
    const premiazione = tappa('premiazione', 'Premiazione: dal decimo al quarto', 'La classifica 2026', 'Dal decimo al primo', 0, 7);
    const podio = tappa('podio', 'Premiazione: terzo e secondo', 'La classifica 2026', 'Il podio', 7, 9);

    const luci = {
      id: 'luci', title: 'Spegnete le luci', kind: 'luci', black: true,
      render: () => `<div class="luci">
        <div class="luci-ic" aria-hidden="true">💡</div>
        ${E('luci.titolo', 'Spegnete le luci.', 'h2')}
        ${E('luci.testo', 'È il momento del podio.', 'p')}
      </div>`,
      onEnter: (el) => bindAudio(el)
    };

    // Il primo: buio, parte FE!N, "And the winner is..." appena visibile.
    // Quando entra il basso (FEIN_DROP secondi) esce il nome con flash, zoom e coriandoli.
    // Se la canzone non è caricata, o per anticipare, basta andare avanti.
    const FEIN_DROP = 22.65;
    const W = CLASSIFICA[CLASSIFICA.length - 1];
    function boom(el) {
      if (el.classList.contains('lit')) return;
      el.classList.add('lit');
      if (!jingles.playing('fein')) fx().fanfare();
      const cv = el.querySelector('canvas.win-fx'); if (!cv || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const ctx = cv.getContext('2d'); const cols = ['#C6F24E', '#F3F5F7', '#E8C15A', '#FF8A3D', '#3DDC84'];
      const ps = [];
      const shoot = (x, dir) => { for (let i = 0; i < 160; i++) ps.push({ x, y: 1080, vx: dir * (4 + Math.random() * 16), vy: -(18 + Math.random() * 26), s: 10 + Math.random() * 14, r: Math.random() * 6, vr: (Math.random() - .5) * .35, c: cols[(Math.random() * cols.length) | 0] }); };
      const rain = () => { for (let i = 0; i < 6; i++) ps.push({ x: Math.random() * 1920, y: -30, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 4, s: 10 + Math.random() * 12, r: Math.random() * 6, vr: (Math.random() - .5) * .2, c: cols[(Math.random() * cols.length) | 0] }); };
      shoot(0, 1); shoot(1920, -1);
      later(el, 1400, () => { shoot(0, 1); shoot(1920, -1); });
      let t = 0;
      (function frame() {
        if (!el.isConnected) return;
        ctx.clearRect(0, 0, 1920, 1080);
        if (t < 900) rain();
        for (let i = ps.length - 1; i >= 0; i--) {
          const p = ps[i]; p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
          if (p.y > 1150) { ps.splice(i, 1); continue; }
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
        }
        t++; if (t < 1200 || ps.length) requestAnimationFrame(frame);
      })();
    }
    const primo = {
      id: 'primo', title: 'Il primo classificato (FE!N)', kind: 'win', black: true, steps: 1,
      render: () => `<div class="win">
        <canvas class="win-fx" width="1920" height="1080"></canvas>
        <div class="win-flash"></div>
        <div class="win-wait">${E('primo.attesa', 'And the winner is...', 'div', 'win-q')}</div>
        <div class="win-show">
          <div class="win-rays" aria-hidden="true"></div>
          <div class="win-pos">1°</div>
          <div class="win-face">${avatar(W.p)}</div>
          <div class="win-name">${esc(W.p)}</div>
          <div class="win-sub">${E('primo.sub', 'Campione MXLV 2026', 'span')}</div>
          ${W.items ? `<div class="pc-items win-items">${W.items.map(([e, t, l], j) => `<div class="pci pre" style="--dl:${1.6 + j * 0.4}s"><span class="pci-e">${e}</span><span class="pci-t">${t}</span>${E(`premiazione.i${CLASSIFICA.length - 1}_${j}`, esc(l), 'span', 'pci-l')}</div>`).join('')}</div>` : ''}
        </div>
      </div>`,
      onEnter: (el, step) => {
        if (step >= 1) { el.classList.add('lit'); return; }
        jingles.play('fein').then((ok) => {
          if (!ok) return; // senza canzone si rivela al clic
          const iv = setInterval(() => {
            if (!el.isConnected) { clearInterval(iv); return; }
            if (jingles.time('fein') >= FEIN_DROP) { clearInterval(iv); boom(el); }
          }, 40);
        });
      },
      onStep: (el, step) => { if (step >= 1) boom(el); },
      onLeave: () => jingles.stop('fein')
    };

    // ---------------------------------------------------------------
    // Fioretti
    // ---------------------------------------------------------------
    const scrivi = {
      id: 'fioretti-scrivi', title: 'Scrivete i fioretti', kind: 'fio', render: () => `<div class="fio">
        <div class="fio-ic" aria-hidden="true">✍️</div>
        ${E('fioretti-scrivi.eyebrow', 'I fioretti 2027', 'div', 'eyebrow accent')}
        ${E('fioretti-scrivi.titolo', 'Prendete un foglio.', 'h2')}
        ${E('fioretti-scrivi.testo', 'Scrivete il vostro fioretto per il 2027.<br>Nome in alto, piegatelo e consegnatelo.', 'p')}
        <div class="fio-credit">${E('fioretti-scrivi.credit', 'Direzione artistica: <b>Lorenzo Vaccari</b>', 'span')}</div>
      </div>`
    };
    // Lettura dei fioretti stile Milionario: sigla in sottofondo (M o telecomando),
    // risposta giusta (G) o sbagliata (X) anche dal telecomando: la sigla si ferma e parte l'effetto.
    function verdetto(el, ok) {
      jingles.stop('milionario');
      const box = el.querySelector('.quiz'); if (!box) return;
      box.className = 'quiz ' + (ok ? 'ok' : 'ko');
      box.querySelector('.quiz-t').textContent = ok ? 'Risposta esatta!' : 'Risposta sbagliata';
      box.querySelector('.quiz-e').textContent = ok ? '✅' : '❌';
      void box.offsetWidth; box.classList.add('show');
      if (ok) jingles.play('esatta').then((p) => { if (!p) fx().fanfare(); });
      else { fx().thud(); later(el, 350, () => fx().womp()); }
      clearTimeout(box._t); box._t = setTimeout(() => box.classList.remove('show'), 4500);
    }
    const lettura = {
      id: 'fioretti-lettura', title: 'La lettura dei fioretti (M sigla, G giusto, X sbagliato)', kind: 'fio', quiz: true, render: () => `<div class="fio">
        <div class="fio-ic" aria-hidden="true">📜</div>
        ${E('fioretti-lettura.eyebrow', 'I fioretti 2027', 'div', 'eyebrow accent')}
        ${E('fioretti-lettura.titolo', 'La lettura dei fioretti', 'h2')}
        ${E('fioretti-lettura.testo', 'Sarà la volta buona?', 'p')}
        <div class="fio-credit">${E('fioretti-lettura.credit', 'Direzione artistica: <b>Lorenzo Vaccari</b>', 'span')}</div>
        <div class="fio-btn">${audioBtn('milionario', 'Sigla del Milionario')}</div>
        <div class="quiz" aria-live="polite"><span class="quiz-e"></span><span class="quiz-t"></span></div>
      </div>`,
      onEnter: (el) => bindAudio(el),
      onLeave: () => { jingles.stop('milionario'); jingles.stop('esatta'); },
      onCmd: (el, cmd) => {
        if (cmd === 'giusto') verdetto(el, true);
        else if (cmd === 'sbagliato') verdetto(el, false);
        else if (cmd === 'sigla') { if (jingles.playing('milionario')) jingles.stop('milionario'); else { jingles.stop('esatta'); jingles.play('milionario', { restart: false }); } }
      }
    };
    // Subito dopo: solo il video "Chi vuol essere Taccagnardo" in loop, muto, con sigla e Giusto/Sbagliato come prima.
    const loop = {
      id: 'fioretti-loop', title: 'La lettura dei fioretti: video in loop', kind: 'fio', black: true, quiz: true, render: () => `<div class="fio-loop">
        <video data-bg src="gala/media/fioretti-loop.mp4" muted loop playsinline autoplay preload="auto"></video>
        <div class="fio-loop-btn">${audioBtn('milionario', 'Sigla del Milionario')}</div>
        <div class="quiz" aria-live="polite"><span class="quiz-e"></span><span class="quiz-t"></span></div>
      </div>`,
      onEnter: (el) => { bindAudio(el); const v = el.querySelector('video'); if (v) { v.currentTime = 0; v.play().catch(() => {}); } },
      onLeave: () => { jingles.stop('milionario'); jingles.stop('esatta'); },
      onCmd: lettura.onCmd
    };
    const ultima = awards('ultima', 'L\'ultima premiazione', 'I fioretti 2026', [
      { c: 'Mr. Consistenza', prize: '🏆 Coppa', song: 'champions' },
      { c: 'Mr. Tarallo', prize: '🥨 Taralli napoletani', song: 'tarantella' }
    ]);

    // ---------------------------------------------------------------
    // Il programma del 2027: le tappe escono una alla volta
    // ---------------------------------------------------------------
    const PROGRAMMA = [
      { m: 'Aprile', e: '🍾', t: 'Meta Devasto', d: 'Ibiza, Mykonos, Praga, Londra, Benidorm o Cipro: si decide' },
      { m: '1 maggio', e: '🐍', t: 'Fiera dei Serpari', d: 'A Cocullo' },
      { m: 'Agosto', e: '🇻🇳', t: 'Vietnam', d: 'Il viaggio dell\'anno', max: true },
      { m: 'Ottobre', e: '🍺', t: 'Oktoberfest 2.0', d: 'Il ritorno' }
    ];
    const programma = {
      id: 'programma', title: 'Il programma del 2027', kind: 'prog', steps: PROGRAMMA.length,
      render: () => `<div class="prog">
        <header class="aw-head">${E('programma.eyebrow', 'Stagione 2027', 'div', 'eyebrow accent')}${E('programma.titolo', 'Il programma dell\'anno prossimo', 'h2')}</header>
        <div class="prog-line">${PROGRAMMA.map((x, i) => `<div class="pg${x.max ? ' max' : ''}" data-k="${i + 1}">
          <span class="pg-dot" aria-hidden="true"></span>
          ${E(`programma.m${i}`, esc(x.m), 'div', 'pg-m')}
          <div class="pg-e" aria-hidden="true">${x.e}</div>
          ${E(`programma.t${i}`, esc(x.t), 'div', 'pg-t')}
          ${E(`programma.d${i}`, esc(x.d), 'div', 'pg-d')}
          ${x.max ? `<div class="pg-max">${E(`programma.max${i}`, 'Priorità MAX', 'span')}</div>` : ''}
        </div>`).join('')}</div>
      </div>`,
      onStep: (el, step, from) => {
        el.querySelectorAll('.pg').forEach((c) => c.classList.toggle('show', +c.dataset.k <= step));
        if (step === from + 1) { const x = PROGRAMMA[step - 1]; if (x && x.max) fx().fanfare(); else fx().pop(); }
      }
    };

    return { awards, oscar, rap, premiazione, luci, podio, primo, scrivi, lettura, loop, ultima, programma };
  };
})();
