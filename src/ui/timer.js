// Штоперица на тренингу (трака изнад доње траке):
//  • пауза — одбројавање послије означене серије (−15 / +15 с);
//  • вјежба на вријеме (планк, зид, кардио) — 3-2-1 за намјештање, па одбројавање од плана
//    или бројање навише кад плана нема; при заустављању секунде се уписују у серију.
// Вријеме се рачуна из сата (Date.now), па је тачно и кад телефон успори позадинску страницу.
import { esc } from '../lib/util.js';

export const LEAD_IN = 3; // секунде „3-2-1“ прије вјежбе

let st = null;   // { mode: 'rest'|'down'|'up', label, t0, end, total, onStop, finished }
let el = null, iv = null, audio = null, wake = null;

const mmss = (sec) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Стање штоперице у тренутку `now` (чиста функција, ради и у тестовима) */
export function timerView(t, now) {
  if (!t) return null;
  if (t.mode === 'rest') { const left = (t.end - now) / 1000; return { phase: left > 0 ? 'run' : 'over', shown: Math.ceil(Math.max(0, left)), left }; }
  const since = (now - t.t0) / 1000;
  if (since < LEAD_IN) return { phase: 'lead', shown: Math.ceil(LEAD_IN - since), elapsed: 0 };
  const elapsed = Math.floor(since - LEAD_IN);
  if (t.mode === 'down') { const left = t.total - elapsed; return { phase: left > 0 ? 'run' : 'over', shown: Math.max(0, left), elapsed: Math.min(elapsed, t.total) }; }
  return { phase: 'run', shown: elapsed, elapsed };
}

function beep(freq = 880, ms = 160, times = 1) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * (ms / 1000 + 0.09);
      o.frequency.value = freq; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
      o.start(at); o.stop(at + ms / 1000 + 0.02);
    }
  } catch { /* звук није доступан */ }
  try { navigator.vibrate?.(times > 1 ? [200, 100, 200, 100, 300] : 120); } catch { /* */ }
}

async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
    if (!on && wake) { await wake.release(); wake = null; }
  } catch { wake = null; }
}

function ensureEl() {
  if (el && el.isConnected) return el;
  el = document.createElement('div');
  el.className = 'timerbar'; el.setAttribute('role', 'timer'); el.setAttribute('aria-live', 'off');
  document.body.appendChild(el);
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b || !st) return;
    if (b.dataset.t === 'minus') st.end -= 15000;
    if (b.dataset.t === 'plus') st.end += 15000;
    if (b.dataset.t === 'stop') return finish(true);
    if (b.dataset.t === 'x') return stopTimer();
    draw();
  };
  return el;
}

let lastShown = null;
function draw() {
  if (!st) return;
  const v = timerView(st, Date.now());
  const box = ensureEl();
  const over = v.phase === 'over';
  box.className = 'timerbar ' + st.mode + (v.phase === 'lead' ? ' lead' : '') + (over ? ' over' : '');
  const big = v.phase === 'lead' ? String(v.shown) : over && st.mode === 'rest' ? '0:00' : mmss(v.shown);
  const sub = st.mode === 'rest' ? (over ? 'Пауза је готова — сљедећа серија!' : 'Пауза') : v.phase === 'lead' ? 'Намјести се…' : st.mode === 'down' ? `Још · план ${mmss(st.total)}` : 'Штоперица';
  const btns = st.mode === 'rest'
    ? '<button class="btn sm" data-t="minus">−15</button><button class="btn sm" data-t="plus">+15</button><button class="btn sm icon" data-t="x" aria-label="Затвори штоперицу">✕</button>'
    : `<button class="btn sm primary" data-t="stop">${v.phase === 'lead' ? 'Почни одмах' : 'Стоп ✓'}</button><button class="btn sm icon" data-t="x" aria-label="Одустани">✕</button>`;
  // цртај само кад се нешто промијени (дугмад остају иста док се држе)
  const key = big + '|' + sub + '|' + box.className + '|' + (v.phase === 'lead');
  if (key === lastShown) return;
  lastShown = key;
  box.innerHTML = `<div class="tb-time">${big}</div><div class="tb-txt"><b>${esc(st.label)}</b><small>${sub}</small></div><div class="tb-btns">${btns}</div>`;
}

function loop() {
  if (!st) return;
  const v = timerView(st, Date.now());
  if (st.mode !== 'rest' && v.phase === 'lead' && v.shown !== st.lastLead) { st.lastLead = v.shown; beep(660, 110); }
  if (st.mode !== 'rest' && v.phase !== 'lead' && !st.started) { st.started = true; beep(990, 260); }
  if (st.mode === 'down' && v.phase === 'over' && !st.finished) { beep(990, 220, 3); return finish(true); }
  if (st.mode === 'rest' && v.phase === 'run') st.warned = false;
  if (st.mode === 'rest' && v.phase === 'over' && !st.warned) { st.warned = true; beep(990, 220, 3); setTimeout(() => { if (st && st.mode === 'rest' && timerView(st, Date.now()).phase === 'over') stopTimer(); }, 15000); }
  draw();
}

function run(next) {
  stopTimer(true);
  st = next; lastShown = null;
  // откључава звук на iPhone-у (мора у оквиру додира)
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { /* */ }
  keepAwake(true);
  draw();
  iv = setInterval(loop, 200);
}

/** Пауза послије серије */
export function startRest(sec, label = 'Пауза') {
  const s = Number(sec) > 0 ? Number(sec) : 90;
  run({ mode: 'rest', label, end: Date.now() + s * 1000 });
}

/** Вјежба на вријеме: са планом одбројава, без плана броји навише. onStop(секунде) уписује резултат. */
export function startExercise({ planSec = null, label = 'Вјежба', onStop }) {
  const down = Number(planSec) > 0;
  run({ mode: down ? 'down' : 'up', label, t0: Date.now(), total: down ? Number(planSec) : 0, onStop });
}

async function finish(save) {
  if (!st || st.finished) return;
  st.finished = true;
  const t = st;
  let v = timerView(t, Date.now());
  if (v.phase === 'lead') { t.t0 = Date.now() - LEAD_IN * 1000; t.finished = false; t.started = true; beep(990, 260); return draw(); } // „Почни одмах“
  stopTimer();
  if (save && t.onStop && t.mode !== 'rest' && v.elapsed > 0) await t.onStop(v.elapsed);
}

export function stopTimer(keepAudio = false) {
  clearInterval(iv); iv = null; st = null; lastShown = null;
  if (el) { el.remove(); el = null; }
  if (!keepAudio) keepAwake(false);
}

export const timerActive = () => !!st;

// штоперица живи само на страници тренинга
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/trening/')) stopTimer(); });
