// „Мој тренинг“ — апликација за клијента (телефон, нпр. iPhone). Клијент види само тренинге које
// му је тренер послао, потврђује урађено и мијења стварна понављања, килаже и трајање.
// Подаци су на телефону (IndexedDB) и раде без интернета; размјена са тренером је шифрована
// кључем из кода за повезивање (види src/sync/share.js).
import '@fontsource/exo-2/cyrillic-700.css';
import '@fontsource/exo-2/latin-700.css';
import '@fontsource/exo-2/cyrillic-800-italic.css';
import '@fontsource/exo-2/latin-800-italic.css';
import '../styles.css';
import './client.css';
import Dexie from 'dexie';
import { registerSW } from 'virtual:pwa-register';
import { esc, fmtNum, parseNum, parseDuration, today, addDays, fmtDateLong, fmtDateTime, nowIso, sortBy } from '../lib/util.js';
import { deriveKey, verifyCheck, randomSalt } from '../sync/crypto.js';
import { createClientShare, shareBackend, normCode } from '../sync/share.js';

const ENV_URL = import.meta.env?.VITE_SUPABASE_URL || '';
const ENV_KEY = import.meta.env?.VITE_SUPABASE_KEY || '';
const DEMO = new URLSearchParams(location.search).has('proba');

/* ---------------- локална база на телефону ---------------- */
const ldb = new Dexie(DEMO ? 'trener-vjezbac-proba' : 'trener-vjezbac');
ldb.version(1).stores({ recs: 'k, tbl, dirty', meta: 'key' });
const store = {
  get: (k) => ldb.recs.get(k).then((r) => r || null),
  put: (r) => ldb.recs.put(r),
  all: () => ldb.recs.toArray(),
  dirty: () => ldb.recs.where('dirty').equals(1).toArray(),
};
const meta = { get: async (k) => (await ldb.meta.get(k))?.value ?? null, set: (k, v) => ldb.meta.put({ key: k, value: v }), del: (k) => ldb.meta.delete(k) };

const st = { sb: null, share: null, phase: 'boot', syncing: false, error: null, last: null, timer: null, debounce: null, view: null };
const app = document.getElementById('vj');

/* ---------------- помоћно ---------------- */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const mmss = (sec) => (sec === null || sec === undefined ? '' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);
const num = (v) => (v === null || v === undefined || v === '' ? null : v);
function toast(msg, bad = false) {
  const t = document.createElement('div'); t.className = 'vj-toast' + (bad ? ' bad' : ''); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2600);
}

/* ---------------- пријава и повезивање ---------------- */
async function supa() {
  if (st.sb) return st.sb;
  if (!ENV_URL || !ENV_KEY) throw new Error('Апликација није подешена за пренос (недостаје адреса сервера).');
  const { createSupabase } = await import('../sync/supabase.js');
  st.sb = createSupabase(ENV_URL, ENV_KEY, 'vjezbac-auth');
  return st.sb;
}

async function boot() {
  if (DEMO) return bootDemo();
  try {
    const key = await meta.get('key'), shareId = await meta.get('shareId');
    if (key && shareId) {
      // тренинзи су на телефону — приказ одмах, и без интернета
      start(key, shareId);
      return;
    }
    const sb = await supa();
    const { data } = await sb.auth.getSession();
    st.phase = data?.session ? 'code' : 'login';
  } catch (e) { st.error = e.message; st.phase = 'login'; }
  render();
}

function start(key, shareId, backend = null) {
  st.share = { key, shareId, engine: null, backend };
  st.phase = 'home';
  render();
  syncNow();
  if (!st.timer) {
    st.timer = setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60 * 1000);
    addEventListener('online', () => syncNow());
    document.addEventListener('visibilitychange', () => syncNow());
  }
}

async function engine() {
  if (st.share.engine) return st.share.engine;
  const backend = st.share.backend || shareBackend(await supa(), st.share.shareId);
  st.share.engine = createClientShare({ store, meta, backend, key: st.share.key });
  return st.share.engine;
}

async function syncNow() {
  if (!st.share || st.syncing) return;
  if (!navigator.onLine) { st.error = null; return paintSync(); }
  st.syncing = true; paintSync();
  try {
    if (!DEMO) {
      const { data } = await (await supa()).auth.getSession();
      if (!data?.session) { st.error = 'Пријава је истекла — пријавите се поново (тренинзи остају на телефону).'; st.phase = 'relogin'; return render(); }
    }
    const r = await (await engine()).sync();
    st.last = r.at; st.error = null;
    // нови подаци од тренера: освјежи приказ (али не док се нешто уписује)
    if (r.pulled && st.phase === 'home' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) render();
  } catch (e) {
    st.error = /Failed to fetch|NetworkError|Load failed/i.test(e.message) ? null : e.message;
  } finally { st.syncing = false; paintSync(); }
}
const later = () => { clearTimeout(st.debounce); st.debounce = setTimeout(syncNow, 2500); };

async function paintSync() {
  const el = document.getElementById('vj-sync');
  if (!el) return;
  const pend = (await store.dirty()).length;
  const last = st.last || (await meta.get('lastAt'));
  el.className = 'vj-sync' + (st.error ? ' bad' : pend ? ' wait' : '');
  el.textContent = st.syncing ? 'Шаљем тренеру…'
    : st.error ? st.error
    : pend ? (navigator.onLine ? `Чека слање: ${pend}` : `Без интернета — сачувано на телефону (${pend}), шаље се чим се веза врати`)
    : last ? `✓ Тренер има све · ${fmtDateTime(last)}` : 'Сачувано на телефону';
}

function loginView(again = false) {
  const hint = isIOS && !standalone() ? `<div class="vj-card vj-install"><b>Прво додајте апликацију на почетни екран</b>
      <ol><li>Доле у Safari-ју додирните дугме <b>Дијели</b> (квадрат са стрелицом нагоре).</li><li>Изаберите <b>„Додај на почетни екран“</b> (Add to Home Screen) → <b>Додај</b>.</li><li>Затворите Safari и отворите <b>„Мој тренинг“</b> са почетног екрана, па се тамо пријавите.</li></ol>
      <p class="vj-muted">Тако тренинзи остају сачувани на телефону и раде без интернета.</p></div>` : '';
  return `<div class="vj-wrap vj-login">
    <div class="vj-brand"><img src="ikona-lf-192.png" width="64" height="64" alt=""><h1>Мој тренинг</h1></div>
    ${hint}
    <form class="vj-card vj-form" id="lf">
      <p>${again ? 'Пријава је истекла. Пријавите се поново — урађено је сачувано на телефону.' : 'Пријавите се налогом који вам је дао тренер.'}</p>
      <label>Е-пошта<input name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" required></label>
      <label>Лозинка<input name="password" type="password" autocomplete="current-password" required></label>
      <button class="vj-btn primary" type="submit">Пријава</button>
      <p class="vj-err" id="lerr">${esc(st.error || '')}</p>
    </form></div>`;
}
function codeView() {
  return `<div class="vj-wrap vj-login">
    <div class="vj-brand"><img src="ikona-lf-192.png" width="64" height="64" alt=""><h1>Повезивање</h1></div>
    <form class="vj-card vj-form" id="cf">
      <p>Унесите <b>код за повезивање</b> који сте добили од тренера (16 знакова, нпр. ABCD-EFGH-JKLM-NPQR). Уноси се само једном.</p>
      <label>Код<input name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required></label>
      <button class="vj-btn primary" type="submit">Повежи</button>
      <p class="vj-err" id="cerr">${esc(st.error || '')}</p>
      <button class="vj-btn ghost" type="button" id="out">Одјава</button>
    </form></div>`;
}

/* ---------------- подаци за приказ ---------------- */
async function loadAll() {
  const rows = (await store.all()).filter((r) => !r.rec.deleted);
  const by = (t) => rows.filter((r) => r.tbl === t).map((r) => r.rec);
  return { client: by('clients')[0] || null, ex: new Map(by('exercises').map((e) => [e.id, e])), sessions: by('sessions'), ses: by('sessionExercises'), sets: by('sets') };
}
function sessionParts(D, sid) {
  const exs = sortBy(D.ses.filter((e) => e.sessionId === sid), 'position');
  return exs.map((e) => ({ ...e, ex: D.ex.get(e.exerciseId) || { name: 'Вјежба', type: 'load' }, sets: sortBy(D.sets.filter((x) => x.sessionExerciseId === e.id), 'position') }));
}

/* ---------------- почетна ---------------- */
function card(s, D) {
  const parts = sessionParts(D, s.id), n = parts.reduce((a, p) => a + p.sets.length, 0), d = parts.reduce((a, p) => a + p.sets.filter((x) => x.done).length, 0);
  const done = s.status === 'done';
  return `<a class="vj-card vj-ses ${done ? 'done' : ''}" href="#/t/${s.id}">
    <div class="vj-ses-top"><span class="vj-date">${esc(fmtDateLong(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</span>${done ? '<span class="vj-chip ok">✓ урађено</span>' : s.date < today() ? '<span class="vj-chip warn">није потврђено</span>' : s.date === today() ? '<span class="vj-chip acc">данас</span>' : ''}</div>
    <b class="vj-ses-name">${esc(s.programName || 'Тренинг')}</b>
    <span class="vj-muted">${parts.length} ${parts.length === 1 ? 'вјежба' : 'вјежби'} · ${done ? `${d}/${n} серија` : `${n} серија`}</span></a>`;
}
async function homeView() {
  const D = await loadAll(), t = today();
  const list = D.sessions.filter((s) => s.status !== 'skipped');
  const todayL = list.filter((s) => s.date === t).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const next = list.filter((s) => s.date > t && s.status !== 'done').sort((a, b) => a.date.localeCompare(b.date));
  const open = list.filter((s) => s.date < t && s.status !== 'done' && s.date >= addDays(t, -14)).sort((a, b) => b.date.localeCompare(a.date));
  const done = list.filter((s) => s.status === 'done' && s.date !== t).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  const sec = (title, arr, empty) => `<section class="vj-sec"><h2>${title}</h2>${arr.length ? arr.map((s) => card(s, D)).join('') : `<p class="vj-muted vj-empty">${empty}</p>`}</section>`;
  return `<div class="vj-wrap">
    <header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>${D.client ? 'Здраво, ' + esc(D.client.firstName) : 'Тренинзи'}</h1></div><button class="vj-icon" id="menu" aria-label="Мени">⋯</button></header>
    <div id="vj-sync" class="vj-sync"></div>
    ${sec('Данас', todayL, 'Данас нема заказаног тренинга.')}
    ${open.length ? sec('Није потврђено', open, '') : ''}
    ${sec('Сљедећи тренинзи', next, D.sessions.length ? 'Нема заказаних тренинга.' : 'Још нема тренинга — тренер ће их ускоро послати.')}
    ${done.length ? sec('Урађено', done, '') : ''}
  </div>`;
}

/* ---------------- тренинг ---------------- */
function planText(ex, x, cardio) {
  if (cardio) return [x.planDurationSec ? mmss(x.planDurationSec) + ' мин' : '', x.planDistanceKm ? fmtNum(x.planDistanceKm) + ' km' : '', x.planZone ? 'зона ' + x.planZone : ''].filter(Boolean).join(' · ');
  if (ex.type === 'time') return [x.planDurationSec ? mmss(x.planDurationSec) : '', x.planWeightKg ? fmtNum(x.planWeightKg) + ' kg' : ''].filter(Boolean).join(' · ');
  return [x.planReps ? x.planReps + ' пон.' : '', x.planWeightKg ? fmtNum(x.planWeightKg) + ' kg' : ''].filter(Boolean).join(' × ');
}
const field = (id, f, label, val, ph, mode = 'decimal', step = null) => `<label class="vj-f"><span>${label}</span><div class="vj-step">${step ? `<button type="button" class="vj-pm" data-pm="-${step}" data-set="${id}" data-f="${f}" aria-label="мање">−</button>` : ''}<input data-set="${id}" data-f="${f}" inputmode="${mode}" value="${esc(val)}" placeholder="${esc(ph)}" autocomplete="off">${step ? `<button type="button" class="vj-pm" data-pm="${step}" data-set="${id}" data-f="${f}" aria-label="више">+</button>` : ''}</div></label>`;

function setRow(p, x, i, locked) {
  const ex = p.ex, cardio = ex.category === 'Кардио';
  let fields;
  if (cardio) fields = field(x.id, 'durationSec', 'мин', mmss(x.durationSec), mmss(x.planDurationSec) || '0:00', 'text') + field(x.id, 'distanceKm', 'km', fmtNum(x.distanceKm), fmtNum(x.planDistanceKm) || '') + field(x.id, 'avgHr', 'пулс', x.avgHr ?? '', '', 'numeric');
  else if (ex.type === 'time') fields = field(x.id, 'durationSec', 'вријеме', mmss(x.durationSec), mmss(x.planDurationSec) || '0:00', 'text') + field(x.id, 'weightKg', 'kg', fmtNum(x.weightKg), fmtNum(x.planWeightKg), 'decimal', 2.5);
  else fields = field(x.id, 'reps', 'понављања', x.reps ?? '', x.planReps ?? '', 'numeric', 1) + field(x.id, 'weightKg', ex.type === 'bw' ? 'додатни kg' : 'kg', fmtNum(x.weightKg), fmtNum(x.planWeightKg), 'decimal', 2.5);
  return `<div class="vj-set ${x.done ? 'on' : ''}" data-row="${x.id}">
    <button type="button" class="vj-check" data-done="${x.id}" aria-pressed="${!!x.done}" aria-label="Серија ${i + 1} урађена" ${locked ? 'disabled' : ''}>${x.done ? '✓' : i + 1}</button>
    <div class="vj-set-body"><div class="vj-plan">Серија ${i + 1}${planText(ex, x, cardio) ? ` · план <b>${esc(planText(ex, x, cardio))}</b>` : ''}${x.tempo ? ` · темпо ${esc(x.tempo)}` : ''}${x.restSec ? ` · пауза ${mmss(x.restSec)}` : ''}</div>
      <div class="vj-fields">${fields}</div></div></div>`;
}

async function sessionView(id) {
  const D = await loadAll();
  const s = D.sessions.find((x) => x.id === id);
  if (!s) return `<div class="vj-wrap"><a href="#/" class="vj-back">‹ Назад</a><p class="vj-card">Тренинг није пронађен (можда га је тренер обрисао).</p></div>`;
  const parts = sessionParts(D, id), done = s.status === 'done';
  const rate = (k, l) => `<div class="vj-rate"><span>${l}</span><div>${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="${s[k] === v ? 'on' : ''}" data-rate="${k}" data-v="${v}">${v}</button>`).join('')}</div></div>`;
  return `<div class="vj-wrap vj-session">
    <a href="#/" class="vj-back">‹ Тренинзи</a>
    <header class="vj-head"><div><div class="vj-kicker">${esc(fmtDateLong(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</div><h1>${esc(s.programName || 'Тренинг')}</h1></div></header>
    ${done ? `<div class="vj-card vj-donebar">✓ Урађено${s.clientDoneAt ? ' · потврђено ' + esc(fmtDateTime(s.clientDoneAt)) : ''}. Вриједности и даље можете исправити.</div>` : '<p class="vj-muted vj-tip">Упишите шта сте стварно урадили ако се разликује од плана (празно = по плану). Додирните број серије кад је урађена.</p>'}
    ${parts.map((p) => `<section class="vj-card vj-ex"><h2>${esc(p.ex.name)}</h2>${p.note ? `<p class="vj-note">${esc(p.note)}</p>` : ''}${p.sets.map((x, i) => setRow(p, x, i, false)).join('')}</section>`).join('') || '<p class="vj-card">Тренинг још нема вјежби.</p>'}
    <section class="vj-card vj-feel"><h2>Како је било? <span class="vj-muted">(необавезно)</span></h2>
      ${rate('energy', 'Енергија')}${rate('soreness', 'Бол у мишићима')}${rate('stress', 'Стрес')}
      <p class="vj-muted vj-small">1 = слабо, 5 = јако</p>
      <label class="vj-f wide"><span>Порука тренеру</span><textarea id="cnote" rows="2" maxlength="2000" placeholder="нпр. лијево раме ме мало болило код потиска">${esc(s.clientNote || '')}</textarea></label></section>
    <div class="vj-bottom">${done ? '<button class="vj-btn ghost" id="undo">Поништи потврду</button>' : '<button class="vj-btn primary big" id="confirm">Потврди тренинг</button>'}</div>
    <div id="vj-sync" class="vj-sync"></div>
  </div>`;
}

/* ---------------- приказ и догађаји ---------------- */
async function render() {
  const h = location.hash || '#/';
  if (st.phase === 'login' || st.phase === 'relogin') { app.innerHTML = loginView(st.phase === 'relogin'); bindLogin(); return; }
  if (st.phase === 'code') { app.innerHTML = codeView(); bindCode(); return; }
  if (st.phase !== 'home') { app.innerHTML = '<div class="vj-wrap"><p class="vj-muted">Учитавам…</p></div>'; return; }
  const m = h.match(/^#\/t\/(.+)$/);
  const y = m && st.view === h ? scrollY : 0;
  app.innerHTML = m ? await sessionView(decodeURIComponent(m[1])) : await homeView();
  if (m && st.view === h) scrollTo(0, y); else scrollTo(0, 0);
  st.view = h;
  if (m) { if (app.querySelector('.vj-session')) bindSession(decodeURIComponent(m[1])); } else bindHome();
  paintSync();
}

function bindLogin() {
  app.querySelector('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Пријављујем…';
    try {
      const sb = await supa();
      const { error } = await sb.auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'Погрешна е-пошта или лозинка.' : error.message);
      st.error = null;
      if (st.phase === 'relogin' && st.share) { st.phase = 'home'; render(); syncNow(); return; }
      st.phase = 'code'; render();
    } catch (err) { app.querySelector('#lerr').textContent = /fetch/i.test(err.message) ? 'Нема интернета — пријава захтијева везу.' : err.message; b.disabled = false; b.textContent = 'Пријава'; }
  };
}
function bindCode() {
  app.querySelector('#out').onclick = async () => { await (await supa()).auth.signOut(); st.phase = 'login'; st.error = null; render(); };
  app.querySelector('#cf').onsubmit = async (e) => {
    e.preventDefault();
    const code = normCode(new FormData(e.target).get('code')), b = e.target.querySelector('button[type=submit]');
    const err = (t) => { app.querySelector('#cerr').textContent = t; b.disabled = false; b.textContent = 'Повежи'; };
    if (code.length !== 16) return err('Код има 16 знакова (слова и бројеви).');
    b.disabled = true; b.textContent = 'Провјеравам…';
    try {
      const { data, error } = await (await supa()).from('trener_shares').select('id,salt,check_val').eq('revoked', false).order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      if (!data?.length) return err('Тренер још није повезао овај налог. Јавите му се.');
      for (const s of data) {
        const key = await deriveKey(code, s.salt);
        if (await verifyCheck(key, s.check_val)) {
          await meta.set('key', key); await meta.set('shareId', s.id); await meta.del('pullFrom');
          st.error = null; start(key, s.id); return;
        }
      }
      err('Погрешан код. Провјерите га (или затражите нови од тренера).');
    } catch (x) { err(/fetch/i.test(x.message) ? 'Нема интернета — повезивање захтијева везу.' : x.message); }
  };
}
function bindHome() {
  app.querySelector('#menu').onclick = async () => {
    const pend = (await store.dirty()).length;
    const ok = confirm(pend ? `Одјава? ${pend} измјена још није послато тренеру и биће изгубљено.` : 'Одјава са овог телефона? Тренинзи ће се поново преузети при сљедећој пријави.');
    if (!ok) return;
    clearInterval(st.timer); st.timer = null;
    try { if (!DEMO) await (await supa()).auth.signOut(); } catch { /* */ }
    await ldb.recs.clear(); await ldb.meta.clear();
    st.share = null; st.phase = DEMO ? 'home' : 'login'; location.hash = '#/';
    if (DEMO) return bootDemo();
    render();
  };
}

async function edit(tbl, id, ch) {
  const r = await (await engine()).edit(tbl, id, ch);
  later(); paintSync();
  return r;
}
function bindSession(sid) {
  const root = app.querySelector('.vj-session');
  const setRec = async (id) => (await store.get('sets/' + id))?.rec;
  const parseField = (f, v) => (f === 'durationSec' ? parseDuration(v) : parseNum(v));
  // серија постаје урађена: празна поља (понављања, kg, трајање, km) попуњавају се из плана
  const withPlan = (x, ch) => {
    for (const f of ['reps', 'weightKg', 'durationSec', 'distanceKm']) {
      const pk = 'plan' + f[0].toUpperCase() + f.slice(1);
      if (!(f in ch) && (x[f] === null || x[f] === undefined) && x[pk] !== null && x[pk] !== undefined) ch[f] = x[pk];
    }
    return ch;
  };
  const showVals = (id, ch) => { for (const [f, v] of Object.entries(ch)) { const inp = root.querySelector(`input[data-set="${id}"][data-f="${f}"]`); if (inp && v !== null && v !== undefined && !inp.value) inp.value = f === 'durationSec' ? mmss(v) : fmtNum(v); } };
  const markRow = (id, on) => { const row = root.querySelector(`[data-row="${id}"]`); if (!row) return; row.classList.toggle('on', on); const b = row.querySelector('[data-done]'); b.setAttribute('aria-pressed', on); b.textContent = on ? '✓' : String([...row.parentElement.querySelectorAll('.vj-set')].indexOf(row) + 1); };
  // уписана вриједност: сачувај и означи серију урађеном
  root.querySelectorAll('input[data-set]').forEach((inp) => {
    inp.onchange = async () => {
      const id = inp.dataset.set, f = inp.dataset.f, v = parseField(f, inp.value);
      if (Number.isNaN(v) || (v !== null && v < 0)) { toast('Неисправан број.', true); inp.focus(); return; }
      const ch = withPlan(await setRec(id), { [f]: v, done: 1 });
      await edit('sets', id, ch); markRow(id, true); showVals(id, ch);
    };
  });
  root.querySelectorAll('[data-pm]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.set, f = b.dataset.f, x = await setRec(id), step = Number(b.dataset.pm);
    const planKey = 'plan' + f[0].toUpperCase() + f.slice(1);
    const cur = num(x[f]) ?? num(x[planKey]) ?? 0;
    const v = Math.max(0, Math.round((cur + step) * 100) / 100);
    const ch = withPlan(x, { [f]: v, done: 1 });
    await edit('sets', id, ch);
    root.querySelector(`input[data-set="${id}"][data-f="${f}"]`).value = f === 'durationSec' ? mmss(v) : fmtNum(v);
    markRow(id, true); showVals(id, ch);
  }));
  root.querySelectorAll('[data-done]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.done, x = await setRec(id), on = !x.done;
    // означено као урађено без уписа → по плану
    const ch = on ? withPlan(x, { done: 1 }) : { done: 0 };
    await edit('sets', id, ch); markRow(id, on);
    if (on) showVals(id, ch);
  }));
  root.querySelectorAll('[data-rate]').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.rate, v = Number(b.dataset.v), s = (await store.get('sessions/' + sid)).rec;
    const nv = s[k] === v ? null : v;
    await edit('sessions', sid, { [k]: nv });
    root.querySelectorAll(`[data-rate="${k}"]`).forEach((x) => x.classList.toggle('on', Number(x.dataset.v) === nv));
  }));
  const note = root.querySelector('#cnote');
  note.onchange = () => edit('sessions', sid, { clientNote: note.value.trim() });
  root.querySelector('#confirm')?.addEventListener('click', async () => {
    await edit('sessions', sid, { clientNote: note.value.trim() });
    const D = await loadAll();
    const sets = D.sets.filter((x) => x.sessionId === sid);
    const open = sets.filter((x) => !x.done);
    let all = true;
    if (open.length && open.length < sets.length) all = confirm(`${open.length} ${open.length === 1 ? 'серија није означена' : 'серија није означено'} као урађено.\n\nУ реду = означи и њих као урађене по плану.\nОткажи = потврди само означене.`);
    if (all) for (const x of open) await edit('sets', x.id, withPlan(x, { done: 1 }));
    await edit('sessions', sid, { status: 'done', clientDoneAt: nowIso() });
    toast('Тренинг је потврђен. Браво! 💪');
    syncNow(); render();
  });
  root.querySelector('#undo')?.addEventListener('click', async () => {
    if (!confirm('Поништити потврду тренинга? Уписане вриједности остају.')) return;
    await edit('sessions', sid, { status: 'planned', clientDoneAt: null });
    render();
  });
}

addEventListener('hashchange', () => { if (st.phase === 'home') render(); });

/* ---------------- проба (без сервера): vjezbac.html?proba ---------------- */
async function bootDemo() {
  const key = await deriveKey('PROBA', randomSalt(), 1000);
  const rows = [];
  const backend = { async push() { return []; }, async pull() { const r = rows.splice(0); return r; } };
  const { encryptText } = await import('../sync/crypto.js');
  if (!(await store.all()).length) {
    const at = nowIso(), t = today();
    const recs = [['clients', { id: 'c', firstName: 'Сања' }],
      ['exercises', { id: 'ex-e3', name: 'Потисак са равне клупе', category: 'Груди', type: 'load' }], ['exercises', { id: 'ex-e5', name: 'Веслање са шипком', category: 'Леђа', type: 'load' }],
      ['exercises', { id: 'ex-e12', name: 'Планк', category: 'Кор', type: 'time' }], ['exercises', { id: 'ex-e16', name: 'Трака за трчање', category: 'Кардио', type: 'time' }],
      ['sessions', { id: 's1', clientId: 'c', date: t, time: '18:00', programName: 'Горњи дио А', status: 'planned' }],
      ['sessions', { id: 's2', clientId: 'c', date: addDays(t, 2), programName: 'Доњи дио', status: 'planned' }],
      ['sessions', { id: 's0', clientId: 'c', date: addDays(t, -2), programName: 'Цијело тијело', status: 'done', clientDoneAt: at }]];
    const add = (sid, eid, pos, sets, note = '') => {
      const seId = sid + '-' + eid; recs.push(['sessionExercises', { id: seId, sessionId: sid, exerciseId: eid, position: pos, note }]);
      sets.forEach((p, i) => recs.push(['sets', { id: seId + '-' + i, sessionId: sid, sessionExerciseId: seId, exerciseId: eid, position: i, reps: null, weightKg: null, durationSec: null, distanceKm: null, avgHr: null, zone: null, done: 0, restSec: 90, ...p }]));
    };
    add('s1', 'ex-e3', 0, [{ planReps: 10, planWeightKg: 30, tempo: '3-1-1-0' }, { planReps: 10, planWeightKg: 30 }, { planReps: 8, planWeightKg: 32.5 }], 'Лопатице скупљене, лакти 45°');
    add('s1', 'ex-e5', 1, [{ planReps: 12, planWeightKg: 25 }, { planReps: 12, planWeightKg: 25 }]);
    add('s1', 'ex-e12', 2, [{ planDurationSec: 45 }, { planDurationSec: 45 }]);
    add('s1', 'ex-e16', 3, [{ planDurationSec: 900, planDistanceKm: 2, planZone: 2 }]);
    add('s2', 'ex-e5', 0, [{ planReps: 10, planWeightKg: 27.5 }]);
    add('s0', 'ex-e3', 0, [{ planReps: 10, planWeightKg: 27.5, reps: 10, weightKg: 30, done: 1 }]);
    for (const [tbl, r] of recs) { const rec = { createdAt: at, updatedAt: at, deleted: 0, ...r }; rows.push({ tbl, id: r.id, updated_at: at, deleted: false, payload: await encryptText(key, JSON.stringify(rec)), server_at: at }); }
  }
  start(key, 'proba', backend);
}

/* ---------------- нова верзија апликације ---------------- */
const updateSW = registerSW({
  onNeedRefresh() {
    const b = document.createElement('div'); b.className = 'vj-update';
    b.innerHTML = 'Нова верзија је спремна. <button class="vj-btn primary">Ажурирај</button>';
    b.querySelector('button').onclick = async () => { await syncNow(); updateSW(true); };
    document.body.append(b);
  },
});

boot();
