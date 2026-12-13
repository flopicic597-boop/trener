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
import { createClientShare, shareBackend, normCode, isCheckinId } from '../sync/share.js';
import { howTo } from '../domain/howto.js';
import { countNuts, nutTotals, nutPoints, squirrelLevel, goalProgress, SQ_ITEMS, BIG_NUT } from '../domain/nuts.js';
import { createTimer, collectNuts, nutSvg, squirrelSvg, unlockAudio } from './extras.js';
import { setText, prevSets, isRecord, recordList, squirrelMood, seasonOf } from './progress.js';
import { cycleView, bindCycle, cycleNow } from './cycleview.js';
import { pregInfo, todayInfo, PHASES } from './cycle.js';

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

const st = { sb: null, share: null, phase: 'boot', syncing: false, error: null, last: null, timer: null, debounce: null, view: null, openEx: new Set(), openSid: null };
const app = document.getElementById('vj');
const timer = createTimer();

/* „Вјеверица“ (тренер укључује у профилу клијента): роза тема и љешници */
let fun = false;
let decoKey = '';
let sqOpts = {}, sqItems = [];
function applyTheme(on, items = []) {
  on = !!on;
  sqItems = items;
  const k = on + items.join() + JSON.stringify(sqOpts);
  if (document.body.dataset.themed && decoKey === k) return;
  fun = on; decoKey = k; document.body.dataset.themed = '1';
  document.body.classList.toggle('vj-pink', on);
  let deco = document.getElementById('vj-deco');
  if (on && !deco) { deco = document.createElement('div'); deco.id = 'vj-deco'; deco.className = 'vj-deco'; document.body.prepend(deco); }
  if (on) deco.innerHTML = squirrelSvg('vj-deco-sq', items, sqOpts);
  if (!on && deco) deco.remove();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#fbd3e2' : '#060a13');
}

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
  const allS = by('sessions'), client = by('clients')[0] || null;
  const sessions = allS.filter((s) => !isCheckinId(s.id));
  // бодови: локално (и још непослато) или тренеров збир свих тренинга (и старијих од 120 дана)
  const points = Math.max(nutPoints(nutTotals(sessions)), Number(client?.vjPts) || 0), level = squirrelLevel(points);
  const qs = new URLSearchParams(location.search), t = today();
  sqOpts = { mood: (DEMO && qs.get('raspolozenje')) || squirrelMood(sessions, t), season: DEMO && qs.get('sezona') ? qs.get('sezona').split(',') : seasonOf(t, client?.birthDate) };
  applyTheme(client?.vjFun, level.have);
  hasFood = !!client?.vjFood;
  const cycle = client?.sex === 'm' ? null : (await meta.get('cycle')) || {};
  return { cycle, client, ex: new Map(by('exercises').map((e) => [e.id, e])), sessions, checkins: allS.filter((s) => isCheckinId(s.id)), weights: by('weights'), recipes: by('recipes'), ses: by('sessionExercises'), sets: by('sets'), points, level };
}
function sessionParts(D, sid) {
  const exs = sortBy(D.ses.filter((e) => e.sessionId === sid), 'position');
  return exs.map((e) => ({ ...e, ex: D.ex.get(e.exerciseId) || { name: 'Вјежба', type: 'load' }, sets: sortBy(D.sets.filter((x) => x.sessionExerciseId === e.id), 'position') }));
}

/* ---------------- почетна ---------------- */
/* „ново“: тренинзи које је тренер послао, а клијент их још није отворио */
async function seenIds(D) {
  let seen = await meta.get('seen');
  if (!Array.isArray(seen)) {
    // први пут (кад тренинзи стигну): ништа није „ново“
    if (!D.sessions.length) { st.seen = null; return new Set(); }
    seen = D.sessions.map((s) => s.id); await meta.set('seen', seen);
  }
  st.seen = new Set(seen);
  return st.seen;
}
async function markSeen(id) {
  const seen = (await meta.get('seen')) || [];
  if (!seen.includes(id)) { seen.push(id); await meta.set('seen', seen.slice(-800)); }
  st.seen?.add(id);
}
const isNew = (s) => st.seen && !st.seen.has(s.id) && s.status !== 'done';

function statsCard(D, seen) {
  const t = today(), month = t.slice(0, 7);
  const live = D.sessions.filter((s) => s.status !== 'skipped');
  const done = live.filter((s) => s.status === 'done');
  const thisMonth = done.filter((s) => s.date.slice(0, 7) === month).length;
  const fresh = live.filter((s) => !seen.has(s.id) && s.status !== 'done').sort((a, b) => a.date.localeCompare(b.date));
  const last = done.map((s) => s.date).sort().pop();
  const ago = last ? Math.round((Date.parse(t) - Date.parse(last)) / 864e5) : null;
  return `<div class="vj-card vj-stats">
    <div class="vj-stat"><b>${done.length}</b><span>${done.length === 1 ? 'урађен тренинг' : 'урађених тренинга'}</span></div>
    <div class="vj-stat"><b>${thisMonth}</b><span>овај мјесец</span></div>
    <div class="vj-stat"><b>${ago === null ? '—' : ago === 0 ? 'данас' : ago === 1 ? 'јуче' : ago + ' д.'}</b><span>посљедњи тренинг</span></div>
    ${fresh.length ? `<a class="vj-new" href="#/t/${encodeURIComponent(fresh[0].id)}">🆕 <b>${fresh.length === 1 ? 'Нови тренинг од тренера' : fresh.length + ' нова тренинга од тренера'}</b><span>${esc(fresh[0].programName || 'Тренинг')} · ${esc(fmtDateLong(fresh[0].date))}</span></a>` : ''}
  </div>`;
}

/* ---------------- вјеверица: остава, ствари, награда ---------------- */
function stashCard(D, nt) {
  const L = D.level, g = goalProgress(D.client?.vjGoal, D.points);
  return `<a class="vj-card vj-stash" href="#/profil">${squirrelSvg('vj-sq-mini', L.have, sqOpts)}<div class="grow"><div class="vj-kicker">Моја остава</div>
      <div class="vj-stash-n"><span>${nutSvg(false, 26)}<b>${nt.s}</b></span><span>${nutSvg(true, 30)}<b>${nt.b}</b></span><span class="vj-pts">${D.points} бод.</span></div>
      <span class="vj-muted vj-small">${L.next ? `Још ${L.left} до: <b>${L.next.name}</b> 🎁` : 'Вјеверица има све! 👑'}</span>
      ${g ? `<div class="vj-goal-mini ${g.won ? 'won' : ''}"><span>${g.won ? '🎉 Освојила си: ' : '🎁 '}<b>${esc(g.text)}</b></span><div class="vj-bar"><i style="width:${g.pct}%"></i></div></div>` : ''}</div></a>`;
}

/* ---------------- доња трака: Тренинзи · Исхрана · Профил (кад тренер укључи рецепте) ---------------- */
let hasFood = false;
function tabBar(active) {
  let bar = document.getElementById('vj-tabs');
  if (!active) { bar?.remove(); document.body.classList.remove('vj-tabbed'); swActive = ''; if (swDone) { swDone = false; swClean(); } return; }
  if (!bar) { bar = document.createElement('nav'); bar.id = 'vj-tabs'; bar.className = 'vj-tabs'; bar.setAttribute('aria-label', 'Мени'); document.body.append(bar); }
  document.body.classList.add('vj-tabbed');
  swTabs = [['h', '#/', '🏋️', 'Тренинзи'], ...(hasFood ? [['f', '#/hrana', '🥗', 'Исхрана']] : []), ['m', '#/muzika', '🎵', 'Музика'], ['p', '#/profil', fun ? '🐿️' : '👤', 'Профил']];
  swActive = active;
  bar.innerHTML = swTabs.map(([k, href, ico, l]) => `<a href="${href}" class="${k === active ? 'on' : ''}"><span>${ico}</span>${l}</a>`).join('');
  if (swDone) { swDone = false; swClean(); }
  if (swDir) { app.classList.remove('vj-slide-l', 'vj-slide-r'); void app.offsetWidth; app.classList.add(swDir > 0 ? 'vj-slide-l' : 'vj-slide-r'); swDir = 0; }
  clearTimeout(tabBar.wt); tabBar.wt = setTimeout(warmPeeks, 400);
}

/* превлачење лијево/десно: страница прати прст, сусједна картица улази са стране */
let swTabs = [], swActive = '', swDir = 0, sw0 = null;
const peekCache = new Map();
async function tabHtml(k) {
  if (k === 'h') return homeView();
  if (k === 'p') return profileView();
  if (k === 'm') { st.mus = st.mus || (await import('./music.js')); return st.mus.musicView(); }
  if (k === 'f') { const D = await loadAll(); const F = await import('./food.js'); F.loadRecipes(D.recipes); return F.foodView({ sub: 'r', code: null, size: 0, calc: null, items: [], favs: (await meta.get('favs')) || [], shop: await meta.get('shop') }); }
  return '';
}
function warmPeeks() {
  const i = swTabs.findIndex(([k]) => k === swActive);
  for (const j of [i - 1, i + 1]) {
    const t = swTabs[j]; if (!t) continue;
    tabHtml(t[0]).then((html) => peekCache.set(t[0], html)).catch(() => {});
  }
}
function peekEl(k, side) {
  let p = document.getElementById('vj-peek');
  if (!p) { p = document.createElement('div'); p.id = 'vj-peek'; p.setAttribute('aria-hidden', 'true'); document.body.append(p); }
  if (p.dataset.k !== k) {
    p.dataset.k = k;
    const t = swTabs.find(([x]) => x === k);
    p.innerHTML = peekCache.get(k) || `<div class="vj-wrap"><header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>${t ? t[2] + ' ' + t[3] : ''}</h1></div></header></div>`;
  }
  p.dataset.side = side;
  return p;
}
function swSet(dx, anim) {
  const w = innerWidth, p = document.getElementById('vj-peek');
  const tr = anim ? 'transform .22s cubic-bezier(.2,.8,.2,1)' : 'none';
  app.style.transition = tr; app.style.transform = dx ? `translateX(${dx}px)` : '';
  if (p) { p.style.transition = tr; p.style.transform = `translateX(${(p.dataset.side === 'r' ? w : -w) + dx}px)`; }
}
function swClean() {
  app.style.transition = ''; app.style.transform = '';
  document.getElementById('vj-peek')?.remove();
}
addEventListener('touchstart', (e) => {
  sw0 = null;
  if (!swActive || e.touches.length !== 1 || !document.body.classList.contains('vj-tabbed')) return;
  if (e.target.closest('input, textarea, select, .vj-chips, .vj-seg, .vj-timer, .vj-nuts, .vj-tabs, [contenteditable]')) return;
  const t = e.touches[0];
  if (t.clientX < 24 || t.clientX > innerWidth - 24) return; // ивице екрана остају за „назад“ у Safari-ју
  sw0 = { x: t.clientX, y: t.clientY, t: Date.now(), lock: '', dx: 0, i: swTabs.findIndex(([k]) => k === swActive) };
}, { passive: true });
addEventListener('touchmove', (e) => {
  if (!sw0) return;
  const t = e.touches[0], dx = t.clientX - sw0.x, dy = t.clientY - sw0.y;
  if (!sw0.lock) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    sw0.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
    if (sw0.lock === 'y') { sw0 = null; return; }
  }
  e.preventDefault();
  const j = sw0.i + (dx < 0 ? 1 : -1), nb = swTabs[j];
  if (nb) { peekEl(nb[0], dx < 0 ? 'r' : 'l'); sw0.dx = dx; }
  else { document.getElementById('vj-peek')?.remove(); sw0.dx = dx / 4; } // нема даље — лагани отпор
  swSet(sw0.dx, false);
}, { passive: false });
addEventListener('touchend', (e) => {
  if (!sw0) return;
  const g = sw0; sw0 = null;
  if (g.lock !== 'x') return;
  const t = e.changedTouches[0], dx = t.clientX - g.x, v = Math.abs(dx) / Math.max(1, Date.now() - g.t);
  const j = g.i + (dx < 0 ? 1 : -1), nb = swTabs[j];
  if (nb && (Math.abs(dx) > innerWidth * 0.25 || (v > 0.45 && Math.abs(dx) > 40))) {
    swSet(dx < 0 ? -innerWidth : innerWidth, true);
    setTimeout(() => { swDone = true; location.hash = nb[1]; }, 200);
  } else {
    swSet(0, true);
    setTimeout(swClean, 230);
  }
}, { passive: true });
addEventListener('touchcancel', () => { if (sw0) { sw0 = null; swSet(0, true); setTimeout(swClean, 230); } }, { passive: true });
let swDone = false;

/* ---------------- 🌸 циклус ---------------- */
async function renderCycle(h) {
  const D = await loadAll(), t = today();
  if (!D.cycle) { location.hash = '#/profil'; return; }
  // подаци за „зашто касни“: упитник, тренинг, тежина и бројач калорија (све већ на телефону)
  const sDate = new Map(D.sessions.map((s) => [s.id, s.date])), seDate = new Map(D.ses.map((e) => [e.id, sDate.get(e.sessionId)]));
  const eaten = [];
  for (let i = 0; i < 60; i++) { const d = addDays(t, -i), l = await meta.get('eat-' + d); if (Array.isArray(l) && l.length) eaten.push({ date: d, kcal: l.reduce((a, x) => a + (Number(x.kcal) || 0), 0) }); }
  let tdee = null;
  try { const calc = await meta.get('calc'); if (calc?.kg && calc?.cm && calc?.age) { const F = await import('./food.js'); tdee = F.calcResult(calc)?.tdee || null; } } catch { /* без калкулатора */ }
  const ctx = { sessions: D.sessions, sets: D.sets.filter((x) => x.done).map((x) => ({ date: seDate.get(x.sessionExerciseId) })).filter((x) => x.date), weights: weightSeries(D), eaten, tdee };
  const keep = st.view === h ? scrollY : 0;
  app.innerHTML = cycleView(D.cycle, t, ctx);
  scrollTo(0, keep); st.view = h;
  bindCycle(app, { c: D.cycle, t, toast, name: D.client?.firstName || '', save: (v) => meta.set('cycle', v), rerender: () => (location.hash === h ? renderCycle(h) : null) });
  tabBar('p');
}
/** Шта тренер смије да види уз тренинг: само ако је она укључила дијељење */
function cycleShare(c, date) {
  if (!c?.share) return null;
  const pi = pregInfo(c.preg, date);
  if (pi && !pi.born) return 'preg' + pi.week;
  const ti = todayInfo(c, date);
  return ti ? ti.phase : null;
}
function cycleBanner(D, sess) {
  const n = D.cycle ? cycleNow(D.cycle, today()) : null;
  if (!n && !sess) return '';
  const easy = sess?.clientEasy;
  if (!n) return `<div class="vj-card cy-banner"><div class="cy-bt"><button type="button" class="vj-btn ${easy ? 'primary' : 'ghost'}" id="easy" aria-pressed="${!!easy}">🪶 ${easy ? 'Лакши дан ✓' : 'Данас лакше'}</button></div></div>`;
  return `<div class="vj-card cy-banner ${n.preg ? 'preg' : 'cy-' + n.phase}"><a href="#/ciklus" class="cy-bh"><span>${n.ico}</span><b>${esc(n.title)}</b><em>›</em></a>
    ${sess ? `<p>${esc(n.text)}</p><div class="cy-bt"><button type="button" class="vj-btn ${easy ? 'primary' : 'ghost'}" id="easy" aria-pressed="${!!easy}">🪶 ${easy ? 'Лакши дан ✓' : 'Данас лакше'}</button><small>${easy ? 'Тренер види да је данас био лакши дан.' : 'Тренер види само „лакши дан“, без разлога.'}</small></div>` : ''}</div>`;
}

/* ---------------- музика ---------------- */
async function renderMusic(h) {
  await loadAll();
  st.mus = st.mus || (await import('./music.js'));
  const keep = st.view === h ? scrollY : 0;
  app.innerHTML = await st.mus.musicView();
  scrollTo(0, keep); st.view = h;
  st.mus.bindMusic(app, { rerender: () => (location.hash === h ? renderMusic(h) : null), toast });
  tabBar('m');
}

/* ---------------- исхрана: рецепти и калкулатор калорија ---------------- */
const foodSt = { size: 0, code: null };
async function renderFood(h) {
  const D = await loadAll();
  const F = await import('./food.js');
  F.loadRecipes(D.recipes);
  const mm = h.match(/^#\/hrana\/r\/(.+)$/), sub = mm ? 'd' : h === '#/hrana/kalk' ? 'k' : h === '#/hrana/kup' ? 's' : 'r';
  const code = mm ? decodeURIComponent(mm[1]) : null;
  if (code !== foodSt.code) { foodSt.code = code; foodSt.size = 0; }
  const ws = weightSeries(D), dayKey = 'eat-' + today();
  const calc = F.calcInput(await meta.get('calc'), D.client, ws[ws.length - 1]?.kg ?? null);
  const items = (await meta.get(dayKey)) || [];
  const favs = (await meta.get('favs')) || [], shop = (await meta.get('shop')) || { items: [], got: [] };
  const keep = st.view === h ? scrollY : 0;
  app.innerHTML = F.foodView({ sub, code, size: foodSt.size, calc, items, favs, shop });
  scrollTo(0, keep); st.view = h;
  F.bindFood(app, {
    sub, code, toast, favs, shop,
    setFavs: (v) => meta.set('favs', v.slice(-300)),
    setShop: (v) => meta.set('shop', { items: v.items.slice(-40), got: v.got }),
    rerender: () => renderFood(h),
    setSize: (s) => { foodSt.size = s; renderFood(h); },
    saveCalc: (c) => meta.set('calc', c),
    addEaten: async (x) => { const l = (await meta.get(dayKey)) || []; l.push(x); await meta.set(dayKey, l.slice(-60)); },
    delEaten: async (i) => { const l = (await meta.get(dayKey)) || []; l.splice(i, 1); await meta.set(dayKey, l); },
  });
  tabBar(sub === 'd' ? '' : 'f');
}

/* ---------------- профил ---------------- */
function sparkline(pts) {
  if (pts.length < 2) return '';
  const W = 320, H = 90, P = 8, xs = pts.map((_, i) => P + (i * (W - 2 * P)) / (pts.length - 1));
  const min = Math.min(...pts.map((p) => p.kg)), max = Math.max(...pts.map((p) => p.kg)), span = Math.max(max - min, 1);
  const ys = pts.map((p) => H - P - ((p.kg - min) / span) * (H - 2 * P - 14));
  const d = xs.map((x, i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + ys[i].toFixed(1)).join(' ');
  return `<svg class="vj-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Кретање тежине">
    <path d="${d} L${xs[xs.length - 1]} ${H} L${xs[0]} ${H} Z" fill="var(--accent-soft)"/><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${xs.map((x, i) => `<circle cx="${x}" cy="${ys[i]}" r="3.5" fill="var(--surface-solid)" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
    <div class="vj-spark-lbl"><span>${esc(fmtShort(pts[0].date))}</span><span>${fmtNum(min)}–${fmtNum(max)} kg</span><span>${esc(fmtShort(pts[pts.length - 1].date))}</span></div>`;
}
const fmtShort = (d) => { const [y, m, dd] = d.split('-'); return `${Number(dd)}.${Number(m)}.${y.slice(2)}.`; };

function recordsCard(D, t) {
  const list = recordList(D, t).filter((r) => r.text);
  if (!list.length) return '';
  const fresh = list.filter((r) => r.fresh).length;
  return `<section class="vj-card vj-records"><h2>🏆 Моји рекорди</h2>
    <p class="vj-muted vj-small">Најбоље што си урадила на свакој вјежби (посљедњих 120 дана).${fresh ? ` Ове седмице: <b>⭐ ${fresh}</b>` : ''}</p>
    <ul class="vj-rec">${list.map((r) => `<li class="${r.fresh ? 'fresh' : ''}"><span>${r.fresh ? '⭐' : '🏅'}</span><div><b>${esc(r.name)}</b><small>${esc(fmtShort(r.date))}</small></div><em>${esc(r.text)}</em></li>`).join('')}</ul></section>`;
}
function sqCaption(c) {
  const n = esc(c.firstName || '');
  const m = sqOpts.mood === 'happy' ? `Данас си тренирала — вјеверица ти маше! 💕` : sqOpts.mood === 'sleepy' ? `Вјеверица је заспала… пробуди је тренингом 💤` : '';
  const sz = { santa: '🎅 Празнична капа до 7. јануара', sun: '😎 Љетне наочаре', bday: `🎂 Срећан рођендан${n ? ', ' + n : ''}!`, mart8: '🌷 Срећан 8. март!', love: '💖 Срећан Дан заљубљених!' };
  const ss = (sqOpts.season || []).map((k) => sz[k]).filter(Boolean);
  return m || ss.length ? `<p class="vj-sqcap">${[m, ...ss].filter(Boolean).join('<br>')}</p>` : '';
}
async function profileView() {
  const D = await loadAll(), t = today(), c = D.client || {};
  const ws = weightSeries(D), last = ws[ws.length - 1] || null, prev = ws[ws.length - 2] || null;
  const todayW = ws.find((w) => w.date === t)?.kg ?? null;
  const done = D.sessions.filter((s) => s.status === 'done');
  const doneSets = D.sets.filter((x) => x.done && done.some((s) => s.id === x.sessionId)).length;
  const month = done.filter((s) => s.date.slice(0, 7) === t.slice(0, 7)).length;
  const moods = done.filter((s) => s.mood && s.date >= addDays(t, -30)).map((s) => s.mood);
  const avgMood = moods.length ? Math.round(moods.reduce((a, b) => a + b, 0) / moods.length) : null;
  const L = D.level, g = goalProgress(c.vjGoal, D.points), won = Array.isArray(c.vjDone) ? c.vjDone.slice(-10).reverse() : [];
  const nt = nutTotals(D.sessions);
  return `<div class="vj-wrap vj-profile">
    <a href="#/" class="vj-back">‹ Тренинзи</a>
    <header class="vj-prof-head">${fun ? squirrelSvg('vj-prof-sq', L.have, sqOpts) : `<span class="vj-prof-ini">${esc((c.firstName || '?').slice(0, 1))}</span>`}
      <div><div class="vj-kicker">Мој профил</div><h1>${esc(c.firstName || 'Профил')}</h1>${fun ? `<span class="vj-muted">${D.points} бодова · ${L.have.length}/${SQ_ITEMS.length} ствари</span>` : ''}</div></header>

    <section class="vj-card vj-weight"><h2>Тјелесна тежина</h2>
      <div class="vj-w-now"><b>${last ? fmtNum(last.kg) : '—'}</b><span>kg</span>${last && prev ? `<em class="${last.kg - prev.kg > 0 ? 'up' : last.kg - prev.kg < 0 ? 'down' : ''}">${last.kg - prev.kg > 0 ? '▲ +' : last.kg - prev.kg < 0 ? '▼ ' : ''}${fmtNum(Math.round((last.kg - prev.kg) * 10) / 10)} kg</em>` : ''}</div>
      <p class="vj-muted vj-small">${last ? 'Посљедње: ' + esc(fmtDateLong(last.date)) : 'Још нема уноса.'}</p>
      ${sparkline(ws.slice(-20))}
      <div class="vj-w-form"><label class="vj-f"><span>Тежина данас (kg)</span><div class="vj-step"><button type="button" class="vj-pm" data-wpm="-0.1" aria-label="мање">−</button><input id="w-in" inputmode="decimal" value="${todayW === null ? '' : fmtNum(todayW)}" placeholder="${last ? fmtNum(last.kg) : 'нпр. 62,5'}" autocomplete="off"><button type="button" class="vj-pm" data-wpm="0.1" aria-label="више">+</button></div></label>
        <button type="button" class="vj-btn primary" id="w-save">Сачувај</button></div>
      <p class="vj-muted vj-small">Тежина стиже тренеру у твоја мјерења.</p></section>

    <section class="vj-card vj-stats vj-pstats">
      <div class="vj-stat"><b>${done.length}</b><span>тренинга</span></div>
      <div class="vj-stat"><b>${doneSets}</b><span>серија</span></div>
      <div class="vj-stat"><b>${month}</b><span>овај мјесец</span></div>
      ${avgMood ? `<div class="vj-stat wide"><span>Расположење (30 дана): <b>${MOODS[avgMood - 1][1]} ${MOODS[avgMood - 1][2]}</b></span></div>` : ''}</section>

    ${D.cycle ? (() => { const n = cycleNow(D.cycle, t); return `<a class="vj-card cy-pcard" href="#/ciklus"><span class="cy-pico">${n ? n.ico : '🌸'}</span><div><div class="vj-kicker">Мој циклус</div><b>${esc(n ? n.title : 'Почни праћење циклуса')}</b><small>само на твом телефону 🔒</small></div><em>›</em></a>`; })() : ''}
    ${recordsCard(D, t)}

    ${fun ? `<section class="vj-card vj-sqcard"><h2>Моја вјеверица</h2>
      <div class="vj-sq-big">${squirrelSvg('vj-sq-lg', L.have, sqOpts)}</div>
      ${sqCaption(c)}
      <div class="vj-stash-n center"><span>${nutSvg(false, 26)}<b>${nt.s}</b></span><span>${nutSvg(true, 30)}<b>${nt.b}</b></span><span class="vj-pts">= ${D.points} бодова</span></div>
      <p class="vj-muted vj-small center">Мали љешник = 1 бод, велики = ${BIG_NUT} бодова.</p>
      ${L.next ? `<div class="vj-next"><span>Сљедеће: <b>${L.next.name}</b> — још ${L.left} бод.</span><div class="vj-bar"><i style="width:${Math.round((1 - L.left / (L.next.at - (SQ_ITEMS[SQ_ITEMS.indexOf(L.next) - 1]?.at || 0))) * 100)}%"></i></div></div>` : '<p class="center"><b>Вјеверица има све! 👑</b></p>'}
      <ul class="vj-items">${SQ_ITEMS.map((x) => `<li class="${D.points >= x.at ? 'on' : ''}"><span>${D.points >= x.at ? '✓' : '🔒'}</span>${x.name}<small>${x.at}</small></li>`).join('')}</ul></section>

    <section class="vj-card vj-goalcard"><h2>Награда</h2>
      ${g ? `<div class="vj-goal ${g.won ? 'won' : ''}"><div class="vj-goal-t">${g.won ? '🎉 Освојила си!' : '🎁 За ' + g.n + ' бодова:'}</div><b>${esc(g.text)}</b>
        <div class="vj-bar big"><i style="width:${g.pct}%"></i></div><span class="vj-muted vj-small">${g.won ? 'Јави тренеру да ти уручи награду 💝' : `${g.got} / ${g.n} · још ${g.left}`}</span></div>`
        : '<p class="vj-muted vj-small">Тренер још није поставио награду. 🤫</p>'}
      ${won.length ? `<h3 class="vj-sub">Освојене награде</h3><ul class="vj-won">${won.map((w) => `<li>🏆 ${esc(w.text)}<small>${w.at ? esc(fmtShort(String(w.at).slice(0, 10))) : ''}</small></li>`).join('')}</ul>` : ''}</section>` : ''}

    <section class="vj-card"><h2>Апликација</h2><div id="vj-sync" class="vj-sync"></div>
      <button type="button" class="vj-btn ghost" id="logout">Одјава са овог телефона</button></section>
  </div>`;
}
function bindProfile() {
  const inp = app.querySelector('#w-in');
  app.querySelectorAll('[data-wpm]').forEach((b) => (b.onclick = () => {
    const base = parseNum(inp.value) ?? parseNum(inp.placeholder.replace(/[^\d,.]/g, '')) ?? 60;
    inp.value = fmtNum(Math.max(20, Math.round((base + Number(b.dataset.wpm)) * 10) / 10));
  }));
  app.querySelector('#w-save').onclick = async () => {
    const v = parseNum(inp.value);
    if (v === null || Number.isNaN(v) || v < 20 || v > 400) { toast('Упиши тежину (број од 20 до 400 kg).', true); inp.focus(); return; }
    await (await engine()).checkin(today(), Math.round(v * 10) / 10);
    later(); toast('Сачувано — тежина стиже тренеру. ✓');
    render();
  };
  app.querySelector('#logout').onclick = logout;
}
async function logout() {
  const pend = (await store.dirty()).length;
  const ok = confirm(pend ? `Одјава? ${pend} измјена још није послато тренеру и биће изгубљено.` : 'Одјава са овог телефона? Тренинзи ће се поново преузети при сљедећој пријави.');
  if (!ok) return;
  clearInterval(st.timer); st.timer = null;
  try { if (!DEMO) await (await supa()).auth.signOut(); } catch { /* */ }
  await ldb.recs.clear(); await ldb.meta.clear();
  st.share = null; st.phase = DEMO ? 'home' : 'login'; location.hash = '#/';
  if (DEMO) return bootDemo();
  render();
}

/* ---------------- упитник (као код тренера): маса, расположење, сан, бол, енергија, стрес ---------------- */
const MOODS = [[1, '😣', 'Веома лоше'], [2, '🙁', 'Лоше'], [3, '😐', 'Осредње'], [4, '🙂', 'Добро'], [5, '😄', 'Одлично']];
function weightSeries(D) {
  const m = new Map();
  for (const w of D.weights || []) if (typeof w.kg === 'number') m.set(w.date, w.kg);
  for (const s of D.sessions) if (typeof s.bodyWeightKg === 'number') m.set(s.date, s.bodyWeightKg);
  for (const c of D.checkins || []) if (typeof c.bodyWeightKg === 'number') m.set(c.date, c.bodyWeightKg); else if (c.bodyWeightKg === null) m.delete(c.date);
  return [...m.entries()].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
}
function lastWeight(D, before) {
  return weightSeries(D).filter((w) => w.date <= before).pop()?.kg ?? null;
}
function qForm(s, D) {
  const prevW = lastWeight(D, addDays(s.date, -1));
  const r5 = (k, l, lo, hi) => `<div class="vj-rate"><span>${l}<small>1 = ${lo} · 5 = ${hi}</small></span><div>${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="${s[k] === v ? 'on' : ''}" data-q="${k}" data-v="${v}" aria-pressed="${s[k] === v}">${v}</button>`).join('')}</div></div>`;
  const num = (k, l, val, ph, step) => `<label class="vj-f"><span>${l}</span><div class="vj-step"><button type="button" class="vj-pm" data-qpm="${-step}" data-qk="${k}" aria-label="мање">−</button><input data-qn="${k}" inputmode="decimal" value="${val === null || val === undefined ? '' : fmtNum(val)}" placeholder="${esc(ph)}" autocomplete="off"><button type="button" class="vj-pm" data-qpm="${step}" data-qk="${k}" aria-label="више">+</button></div></label>`;
  return `<div class="vj-q" data-qs="${esc(s.id)}">
    <div class="vj-fields">${num('bodyWeightKg', prevW ? 'Тежина (kg) · прошли пут ' + fmtNum(prevW) : 'Тежина (kg)', s.bodyWeightKg, prevW ? fmtNum(prevW) : 'нпр. 62,5', 0.1)}${num('sleep', 'Сан (сати)', s.sleep, 'нпр. 7,5', 0.5)}</div>
    <div class="vj-moodlbl">Расположење</div>
    <div class="vj-moods">${MOODS.map(([v, e, l]) => `<button type="button" class="${s.mood === v ? 'on' : ''}" data-q="mood" data-v="${v}" aria-pressed="${s.mood === v}"><span>${e}</span><small>${l}</small></button>`).join('')}</div>
    ${r5('soreness', 'Бол у мишићима', 'слаб', 'јак')}${r5('energy', 'Енергија', 'слаба', 'јака')}${r5('stress', 'Стрес', 'слаб', 'јак')}
  </div>`;
}
const qFilled = (s) => ['bodyWeightKg', 'sleep', 'mood', 'soreness', 'energy', 'stress'].filter((k) => s[k] !== null && s[k] !== undefined).length;
function qHome(D) {
  const t = today();
  const s = D.sessions.filter((x) => x.date === t && x.status !== 'skipped').sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))[0];
  if (!s) {
    const w = lastWeight(D, t);
    return `<div class="vj-card vj-qcard"><h2>Мој упитник</h2><p class="vj-muted vj-small">Упитник (тежина, расположење, сан, бол, енергија, стрес) попуњаваш на дан тренинга — стиже тренеру уз тренинг.${w ? ` Посљедња унесена тежина: <b>${fmtNum(w)} kg</b>.` : ''}</p></div>`;
  }
  const n = qFilled(s);
  return `<details class="vj-card vj-qcard" ${n < 6 ? 'open' : ''}><summary><h2>Упитник за данас</h2><span class="vj-chip ${n === 6 ? 'ok' : n ? 'acc' : ''}">${n === 6 ? '✓ попуњено' : n + '/6'}</span></summary>
    <p class="vj-muted vj-small">Иде тренеру уз данашњи тренинг (${esc(s.programName || 'Тренинг')}).</p>${qForm(s, D)}</details>`;
}
function bindQ(root) {
  root.querySelectorAll('[data-qs]').forEach((box) => {
    const sid = box.dataset.qs;
    const LIM = { bodyWeightKg: [20, 400], sleep: [0, 24] };
    const chip = () => { const c = box.closest('.vj-qcard')?.querySelector('summary .vj-chip'); if (!c) return; store.get('sessions/' + sid).then((r) => { const n = qFilled(r.rec); c.className = 'vj-chip ' + (n === 6 ? 'ok' : n ? 'acc' : ''); c.textContent = n === 6 ? '✓ попуњено' : n + '/6'; }); };
    box.querySelectorAll('[data-q]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.q, v = Number(b.dataset.v), s = (await store.get('sessions/' + sid)).rec;
      const nv = s[k] === v ? null : v;
      await edit('sessions', sid, { [k]: nv });
      box.querySelectorAll(`[data-q="${k}"]`).forEach((x) => { const on = Number(x.dataset.v) === nv; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      chip();
    }));
    const save = async (inp) => {
      const k = inp.dataset.qn, v = parseNum(inp.value), [lo, hi] = LIM[k];
      if (v !== null && (Number.isNaN(v) || v < lo || v > hi)) { toast(k === 'sleep' ? 'Сан: број од 0 до 24.' : 'Тежина: број од 20 до 400 kg.', true); return; }
      await edit('sessions', sid, { [k]: v === null ? null : Math.round(v * 10) / 10 });
      chip();
    };
    box.querySelectorAll('[data-qn]').forEach((inp) => (inp.onchange = () => save(inp)));
    box.querySelectorAll('[data-qpm]').forEach((b) => (b.onclick = () => {
      const inp = box.querySelector(`[data-qn="${b.dataset.qk}"]`), step = Number(b.dataset.qpm);
      const base = parseNum(inp.value) ?? parseNum((inp.placeholder.match(/[\d.,]+/) || [''])[0]) ?? (b.dataset.qk === 'sleep' ? 7 : 60);
      inp.value = fmtNum(Math.max(0, Math.round((base + step) * 10) / 10));
      save(inp);
    }));
  });
}

function card(s, D) {
  const parts = sessionParts(D, s.id), n = parts.reduce((a, p) => a + p.sets.length, 0), d = parts.reduce((a, p) => a + p.sets.filter((x) => x.done).length, 0);
  const done = s.status === 'done';
  return `<a class="vj-card vj-ses ${done ? 'done' : ''}" href="#/t/${s.id}">
    <div class="vj-ses-top"><span class="vj-date">${esc(fmtDateLong(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</span>${isNew(s) ? '<span class="vj-chip new">ново</span>' : ''}${done ? '<span class="vj-chip ok">✓ урађено</span>' : s.date < today() ? '<span class="vj-chip warn">није потврђено</span>' : s.date === today() ? '<span class="vj-chip acc">данас</span>' : ''}</div>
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
  const r = reminder(D);
  const nt = fun ? nutTotals(D.sessions) : null;
  const seen = await seenIds(D);
  return `<div class="vj-wrap">
    <header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>${D.client ? 'Здраво, ' + esc(D.client.firstName) : 'Тренинзи'}</h1></div><a class="vj-avatar" href="#/profil" aria-label="Мој профил">${fun ? squirrelSvg('vj-av-sq', D.level.have, sqOpts) : esc((D.client?.firstName || '?').slice(0, 1))}</a></header>
    ${r ? `<a class="vj-card vj-remind ${r.cls}" href="${r.href}"><span class="vj-r-ico" aria-hidden="true">${r.icon}</span><div><b>${esc(r.title)}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ''}</div></a>` : ''}
    ${(() => { const n = D.cycle ? cycleNow(D.cycle, t) : null; return n && (n.preg || n.phase === 'm' || n.phase === 'p') ? cycleBanner(D, null) : ''; })()}
    ${statsCard(D, seen)}
    ${qHome(D)}
    ${nt ? stashCard(D, nt) : ''}
    <div id="vj-sync" class="vj-sync"></div>
    ${sec('Данас', todayL, 'Данас нема заказаног тренинга.')}
    ${open.length ? sec('Није потврђено', open, '') : ''}
    ${sec('Сљедећи тренинзи', next, D.sessions.length ? 'Нема заказаних тренинга.' : 'Још нема тренинга — тренер ће их ускоро послати.')}
    ${done.length ? sec('Урађено', done, '') : ''}
  </div>`;
}

/** Подсјетник на врху почетне: данашњи тренинг (и за колико), непотврђен, или сљедећи */
function reminder(D, now = new Date()) {
  const t = today();
  const list = D.sessions.filter((s) => s.status !== 'skipped' && s.status !== 'done');
  const href = (s) => '#/t/' + encodeURIComponent(s.id);
  const name = (s) => s.programName || 'Тренинг';
  const tod = list.filter((s) => s.date === t).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))[0];
  if (tod) {
    let when = '';
    if (/^\d{1,2}:\d{2}$/.test(tod.time || '')) {
      const [h, m] = tod.time.split(':').map(Number);
      const mins = h * 60 + m - (now.getHours() * 60 + now.getMinutes());
      if (mins > 0) when = 'за ' + [Math.floor(mins / 60) ? Math.floor(mins / 60) + ' ч' : '', mins % 60 ? (mins % 60) + ' мин' : ''].filter(Boolean).join(' ');
      else if (mins > -120) when = 'сада је вријеме 💪';
      else when = 'кад завршиш, потврди га';
    }
    return { cls: 'today', icon: '🔔', title: `Данас имаш тренинг${tod.time ? ' у ' + tod.time : ''}`, sub: [name(tod), when].filter(Boolean).join(' · '), href: href(tod) };
  }
  const open = list.filter((s) => s.date < t && s.date >= addDays(t, -14)).sort((a, b) => b.date.localeCompare(a.date));
  if (open.length) return { cls: 'warn', icon: '📝', title: open.length === 1 ? 'Један тренинг чека потврду' : `${open.length} тренинга чекају потврду`, sub: `${name(open[0])} · ${fmtDateLong(open[0].date)}`, href: href(open[0]) };
  const next = list.filter((s) => s.date > t).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))[0];
  if (next) {
    const day = next.date === addDays(t, 1) ? 'Сутра' : fmtDateLong(next.date);
    return { cls: '', icon: '🗓️', title: `Сљедећи тренинг: ${day}${next.time ? ' у ' + next.time : ''}`, sub: name(next), href: href(next) };
  }
  return null;
}

/* ---------------- тренинг ---------------- */
function planText(ex, x, cardio) {
  if (cardio) return [x.planDurationSec ? mmss(x.planDurationSec) + ' мин' : '', x.planDistanceKm ? fmtNum(x.planDistanceKm) + ' km' : '', x.planZone ? 'зона ' + x.planZone : ''].filter(Boolean).join(' · ');
  if (ex.type === 'time') return [x.planDurationSec ? mmss(x.planDurationSec) : '', x.planWeightKg ? fmtNum(x.planWeightKg) + ' kg' : ''].filter(Boolean).join(' · ');
  return [x.planReps ? x.planReps + ' пон.' : '', x.planWeightKg ? fmtNum(x.planWeightKg) + ' kg' : ''].filter(Boolean).join(' × ');
}
const field = (id, f, label, val, ph, mode = 'decimal', step = null) => `<label class="vj-f"><span>${label}</span><div class="vj-step">${step ? `<button type="button" class="vj-pm" data-pm="-${step}" data-set="${id}" data-f="${f}" aria-label="мање">−</button>` : ''}<input data-set="${id}" data-f="${f}" inputmode="${mode}" value="${esc(val)}" placeholder="${esc(ph)}" autocomplete="off">${step ? `<button type="button" class="vj-pm" data-pm="${step}" data-set="${id}" data-f="${f}" aria-label="више">+</button>` : ''}</div></label>`;

function exSummary(p) {
  const ex = p.ex, x = p.sets[0];
  if (!x) return 'без серија';
  const n = p.sets.length, same = (f) => p.sets.every((s) => s[f] === x[f]);
  if (ex.category === 'Кардио') return planText(ex, x, true) || n + ' сер.';
  if (ex.type === 'time') return `${n} × ${x.planDurationSec ? mmss(x.planDurationSec) : '—'}${x.planWeightKg ? ' · ' + fmtNum(x.planWeightKg) + ' kg' : ''}`;
  const reps = same('planReps') ? (x.planReps ?? '—') : p.sets.map((s) => s.planReps ?? '—').join('/');
  const kgs = p.sets.map((s) => s.planWeightKg || 0);
  const kg = same('planWeightKg') ? (x.planWeightKg ? fmtNum(x.planWeightKg) + ' kg' : '') : 'до ' + fmtNum(Math.max(...kgs)) + ' kg';
  return `${n} × ${reps}${kg ? ' · ' + kg : ''}`;
}
function prevLine(p, i) {
  if (!p.prev) return '';
  const t = setText(p.ex, p.prev.sets[Math.min(i, p.prev.sets.length - 1)]);
  return t ? `<div class="vj-prev">↺ прошли пут <span>(${esc(fmtShort(p.prev.date))})</span>: <b>${esc(t)}</b></div>` : '';
}
const checkTxt = (on, i) => (on ? (fun ? nutSvg(false, 30) : '✓') : String(i + 1));
function setRow(p, x, i, locked, rest = 0) {
  const ex = p.ex, cardio = ex.category === 'Кардио';
  const timed = cardio || ex.type === 'time';
  let fields;
  if (cardio) fields = field(x.id, 'durationSec', 'мин', mmss(x.durationSec), mmss(x.planDurationSec) || '0:00', 'text') + field(x.id, 'distanceKm', 'km', fmtNum(x.distanceKm), fmtNum(x.planDistanceKm) || '') + field(x.id, 'avgHr', 'пулс', x.avgHr ?? '', '', 'numeric');
  else if (ex.type === 'time') fields = field(x.id, 'durationSec', 'вријеме', mmss(x.durationSec), mmss(x.planDurationSec) || '0:00', 'text') + field(x.id, 'weightKg', 'kg', fmtNum(x.weightKg), fmtNum(x.planWeightKg), 'decimal', 2.5);
  else fields = field(x.id, 'reps', 'понављања', x.reps ?? '', x.planReps ?? '', 'numeric', 1) + field(x.id, 'weightKg', ex.type === 'bw' ? 'додатни kg' : 'kg', fmtNum(x.weightKg), fmtNum(x.planWeightKg), 'decimal', 2.5);
  return `<div class="vj-set ${x.done ? 'on' : ''}" data-row="${x.id}" data-i="${i}" data-rest="${rest}">
    <button type="button" class="vj-check" data-done="${x.id}" aria-pressed="${!!x.done}" aria-label="Серија ${i + 1} урађена" ${locked ? 'disabled' : ''}>${checkTxt(x.done, i)}</button>
    <div class="vj-set-body"><div class="vj-plan">Серија ${i + 1}${planText(ex, x, cardio) ? ` · план <b>${esc(planText(ex, x, cardio))}</b>` : ''}${x.tempo ? ` · темпо ${esc(x.tempo)}` : ''}${x.restSec ? ` · пауза ${mmss(x.restSec)}` : ''}</div>
      ${prevLine(p, i)}
      <div class="vj-fields">${fields}</div>
      ${timed ? `<button type="button" class="vj-sw" data-sw="${x.id}" data-plan="${x.planDurationSec || ''}" data-name="${esc(ex.name)} · серија ${i + 1}"><span class="sw-ico">⏱</span>Штоперица${x.planDurationSec ? '<span class="sw-goal">циљ ' + mmss(x.planDurationSec) + '</span>' : ''}</button>` : ''}</div></div>`;
}

async function sessionView(id) {
  const D = await loadAll();
  const s = D.sessions.find((x) => x.id === id);
  if (!s) return `<div class="vj-wrap"><a href="#/" class="vj-back">‹ Назад</a><p class="vj-card">Тренинг није пронађен (можда га је тренер обрисао).</p></div>`;
  const parts = sessionParts(D, id), done = s.status === 'done';
  for (const p of parts) p.prev = prevSets(D, id, p.exerciseId);
  // отворена је само вјежба на којој је (прва неурађена); остале су у једном реду
  if (st.openSid !== id) { st.openSid = id; st.openEx = new Set(); const first = parts.find((p) => p.sets.some((x) => !x.done)); if (first) st.openEx.add(first.id); }
  const all = parts.flatMap((p) => p.sets.map((x) => ({ p, x })));
  const nDone = all.filter((a) => a.x.done).length;
  const exNotes = s.clientExNotes || {};
  // одмор послије серије: из плана (или 90 s); послије посљедње серије тренинга и код кардиа нема одмора
  const restOf = (p, x) => (p.ex.category === 'Кардио' || all[all.length - 1]?.x === x ? 0 : x.restSec || 90);
  const qn = qFilled(s);
  return `<div class="vj-wrap vj-session">
    <a href="#/" class="vj-back">‹ Тренинзи</a>
    <header class="vj-head"><div><div class="vj-kicker">${esc(fmtDateLong(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</div><h1>${esc(s.programName || 'Тренинг')}</h1></div>
      <div class="vj-headr">${fun ? `<span class="vj-nutcount" id="nutc" title="Сакупљени љешници">${nutSvg(false, 24)}<b>${nDone}</b>/${all.length}</span>` : ''}<button type="button" class="vj-icon" id="freesw" aria-label="Штоперица" title="Штоперица">⏱</button></div></header>
    ${done ? `<div class="vj-card vj-donebar">✓ Урађено${s.clientDoneAt ? ' · потврђено ' + esc(fmtDateTime(s.clientDoneAt)) : ''}${fun && s.clientNuts ? ` · сакупљено ${s.clientNuts.s} 🌰${s.clientNuts.b ? ' + велики' : ''}` : ''}. Вриједности и даље можете исправити.</div>` : '<p class="vj-muted vj-tip">Упишите шта сте стварно урадили ако се разликује од плана (празно = по плану). Додирните број серије кад је урађена — екран остаје на мјесту.</p>'}
    ${st.mus ? st.mus.miniHtml() : ''}
    ${cycleBanner(D, s)}
    <details class="vj-card vj-qcard" ${!done && qn < 6 ? 'open' : ''}><summary><h2>Упитник</h2><span class="vj-chip ${qn === 6 ? 'ok' : qn ? 'acc' : ''}">${qn === 6 ? '✓ попуњено' : qn + '/6'}</span></summary>${qForm(s, D)}</details>
    ${parts.length ? `<div class="vj-exlist-h"><h2>Вјежбе</h2><span class="vj-muted vj-small">✓ = цијела вјежба урађена · додир на назив = серије</span></div>` : ''}
    ${parts.map((p) => {
      const nd = p.sets.filter((x) => x.done).length, all = p.sets.length > 0 && nd === p.sets.length;
      const open = st.openEx.has(p.id);
      return `<section class="vj-card vj-ex ${all ? 'done' : ''} ${open ? 'open' : ''}" data-ex="${esc(p.id)}">
      <div class="vj-exrow"><a class="vj-how" href="${esc(howTo(p.ex).url)}" target="_blank" rel="noopener" aria-label="Како се изводи (видео)">▶</a>
        <button type="button" class="vj-exmain" data-extoggle="${esc(p.id)}" aria-expanded="${open}"><b>${esc(p.ex.name)}</b><span><span class="vj-exsum">${esc(exSummary(p))}</span> · <span class="vj-excount">${nd}/${p.sets.length}</span></span></button>
        <div class="vj-exdonebox"><button type="button" class="vj-excheck" data-exdone="${esc(p.id)}" aria-pressed="${all}" aria-label="Цијела вјежба урађена">✓</button>${fun ? `<span class="vj-exnut">${nutSvg(true, 24)}</span>` : ''}</div></div>
      <div class="vj-exbody">${p.note ? `<p class="vj-note">${esc(p.note)}</p>` : ''}${p.sets.map((x, i) => setRow(p, x, i, false, restOf(p, x))).join('')}
      <details class="vj-exnote" ${exNotes[p.id] ? 'open' : ''}><summary>💬 ${exNotes[p.id] ? 'Моја биљешка за тренера' : 'Напиши тренеру нешто о овој вјежби'}</summary><textarea data-exnote="${esc(p.id)}" rows="2" maxlength="500" placeholder="нпр. осјетила сам кољено, било је лагано, нисам знала технику…">${esc(exNotes[p.id] || '')}</textarea></details></div></section>`;
    }).join('') || '<p class="vj-card">Тренинг још нема вјежби.</p>'}
    <section class="vj-card vj-feel"><h2>На крају <span class="vj-muted">(необавезно)</span></h2>
      <label class="vj-f wide"><span>Порука тренеру</span><textarea id="cnote" rows="2" maxlength="2000" placeholder="нпр. лијево раме ме мало болило код потиска">${esc(s.clientNote || '')}</textarea></label></section>
    <div class="vj-bottom">${done ? '<button class="vj-btn ghost" id="undo">Поништи потврду</button>' : '<button class="vj-btn primary big" id="confirm">Потврди тренинг</button>'}</div>
    <div id="vj-sync" class="vj-sync"></div>
  </div>`;
}

/* ---------------- лични рекорд: честитка (једном по вјежби на тренингу) ---------------- */
const prShown = new Set();
async function checkPR(sid, ids) {
  try {
    const D = await loadAll();
    const seMap = new Map(D.ses.map((e) => [e.id, e]));
    for (const id of ids) {
      const x = D.sets.find((y) => y.id === id); if (!x?.done) continue;
      const se = seMap.get(x.sessionExerciseId); if (!se) continue;
      const key = sid + '|' + se.exerciseId;
      if (prShown.has(key) || !isRecord(D, se.exerciseId, x, sid)) continue;
      prShown.add(key);
      const ex = D.ex.get(se.exerciseId);
      showPR(ex?.name || 'Вјежба', setText(ex, x));
      return;
    }
  } catch { /* без честитке */ }
}
function showPR(name, text) {
  document.querySelector('.vj-pr')?.remove();
  const el = document.createElement('div');
  el.className = 'vj-pr'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="vj-pr-card">${fun ? squirrelSvg('vj-pr-sq', sqItems, { ...sqOpts, mood: 'happy' }) : '<span class="vj-pr-ico">🏆</span>'}
    <div><div class="vj-pr-t">⭐ Нови лични рекорд!</div><b>${esc(name)}</b><span>${esc(text)}</span></div></div>`;
  document.body.append(el);
  try { navigator.vibrate?.([60, 40, 60, 40, 160]); } catch { /* */ }
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.onclick = close; setTimeout(close, 4200);
}

/* ---------------- приказ и догађаји ---------------- */
async function render() {
  const h = location.hash || '#/';
  if (st.phase === 'login' || st.phase === 'relogin') { app.innerHTML = loginView(st.phase === 'relogin'); bindLogin(); return; }
  if (st.phase === 'code') { app.innerHTML = codeView(); bindCode(); return; }
  if (st.phase !== 'home') { app.innerHTML = '<div class="vj-wrap"><p class="vj-muted">Учитавам…</p></div>'; return; }
  if (!h.startsWith('#/t/') && timer.mode === 'offer') timer.stop();
  if (h.startsWith('#/hrana')) return renderFood(h);
  if (h === '#/muzika') return renderMusic(h);
  if (h === '#/ciklus') return renderCycle(h);
  const m = h.match(/^#\/t\/(.+)$/), prof = h === '#/profil';
  const y = (m || prof) && st.view === h ? scrollY : 0;
  app.innerHTML = m ? await sessionView(decodeURIComponent(m[1])) : prof ? await profileView() : await homeView();
  if ((m || prof) && st.view === h) scrollTo(0, y); else scrollTo(0, 0);
  st.view = h;
  if (m) { if (app.querySelector('.vj-session')) bindSession(decodeURIComponent(m[1])); } else if (prof) bindProfile(); else bindHome();
  tabBar(m ? '' : prof ? 'p' : 'h');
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
  bindQ(app);
}

// измјене иду једна за другом (два брза додира не смију да прегазе једно друго)
let editQ = Promise.resolve();
function edit(tbl, id, ch) {
  const run = editQ.then(async () => {
    const r = await (await engine()).edit(tbl, id, ch);
    later(); paintSync();
    return r;
  });
  editQ = run.catch(() => {});
  return run;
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
  markSeen(sid);
  bindQ(root);
  if (st.mus) st.mus.bindMini(root);
  // ред вјежбе: бројач, квачица, „урађено“
  const updEx = (sec) => {
    if (!sec) return;
    const rows = sec.querySelectorAll('.vj-set'), nd = sec.querySelectorAll('.vj-set.on').length, all = rows.length > 0 && nd === rows.length;
    const was = sec.classList.contains('done');
    sec.classList.toggle('done', all);
    sec.querySelector('.vj-excount').textContent = `${nd}/${rows.length}`;
    const c = sec.querySelector('[data-exdone]'); c.setAttribute('aria-pressed', all);
    const nut = sec.querySelector('.vj-exnut');
    if (all && !was) for (const x of [c, nut]) if (x) { x.classList.remove('pop'); void x.offsetWidth; x.classList.add('pop'); }
  };
  const markRow = (id, on, quiet = false) => {
    const row = root.querySelector(`[data-row="${id}"]`); if (!row) return;
    const was = row.classList.contains('on');
    row.classList.toggle('on', on);
    const b = row.querySelector('[data-done]'); b.setAttribute('aria-pressed', on); b.innerHTML = checkTxt(on, Number(row.dataset.i));
    const nc = root.querySelector('#nutc b'); if (nc) nc.textContent = root.querySelectorAll('.vj-set.on').length;
    updEx(row.closest('.vj-ex'));
    if (on && !was && !quiet) {
      if (fun) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    }
  };
  // штоперица уз серију (вјежбе на вријеме и кардио): Стоп упише трајање и означи серију
  root.querySelectorAll('[data-sw]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.sw;
    timer.watch({ plan: Number(b.dataset.plan) || null, label: b.dataset.name, onStop: async (sec) => {
      const ch = withPlan(await setRec(id), { durationSec: sec, done: 1 });
      await edit('sets', id, ch);
      const inp = root.querySelector(`input[data-set="${id}"][data-f="durationSec"]`); if (inp) inp.value = mmss(sec);
      markRow(id, true); showVals(id, ch); checkPR(sid, [id]);
    } });
  }));
  root.querySelector('#freesw').onclick = () => timer.watch({});
  // ред вјежбе: додир на назив отвара/затвара серије
  const setOpen = (sec, on) => { sec.classList.toggle('open', on); sec.querySelector('[data-extoggle]').setAttribute('aria-expanded', on); if (on) st.openEx.add(sec.dataset.ex); else st.openEx.delete(sec.dataset.ex); };
  root.querySelectorAll('[data-extoggle]').forEach((b) => (b.onclick = () => { const sec = b.closest('.vj-ex'); setOpen(sec, !sec.classList.contains('open')); }));
  // квачица у реду: цијела вјежба урађена (по плану) или поништено
  root.querySelectorAll('[data-exdone]').forEach((b) => (b.onclick = async () => {
    unlockAudio();
    const sec = b.closest('.vj-ex'), rows = [...sec.querySelectorAll('.vj-set')];
    const allOn = rows.length && rows.every((r) => r.classList.contains('on'));
    if (allOn) {
      for (const r of rows) { await edit('sets', r.dataset.row, { done: 0 }); markRow(r.dataset.row, false); }
      setOpen(sec, true);
      return;
    }
    for (const r of rows.filter((x) => !x.classList.contains('on'))) {
      const ch = withPlan(await setRec(r.dataset.row), { done: 1 });
      await edit('sets', r.dataset.row, ch); markRow(r.dataset.row, true, true); showVals(r.dataset.row, ch);
    }
    checkPR(sid, rows.map((r) => r.dataset.row));
    // екран остаје на мјесту: ништа се не скупља и не помјера док она сама не додирне
  }));
  root.addEventListener('pointerdown', unlockAudio, { once: true });
  // биљешка по вјежби → у тренинг (clientExNotes), стиже тренеру
  root.querySelectorAll('[data-exnote]').forEach((ta) => (ta.onchange = async () => {
    const s = (await store.get('sessions/' + sid)).rec;
    const n = { ...(s.clientExNotes || {}) }, v = ta.value.trim().slice(0, 500);
    if (v) n[ta.dataset.exnote] = v; else delete n[ta.dataset.exnote];
    await edit('sessions', sid, { clientExNotes: Object.keys(n).length ? n : null });
    toast('Биљешка је сачувана — стиже тренеру.');
  }));
  // уписана вриједност: сачувај и означи серију урађеном
  root.querySelectorAll('input[data-set]').forEach((inp) => {
    inp.onchange = async () => {
      const id = inp.dataset.set, f = inp.dataset.f, v = parseField(f, inp.value);
      if (Number.isNaN(v) || (v !== null && v < 0)) { toast('Неисправан број.', true); inp.focus(); return; }
      const ch = withPlan(await setRec(id), { [f]: v, done: 1 });
      await edit('sets', id, ch); markRow(id, true); showVals(id, ch); checkPR(sid, [id]);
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
    markRow(id, true); showVals(id, ch); checkPR(sid, [id]);
  }));
  root.querySelectorAll('[data-done]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.done, x = await setRec(id), on = !x.done;
    // означено као урађено без уписа → по плану
    const ch = on ? withPlan(x, { done: 1 }) : { done: 0 };
    await edit('sets', id, ch); markRow(id, on);
    if (on) { showVals(id, ch); checkPR(sid, [id]); }
  }));
  root.querySelector('#easy')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    const D = await loadAll(), s = D.sessions.find((x) => x.id === sid), on = !s?.clientEasy;
    const cyc = on ? cycleShare(D.cycle, s?.date || today()) : null;
    await edit('sessions', sid, { clientEasy: on ? 1 : 0, clientCycle: cyc });
    b.classList.toggle('primary', on); b.classList.toggle('ghost', !on); b.setAttribute('aria-pressed', on); b.textContent = on ? '🪶 Лакши дан ✓' : '🪶 Данас лакше';
    const sm = b.parentElement.querySelector('small'); if (sm) sm.textContent = on ? 'Тренер види да је данас био лакши дан.' : 'Тренер види само „лакши дан“, без разлога.';
    toast(on ? 'Важи — данас лакше. 💕' : 'Нормалан тренинг.');
  });
  const note = root.querySelector('#cnote');
  note.onchange = () => edit('sessions', sid, { clientNote: note.value.trim() });
  root.querySelector('#confirm')?.addEventListener('click', async () => {
    const D = await loadAll();
    const cyc = cycleShare(D.cycle, D.sessions.find((x) => x.id === sid)?.date || today());
    await edit('sessions', sid, { clientNote: note.value.trim(), ...(cyc ? { clientCycle: cyc } : {}) });
    const sets = D.sets.filter((x) => x.sessionId === sid);
    const open = sets.filter((x) => !x.done);
    let all = true;
    if (open.length && open.length < sets.length) all = confirm(`${open.length} ${open.length === 1 ? 'серија није означена' : 'серија није означено'} као урађено.\n\nУ реду = означи и њих као урађене по плану.\nОткажи = потврди само означене.`);
    if (all) for (const x of open) await edit('sets', x.id, withPlan(x, { done: 1 }));
    timer.stop();
    if (fun) {
      // „Вјеверица“: љешници се сакупе и пошаљу тренеру заједно са потврдом
      const nuts = countNuts((await loadAll()).sets.filter((x) => x.sessionId === sid));
      if (!(await collectNuts({ ...nuts, first: D.client?.firstName ? esc(D.client.firstName) : '' }))) { render(); return; }
      await edit('sessions', sid, { status: 'done', clientDoneAt: nowIso(), clientNuts: nuts });
      toast(`Послато тренеру: ${nuts.s} 🌰${nuts.b ? ' + велики љешник' : ''} 🐿️`);
    } else {
      await edit('sessions', sid, { status: 'done', clientDoneAt: nowIso() });
      toast('Тренинг је потврђен. Браво! 💪');
    }
    syncNow(); render();
  });
  root.querySelector('#undo')?.addEventListener('click', async () => {
    if (!confirm(fun ? 'Поништити потврду тренинга? Уписане вриједности остају, а љешници овог тренинга се враћају (сакупићеш их поново при потврди).' : 'Поништити потврду тренинга? Уписане вриједности остају.')) return;
    await edit('sessions', sid, { status: 'planned', clientDoneAt: null, clientNuts: null });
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
    const recs = [['clients', { id: 'c', firstName: 'Сања', vjFun: new URLSearchParams(location.search).get('proba') === 'vjeverica' ? 1 : 0, vjFood: new URLSearchParams(location.search).get('proba') === 'vjeverica' ? 1 : 0, sex: 'f', birthDate: '1994-05-20', heightCm: 168, activity: 1.55, vjGoalDir: 'down', vjGoal: { text: 'Масажа 💆', n: 150, from: 0 }, vjDone: [{ text: 'Вечера у граду', n: 50, at: addDays(t, -20) }] }],
      ['weights', { id: 'w1', date: addDays(t, -30), kg: 64.1 }], ['weights', { id: 'w2', date: addDays(t, -16), kg: 63.2 }],
      ['exercises', { id: 'ex-e3', name: 'Потисак са равне клупе', category: 'Груди', type: 'load' }], ['exercises', { id: 'ex-e5', name: 'Веслање са шипком', category: 'Леђа', type: 'load' }],
      ['exercises', { id: 'ex-e12', name: 'Планк', category: 'Кор', type: 'time' }], ['exercises', { id: 'ex-e16', name: 'Трака за трчање', category: 'Кардио', type: 'time' }],
      ['sessions', { id: 's1', clientId: 'c', date: t, time: '18:00', programName: 'Горњи дио А', status: 'planned' }],
      ['sessions', { id: 's2', clientId: 'c', date: addDays(t, 2), programName: 'Доњи дио', status: 'planned' }],
      ['sessions', { id: 's0', clientId: 'c', date: addDays(t, -2), programName: 'Цијело тијело', status: 'done', clientDoneAt: at, bodyWeightKg: 62.4, mood: 4, clientNuts: { s: 100, b: 1 } }]];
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
