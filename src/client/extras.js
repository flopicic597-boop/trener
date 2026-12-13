// „Мој тренинг“ — додаци: тајмер одмора и штоперица, сличице (вјеверица, љешник) и
// сакупљање љешника на крају тренинга.

/* ---------------- сличице (нацртано за ову апликацију) ---------------- */
export function nutSvg(big = false, size = 28) {
  const husk = big ? `<path d="M7 15c2-6 6-9 13-10 7 1 11 4 13 10-3-2-5-2-6 0-2-2-5-2-7 0-2-2-5-2-7 0-1-2-3-2-6 0z" fill="#7aa84a"/><path d="M11 9c2-1 4-4 4-7M29 9c-2-1-4-4-4-7" stroke="#5c8a34" stroke-width="2" stroke-linecap="round" fill="none"/>` : '';
  return `<svg class="vj-nut${big ? ' big' : ''}" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 7c8 2 13 10 12 19-1 6-6 10-12 10S9 32 8 26C7 17 12 9 20 7z" fill="#b5682f"/>
    <path d="M20 7c-5 3-8 10-7 18 0 5 3 9 7 11-6 0-11-4-12-10C7 17 12 9 20 7z" fill="#9a5424"/>
    <ellipse cx="20" cy="31.5" rx="8.5" ry="4" fill="#e6c79c"/>
    <path d="M25 13c2 2 3 5 3 8" stroke="#e7a06a" stroke-width="2" stroke-linecap="round" fill="none" opacity=".8"/>
    ${husk}</svg>`;
}

/** Вјеверица; items: ствари које је „зарадила“ ('scarf', 'hat', 'glasses', 'house', 'crown');
 *  opts.mood: 'happy' (маше) | 'sleepy' (спава); opts.season: ['santa','sun','bday','mart8','love'] */
export function squirrelSvg(cls = 'vj-squirrel', items = [], opts = {}) {
  const has = (k) => items.includes(k), sea = (k) => (opts.season || []).includes(k), mood = opts.mood || '';
  const house = has('house') ? `<g class="sq-house">
      <rect x="16" y="44" width="13" height="156" rx="4" fill="#9a6a45"/><path d="M29 70q14-4 22-14" stroke="#9a6a45" stroke-width="6" stroke-linecap="round" fill="none"/>
      <ellipse cx="18" cy="22" rx="30" ry="22" fill="#9fcf7a" opacity=".9"/><ellipse cx="44" cy="30" rx="18" ry="14" fill="#86bf62" opacity=".9"/>
      <path d="M2 46h42v-16l-21-16-21 16z" fill="#e7b77a"/><path d="M-1 32l24-20 24 20" stroke="#c0563f" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <rect x="17" y="33" width="10" height="13" rx="5" fill="#7a4b2c"/></g>` : '';
  const santa = sea('santa') ? `<g class="sq-santa"><path d="M51 64q4-30 32-31 14 1 22 12l14 20q-6 4-10 2l-6-10q2 10 5 13-28-9-57-6z" fill="#d8323f"/><path d="M50 63q30-11 60-1l-1 10q-29-9-58 1z" fill="#fff"/><circle cx="116" cy="68" r="6" fill="#ffd34d" stroke="#d9a521" stroke-width="1.5"/><path d="M113 69h6" stroke="#a77b12" stroke-width="1.4"/></g>` : '';
  const hat = !santa && has('hat') && !has('crown') ? `<path d="M52 66q1-28 28-30 27 2 29 28-28-9-57 2z" fill="#8b6fe0"/><path d="M51 66q29-10 58-2v8q-29-8-58 2z" fill="#b8a2f5"/><circle cx="80" cy="33" r="7" fill="#fff"/>` : '';
  const crown = !santa && has('crown') ? `<path d="M60 54l3-20 9 10 8-16 8 16 9-10 3 20z" fill="#f5c542" stroke="#d99a1e" stroke-width="2" stroke-linejoin="round"/><circle cx="80" cy="47" r="3" fill="#e8457f"/><circle cx="67" cy="49" r="2" fill="#5bc0eb"/><circle cx="93" cy="49" r="2" fill="#5bc0eb"/>` : '';
  const glasses = sea('sun') ? `<g class="sq-sun"><path d="M61 70h22l-2 9q-2 5-9 5-8 0-10-6z" fill="#2b1b2e"/><path d="M66 72l5 0" stroke="#7b6a85" stroke-width="2" stroke-linecap="round"/><path d="M83 72l13-4" stroke="#2b1b2e" stroke-width="3" stroke-linecap="round"/><path d="M61 72q-5 0-8 3" stroke="#2b1b2e" stroke-width="3" stroke-linecap="round" fill="none"/></g>` : has('glasses') ? `<circle cx="72" cy="74" r="9.5" fill="rgba(255,255,255,.28)" stroke="#5a2a4a" stroke-width="2.6"/><path d="M81.5 72l14-4" stroke="#5a2a4a" stroke-width="2.6" stroke-linecap="round"/><path d="M62.5 73q-5 0-8 3" stroke="#5a2a4a" stroke-width="2.6" stroke-linecap="round" fill="none"/>` : '';
  const scarf = has('scarf') ? `<path d="M56 103q26 13 50-1l3 10q-29 15-56 1z" fill="#e8457f"/><path d="M93 109l5 26 10-2-4-26z" fill="#d23a70"/><path d="M95 120l10-2M96 127l10-2" stroke="#ffd1e1" stroke-width="2"/>` : '';
  return `<svg class="${cls}" viewBox="0 0 200 200" aria-hidden="true">${house}
    <path d="M118 176c40 2 70-22 70-58 0-26-16-38-30-46 10-8 14-22 6-36-8-15-30-18-42-6-14 13-8 33 6 38 12 4 22 16 20 34-2 24-22 40-44 46z" fill="#c9773d"/>
    <path d="M152 46c-6-8-18-8-24-2-7 8-3 19 6 22" stroke="#e7a06a" stroke-width="5" stroke-linecap="round" fill="none" opacity=".7"/>
    <ellipse cx="98" cy="138" rx="38" ry="44" fill="#d98a4a"/>
    <ellipse cx="88" cy="146" rx="22" ry="30" fill="#f7dcc0"/>
    <path d="M88 62l9-27c5 7 9 16 9 27z" fill="#b8682f"/><path d="M93 56l5-15c3 4 5 9 5 15z" fill="#e9a3b8"/><path d="M97 35c0-5 3-8 6-9" stroke="#b8682f" stroke-width="3" stroke-linecap="round" fill="none"/>
    <circle cx="80" cy="80" r="29" fill="#d98a4a"/>
    <path d="M74 58l2-28c6 6 12 14 13 24z" fill="#c9773d"/><path d="M77 52l1-14c3 3 6 7 6 12z" fill="#f3b8c9"/>
    <path d="M76 30c-2-5 0-9 3-11" stroke="#c9773d" stroke-width="3" stroke-linecap="round" fill="none"/>
    ${hat}${crown}${santa}
    <ellipse cx="60" cy="90" rx="14" ry="11" fill="#f7dcc0"/>
    <circle cx="48" cy="86" r="4" fill="#4a2a18"/>
    ${mood === 'happy' ? '<path d="M67 76q6-8 12 0" stroke="#2e1a10" stroke-width="3.2" stroke-linecap="round" fill="none"/>' : mood === 'sleepy' ? '<path d="M67 74q6 5 12 0" stroke="#2e1a10" stroke-width="3.2" stroke-linecap="round" fill="none"/>' : '<circle cx="73" cy="74" r="5" fill="#2e1a10"/><circle cx="74.6" cy="72.4" r="1.7" fill="#fff"/>'}
    ${glasses}
    <circle cx="82" cy="94" r="6" fill="#f59ab8" opacity=".55"/>
    <path d="M55 98c3 3 7 3 10 0" stroke="#4a2a18" stroke-width="2" stroke-linecap="round" fill="none"/>
    ${scarf}
    <g transform="translate(46 104) scale(.9)">${nutSvg(false, 40).replace(/<svg[^>]*>|<\/svg>/g, '')}</g>
    ${mood === 'happy' ? '<g class="sq-wave"><path d="M66 116q-16-8-24-26" stroke="#c9773d" stroke-width="12" stroke-linecap="round" fill="none"/><ellipse cx="41" cy="88" rx="8" ry="9" fill="#c9773d"/></g>' : '<ellipse cx="60" cy="122" rx="9" ry="7" fill="#c9773d"/>'}<ellipse cx="78" cy="124" rx="9" ry="7" fill="#c9773d"/>
    ${mood === 'happy' ? '<path class="sq-heart" d="M36 50c-4-6-14-3-11 5 2 5 11 10 11 10s9-5 11-10c3-8-7-11-11-5z" fill="#ff5c93"/>' : ''}
    ${mood === 'sleepy' ? '<g class="sq-zzz" fill="#8c5d71" font-family="Exo 2, sans-serif" font-weight="800"><text x="104" y="44" font-size="18">z</text><text x="118" y="28" font-size="24">Z</text></g>' : ''}
    ${sea('mart8') ? '<g class="sq-flower"><path d="M36 128q2-30 4-46" stroke="#4f9a3a" stroke-width="3" fill="none"/><path d="M38 104q-10-4-12-12 9 1 12 8" fill="#5fb04a"/><path d="M32 82q8-14 16 0-2 10-8 10t-8-10z" fill="#e8457f"/><path d="M40 70v14" stroke="#ff8fb6" stroke-width="4"/></g>' : ''}
    ${sea('love') ? '<g class="sq-balloon"><path d="M150 18c-7-11-25-6-20 8 3 9 20 18 20 18s17-9 20-18c5-14-13-19-20-8z" fill="#ff4f86"/><path d="M150 44q-6 30-30 52" stroke="#c98aa3" stroke-width="1.6" fill="none"/></g>' : ''}
    ${sea('bday') ? '<g class="sq-cake"><rect x="6" y="162" width="44" height="26" rx="5" fill="#ffd1e1"/><path d="M6 170q5 6 11 0t11 0 11 0 11 0" stroke="#fff" stroke-width="4" fill="none"/><rect x="4" y="186" width="48" height="5" rx="2" fill="#e8457f"/><rect x="26" y="146" width="4" height="16" rx="2" fill="#8b6fe0"/><path d="M28 136q5 6 0 10-5-4 0-10z" fill="#ffb02e"/></g>' : ''}
    <ellipse cx="78" cy="181" rx="16" ry="7" fill="#c9773d"/><ellipse cx="114" cy="181" rx="16" ry="7" fill="#c9773d"/>
  </svg>`;
}

/* ---------------- звук и вибрација ---------------- */
let ac = null;
/** Мора се позвати из додира (iOS дозвољава звук тек послије додира) */
export function unlockAudio() {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
  } catch { /* без звука */ }
}
export function beep(times = 3) {
  try { navigator.vibrate?.([220, 120, 220, 120, 400]); } catch { /* */ }
  if (!ac) return;
  const t0 = ac.currentTime;
  for (let i = 0; i < times; i++) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = i === times - 1 ? 1175 : 880;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.32);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + i * 0.32 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.32 + (i === times - 1 ? 0.45 : 0.22));
    o.connect(g).connect(ac.destination);
    o.start(t0 + i * 0.32); o.stop(t0 + i * 0.32 + 0.5);
  }
}

/* ---------------- тајмер: одмор (одбројава) и штоперица (броји) ---------------- */
const mmss = (sec) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * Један тајмер на дну екрана. Рачуна по сату (Date.now), па тачно ради и кад се екран
 * угаси или апликација оде у позадину.
 */
export function createTimer() {
  let t = null, iv = null, wake = null, hideTo = null;
  const el = document.createElement('div');
  el.className = 'vj-timer'; el.hidden = true; el.setAttribute('role', 'timer'); el.setAttribute('aria-live', 'off');
  document.body.append(el);

  const lock = async () => { try { wake = wake || (await navigator.wakeLock?.request('screen')) || null; } catch { wake = null; } };
  const unlock = () => { try { wake?.release(); } catch { /* */ } wake = null; };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && t) { lock(); tick(); } });

  function stop() { clearInterval(iv); iv = null; t = null; unlock(); clearTimeout(hideTo); el.hidden = true; el.className = 'vj-timer'; document.body.classList.remove('vj-has-timer'); }
  function show() { clearTimeout(hideTo); el.hidden = false; document.body.classList.add('vj-has-timer'); clearInterval(iv); iv = null; if (t?.mode !== 'offer') { iv = setInterval(tick, 250); lock(); } else unlock(); tick(); }

  function tick() {
    if (!t) return;
    const now = Date.now();
    if (t.mode === 'offer') {
      el.className = 'vj-timer offer';
      el.innerHTML = `<div class="vj-t-main"><span class="vj-t-lbl">Серија урађена ✓</span><b class="vj-t-time">Одмор ${mmss(t.total)}</b></div>
        <button type="button" class="vj-t-btn primary" data-t="go">▶ Крени одмор</button><button type="button" class="vj-t-btn" data-t="x" aria-label="Затвори">✕</button>`;
      return;
    }
    if (t.mode === 'rest') {
      const left = (t.end - now) / 1000;
      if (left <= 0) {
        if (!t.rang) { t.rang = true; beep(3); }
        el.className = 'vj-timer go';
        el.innerHTML = `<div class="vj-t-main"><span class="vj-t-lbl">Одмор је готов</span><b class="vj-t-time">Сљедећа серија! 💪</b></div><button type="button" class="vj-t-btn" data-t="x">У реду</button>`;
        clearInterval(iv); iv = null; unlock();
        hideTo = setTimeout(stop, 8000);
        return;
      }
      const pct = Math.max(0, Math.min(100, 100 - (left / t.total) * 100));
      el.className = 'vj-timer rest';
      el.innerHTML = `<div class="vj-t-bar" style="width:${pct}%"></div><div class="vj-t-main"><span class="vj-t-lbl">Одмор</span><b class="vj-t-time">${mmss(Math.ceil(left))}</b></div>
        <button type="button" class="vj-t-btn" data-t="-15" aria-label="15 секунди мање">−15</button><button type="button" class="vj-t-btn" data-t="15" aria-label="15 секунди више">+15</button><button type="button" class="vj-t-btn" data-t="x">Прескочи</button>`;
    } else {
      const sec = (now - t.start) / 1000;
      if (t.plan && sec >= t.plan && !t.rang) { t.rang = true; beep(2); }
      el.className = 'vj-timer watch' + (t.plan && sec >= t.plan ? ' reached' : '');
      el.innerHTML = `<div class="vj-t-main"><span class="vj-t-lbl">${t.label || 'Штоперица'}${t.plan ? ` · циљ ${mmss(t.plan)}` : ''}</span><b class="vj-t-time">${mmss(Math.floor(sec))}</b></div>
        <button type="button" class="vj-t-btn primary" data-t="stop">${t.onStop ? 'Стоп и упиши' : 'Стоп'}</button><button type="button" class="vj-t-btn" data-t="x" aria-label="Одустани">✕</button>`;
    }
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-t]'); if (!b || !t) { if (b) stop(); return; }
    unlockAudio();
    const a = b.dataset.t;
    if (a === 'x') return stop();
    if (a === 'go') { const sec = t.total; t = { mode: 'rest', end: Date.now() + sec * 1000, total: sec }; show(); return; }
    if (a === 'stop') {
      const sec = Math.round((Date.now() - t.start) / 1000), cb = t.onStop;
      stop();
      if (cb) await cb(sec); else showResult(sec);
      return;
    }
    const d = Number(a);
    if (t.mode === 'rest' && d) { t.end += d * 1000; t.total = Math.max(t.total + d, 5); tick(); }
  });

  function showResult(sec) {
    el.hidden = false; el.className = 'vj-timer go'; document.body.classList.add('vj-has-timer');
    el.innerHTML = `<div class="vj-t-main"><span class="vj-t-lbl">Штоперица</span><b class="vj-t-time">${mmss(sec)}</b></div><button type="button" class="vj-t-btn" data-t="x">У реду</button>`;
    hideTo = setTimeout(stop, 10000);
  }

  return {
    /** одмор послије серије */
    rest(sec) { unlockAudio(); t = { mode: 'rest', end: Date.now() + sec * 1000, total: sec }; show(); },
    /** штоперица; onStop(sec) — упис у серију (или ништа за слободну штоперицу) */
    watch({ plan = null, label = '', onStop = null } = {}) { unlockAudio(); t = { mode: 'watch', start: Date.now(), plan, label, onStop }; show(); },
    /** понуда одмора послије серије — одбројавање креће тек на додир „Крени одмор“ */
    offer(sec) { if (t && (t.mode === 'watch' || t.mode === 'rest')) return; t = { mode: 'offer', total: sec }; show(); },
    get mode() { return t?.mode || null; },
    stop,
  };
}

/* ---------------- љешници на крају тренинга ---------------- */
/** Прекривач са расутим љешницима; „Сакупи“ их убаци у корпу. Резолвује true (сакупљено) или false. */
export function collectNuts({ s, b, first = '' }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'vj-nutov';
    const small = Math.min(s, 40); // више од 40 се не црта (број је ипак тачан)
    const pos = Array.from({ length: small + b }, (_, i) => ({ x: 8 + ((i * 37) % 84), y: 8 + ((i * 53 + (i % 3) * 11) % 52), r: ((i * 47) % 50) - 25, big: b && i === small }));
    ov.innerHTML = `<div class="vj-nutbox" role="dialog" aria-modal="true" aria-label="Сакупи љешнике">
      <div class="vj-nutfield">${pos.map((p, i) => `<span class="vj-nf${p.big ? ' big' : ''}" style="left:${p.x}%;top:${p.y}%;--r:${p.r}deg;--d:${i * 18}ms">${nutSvg(p.big, p.big ? 54 : 30)}</span>`).join('')}
        <div class="vj-basket">${squirrelSvg('vj-sq-mini')}</div></div>
      <h2>${first ? 'Браво, ' + first + '!' : 'Браво!'} 🐿️</h2>
      <p class="vj-nutsum"><b>${s}</b> ${s === 1 ? 'љешник' : 'љешника'} за урађене серије${b ? ` <br>+ <b>1 велики љешник</b> за комплетан тренинг!` : '<br><span class="vj-muted">Велики љешник стиже кад урадиш све серије.</span>'}</p>
      <button type="button" class="vj-btn primary big" data-n="go">🧺 Сакупи и пошаљи</button>
      <button type="button" class="vj-btn ghost" data-n="no">Не сада</button></div>`;
    document.body.append(ov);
    requestAnimationFrame(() => ov.classList.add('in'));
    ov.addEventListener('click', (e) => {
      const a = e.target.closest('[data-n]')?.dataset.n;
      if (a === 'no') { ov.remove(); resolve(false); }
      if (a === 'go') {
        unlockAudio();
        ov.querySelectorAll('[data-n]').forEach((x) => (x.disabled = true));
        ov.classList.add('collect');
        setTimeout(() => { ov.remove(); resolve(true); }, 1300);
      }
    });
  });
}
