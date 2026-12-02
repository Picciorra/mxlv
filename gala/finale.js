// Gran Galà MXLV: Atti 5, 6 e 7 (Rembrandt Awards, Manu Rap, premiazione, fioretti).
// Le canzoni protette non stanno nel repo: si scelgono dal computer la sera stessa e restano salvate nel browser.
(() => {
  'use strict';

  // ---------------------------------------------------------------
  // Audio della serata: file scelti dal computer, salvati in IndexedDB
  // ---------------------------------------------------------------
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
      try { const blob = await tx('readonly', (s) => s.get(key)); if (blob) urls[key] = URL.createObjectURL(blob); } catch (e) { /* niente */ }
      return urls[key] || BUNDLED[key] || null;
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
    async function play(key, { restart = true } = {}) {
      const u = await load(key); if (!u) return false;
      const a = players[key] || (players[key] = new Audio(u));
      if (a.src !== u) a.src = u;
      if (restart) a.currentTime = 0;
      a.play().catch(() => {});
      return true;
    }
    function stop(key) { const a = players[key]; if (a) a.pause(); }
    function stopAll() { Object.keys(players).forEach(stop); }
    const playing = (key) => !!(players[key] && !players[key].paused);
    return { load, pick, play, stop, stopAll, playing };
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
        b.querySelector('.jg-s').textContent = has ? 'tasto M' : 'Scegli il file audio';
      };
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!(await jingles.load(key))) { await jingles.pick(key); paint(); return; }
        if (jingles.playing(key)) jingles.stop(key); else await jingles.play(key);
        paint();
      });
      b.addEventListener('contextmenu', async (e) => { e.preventDefault(); e.stopPropagation(); await jingles.pick(key); paint(); });
      paint();
      const iv = setInterval(() => { if (!el.isConnected) { clearInterval(iv); return; } paint(); }, 700);
    }
  }
  // Tasto M: il primo pulsante audio della slide corrente
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'm' || (e.target && (e.target.isContentEditable || (e.target.closest && e.target.closest('input, select'))))) return;
    const b = document.querySelector('.slide.in [data-jingle]'); if (b) b.click();
  });

  window.GALA_AUDIO = { btn: audioBtn, bind: bindAudio };

  window.GALA_FINALE = ({ E, esc, avatar }) => {
    const first = (n) => n.split(' ')[0];

    // ---------------------------------------------------------------
    // Rembrandt Awards: a ogni clic la categoria, al clic dopo il vincitore
    // ---------------------------------------------------------------
    const awards = (id, title, eyebrow, list) => ({
      id, title, kind: 'aw', steps: list.length * 2,
      render: () => `<div class="aw">
        <header class="aw-head">${E(id + '.eyebrow', esc(eyebrow), 'div', 'eyebrow accent')}${E(id + '.titolo', esc(title), 'h2')}</header>
        <div class="aw-stage">
          <div class="aw-intro">🏆</div>
          ${list.map((a, i) => `<div class="aw-card${a.img ? ' has-img' : ''}" data-k="${i}">${a.img ? `<img class="aw-pic" src="${a.img}" alt="">` : ''}
            <div class="aw-num">${i + 1} di ${list.length}${a.prize ? '<span class="aw-prize">🎁 Con premio</span>' : ''}</div>
            ${E(`${id}.c${i}`, esc(a.c), 'h3', 'aw-cat')}
            <div class="aw-env"><span class="aw-q">And the winner is...</span>${E(`${id}.w${i}`, esc(a.w), 'div', 'aw-win')}</div>
          </div>`).join('')}
        </div>
        <div class="aw-strip">${list.map((a, i) => `<div class="aw-chip" data-k="${i}"><span>${esc(a.c)}</span><b>${esc(a.w)}</b></div>`).join('')}</div>
      </div>`,
      onStep: (el, step, from) => {
        const k = Math.ceil(step / 2) - 1; const open = step > 0 && step % 2 === 0;
        el.querySelector('.aw-intro').classList.toggle('gone', step > 0);
        el.querySelectorAll('.aw-card').forEach((c) => { const i = +c.dataset.k; c.classList.toggle('on', i === k); c.classList.toggle('open', i === k && open); });
        el.querySelectorAll('.aw-chip').forEach((c) => { const i = +c.dataset.k; c.classList.toggle('show', i < k || (i === k && open)); });
        if (step === from + 1) {
          if (open) { fx().fanfare(); } else { fx().whoosh(); let n = 0; const iv = setInterval(() => { if (!el.isConnected || ++n > 8) { clearInterval(iv); return; } fx().tick(); }, 90); }
        }
      }
    });

    // ---------------------------------------------------------------
    // Manu Rap: le parole chiave galleggiano, a ogni clic ne esce una in grande
    // ---------------------------------------------------------------
    const RAP = ['Baccalove', 'Biscia', 'Presenza', 'X', 'Aereo ✈️', 'Malese', 'Fottuto', 'Briscola', 'Molina', 'Cobra', 'Flep', 'Slanzi', 'Mister X', 'Squalo', 'Cena Stirata', 'Laguna Lou', 'Mercoledì', '✅'];
    const ORDER = [0, 5, 2, 10, 13, 1, 7, 4, 15, 3, 8, 12, 6, 16, 9, 14, 11, 17];
    const rap = {
      id: 'manurap', title: 'Manu Rap', kind: 'rap', steps: RAP.length,
      render: () => `<div class="rap">
        <header class="aw-head">${E('manurap.eyebrow', 'Rembrandt Awards', 'div', 'eyebrow accent')}${E('manurap.titolo', 'Manu Rap', 'h2')}</header>
        <div class="rap-cloud">${RAP.map((w, i) => `<span class="rw" data-i="${i}" style="--x:${2 + (i % 6) * 16 + ((i * 7) % 5)}%;--y:${6 + Math.floor(i / 6) * 32 + ((i * 11) % 9)}%;--d:${(i % 5) * 0.7}s;--s:${0.8 + (i % 4) * 0.18}">${esc(w)}</span>`).join('')}</div>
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
    const CLASSIFICA = [ // provvisoria: si aggiorna dopo il 16/12
      { pos: 10, p: 'Gianluca Brunello', zona: 'flop', items: [['🦗', 'Penitenza', 'Insetti da mangiare']] },
      { pos: 9, p: 'Cesare Zanichelli', zona: 'flop', items: [['🥔', 'Penitenza', 'Patatina salata'], ['🏳️‍🌈', 'Premio', 'Gay Card']] },
      { pos: 8, p: 'Filippo Fontanesi', zona: 'mid' },
      { pos: 7, p: 'Fabrizio Fontana', zona: 'mid' },
      { pos: 6, p: 'Mattia Piccinelli', zona: 'mid' },
      { pos: 5, p: 'Lorenzo Vaccari', zona: 'mid' },
      { pos: 4, p: 'Simone Biondo', zona: 'mid' },
      { pos: 3, p: 'Elia Salardi', zona: 'podio', items: [['☂️', 'Premio', 'Ombrello Rembrandts'], ['🟠', 'Premio', 'Una giustificazione']] },
      { pos: 2, p: 'Davide Molinaro', zona: 'podio', items: [['🍽️', 'Premio', 'Una cena del mercoledì offerta'], ['🌲', 'Premio', 'Arbre Magique']] },
      { pos: 1, p: 'Giacomo Tacconi', zona: 'podio', items: [['👕', 'Premio', 'La maglietta del campione'], ['💀', 'Premio', 'Il malus del campione'], ['🟠', 'Premio', 'Una giustificazione']] }
    ];
    const premiazione = {
      id: 'premiazione', title: 'Premiazione dal decimo al primo', kind: 'prem', steps: CLASSIFICA.length,
      render: () => `<div class="prem">
        <header class="aw-head">${E('premiazione.eyebrow', 'La classifica 2026', 'div', 'eyebrow accent')}${E('premiazione.titolo', 'Dal decimo al primo', 'h2')}</header>
        <div class="prem-ladder">${[...CLASSIFICA].reverse().map((r) => `<div class="pl z-${r.zona}" data-pos="${r.pos}"><b>${r.pos}°</b><span class="pl-f">${avatar(r.p)}</span><span class="pl-n">${esc(first(r.p))}</span></div>`).join('')}</div>
        <div class="prem-stage">
          <div class="prem-zone" data-zone="mid">⚔️ La battaglia dall'8° al 4°</div>
          ${CLASSIFICA.map((r, i) => `<div class="pc z-${r.zona}" data-k="${i + 1}">
            <div class="pc-pos">${r.pos}°</div>
            <div class="pc-face">${avatar(r.p)}</div>
            <div class="pc-name">${esc(r.p)}</div>
            ${r.items ? `<div class="pc-items">${r.items.map(([e, t, l], j) => `<div class="pci ${t === 'Penitenza' ? 'pen' : 'pre'}" style="--dl:${0.9 + j * 0.45}s"><span class="pci-e">${e}</span><span class="pci-t">${t}</span>${E(`premiazione.i${i}_${j}`, esc(l), 'span', 'pci-l')}</div>`).join('')}</div>` : ''}
          </div>`).join('')}
        </div>
        <div class="prem-foot">${audioBtn('fein', 'FE!N per il primo')}</div>
      </div>`,
      onEnter: (el) => bindAudio(el),
      onStep: (el, step, from) => {
        el.querySelectorAll('.pc').forEach((c) => c.classList.toggle('on', +c.dataset.k === step));
        const shown = CLASSIFICA.slice(0, step).map((r) => r.pos);
        el.querySelectorAll('.pl').forEach((p) => p.classList.toggle('show', shown.includes(+p.dataset.pos)));
        const r = CLASSIFICA[step - 1];
        el.querySelector('.prem-zone').classList.toggle('show', !!r && r.zona === 'mid');
        if (step !== from + 1 || !r) return;
        if (r.zona === 'flop') { fx().thud(); later(el, 400, () => fx().womp()); }
        else if (r.zona === 'mid') { fx().whoosh(); later(el, 300, () => fx().pop()); }
        else if (r.pos === 1) { jingles.play('fein').then((ok) => { if (!ok) fx().fanfare(); }); }
        else { fx().up(); later(el, 500, () => fx().fanfare()); }
      }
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
      </div>`
    };
    const lettura = {
      id: 'fioretti-lettura', title: 'La lettura dei fioretti (tasto M = musica)', kind: 'fio', render: () => `<div class="fio">
        <div class="fio-ic" aria-hidden="true">📜</div>
        ${E('fioretti-lettura.eyebrow', 'I fioretti 2027', 'div', 'eyebrow accent')}
        ${E('fioretti-lettura.titolo', 'La lettura dei fioretti', 'h2')}
        ${E('fioretti-lettura.testo', 'Sarà la volta buona?', 'p')}
        <div class="fio-btn">${audioBtn('milionario', 'Il milionario')}</div>
      </div>`,
      onEnter: (el) => bindAudio(el)
    };
    const ultima = awards('ultima', 'L\'ultima premiazione', 'I fioretti 2026', [
      { c: 'Mr. Consistenza', w: 'Da decidere', prize: true },
      { c: 'Mr. Tarallo', w: 'Da decidere' }
    ]);

    return { awards, rap, premiazione, scrivi, lettura, ultima };
  };
})();
