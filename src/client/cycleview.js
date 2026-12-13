// „Мој тренинг“ → 🌸 Мој циклус: календар, унос менструације, симптоми, савјети за тренинг
// и режим трудноће. Све се чува само на телефону.
import { esc, addDays, fmtDateLong } from '../lib/util.js';
import { PHASES, ADVICE, SYMPTOMS, PREG_ADVICE, cleanPeriods, cycleStats, dayInfo, todayInfo, startPeriod, endPeriod, removePeriod, periodAt, pregInfo } from './cycle.js';

const MONTHS = ['јануар', 'фебруар', 'март', 'април', 'мај', 'јун', 'јул', 'август', 'септембар', 'октобар', 'новембар', 'децембар'];
const fmtD = (d) => `${Number(d.slice(8, 10))}. ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const cs = { month: null, sel: null };

/** Кратко за почетну, профил и тренинг: { ico, title, text, phase, preg } или null */
export function cycleNow(c, t) {
  const pi = pregInfo(c?.preg, t);
  if (pi && !pi.born) return { preg: true, ico: '🤰', title: `${pi.week}. седмица трудноће`, text: PREG_ADVICE[pi.tri], tri: pi.tri };
  if (pi?.born && pi.weeksSince < 12) return { preg: true, ico: '👶', title: 'Послије порођаја', text: PREG_ADVICE[0], tri: 0 };
  const ti = todayInfo(c, t);
  if (!ti) return null;
  const ph = PHASES[ti.phase];
  return { ico: ph.ico, phase: ti.phase, title: ti.late ? `Касни ${ti.late} ${ti.late === 1 ? 'дан' : 'дана'}` : `${ti.day}. дан циклуса · ${ph.short}`, text: ADVICE[ti.phase] };
}

function calendar(c, t, month) {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`, dow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < dow; i++) cells.push('<span></span>');
  for (let d = 1; d <= n; d++) {
    const date = addDays(first, d - 1), inf = dayInfo(c, date), sym = (c.sym?.[date] || []).length;
    const cls = [inf?.bleeding ? 'bl' : '', inf?.predicted ? 'pr' : '', inf?.fertile && !inf?.bleeding ? 'fe' : '', inf?.ovulation ? 'ov' : '', date === t ? 'today' : '', date === cs.sel ? 'sel' : '', date > t ? 'fut' : ''].filter(Boolean).join(' ');
    cells.push(`<button type="button" class="${cls}" data-day="${date}" aria-label="${fmtD(date)}">${d}${sym ? '<i></i>' : ''}</button>`);
  }
  return `<div class="cy-cal"><div class="cy-calh"><button type="button" class="vj-x" data-mon="-1" aria-label="Претходни мјесец">‹</button><b>${MONTHS[m - 1]} ${y}.</b><button type="button" class="vj-x" data-mon="1" aria-label="Сљедећи мјесец">›</button></div>
    <div class="cy-grid cy-dow">${['П', 'У', 'С', 'Ч', 'П', 'С', 'Н'].map((x) => `<span>${x}</span>`).join('')}</div>
    <div class="cy-grid">${cells.join('')}</div>
    <div class="cy-leg"><span><i class="bl"></i>менструација</span><span><i class="pr"></i>очекивана</span><span><i class="fe"></i>плодни дани</span><span><i class="ov"></i>овулација</span></div></div>`;
}

function selBox(c, t) {
  const d = cs.sel; if (!d) return '';
  const inf = dayInfo(c, d), per = periodAt(c, d), fut = d > t;
  return `<div class="cy-sel"><b>${fmtD(d)}</b>${inf ? ` · ${inf.day}. дан · ${PHASES[inf.phase].ico} ${PHASES[inf.phase].short}${inf.predicted ? ' (очекивано)' : ''}` : ''}
    ${fut ? '' : `<div class="cy-selbtn">${per ? `${per.start !== d ? `<button type="button" class="vj-btn ghost" data-pend="${d}">Завршила се овог дана</button>` : ''}<button type="button" class="vj-btn ghost" data-pdel="${per.start}">Обриши ову менструацију</button>` : `<button type="button" class="vj-btn ghost" data-pstart="${d}">🩸 Почела је овог дана</button>`}</div>`}</div>`;
}

function pregCard(c, t) {
  const pi = pregInfo(c.preg, t);
  if (!pi) return '';
  if (pi.born) return `<section class="vj-card cy-preg"><h2>👶 Беба је стигла!</h2><p>Порођај: <b>${esc(fmtDateLong(pi.born))}</b> · прије ${pi.weeksSince} ${pi.weeksSince === 1 ? 'седмицу' : 'седмица'}</p><p class="vj-tipbox">${PREG_ADVICE[0]}</p>
    <button type="button" class="vj-btn ghost" id="pg-off">Назад на праћење циклуса</button></section>`;
  return `<section class="vj-card cy-preg"><h2>🤰 Трудноћа</h2>
    <div class="cy-pbig"><b>${pi.week}.</b><span>седмица${pi.day ? ` и ${pi.day} ${pi.day === 1 ? 'дан' : 'дана'}` : ''}</span></div>
    <div class="vj-bar big"><i style="width:${pi.pct}%"></i></div>
    <div class="vj-macros"><div><b>${pi.tri}.</b><span>триместар</span></div><div><b>${pi.toDue > 0 ? pi.toDue : 0}</b><span>дана до термина</span></div><div class="wide2"><b>${fmtD(pi.due)}</b><span>термин</span></div></div>
    ${pi.size ? `<p class="cy-size">Беба је сада велика отприлике као <b>${esc(pi.size)}</b> 💕</p>` : ''}
    <p class="vj-tipbox">🏋️ ${PREG_ADVICE[pi.tri]}</p>
    <p class="vj-muted vj-small">Обавезно се договори са својим гинекологом шта смијеш да радиш. Одмах прекини тренинг ако осјетиш бол, вртоглавицу, недостатак ваздуха, крварење или цурење воде.</p>
    <details class="vj-other"><summary>Подешавања трудноће</summary>
      <div class="vj-cgrid"><label class="vj-f wide"><span>Први дан посљедње менструације</span><input type="date" id="pg-lmp" value="${esc(pi.lmp)}"></label></div>
      <button type="button" class="vj-btn primary" id="pg-born">👶 Беба је рођена</button>
      <button type="button" class="vj-btn ghost" id="pg-off">Нисам трудна — искључи</button></details></section>`;
}

export function cycleView(c, t) {
  c = c || {};
  cs.month = cs.month || t.slice(0, 7);
  const pi = pregInfo(c.preg, t), ti = todayInfo(c, t), st = cycleStats(c), ps = cleanPeriods(c.periods), last = ps[ps.length - 1];
  const sym = c.sym?.[t] || [];
  const head = `<div class="vj-wrap vj-cycle"><a href="#/profil" class="vj-back">‹ Профил</a>
    <header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>Мој циклус</h1></div></header>
    <p class="vj-muted vj-small cy-priv">🔒 Све ово је само на твом телефону — тренер не види ништа од овога.</p>`;
  if (pi && !pi.born) return head + pregCard(c, t) + shareCard(c) + '</div>';
  const now = ti ? `<section class="vj-card cy-now cy-${ti.phase}"><div class="cy-ring"><b>${ti.late ? '!' : ti.day}</b><span>${ti.late ? 'касни' : 'дан'}</span></div>
      <div class="cy-nowt"><b>${PHASES[ti.phase].ico} ${ti.late ? `Касни ${ti.late} ${ti.late === 1 ? 'дан' : 'дана'}` : PHASES[ti.phase].name}</b>
      <span>${ti.late ? 'Унеси кад почне менструација.' : ti.ongoing ? 'Менструација траје' : `Сљедећа менструација за ~${ti.inDays} ${ti.inDays === 1 ? 'дан' : 'дана'} (${fmtD(ti.next)})`}</span></div></section>`
    : `<section class="vj-card cy-now"><div class="cy-ring"><b>🌸</b></div><div class="cy-nowt"><b>Почни праћење</b><span>Унеси први дан посљедње менструације — апликација израчуна фазе и прогнозу.</span></div></section>`;
  const ongoing = ti?.ongoing || (last && !last.end && periodAt(c, t));
  return head + now + `
    <div class="cy-main">${ongoing ? `<button type="button" class="vj-btn primary big" data-pend="${t}">✓ Менструација се завршила данас</button>` : `<button type="button" class="vj-btn primary big" data-pstart="${t}">🩸 Менструација је почела данас</button>`}</div>
    ${ti ? `<section class="vj-card"><h2>🏋️ Тренинг данас</h2><p>${ADVICE[ti.phase]}</p></section>` : ''}
    <section class="vj-card"><h2>Како се осјећам данас</h2><div class="cy-sym">${SYMPTOMS.map(([k, l]) => `<button type="button" class="${sym.includes(k) ? 'on' : ''}" data-sym="${k}" aria-pressed="${sym.includes(k)}">${esc(l)}</button>`).join('')}</div></section>
    <section class="vj-card">${calendar(c, t, cs.month)}${selBox(c, t)}<p class="vj-muted vj-small">Додирни дан у календару да унесеш или исправиш менструацију.</p></section>
    <section class="vj-card"><h2>Мој циклус у бројевима</h2>
      <div class="vj-macros"><div><b>${st.len}</b><span>дана циклус</span></div><div><b>${st.plen}</b><span>дана менстр.</span></div><div class="wide2"><b>${ps.length}</b><span>унесено</span></div></div>
      ${st.measured < 2 ? `<p class="vj-muted vj-small">Док се не унесу бар 3 менструације, користи се твоја процјена:</p>
      <div class="vj-cgrid"><label class="vj-f"><span>Циклус (дана)</span><input id="cy-len" inputmode="numeric" value="${Number(c.len) || 28}"></label><label class="vj-f"><span>Менструација (дана)</span><input id="cy-plen" inputmode="numeric" value="${Number(c.plen) || 5}"></label></div>` : '<p class="vj-muted vj-small">Израчунато из твојих уноса.</p>'}
      <p class="vj-muted vj-small">Прогноза је оријентациона и није метода контрацепције.</p></section>
    <section class="vj-card"><h2>🤰 Трудноћа</h2><p class="vj-small">Кад затрудниш, укључи режим трудноће — видиш седмицу, триместар, колика је беба и савјете за тренинг.</p>
      <div class="vj-cgrid"><label class="vj-f wide"><span>Први дан посљедње менструације</span><input type="date" id="pg-lmp" value="${esc(last?.start || '')}" max="${t}"></label></div>
      <button type="button" class="vj-btn ghost" id="pg-on">🤰 Трудна сам — укључи</button></section>
    ${shareCard(c)}</div>`;
}

function shareCard(c) {
  return `<section class="vj-card"><h2>Тренер</h2>
    <label class="cy-share"><input type="checkbox" id="cy-share" ${c.share ? 'checked' : ''}><span>Уз тренинг тренеру пошаљи ${c.preg ? '<b>седмицу трудноће</b>' : '<b>фазу циклуса</b>'}</span></label>
    <p class="vj-muted vj-small">Искључено: тренер види само кад означиш „🪶 Данас лакше“, без разлога.${c.preg ? ' За трудноћу ти препоручујемо да тренеру кажеш — да прилагоди тренинге.' : ''}</p></section>`;
}

export function bindCycle(root, { c, t, save, rerender, toast }) {
  c = c || {};
  const upd = async (n, msg) => { await save(n); if (msg) toast(msg); rerender(); };
  root.querySelectorAll('[data-pstart]').forEach((b) => (b.onclick = () => { cs.sel = null; upd(startPeriod(c, b.dataset.pstart), '🩸 Унесено.'); }));
  root.querySelectorAll('[data-pend]').forEach((b) => (b.onclick = () => { cs.sel = null; upd(endPeriod(c, b.dataset.pend), 'Унесено.'); }));
  root.querySelectorAll('[data-pdel]').forEach((b) => (b.onclick = () => { if (!confirm('Обрисати ову менструацију?')) return; cs.sel = null; upd(removePeriod(c, b.dataset.pdel)); }));
  root.querySelectorAll('[data-sym]').forEach((b) => (b.onclick = () => {
    const cur = c.sym?.[t] || [], k = b.dataset.sym, nx = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    const sym = { ...(c.sym || {}), [t]: nx };
    // чувај само посљедњих ~400 дана
    for (const d of Object.keys(sym)) if (d < addDays(t, -400)) delete sym[d];
    upd({ ...c, sym });
  }));
  root.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { cs.sel = cs.sel === b.dataset.day ? null : b.dataset.day; rerender(); }));
  root.querySelectorAll('[data-mon]').forEach((b) => (b.onclick = () => {
    const [y, m] = cs.month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(b.dataset.mon), 1));
    cs.month = d.toISOString().slice(0, 7); cs.sel = null; rerender();
  }));
  for (const [id, k, lo, hi] of [['#cy-len', 'len', 18, 45], ['#cy-plen', 'plen', 2, 10]]) {
    const el = root.querySelector(id); if (!el) continue;
    el.onchange = () => { const v = Number(el.value); if (!Number.isInteger(v) || v < lo || v > hi) { toast(`Унеси број од ${lo} до ${hi}.`, true); return; } upd({ ...c, [k]: v }); };
  }
  root.querySelector('#cy-share')?.addEventListener('change', (e) => upd({ ...c, share: e.target.checked }, e.target.checked ? 'Тренер ће уз тренинг видјети и то.' : 'Тренер види само „лакши дан“.'));
  root.querySelector('#pg-on')?.addEventListener('click', () => {
    const v = root.querySelector('#pg-lmp').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > t || !pregInfo({ lmp: v }, t)) { toast('Унеси први дан посљедње менструације.', true); return; }
    upd({ ...c, preg: { lmp: v } }, '🤰 Честитамо! 💕');
  });
  root.querySelector('#pg-lmp')?.addEventListener('change', (e) => { if (c.preg && pregInfo({ lmp: e.target.value }, t)) upd({ ...c, preg: { ...c.preg, lmp: e.target.value } }); });
  root.querySelector('#pg-born')?.addEventListener('click', () => { if (confirm('Беба је рођена? 💕')) upd({ ...c, preg: { ...c.preg, born: t } }, 'Честитамо! 👶💕'); });
  root.querySelectorAll('#pg-off').forEach((b) => (b.onclick = () => { if (confirm('Искључити режим трудноће?')) upd({ ...c, preg: null }); }));
}
