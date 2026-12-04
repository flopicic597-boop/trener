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
import { esc } from './lib/util.js';
import * as cloud from './sync/auto.js';

/** Лого: хексагон и тег, у истом стилу као икона апликације */
export const LOGO = '<svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--p1)"/><stop offset="1" style="stop-color:var(--p2)"/></linearGradient></defs><path d="M24 3.5 41.8 13.75v20.5L24 44.5 6.2 34.25v-20.5Z" fill="none" stroke="url(#lg)" stroke-width="2.6" stroke-linejoin="round"/><path d="M11 24h26" stroke="url(#lg)" stroke-width="1.8" stroke-linecap="round"/><path d="M18.5 16v16M29.5 16v16" stroke="url(#lg)" stroke-width="4.6" stroke-linecap="round"/><path d="M14 20v8M34 20v8" stroke="url(#lg)" stroke-width="3" stroke-linecap="round"/></svg>';

const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICO_BOOK = ico('<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>');
const ICO_LEAF = ico('<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19 13 11"/>');
const ICO_CALC = ico('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>');

/** Главни мени, сложен по цјелинама: клијенти → тренинг → исхрана → подаци */
const NAV_GROUPS = [
  ['Клијенти', [
    ['klijenti', 'Клијенти', ICONS.users],
    ['raspored', 'Распоред', ICONS.cal],
    ['pregled', 'Преглед по данима', ICONS.list],
    ['napredak', 'Напредак', ICONS.chart],
    ['clanarine', 'Чланарине', ICONS.card],
  ]],
  ['Тренинг', [
    ['programi', 'Моји програми', ICONS.list],
    ['gotovi-programi', 'Готови програми', ICO_BOOK],
    ['biblioteka', 'Библиотека вјежби', ICONS.dumbbell],
    ['atlas', 'Атлас тијела', ICONS.body],
  ]],
  ['Исхрана', [
    ['ishrana', 'Исхрана', ICONS.food],
    ['ishrana/posno-fit', 'Посно & Фит', ICO_LEAF],
    ['posno-kalkulator', 'Калкулатор намирница', ICO_CALC],
  ]],
  ['Подаци', [
    ['podaci', 'Подаци и копије', ICONS.data],
  ]],
];
const ROUTES = {
  klijenti: [clients.render, 'klijenti'],
  klijent: [client.render, 'klijenti'],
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
  atlas: [atlas.render, 'atlas'],
  ishrana: [nutrition.render, 'ishrana'],
  'posno-stampa': [posnofit.renderPrint, 'ishrana/posno-fit'],
  'posno-kalkulator': [posnofit.renderCalc, 'posno-kalkulator'],
};

function shell() {
  document.getElementById('app').innerHTML = `<div class="app">
    <aside class="side">
      <div class="brand">${LOGO}
        <div><b>Тренер</b><small>евиденција</small></div></div>
      <nav class="nav" aria-label="Главна навигација">${NAV_GROUPS.map(([g, items]) => `<div class="nav-sec">${g}</div>${items.map(([k, label, i]) => `<a href="#/${k}" data-nav="${k}" title="${label}">${i}<span>${label}</span></a>`).join('')}`).join('')}</nav>
      <div class="side-foot"><div>Резервна копија:<br><b id="lastbk" style="color:var(--side-fg)">…</b></div>
        <button id="theme">Тема: аутоматски</button><div>Ради без интернета. Подаци остају на овом уређају.</div></div>
    </aside>
    <main class="main" id="main" tabindex="-1"></main></div>
    <div id="syncbar" class="syncbar" hidden></div>
    <div id="savebar" class="savebar" role="status" aria-live="polite"><span class="dot"></span><span class="txt">Сви подаци су сачувани</span></div>
    <div id="update" class="banner warn" hidden style="position:fixed;left:12px;right:12px;bottom:64px;z-index:45;max-width:640px;margin:auto"></div>`;
}

async function route() {
  await flushSaves();
  const parts = (location.hash.replace(/^#\/?/, '') || 'klijenti').split('/').map(decodeURIComponent);
  const [view, ...params] = parts;
  const [fn, navKey] = ROUTES[view] || ROUTES.klijenti;
  const nav = view === 'ishrana' && params[0] === 'posno-fit' ? 'ishrana/posno-fit' : navKey;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
  const main = document.getElementById('main');
  // сваки приказ добија нови контејнер: закашњело освјежавање претходне странице
  // (нпр. послије чувања) уписује у одвојени елемент и не може да прекрије нову страницу
  const box = document.createElement('div');
  main.replaceChildren(box);
  try { await fn(box, params); }
  catch (e) {
    console.error(e);
    if (box.isConnected) box.innerHTML = `<div class="wrap"><div class="banner bad"><div><b>Грешка при приказу.</b><br>${esc(e.message || e)}</div></div></div>`;
  }
  window.scrollTo(0, 0);
}

async function refreshBackupInfo() {
  const el = document.getElementById('lastbk'); if (el) el.textContent = await lastBackupText();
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
  refreshBackupInfo();
  if (import.meta.env.PROD) setupUpdates();
  setupSync();
})();
