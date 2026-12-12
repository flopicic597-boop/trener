// Улазна тачка: распоред, навигација, регистрација service worker-а (рад без интернета).
// Exo 2: футуристички фонт са ћирилицом, уграђен (ради без интернета)
import '@fontsource/exo-2/cyrillic-600.css';
import '@fontsource/exo-2/cyrillic-700.css';
import '@fontsource/exo-2/cyrillic-800.css';
import '@fontsource/exo-2/latin-600.css';
import '@fontsource/exo-2/latin-700.css';
import '@fontsource/exo-2/latin-800.css';
// коси (italic) рез за наслове, мени и дугмад
import '@fontsource/exo-2/cyrillic-600-italic.css';
import '@fontsource/exo-2/cyrillic-700-italic.css';
import '@fontsource/exo-2/cyrillic-800-italic.css';
import '@fontsource/exo-2/latin-600-italic.css';
import '@fontsource/exo-2/latin-700-italic.css';
import '@fontsource/exo-2/latin-800-italic.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { repo, flushSaves, hasUnsaved, ICONS, lastBackupText, toast, applyLook, getLook } from './ui/core.js';
import * as clients from './ui/views/clients.js';
import * as todayView from './ui/views/today.js';
import * as client from './ui/views/client.js';
import * as session from './ui/views/session.js';
import * as programs from './ui/views/programs.js';
import * as nutrition from './ui/views/nutrition.js';
import * as overview from './ui/views/overview.js';
import * as progress from './ui/views/progress.js';
import * as library from './ui/views/library.js';
import * as data from './ui/views/data.js';
import * as membership from './ui/views/membership.js';
import * as findings from './ui/views/findings.js';
import * as schedule from './ui/views/schedule.js';
import * as report from './ui/views/report.js';
import * as atlas from './ui/views/atlas.js';
import * as posnofit from './ui/views/posnofit.js';
import * as lab from './ui/views/lab.js';
import * as dossier from './ui/views/dossier.js';
import * as monthreport from './ui/views/monthreport.js';
import { loadLab } from './data/lab.js';
import { esc } from './lib/util.js';
import * as cloud from './sync/auto.js';
import { backupState } from './domain/today.js';

/** Лого: иста слика као икона апликације (иницијали ЛФ, црна и златна) — слика, а не текст,
 *  јер писаног фонта нема на iPhone-у и Android-у */
export const LOGO = '<img class="logo" src="ikona-lf-192.png" width="40" height="40" alt="" aria-hidden="true">';

const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICO_BOOK = ico('<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>');
const ICO_LEAF = ico('<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19 13 11"/>');
const ICO_MORE = ico('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>');
const ICO_LAB = ico('<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>');
const ICO_REC = ico('<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>');
const ICO_PLAN = ico('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h7"/>');
const ICO_FOLDER = ico('<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M8 13h8M8 16.5h5"/>');
const ICO_HOME = ico('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>');
const ICO_CALC = ico('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>');

/** Два радна простора: ЕВИДЕНЦИЈА (клијенти и рад са њима) и ЛАБ (радионица за садржај) */
const WORKSPACES = [
  ['ev', 'Евиденција', 'danas', [
    ['Клијенти', [
      ['danas', 'Данас', ICO_HOME],
      ['klijenti', 'Клијенти', ICONS.users],
      ['kartoni', 'Картони клијената', ICO_FOLDER],
      ['raspored', 'Распоред', ICONS.cal],
      ['pregled', 'Преглед по данима', ICONS.list],
      ['napredak', 'Напредак', ICONS.chart],
      ['clanarine', 'Чланарине', ICONS.card],
    ]],
    ['Подаци', [
      ['podaci', 'Подаци и копије', ICONS.data],
    ]],
  ]],
  ['lab', 'Лаб', 'lab', [
    ['Радионица', [
      ['lab', 'Почетна Лаба', ICO_LAB],
    ]],
    ['Тренинг', [
      ['programi', 'Моји програми', ICONS.list],
      ['gotovi-programi', 'Готови програми', ICO_BOOK],
      ['biblioteka', 'Библиотека вјежби', ICONS.dumbbell],
      ['atlas', 'Атлас тијела', ICONS.body],
    ]],
    ['Исхрана', [
      ['recepti', 'Рецепти', ICO_REC],
      ['planovi-ishrane', 'Планови исхране', ICO_PLAN],
      ['posno-kalkulator', 'Калкулатор намирница', ICO_CALC],
      ['ishrana/posno-fit', 'Посно & Фит', ICO_LEAF],
      ['ishrana', 'Исхрана — алати', ICONS.food],
    ]],
  ]],
];
const wsOf = (nav) => (WORKSPACES.find(([, , , groups]) => groups.some(([, items]) => items.some((i) => i[0] === nav))) || WORKSPACES[0])[0];
const lastIn = { ev: '#/danas', lab: '#/lab' }; // посљедња страница у сваком простору
const navHtml = (groups, sec = 'nav-sec', wrap = (x) => x) => groups.map(([g, items]) => `<div class="${sec}">${g}</div>${wrap(items.map(([k, label, i]) => `<a href="#/${k}" data-nav="${k}" title="${label}">${i}<span>${label}</span></a>`).join(''))}`).join('');
const ROUTES = {
  danas: [todayView.render, 'danas'],
  klijenti: [clients.render, 'klijenti'],
  klijent: [client.render, 'klijenti'],
  kartoni: [dossier.render, 'kartoni'],
  karton: [dossier.renderCard, 'kartoni'],
  trening: [session.render, 'klijenti'],
  pregled: [overview.render, 'pregled'],
  napredak: [progress.render, 'napredak'],
  programi: [programs.render, 'programi'],
  program: [programs.renderEditor, 'programi'],
  'gotovi-programi': [programs.renderLibrary, 'gotovi-programi'],
  biblioteka: [library.render, 'biblioteka'],
  podaci: [data.render, 'podaci'],
  clanarine: [membership.render, 'clanarine'],
  nalaz: [findings.renderEditor, 'klijenti'],
  raspored: [schedule.render, 'raspored'],
  izvjestaj: [report.render, 'klijenti'],
  mjesecni: [monthreport.render, 'klijenti'],
  atlas: [atlas.render, 'atlas'],
  ishrana: [nutrition.render, 'ishrana'],
  'posno-stampa': [posnofit.renderPrint, 'ishrana/posno-fit'],
  'posno-kalkulator': [posnofit.renderCalc, 'posno-kalkulator'],
  lab: [lab.renderHome, 'lab'],
  recepti: [lab.renderRecipes, 'recepti'],
  recept: [lab.renderRecipeEditor, 'recepti'],
  'planovi-ishrane': [lab.renderMealPlans, 'planovi-ishrane'],
  'plan-ishrane': [lab.renderMealPlanEditor, 'planovi-ishrane'],
};

/** Доња трака на телефону (iPhone): четири најчешћа дијела + „Још“ са цијелим менијем */
const TABBAR = [
  ['danas', 'Данас', ICO_HOME, ['danas']],
  ['klijenti', 'Клијенти', ICONS.users, ['klijenti', 'kartoni']],
  ['raspored', 'Распоред', ICONS.cal, ['raspored']],
  ['programi', 'Тренинг', ICONS.dumbbell, ['programi', 'gotovi-programi', 'biblioteka', 'atlas']],
  ['lab', 'Лаб', ICO_LAB, ['lab', 'recepti', 'planovi-ishrane', 'ishrana', 'ishrana/posno-fit', 'posno-kalkulator']],
];
const tabFor = (nav) => (TABBAR.find((t) => t[3].includes(nav)) || ['more'])[0];

function shell() {
  document.getElementById('app').innerHTML = `<div class="app">
    <aside class="side">
      <div class="brand">${LOGO}
        <div><b>Тренер</b><small id="wsname">евиденција</small></div></div>
      <div class="ws" role="tablist" aria-label="Радни простор">${WORKSPACES.map(([k, label]) => `<a href="#/" data-ws="${k}" role="tab">${label}</a>`).join('')}</div>
      ${WORKSPACES.map(([k, label, , groups]) => `<nav class="nav" data-wsnav="${k}" aria-label="${label}">${navHtml(groups)}</nav>`).join('')}
      <div class="side-foot"><div>Резервна копија:<br><b id="lastbk" style="color:var(--side-fg)">…</b></div>
        <button id="theme">Тема: аутоматски</button><div>Ради без интернета. Подаци остају на овом уређају.</div></div>
    </aside>
    <main class="main" id="main" tabindex="-1"></main></div>
    <nav class="tabbar" aria-label="Мени на телефону">${TABBAR.map(([k, label, i]) => `<a href="#/${k}" data-tab="${k}">${i}<span>${label}</span></a>`).join('')}
      <button type="button" data-tab="more" id="moreBtn" aria-haspopup="dialog">${ICO_MORE}<span>Још</span></button></nav>
    <div class="sheet-bg" id="more" hidden><div class="sheet" role="dialog" aria-label="Цијели мени">
      <div class="sheet-grip"></div>
      ${WORKSPACES.map(([k, label, , groups]) => `<div class="sheet-ws">${label}</div>${navHtml(groups, 'sheet-sec', (x) => `<div class="sheet-grid">${x}</div>`)}`).join('')}
      <div class="sheet-foot"><span>Резервна копија: <b id="lastbk2">…</b></span><button type="button" id="theme2" class="btn">Промијени тему</button></div>
    </div></div>
    <div id="syncbar" class="syncbar" hidden></div>
    <div id="savebar" class="savebar" role="status" aria-live="polite"><span class="dot"></span><span class="txt">Сви подаци су сачувани</span></div>
    <div id="update" class="banner warn" hidden style="position:fixed;left:12px;right:12px;bottom:64px;z-index:45;max-width:640px;margin:auto"></div>`;
}

async function route() {
  await flushSaves();
  const parts = (location.hash.replace(/^#\/?/, '') || 'danas').split('/').map(decodeURIComponent);
  const [view, ...params] = parts;
  const [fn, navKey] = ROUTES[view] || ROUTES.danas;
  const nav = view === 'ishrana' && params[0] === 'posno-fit' ? 'ishrana/posno-fit' : navKey;
  const ws = wsOf(nav);
  lastIn[ws] = location.hash || '#/danas';
  document.querySelectorAll('[data-wsnav]').forEach((n) => { n.hidden = n.dataset.wsnav !== ws; });
  document.querySelectorAll('[data-ws]').forEach((a) => { const on = a.dataset.ws === ws; a.classList.toggle('on', on); a.setAttribute('aria-selected', on); a.href = on ? (a.dataset.ws === 'ev' ? '#/danas' : '#/lab') : lastIn[a.dataset.ws]; });
  document.getElementById('wsname').textContent = ws === 'lab' ? 'лаб' : 'евиденција';
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
  const tab = tabFor(nav);
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  closeMore();
  const main = document.getElementById('main');
  // сваки приказ добија нови контејнер: закашњело освјежавање претходне странице
  // (нпр. послије чувања) уписује у одвојени елемент и не може да прекрије нову страницу
  const box = document.createElement('div');
  main.replaceChildren(box);
  try { await loadLab(repo); await fn(box, params); }
  catch (e) {
    console.error(e);
    if (box.isConnected) box.innerHTML = `<div class="wrap"><div class="banner bad"><div><b>Грешка при приказу.</b><br>${esc(e.message || e)}</div></div></div>`;
  }
  window.scrollTo(0, 0);
}

async function refreshBackupInfo() {
  const t = await lastBackupText();
  const bk = backupState(await repo.getMeta('lastBackupAt'), Date.now(), cloud.status());
  for (const id of ['lastbk', 'lastbk2']) {
    const el = document.getElementById(id); if (!el) continue;
    el.textContent = bk.syncOk ? '☁ аутоматски пренос' : t + (bk.due ? ' ⚠' : '');
    el.classList.toggle('bk-due', bk.due);
  }
  return bk;
}

/* Подсјетник за резервну копију: једном дневно, кад копија није прављена 7+ дана (а пренос не ради) */
async function backupReminder() {
  const bk = await refreshBackupInfo();
  if (!bk.due) return;
  const key = 'trener-bk-podsjetnik', day = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem(key) === day) return; localStorage.setItem(key, day); } catch { /* */ }
  if ((await repo.listClients({ includeArchived: true })).length === 0) return; // нема шта да се чува
  if (location.hash.startsWith('#/danas') || !location.hash) return; // „Данас“ већ приказује упозорење
  toast(bk.days === null ? 'Резервна копија још није направљена — Подаци и копије → Сачувај копију.' : `Резервна копија је стара ${bk.days} дана — направите нову (Подаци и копије).`, 'bad');
}

/* „Још“ на телефону: лист са цијелим менијем који излази одоздо */
function closeMore() { const m = document.getElementById('more'); if (m) m.hidden = true; }
function setupMore() {
  const m = document.getElementById('more');
  document.getElementById('moreBtn').onclick = () => { m.hidden = !m.hidden; if (!m.hidden) refreshBackupInfo(); };
  m.onclick = (e) => { if (e.target === m || e.target.closest('a')) closeMore(); };
  document.getElementById('theme2').onclick = () => document.getElementById('theme').click();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMore(); });
}

function theme() {
  applyLook();
  const order = ['auto', 'light', 'dark'];
  document.getElementById('theme').onclick = () => { const cur = getLook().theme; applyLook({ theme: order[(order.indexOf(cur) + 1) % 3] }); };
}

/* Нова верзија: никад се не освјежава сама. Корисник бира тренутак, а дугме чека да се сачува сав унос. */
function setupUpdates() {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      const el = document.getElementById('update');
      el.hidden = false;
      el.innerHTML = '<div style="flex:1"><b>Доступна је нова верзија апликације.</b><br><span class="small">Подаци остају сачувани. Ажурирајте када завршите унос.</span></div><button class="btn primary" id="upd-go">Ажурирај сада</button><button class="btn ghost" id="upd-later">Касније</button>';
      el.querySelector('#upd-later').onclick = () => { el.hidden = true; };
      el.querySelector('#upd-go').onclick = async () => {
        await flushSaves();
        if (hasUnsaved()) return toast('Постоје несачуване измјене или грешка чувања. Ажурирање је одложено.', 'bad');
        el.innerHTML = '<b>Ажурирање…</b>';
        await updateSW(true);
        // резервно: ако страница још није под контролом service worker-а, учитај је поново ручно
        setTimeout(() => { if (!hasUnsaved()) location.reload(); }, 1500);
      };
    },
    onOfflineReady() { toast('Апликација је спремна за рад без интернета.'); },
  });
}

/* Аутоматски пренос: ознака стања и освјежавање приказа када стигну измјене са другог уређаја */
function setupSync() {
  const bar = document.getElementById('syncbar');
  const hhmm = (iso) => { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  document.addEventListener('sync-status', (e) => {
    const s = e.detail;
    bar.hidden = s.phase !== 'ready' && !s.error;
    bar.className = 'syncbar' + (s.error ? ' bad' : s.running ? ' busy' : '');
    bar.textContent = s.error ? '☁ пренос: грешка' : s.running ? '☁ пренос…' : s.last ? '☁ ' + hhmm(s.last) : '☁';
    bar.title = s.error || (s.last ? 'Посљедњи аутоматски пренос: ' + new Date(s.last).toLocaleString('sr') : '');
  });
  bar.onclick = () => { location.hash = '#/podaci'; };
  document.addEventListener('sync-applied', () => {
    const busy = document.querySelector('.modal-bg') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || hasUnsaved();
    if (!busy) route(); else toast('Стигле су измјене са другог уређаја — приказ ће се освјежити при сљедећем отварању странице.');
  });
  cloud.start();
}

window.addEventListener('beforeunload', (e) => { if (hasUnsaved()) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });
document.addEventListener('backup-done', refreshBackupInfo);

(async function start() {
  shell();
  theme();
  setupMore();
  try {
    await repo.init();
  } catch (e) {
    document.getElementById('main').innerHTML = `<div class="wrap"><div class="banner bad"><div><b>Локална база није доступна.</b><br>${esc(e.message || e)}<br><span class="small">Провјерите да прегледач није у приватном режиму и да има слободног простора.</span></div></div></div>`;
    return;
  }
  // покушај трајног чувања (Chrome одлучује сам; не гарантује се)
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* */ }
  window.addEventListener('hashchange', route);
  await route();
  backupReminder();
  if (import.meta.env.PROD) setupUpdates();
  setupSync();
})();
