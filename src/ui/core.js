// Заједнички дијелови интерфејса: репозиторијум, статус чувања, модали, обавјештења.
import { createDb } from '../data/db.js';
import { createRepo, ValidationError } from '../data/repo.js';
import { esc, fmtDateTime } from '../lib/util.js';

export const db = createDb();
export const repo = createRepo(db);

/* ---------------- статус чувања ---------------- */
// Сваки унос се чува аутоматски (са кратким кашњењем док корисник куца).
const pending = new Map(); // кључ → {timer, fn}
let inflight = 0;
let lastError = null;
const bar = () => document.getElementById('savebar');

function setBar(state, text) {
  const b = bar(); if (!b) return;
  b.className = 'savebar ' + state;
  b.querySelector('.txt').textContent = text;
}
function refreshBar() {
  if (lastError) return setBar('error', 'Грешка: ' + lastError + ' — подаци НИСУ сачувани');
  if (pending.size || inflight) return setBar('saving', 'Чување…');
  const d = new Date();
  setBar('saved', `Сачувано ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`);
}
export const hasUnsaved = () => pending.size > 0 || inflight > 0 || !!lastError;

/** Изврши чување одмах, уз приказ статуса. Враћа резултат или null при грешци. */
export async function save(fn, { quiet = false } = {}) {
  inflight++; refreshBar();
  try {
    const r = await fn();
    lastError = null;
    document.dispatchEvent(new Event('data-changed')); // аутоматски пренос убрзо шаље измјену
    return r;
  } catch (e) {
    lastError = e instanceof ValidationError ? e.message : (e?.message || String(e));
    if (!quiet) toast(lastError, 'bad');
    console.error(e);
    return null;
  } finally { inflight--; refreshBar(); }
}
/** Одложено чување (док се куца). Исти кључ замјењује претходни захтјев. */
export function queueSave(key, fn, delay = 450) {
  const p = pending.get(key); if (p) clearTimeout(p.timer);
  const entry = { fn, timer: setTimeout(() => { pending.delete(key); save(fn, { quiet: true }); }, delay) };
  pending.set(key, entry); refreshBar();
}
export async function flushSaves() {
  const all = [...pending.values()]; pending.clear();
  for (const p of all) { clearTimeout(p.timer); await save(p.fn, { quiet: true }); }
}
export const clearError = () => { lastError = null; refreshBar(); };

/* ---------------- модал, потврда, обавјештење ---------------- */
let modalEl = null;
export function openModal({ title, body, foot = '', wide = false, onClose }) {
  closeModal();
  modalEl = document.createElement('div');
  modalEl.className = 'modal-bg';
  modalEl.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${wide ? 'style="width:min(980px,100%)"' : ''}>
    <div class="mh"><h2>${esc(title)}</h2><button class="btn ghost icon" data-close aria-label="Затвори">✕</button></div>
    <div class="mb">${body}</div>${foot ? `<div class="mf">${foot}</div>` : ''}</div>`;
  modalEl.addEventListener('click', (e) => { if (e.target === modalEl || e.target.closest('[data-close]')) { closeModal(); onClose?.(); } });
  document.body.appendChild(modalEl);
  document.documentElement.classList.add('modal-open'); // stranica iza prozora se ne skroluje (iPhone)
  const f = modalEl.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 30);
  return modalEl;
}
export function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } document.documentElement.classList.remove('modal-open'); }

export function confirmDlg(message, { okText = 'Потврди', danger = false, title = 'Потврда' } = {}) {
  return new Promise((resolve) => {
    const m = openModal({
      title,
      body: `<p>${message}</p>`,
      foot: `<button class="btn" data-no>Одустани</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes autofocus>${esc(okText)}</button>`,
      onClose: () => resolve(false),
    });
    m.querySelector('[data-no]').onclick = () => { closeModal(); resolve(false); };
    m.querySelector('[data-yes]').onclick = () => { closeModal(); resolve(true); };
  });
}

let toastT;
export function toast(msg, type = '') {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.className = 'toast ' + type; t.textContent = msg;
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), type === 'bad' ? 6000 : 2600);
}

/* ---------------- изглед: тема и палета боја (по уређају) ---------------- */
export const THEMES = { athos: 'Athos (црно-злато)', auto: 'Аутоматски', light: 'Свијетла', dark: 'Тамна', hrast: 'Свијетли храст', dimljeni: 'Димљени храст', orah: 'Тамни орах' };
/** дрвене теме: назив, опис и боје за мали узорак (дрво, картица, акценат) */
export const WOODS = {
  hrast: ['Свијетли храст', 'медено дрво, крем картице — најбоље на јаком свјетлу', '#c89a62', '#fffaf1', '#8a5a2b'],
  dimljeni: ['Димљени храст', 'сиво-смеђе дрво, мекан контраст — пријатно за дуго гледање', '#6d5a48', '#4a3d31', '#d9b57c'],
  orah: ['Тамни орах', 'тамно дрво и златни акценти — за вече и мрак', '#3e2717', '#3a2719', '#e0a95f'],
};
const THEME_COLOR = { athos: '#000000', hrast: '#3d2a1a', dimljeni: '#2f261e', orah: '#1f140c' };
export const ACCENTS = {
  cyan: ['Неон цијан', '#22d3ee', '#a78bfa'], green: ['Неон зелена', '#39ff88', '#c6ff3d'],
  orange: ['Наранџаста', '#ff8a1f', '#ff2e63'], gold: ['Злато', '#f5c542', '#e8a317'], pink: ['Плава и розе', '#4d86ff', '#ff3dcb'],
};
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватни режим */ } };
export const getLook = () => ({ theme: THEMES[lsGet('trener-tema', 'athos')] ? lsGet('trener-tema', 'athos') : 'athos', accent: ACCENTS[lsGet('trener-boja', 'cyan')] ? lsGet('trener-boja', 'cyan') : 'cyan' });
export function applyLook(change = {}) {
  // једном (верзија 1.23): прелазак на тему Athos у бојама логоа; послије тога важи избор корисника
  if (!lsGet('trener-athos', '')) { lsSet('trener-athos', '1'); if (!change.theme) change = { ...change, theme: 'athos' }; }
  const look = { ...getLook(), ...change };
  if (change.theme) lsSet('trener-tema', look.theme);
  if (change.accent) lsSet('trener-boja', look.accent);
  const el = document.documentElement;
  if (look.theme === 'auto') el.removeAttribute('data-theme'); else el.dataset.theme = look.theme;
  if (WOODS[look.theme]) el.dataset.wood = look.theme; else el.removeAttribute('data-wood');
  const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = THEME_COLOR[look.theme] || '#060a13';
  if (look.accent === 'cyan') el.removeAttribute('data-accent'); else el.dataset.accent = look.accent;
  const b = document.getElementById('theme'); if (b) b.textContent = 'Тема: ' + THEMES[look.theme].toLowerCase();
  return look;
}

/* ---------------- помоћно за приказ ---------------- */
export const KAT_VAR = { 'Ноге': '--k-noge', 'Леђа': '--k-leda', 'Груди': '--k-grudi', 'Рамена': '--k-ramena', 'Руке': '--k-ruke', 'Кор': '--k-core', 'Кардио': '--k-kardio', 'Мобилност': '--k-mob' };
export const katStyle = (k) => `--kc:var(${KAT_VAR[k] || '--k-core'})`;
export const initials = (c) => ((c.firstName || '?')[0] + (c.lastName || '')[0] || '').toUpperCase();
export const fullName = (c) => (c ? `${c.firstName} ${c.lastName}` : 'Непознат клијент');

export async function lastBackupText() {
  const v = await repo.getMeta('lastBackupAt');
  return v ? fmtDateTime(v) : 'никад';
}

export const ICONS = {
  users: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-5.6"/></svg>',
  cal: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  chart: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
  list: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  dumbbell: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/></svg>',
  food: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 8h3"/></svg>',
  body: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="4" r="2"/><path d="M6 8h12M12 8v7M12 15l-3 6M12 15l3 6M8 8l-2 6M16 8l2 6"/></svg>',
  card: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
  data: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
};
