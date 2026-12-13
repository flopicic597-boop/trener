// „Мој тренинг“ → 🌸 Мој циклус: календар, дневни унос, упозорења по смјерницама (FIGO/ACOG),
// узроци кашњења из њених података, обрасци симптома, историја, извјештај за гинеколога и режим
// трудноће. Све се чува само на телефону.
import { esc, addDays, fmtDateLong } from '../lib/util.js';
import { PHASES, ADVICE, SYMPTOMS, FACTORS, FLOW, PAIN, PREG_ADVICE, cleanPeriods, cycles, cycleStats, dayInfo, todayInfo, startPeriod, endPeriod, removePeriod, periodAt, pregInfo, setDay, dayLog, flags, lateFactors, patterns, report } from './cycle.js';

const MONTHS = ['јануар', 'фебруар', 'март', 'април', 'мај', 'јун', 'јул', 'август', 'септембар', 'октобар', 'новембар', 'децембар'];
const MONTHS_G = ['јануара', 'фебруара', 'марта', 'априла', 'маја', 'јуна', 'јула', 'августа', 'септембра', 'октобра', 'новембра', 'децембра'];
const fmtD = (d) => `${Number(d.slice(8, 10))}. ${MONTHS_G[Number(d.slice(5, 7)) - 1]}`;
const cs = { month: null, sel: null, logDate: null };
const plural = (n, a, b) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : b}`;

/** Кратко за почетну, профил и тренинг: { ico, title, text, phase, preg, late } или null */
export function cycleNow(c, t) {
  const pi = pregInfo(c?.preg, t);
  if (pi && !pi.born) return { preg: true, ico: '🤰', title: `${pi.week}. седмица трудноће`, text: PREG_ADVICE[pi.tri], tri: pi.tri };
  if (pi?.born && pi.weeksSince < 12) return { preg: true, ico: '👶', title: 'Послије порођаја', text: PREG_ADVICE[0], tri: 0 };
  const ti = todayInfo(c, t);
  if (!ti) return null;
  const ph = PHASES[ti.phase];
  return { ico: ti.late ? '⏳' : ph.ico, phase: ti.phase, late: ti.late, title: ti.late ? `Менструација касни ${plural(ti.late, 'дан', 'дана')}` : `${ti.day}. дан циклуса · ${ph.short}`, text: ADVICE[ti.phase] };
}

function calendar(c, t, month) {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`, dow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < dow; i++) cells.push('<span></span>');
  for (let d = 1; d <= n; d++) {
    const date = addDays(first, d - 1), inf = dayInfo(c, date), lg = dayLog(c, date);
    const mark = lg.lh === 1 ? '<i class="lh"></i>' : (lg.sym?.length || lg.pain || lg.fac?.length) ? '<i></i>' : '';
    const spot = lg.flow && !inf?.bleeding ? 'sp' : '';
    const cls = [inf?.bleeding ? 'bl' : '', spot, inf?.predicted ? 'pr' : '', inf?.fertile && !inf?.bleeding ? 'fe' : '', inf?.ovulation ? 'ov' : '', date === t ? 'today' : '', date === cs.sel ? 'sel' : '', date > t ? 'fut' : ''].filter(Boolean).join(' ');
    cells.push(`<button type="button" class="${cls}" data-day="${date}" aria-label="${fmtD(date)}">${d}${mark}</button>`);
  }
  return `<div class="cy-cal"><div class="cy-calh"><button type="button" class="vj-x" data-mon="-1" aria-label="Претходни мјесец">‹</button><b>${MONTHS[m - 1]} ${y}.</b><button type="button" class="vj-x" data-mon="1" aria-label="Сљедећи мјесец">›</button></div>
    <div class="cy-grid cy-dow">${['П', 'У', 'С', 'Ч', 'П', 'С', 'Н'].map((x) => `<span>${x}</span>`).join('')}</div>
    <div class="cy-grid">${cells.join('')}</div>
    <div class="cy-leg"><span><i class="bl"></i>менструација</span><span><i class="pr"></i>очекивана</span><span><i class="fe"></i>плодни дани</span><span><i class="ov"></i>овулација</span><span><i class="lhd"></i>LH+ тест</span></div></div>`;
}

function selBox(c, t) {
  const d = cs.sel; if (!d) return '';
  const inf = dayInfo(c, d), per = periodAt(c, d), fut = d > t;
  return `<div class="cy-sel"><b>${fmtD(d)}</b>${inf ? ` · ${inf.day}. дан · ${PHASES[inf.phase].ico} ${PHASES[inf.phase].short}${inf.predicted ? ' (очекивано)' : ''}${inf.ovConfirmed && inf.ovulation ? ' · потврђено LH тестом' : ''}` : ''}
    ${fut ? '' : `<div class="cy-selbtn">${per ? `${per.start !== d ? `<button type="button" class="vj-btn ghost" data-pend="${d}">Завршила се овог дана</button>` : ''}<button type="button" class="vj-btn ghost" data-pdel="${per.start}">Обриши ову менструацију</button>` : `<button type="button" class="vj-btn ghost" data-pstart="${d}">🩸 Почела је овог дана</button>`}
      <button type="button" class="vj-btn ghost" data-logday="${d}">✎ Унос за овај дан</button></div>`}</div>`;
}

function logCard(c, t) {
  const d = cs.logDate || t, lg = dayLog(c, d);
  const chips = (list, sel, attr) => list.map(([k, l]) => `<button type="button" class="${sel.includes(k) ? 'on' : ''}" ${attr}="${k}" aria-pressed="${sel.includes(k)}">${esc(l)}</button>`).join('');
  return `<section class="vj-card cy-log" id="cy-log"><h2>${d === t ? 'Данас' : fmtD(d)} — унос</h2>${d !== t ? '<button type="button" class="cy-today" data-logday="">← назад на данас</button>' : ''}
    <h3 class="vj-sub">Крварење</h3><div class="cy-sym cy-seg">${FLOW.map(([k, l]) => `<button type="button" class="${(lg.flow || '') === k ? 'on' : ''}" data-flow="${k}">${esc(l)}</button>`).join('')}</div>
    <h3 class="vj-sub">Бол</h3><div class="cy-sym cy-seg">${PAIN.map(([k, l]) => `<button type="button" class="${(lg.pain || 0) === k ? 'on' : ''}" data-pain="${k}">${esc(l)}</button>`).join('')}</div>
    <h3 class="vj-sub">Симптоми</h3><div class="cy-sym">${chips(SYMPTOMS, lg.sym || [], 'data-sym')}</div>
    <h3 class="vj-sub">Шта се дешава (може помјерити циклус)</h3><div class="cy-sym">${chips(FACTORS, lg.fac || [], 'data-fac')}</div>
    <h3 class="vj-sub">LH тест овулације <span class="vj-muted vj-small">(необавезно)</span></h3><div class="cy-sym cy-seg">${[['', 'Нисам радила'], [0, 'Негативан'], [1, 'Позитиван']].map(([k, l]) => `<button type="button" class="${String(lg.lh ?? '') === String(k) ? 'on' : ''}" data-lh="${k}">${l}</button>`).join('')}</div>
    <p class="vj-muted vj-small">Позитиван LH тест најпрецизније показује овулацију (обично 1 дан касније) — тада апликација тачније предвиђа сљедећу менструацију.</p></section>`;
}

function flagsCard(c, t) {
  const fl = flags(c, t); if (!fl.length) return '';
  const ico = { doc: '🩺', warn: '⚠️', info: 'ℹ️' };
  return `<section class="vj-card cy-flags"><h2>На шта обратити пажњу</h2><ul>${fl.map((f) => `<li class="${f.lvl}"><span>${ico[f.lvl]}</span><p>${esc(f.t)}</p></li>`).join('')}</ul>
    <p class="vj-muted vj-small">Апликација не поставља дијагнозу — показује шта по међународним смјерницама (FIGO, ACOG) вриједи провјерити.</p></section>`;
}

function lateCard(c, t, ctx, ti) {
  if (!ti?.late) return '';
  const lf = lateFactors(c, t, ctx);
  return `<section class="vj-card cy-late"><h2>⏳ Зашто може да касни</h2>
    ${lf.length ? `<h3 class="vj-sub">Из твојих података у овом циклусу</h3><ul class="cy-fac">${lf.map((f) => `<li>${esc(f.t)}</li>`).join('')}</ul>` : '<p class="vj-small">У твојим подацима (упитник, тренинг, тежина, исхрана, унос) нема ничега необичног у овом циклусу.</p>'}
    <h3 class="vj-sub">Најчешћи узроци</h3>
    <ul class="cy-fac muted"><li>Трудноћа — тест је поуздан од првог дана изостанка, најпоузданији 7 дана касније.</li><li>Стрес, лош сан, болест или путовање — помјерају овулацију, па и менструацију.</li><li>Премало енергије уз тренинг или нагли губитак тежине (REDs).</li><li>Нагли пораст тренинга.</li><li>Почетак/прекид контрацепције или неки лијекови, дојење.</li><li>Хормонски поремећаји (нпр. штитна жлијезда, PCOS) — провјерава гинеколог.</li></ul>
    <p class="vj-small"><b>Кад гинекологу:</b> ако је тест негативан, а менструација не дође 3 мјесеца, или ако имаш јак бол, јако крварење или крварење између менструација.</p></section>`;
}

function historyCard(c) {
  const list = cycles(c).slice(-12).reverse(), st = cycleStats(c);
  if (!list.length) return '';
  const mx = Math.max(40, ...list.map((x) => x.len));
  return `<section class="vj-card"><h2>Моји циклуси</h2>
    <ul class="cy-hist">${list.map((x) => { const bad = x.len < 24 || x.len > 38; return `<li class="${bad ? 'bad' : ''}"><span>${fmtD(x.start)}</span><div class="cy-hbar"><i class="p" style="width:${((x.plen || st.plen) / mx) * 100}%"></i><i style="width:${((x.len - (x.plen || st.plen)) / mx) * 100}%"></i></div><b>${x.len} д.</b></li>`; }).join('')}</ul>
    <p class="vj-muted vj-small">Нормално по FIGO: циклус 24–38 дана, менструација до 8 дана, разлика између циклуса до 7–9 дана.</p></section>`;
}

function statsCard(c) {
  const st = cycleStats(c), ps = cleanPeriods(c.periods);
  return `<section class="vj-card"><h2>Мој циклус у бројевима</h2>
    <div class="vj-macros"><div><b>${st.len}</b><span>дана циклус</span></div><div><b>${st.plen}</b><span>дана менстр.</span></div><div><b>${st.variation ?? '—'}</b><span>разлика (дана)</span></div><div><b>${st.luteal}</b><span>лутеална${st.lutealMeasured ? '' : '*'}</span></div></div>
    ${st.measured < 2 ? `<p class="vj-muted vj-small">Унесено ${ps.length}. Док не буде бар 3 менструације, користи се твоја процјена:</p>
    <div class="vj-cgrid"><label class="vj-f"><span>Циклус (дана)</span><input id="cy-len" inputmode="numeric" value="${Number(c.len) || 28}"></label><label class="vj-f"><span>Менструација (дана)</span><input id="cy-plen" inputmode="numeric" value="${Number(c.plen) || 5}"></label></div>` : `<p class="vj-muted vj-small">Из ${plural(st.measured, 'циклуса', 'циклуса')} (посљедњих до 6).</p>`}
    <p class="vj-muted vj-small">${st.lutealMeasured ? 'Лутеална фаза је измјерена из твојих LH тестова.' : '* Лутеална фаза: просјек из великих студија (~13 дана) док не унесеш LH тестове.'} Прогноза је оријентациона и није метода контрацепције.</p></section>`;
}

function patternsCard(c) {
  const p = patterns(c); if (!p.length) return '';
  return `<section class="vj-card"><h2>🔎 Шта примјећујем</h2><ul class="cy-fac">${p.map((x) => `<li>${esc(x.t)}</li>`).join('')}</ul></section>`;
}

const SOURCES = `<details class="vj-card cy-src"><summary><b>📚 На чему се заснива</b></summary><ul>
  <li><b>FIGO</b> (Munro и сар., Int J Gynecol Obstet 2018) — нормални распони: циклус 24–38 дана, менструација до 8 дана, разлика до 7–9 дана.</li>
  <li><b>ACOG Committee Opinion 651</b> — менструални циклус као витални знак здравља; изостанак 3 мјесеца → љекар.</li>
  <li><b>Bull и сар.</b>, npj Digital Medicine 2019 (~600.000 циклуса) — овулација не долази увијек 14. дана; лутеална фаза у просјеку ~12–13 дана.</li>
  <li><b>Wilcox и сар.</b>, NEJM 1995 — плодни прозор: 5 дана прије овулације и дан овулације.</li>
  <li><b>IOC консензус о REDs</b> (Mountjoy и сар., Br J Sports Med 2023) — премало енергије у односу на тренинг ремети циклус.</li>
  <li><b>ACOG Committee Opinion 804</b> (2020) — вјежбање у трудноћи и послије порођаја.</li></ul>
  <p class="vj-muted vj-small">Ово није медицински уређај и не замјењује прегледе код гинеколога.</p></details>`;

function pregCard(c, t) {
  const pi = pregInfo(c.preg, t);
  if (!pi) return '';
  if (pi.born) return `<section class="vj-card cy-preg"><h2>👶 Беба је стигла!</h2><p>Порођај: <b>${esc(fmtDateLong(pi.born))}</b> · прије ${plural(pi.weeksSince, 'седмицу', 'седмица')}</p><p class="vj-tipbox">${PREG_ADVICE[0]}</p>
    <button type="button" class="vj-btn ghost" id="pg-off">Назад на праћење циклуса</button></section>`;
  return `<section class="vj-card cy-preg"><h2>🤰 Трудноћа</h2>
    <div class="cy-pbig"><b>${pi.week}.</b><span>седмица${pi.day ? ` и ${plural(pi.day, 'дан', 'дана')}` : ''}</span></div>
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

function shareCard(c) {
  return `<section class="vj-card"><h2>Тренер</h2>
    <label class="cy-share"><input type="checkbox" id="cy-share" ${c.share ? 'checked' : ''}><span>Уз тренинг тренеру пошаљи ${c.preg ? '<b>седмицу трудноће</b>' : '<b>фазу циклуса</b>'}</span></label>
    <p class="vj-muted vj-small">Искључено: тренер види само кад означиш „🪶 Данас лакше“, без разлога.${c.preg ? ' За трудноћу ти препоручујемо да тренеру кажеш — да прилагоди тренинге.' : ' Ако циклус изостаје, а тренираш, реци тренеру — можда треба више јести или мање тренирати.'}</p></section>`;
}

export function cycleView(c, t, ctx = {}) {
  c = c || {};
  cs.month = cs.month || t.slice(0, 7);
  const pi = pregInfo(c.preg, t), ti = todayInfo(c, t), ps = cleanPeriods(c.periods), last = ps[ps.length - 1];
  const head = `<div class="vj-wrap vj-cycle"><a href="#/profil" class="vj-back">‹ Профил</a>
    <header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>Мој циклус</h1></div></header>
    <p class="vj-muted vj-small cy-priv">🔒 Све ово је само на твом телефону — тренер не види ништа од овога.</p>`;
  if (pi && !pi.born) return head + pregCard(c, t) + shareCard(c) + SOURCES + '</div>';
  const now = ti ? `<section class="vj-card cy-now cy-${ti.late ? 'late' : ti.phase}"><div class="cy-ring"><b>${ti.late ? '+' + ti.late : ti.day}</b><span>${ti.late ? 'касни' : 'дан'}</span></div>
      <div class="cy-nowt"><b>${ti.late ? '⏳ Касни ' + plural(ti.late, 'дан', 'дана') : PHASES[ti.phase].ico + ' ' + PHASES[ti.phase].name}</b>
      <span>${ti.late ? `Очекивала се ${fmtD(addDays(t, -ti.late))}. Унеси кад почне.` : ti.ongoing ? 'Менструација траје' : `Сљедећа менструација за ~${plural(ti.inDays, 'дан', 'дана')} (${fmtD(ti.next)})`}</span>
      ${ti.ovConfirmed ? '<span class="cy-ok">✓ овулација потврђена LH тестом</span>' : ''}</div></section>`
    : `<section class="vj-card cy-now"><div class="cy-ring"><b>🌸</b></div><div class="cy-nowt"><b>Почни праћење</b><span>Унеси први дан посљедње менструације (дугме испод или у календару) — апликација израчуна фазе и прогнозу.</span></div></section>`;
  const ongoing = ti?.ongoing || (last && !last.end && periodAt(c, t));
  return head + now + `
    <div class="cy-main">${ongoing ? `<button type="button" class="vj-btn primary big" data-pend="${t}">✓ Менструација се завршила данас</button>` : `<button type="button" class="vj-btn primary big" data-pstart="${t}">🩸 Менструација је почела данас</button>`}</div>
    ${flagsCard(c, t)}${lateCard(c, t, ctx, ti)}
    ${ti && !ti.late ? `<section class="vj-card"><h2>🏋️ Тренинг данас</h2><p>${ADVICE[ti.phase]}</p></section>` : ''}
    ${logCard(c, t)}
    <section class="vj-card">${calendar(c, t, cs.month)}${selBox(c, t)}<p class="vj-muted vj-small">Додирни дан у календару да унесеш или исправиш менструацију и симптоме.</p></section>
    ${patternsCard(c)}${historyCard(c)}${statsCard(c)}
    <section class="vj-card"><h2>📄 Извјештај за гинеколога</h2><p class="vj-small">Сажетак циклуса, симптома и напомена — пошаљи или покажи на прегледу.</p><button type="button" class="vj-btn ghost" id="cy-rep">📤 Пошаљи извјештај</button></section>
    <section class="vj-card"><h2>🤰 Трудноћа</h2><p class="vj-small">Кад затрудниш, укључи режим трудноће — видиш седмицу, триместар, колика је беба и савјете за тренинг.</p>
      <div class="vj-cgrid"><label class="vj-f wide"><span>Први дан посљедње менструације</span><input type="date" id="pg-lmp" value="${esc(last?.start || '')}" max="${t}"></label></div>
      <button type="button" class="vj-btn ghost" id="pg-on">🤰 Трудна сам — укључи</button></section>
    ${shareCard(c)}${SOURCES}</div>`;
}

export function bindCycle(root, { c, t, save, rerender, toast, name = '' }) {
  c = c || {};
  const upd = async (n, msg) => { await save(n); if (msg) toast(msg); rerender(); };
  const ld = () => cs.logDate || t;
  root.querySelectorAll('[data-pstart]').forEach((b) => (b.onclick = () => { cs.sel = null; upd(startPeriod(c, b.dataset.pstart), '🩸 Унесено.'); }));
  root.querySelectorAll('[data-pend]').forEach((b) => (b.onclick = () => { cs.sel = null; upd(endPeriod(c, b.dataset.pend), 'Унесено.'); }));
  root.querySelectorAll('[data-pdel]').forEach((b) => (b.onclick = () => { if (!confirm('Обрисати ову менструацију?')) return; cs.sel = null; upd(removePeriod(c, b.dataset.pdel)); }));
  root.querySelectorAll('[data-logday]').forEach((b) => (b.onclick = async () => { cs.logDate = b.dataset.logday || null; await rerender(); document.getElementById('cy-log')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
  root.querySelectorAll('[data-flow]').forEach((b) => (b.onclick = () => upd(setDay(c, ld(), { flow: b.dataset.flow }))));
  root.querySelectorAll('[data-pain]').forEach((b) => (b.onclick = () => upd(setDay(c, ld(), { pain: Number(b.dataset.pain) || null }))));
  root.querySelectorAll('[data-lh]').forEach((b) => (b.onclick = () => upd(setDay(c, ld(), { lh: b.dataset.lh === '' ? null : Number(b.dataset.lh) }), b.dataset.lh === '1' ? '🌸 Овулација се очекује сутра.' : '')));
  for (const [attr, key] of [['data-sym', 'sym'], ['data-fac', 'fac']]) {
    root.querySelectorAll(`[${attr}]`).forEach((b) => (b.onclick = () => {
      const cur = dayLog(c, ld())[key] || [], k = b.getAttribute(attr);
      upd(setDay(c, ld(), { [key]: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }));
    }));
  }
  root.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => { cs.sel = cs.sel === b.dataset.day ? null : b.dataset.day; rerender(); }));
  root.querySelectorAll('[data-mon]').forEach((b) => (b.onclick = () => {
    const [y, m] = cs.month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(b.dataset.mon), 1));
    cs.month = d.toISOString().slice(0, 7); cs.sel = null; rerender();
  }));
  for (const [id, k, lo, hi] of [['#cy-len', 'len', 18, 45], ['#cy-plen', 'plen', 2, 10]]) {
    const el = root.querySelector(id); if (!el) continue;
    el.onchange = () => { const v = Number(el.value); if (!Number.isInteger(v) || v < lo || v > hi) { toast(`Унеси број од ${lo} до ${hi}.`, true); return; } upd({ ...c, [k]: v }); };
  }
  root.querySelector('#cy-rep')?.addEventListener('click', async () => {
    const text = report(c, t, name);
    try {
      if (navigator.share) await navigator.share({ title: 'Менструални календар', text });
      else { await navigator.clipboard.writeText(text); toast('Извјештај је копиран.'); }
    } catch { /* одустала */ }
  });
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
