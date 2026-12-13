// Графикони и напредак: за једног клијента и преглед свих клијената.
import { repo, fullName } from '../core.js';
import { esc, today, addDays, fmtDate, fmtNum, fmtInt, isValidDate, sortBy } from '../../lib/util.js';
import { sessionSeries, completedPerBucket, exerciseSeries, periodSummary, previousPeriod, progressFindings } from '../../domain/stats.js';
import { lineChart, barChart, dataTable, chartCard, bindChartToggles, NO_DATA } from '../../charts/charts.js';
import { MOOD_LABEL } from '../../domain/rules.js';
import { personalRecords, e1rmSeries, weeklyLoad, acwr, attendance, setsByMuscle, ageAt } from '../../domain/assessment.js';
import { cardioSummary, ZONES, hrMax, zoneRange } from '../../domain/cardio.js';
import { weekStart } from '../../lib/util.js';

const PERIODS = [['28', '4 седмице'], ['91', '3 мјесеца'], ['182', '6 мјесеци'], ['365', '12 мјесеци'], ['custom', 'Прилагођено']];
const st = { p: '28', from: null, to: null, ex: null, bucket: 'week' };

function period() {
  if (st.p === 'custom' && isValidDate(st.from) && isValidDate(st.to) && st.from <= st.to) return { from: st.from, to: st.to };
  const to = today();
  return { from: addDays(to, -(Number(st.p === 'custom' ? 28 : st.p) - 1)), to };
}

function periodPicker() {
  const { from, to } = period();
  return `<div class="card pad stack">
    <div class="row between"><div class="lbl">Период</div><div class="seg" id="pp">${PERIODS.map(([k, v]) => `<button data-p="${k}" class="${st.p === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
    ${st.p === 'custom' ? `<div class="row"><div class="field"><label for="pf">Од</label><input id="pf" class="inp" type="date" value="${from}"></div><div class="field"><label for="pt">До</label><input id="pt" class="inp" type="date" value="${to}"></div></div>` : ''}
  </div>`;
}
function bindPicker(root, rerender) {
  root.querySelectorAll('#pp button').forEach((b) => (b.onclick = () => { st.p = b.dataset.p; if (st.p === 'custom' && !st.from) { const p = period(); st.from = p.from; st.to = p.to; } rerender(); }));
  const f = root.querySelector('#pf'), t = root.querySelector('#pt');
  if (f) f.onchange = () => { st.from = f.value; rerender(); };
  if (t) t.onchange = () => { st.to = t.value; rerender(); };
}

const avgTxt = (v, n, unit = '') => (v === null ? 'Нема довољно података' : `${fmtNum(v, 1)}${unit} <span class="small muted">(${n} ${n === 1 ? 'унос' : 'уноса'})</span>`);
function delta(a, b, unit = '') {
  if (a === null || b === null) return '';
  const d = Math.round((a - b) * 100) / 100;
  return `<div class="small ${d > 0 ? 'up' : d < 0 ? 'down' : 'same'}">${d > 0 ? '+' : ''}${fmtNum(d, 1)}${unit} у односу на претходни</div>`;
}

export function comparisonHtml(cur, prev) {
  const row = (label, a, b, fmtA, fmtB, dl) => `<div class="c"><div class="lbl">${label}</div><div class="v">${fmtA}</div>${dl}<div class="small muted">Претходно: ${fmtB}</div></div>`;
  return `<div class="stack">
    <p class="small"><b>Тренутни период:</b> ${fmtDate(cur.from)} – ${fmtDate(cur.to)} · ${cur.completed} завршених од ${cur.sessions} тренинга.<br>
    <b>Претходни период исте дужине:</b> ${fmtDate(prev.from)} – ${fmtDate(prev.to)} · ${prev.completed} завршених од ${prev.sessions} тренинга.</p>
    <div class="cmp">
      ${row('Завршени тренинзи', cur.completed, prev.completed, cur.completed, prev.completed, delta(cur.completed, prev.completed))}
      ${row('Расположење (просјек)', 0, 0, avgTxt(cur.moodAvg, cur.moodN), prev.moodAvg === null ? '—' : fmtNum(prev.moodAvg, 1), delta(cur.moodAvg, prev.moodAvg))}
      ${row('Сан (просјек)', 0, 0, avgTxt(cur.sleepAvg, cur.sleepN, ' h'), prev.sleepAvg === null ? '—' : fmtNum(prev.sleepAvg, 1) + ' h', delta(cur.sleepAvg, prev.sleepAvg, ' h'))}
      ${row('Укупан обим (кг)', 0, 0, cur.volume === null ? 'Нема довољно података' : fmtInt(cur.volume), prev.volume === null ? '—' : fmtInt(prev.volume), '')}
    </div>
    <p class="small muted">Обим = збир „понављања × кг“ завршених серија вјежби са спољним оптерећењем. Збир обима зависи од броја тренинга и није сам по себи мјера напретка.</p>
  </div>`;
}

export function findingsHtml(findings) {
  if (!findings.length) return '<p class="muted">Нема довољно података за поређење (иста вјежба са истим бројем понављања или истом тежином у оба периода).</p>';
  return `<ul class="find" style="margin:0;padding-left:20px">${findings.map((f) => `<li><b>${esc(f.name)}</b> <span class="small muted">(${f.basis.prevSessions} → ${f.basis.curSessions} тренинга)</span>
    <ul style="padding-left:18px">${f.items.map((i) => `<li class="${i.dir}">${i.dir === 'up' ? '▲' : i.dir === 'down' ? '▼' : '='} ${esc(i.text)}</li>`).join('')}</ul></li>`).join('')}</ul>`;
}

/** Напредак једног клијента (картица у профилу) */
export async function renderClientProgress(root, clientId) {
  const rerender = () => renderClientProgress(root, clientId);
  const [sessions, sets, exMap, client] = await Promise.all([repo.listSessions({ clientId }), repo.listSets({ clientId }), repo.exerciseMap(), repo.getClient(clientId)]);
  const { from, to } = period();
  const prevP = previousPeriod(from, to);
  const cur = periodSummary(sessions, sets, exMap, from, to);
  const prev = periodSummary(sessions, sets, exMap, prevP.from, prevP.to);
  const findings = progressFindings(sessions, sets, exMap, { from, to }, prevP);

  const mood = sessionSeries(sessions, 'mood', from, to);
  const sleep = sessionSeries(sessions, 'sleep', from, to);
  const buckets = completedPerBucket(sessions, st.bucket, from, to);

  // вјежбе које клијент има у завршеним серијама
  const usedIds = [...new Set(sets.filter((s) => s.done === 1).map((s) => s.exerciseId))].filter((id) => exMap.has(id));
  const used = sortBy(usedIds.map((id) => exMap.get(id)), (e) => e.name);
  if (!st.ex || !usedIds.includes(st.ex)) st.ex = used[0]?.id || null;
  const ex = st.ex ? exMap.get(st.ex) : null;
  const es = ex ? exerciseSeries(sessions, sets, ex, from, to) : [];

  // обим по тренингу за све вјежбе са спољним оптерећењем
  const loadIds = new Set([...exMap.values()].filter((e) => e.type === 'load').map((e) => e.id));
  const volBy = new Map();
  for (const s of sessions) if (s.status !== 'skipped' && s.date >= from && s.date <= to) volBy.set(s.id, { date: s.date, v: null });
  for (const x of sets) if (volBy.has(x.sessionId) && loadIds.has(x.exerciseId) && x.done === 1 && x.reps > 0 && x.weightKg > 0) { const o = volBy.get(x.sessionId); o.v = (o.v || 0) + x.reps * x.weightKg; }
  const vol = [...volBy.values()].filter((o) => o.v !== null).map((o) => ({ x: o.date, y: Math.round(o.v) }));

  let exCharts = '';
  if (!ex) exCharts = `<section class="card pad"><h3>Вјежба</h3>${NO_DATA}</section>`;
  else {
    const picker = `<div class="field"><label for="exsel">Вјежба</label><select id="exsel" class="inp">${used.map((e) => `<option value="${e.id}" ${e.id === st.ex ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>`;
    if (ex.type === 'load') {
      const sesById = new Map(sessions.map((x) => [x.id, x]));
      const e1 = e1rmSeries(sets, sesById, ex.id).filter((p) => p.x >= from && p.x <= to);
      exCharts = chartCard('ex1rm', 'Процијењени 1RM (Epley)', lineChart([{ name: 'Процијењени 1RM (кг)', points: e1.map((p) => ({ x: p.x, y: Math.round(p.y * 10) / 10 })) }], { from, to, label: '1RM', yFmt: (v) => fmtNum(v) }),
        dataTable(['Датум', 'Процијењени 1RM (кг)'], e1.map((p) => [fmtDate(p.x), fmtNum(p.y, 1)])),
        '<p class="small muted">Најбоља завршена серија тог дана, 1RM = кг × (1 + понављања/30), до 15 понављања. Процјена, не тестирани максимум.</p>') +
      chartCard('exw', 'Оптерећење и понављања', lineChart([
        { name: 'Највећа тежина (кг)', points: es.filter((r) => r.maxWeight !== null).map((r) => ({ x: r.date, y: r.maxWeight, note: r.repsAtMax !== null ? `${r.repsAtMax} пон.` : '' })) },
      ], { from, to, label: 'Тежина', yFmt: (v) => fmtNum(v) }) +
        `<div class="lbl" style="margin-top:10px">Понављања (укупно у тренингу)</div>` +
        lineChart([{ name: 'Укупно понављања', points: es.filter((r) => r.totalReps !== null).map((r) => ({ x: r.date, y: r.totalReps })), cls: 'ln2' }], { from, to, height: 160 }),
      dataTable(['Датум', 'Највећа тежина (кг)', 'Понављања при највећој', 'Укупно понављања', 'Обим (кг)', 'Завршених серија'], es.map((r) => [fmtDate(r.date), fmtNum(r.maxWeight), r.repsAtMax, r.totalReps, r.volume === null ? null : fmtInt(r.volume), r.setsDone])), picker);
    } else if (ex.type === 'bw') {
      exCharts = chartCard('exw', 'Понављања', lineChart([{ name: 'Највише понављања у серији', points: es.filter((r) => r.maxReps !== null).map((r) => ({ x: r.date, y: r.maxReps })) }], { from, to }),
        dataTable(['Датум', 'Највише понављања', 'Укупно понављања', 'Завршених серија'], es.map((r) => [fmtDate(r.date), r.maxReps, r.totalReps, r.setsDone])), picker + '<p class="small muted">Вјежба са сопственом тежином: обим се не рачуна.</p>');
    } else {
      exCharts = chartCard('exw', 'Трајање', lineChart([{ name: 'Најдуже трајање (с)', points: es.filter((r) => r.maxDuration !== null).map((r) => ({ x: r.date, y: r.maxDuration })) }], { from, to, yFmt: (v) => fmtNum(v) + ' с' }),
        dataTable(['Датум', 'Најдуже трајање (с)', 'Завршених серија'], es.map((r) => [fmtDate(r.date), fmtNum(r.maxDuration), r.setsDone])), picker + '<p class="small muted">Вјежба на вријеме: обим се не рачуна.</p>');
    }
  }

  root.innerHTML = `<div class="stack">
    ${periodPicker()}
    <a class="banner" href="#/klijent/${clientId}/karton" style="text-decoration:none;color:inherit"><div style="flex:1"><b>Напредак по мјесецима</b> — маса, маст, мишићи, снага (1RM), обим и долазност мјесец по мјесец налазе се у картону клијента.</div><span class="btn sm">Картон</span></a>
    <section class="card pad stack"><h3>Поређење са претходним периодом</h3>${comparisonHtml(cur, prev)}</section>
    <section class="card pad stack"><h3>Конкретне промјене</h3>${findingsHtml(findings)}</section>
    ${extraHtml(sessions, sets, exMap, from, to, client)}
    <div class="grid2">
      ${chartCard('mood', 'Расположење (1–5)', lineChart([{ name: 'Расположење', points: mood.map((p) => ({ x: p.date, y: p.value })) }], { from, to, yMin: 1, yMax: 5, label: 'Расположење' }),
        dataTable(['Датум', 'Расположење'], mood.map((p) => [fmtDate(p.date), `${p.value} – ${MOOD_LABEL[p.value]}`])))}
      ${chartCard('sleep', 'Сан (сати)', lineChart([{ name: 'Сан', points: sleep.map((p) => ({ x: p.date, y: p.value })) }], { from, to, yMin: 0, label: 'Сан', yFmt: (v) => fmtNum(v) }),
        dataTable(['Датум', 'Сан (h)'], sleep.map((p) => [fmtDate(p.date), fmtNum(p.value)])))}
    </div>
    ${chartCard('cnt', 'Завршени тренинзи', barChart(buckets.map((b) => ({ label: b.label, value: b.count }))),
      dataTable([st.bucket === 'month' ? 'Мјесец' : 'Седмица од', 'Завршених'], buckets.map((b) => [b.label, b.count])),
      `<div class="seg" id="bk"><button data-b="week" class="${st.bucket === 'week' ? 'on' : ''}">Седмично</button><button data-b="month" class="${st.bucket === 'month' ? 'on' : ''}">Мјесечно</button></div>`)}
    ${exCharts}
    ${chartCard('vol', 'Укупан обим по тренингу (кг)', lineChart([{ name: 'Обим', points: vol }], { from, to, yMin: 0, yFmt: (v) => fmtInt(v) }),
      dataTable(['Датум', 'Обим (кг)'], vol.map((p) => [fmtDate(p.x), fmtInt(p.y)])), '<p class="small muted">Само завршене серије вјежби са спољним оптерећењем.</p>')}
  </div>`;
  bindPicker(root, rerender);
  bindChartToggles(root);
  root.querySelectorAll('#bk button').forEach((b) => (b.onclick = () => { st.bucket = b.dataset.b; rerender(); }));
  const sel = root.querySelector('#exsel'); if (sel) sel.onchange = () => { st.ex = sel.value; rerender(); };
}

/** Преглед напретка свих клијената */
export async function render(main) {
  const rerender = () => render(main);
  const [clients, sessions, sets, exMap] = await Promise.all([repo.listClients(), repo.listSessions(), repo.listSets(), repo.exerciseMap()]);
  const { from, to } = period();
  const prevP = previousPeriod(from, to);
  const blocks = clients.map((c) => {
    const ss = sessions.filter((s) => s.clientId === c.id);
    const xs = sets.filter((s) => s.clientId === c.id);
    const cur = periodSummary(ss, xs, exMap, from, to);
    const prev = periodSummary(ss, xs, exMap, prevP.from, prevP.to);
    const f = progressFindings(ss, xs, exMap, { from, to }, prevP);
    return `<section class="card pad stack">
      <div class="row between"><h3><a href="#/klijent/${c.id}/napredak" style="color:inherit">${esc(fullName(c))}</a></h3>
      <span class="small muted">Завршено: ${cur.completed} (${fmtDate(from)} – ${fmtDate(to)}) · претходно: ${prev.completed} (${fmtDate(prevP.from)} – ${fmtDate(prevP.to)})</span></div>
      ${findingsHtml(f)}</section>`;
  });
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Сви клијенти</div><h1>Напредак</h1></div></div>
    ${periodPicker()}
    <p class="small muted">Приказују се само упоредиве промјене: иста вјежба са истим бројем понављања (тежина) или истом тежином (понављања). Збир килограма се не користи као доказ напретка.</p>
    ${blocks.join('') || '<p class="empty card">Нема активних клијената.</p>'}
  </div>`;
  bindPicker(main, rerender);
}

/** Рекорди, оптерећење (sRPE) и ACWR, присуство и серије по мишићној групи */
function extraHtml(sessions, sets, exMap, from, to, client = null) {
  const sesById = new Map(sessions.map((x) => [x.id, x]));
  const prs = personalRecords(sets, sesById).filter((r) => exMap.get(r.exerciseId)?.type === 'load').sort((a, b) => (b.best1rmDate || '').localeCompare(a.best1rmDate || ''));
  const day = today();
  const ac = acwr(sessions, day > to ? to : day);
  const wl = weeklyLoad(sessions.filter((x) => x.date >= from && x.date <= to));
  const att = attendance(sessions, from, to, day);
  const cats = Object.entries(setsByMuscle(sets, exMap, sesById, from, to, { secondary: true })).sort((a, b) => b[1] - a[1]);
  const totalSets = cats.reduce((a, [, n]) => a + n, 0);
  const weeks = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 864e5 / 7));
  const rec = ['soreness', 'energy', 'stress'].map((k) => { const v = sessions.filter((x) => x.date >= from && x.date <= to && typeof x[k] === 'number').map((x) => x[k]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
  const acTxt = !ac ? 'Нема довољно података (потребне бар 3 седмице тренинга са унесеним напором RPE и трајањем).'
    : ac.level === 'high' ? `<b class="down">Нагли скок оптерећења</b> (однос ${fmtNum(ac.ratio, 2)}): посљедња седмица је знатно тежа од просјека претходне 4 — повећан ризик од повреде и замора. Размотрите лакшу седмицу.`
    : ac.level === 'low' ? `Оптерећење је испод уобичајеног (однос ${fmtNum(ac.ratio, 2)}) — нпр. одмор или пад редовности.`
    : `Оптерећење је уједначено (однос ${fmtNum(ac.ratio, 2)}, препоручено 0,8–1,3).`;
  return `<section class="card pad stack"><h3>Присуство и опоравак</h3>
      <div class="cmp">
        <div class="c"><div class="lbl">Одржано</div><div class="v">${att.pct === null ? '—' : Math.round(att.pct * 100) + ' %'}</div><div class="small muted">${att.done} одржано, ${att.skipped} прескочено</div></div>
        <div class="c"><div class="lbl">Низ седмица без пропуста</div><div class="v">${att.streak}</div><div class="small muted">узастопних седмица са тренингом</div></div>
        ${[['Бол у мишићима', 0, '1 = слаб, 5 = јак бол'], ['Енергија', 1, '1 = слаба, 5 = јака'], ['Стрес', 2, '1 = слаб, 5 = јак стрес']].map(([l, i, h]) => `<div class="c"><div class="lbl">${l} (просјек 1–5)</div><div class="v">${rec[i] === null ? '—' : fmtNum(rec[i], 1)}</div><div class="small muted">${h}</div></div>`).join('')}
      </div></section>
    ${chartCard('load', 'Седмично оптерећење (RPE × минуте)', barChart(wl.map((p) => ({ label: fmtDate(p.x).slice(0, 6), value: p.y }))), dataTable(['Седмица од', 'Оптерећење'], wl.map((p) => [fmtDate(p.x), p.y])), `<div class="banner ${ac?.level === 'high' ? 'bad' : 'info'} small"><div>${acTxt}</div></div>`)}
    <section class="card pad stack"><h3>Серије по мишићној групи</h3>
      ${cats.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Мишићна група</th><th class="r">Серије (помоћна ½)</th><th class="r">Удио</th><th class="r">Просјечно седмично</th></tr></thead><tbody>
        ${cats.map(([k, n]) => `<tr><td>${esc(k)}</td><td class="r num">${fmtNum(n, n % 1 ? 1 : 0)}</td><td class="r num">${fmtNum((n / totalSets) * 100, 0)} %</td><td class="r num">${fmtNum(n / weeks, 1)}</td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">Велика разлика између група (нпр. много груди, мало леђа) указује на неравнотежу у програму.</p>` : NO_DATA}</section>
    ${cardioHtml(sessions, sets, exMap, from, to, client)}
    <section class="card pad stack"><h3>Лични рекорди (свих времена)</h3>
      ${prs.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Вјежба</th><th class="r">Процијењени 1RM</th><th class="mcol">Датум</th><th class="r">Највећа тежина</th><th class="mcol">Датум</th></tr></thead><tbody>
        ${prs.map((r) => `<tr><td>${esc(exMap.get(r.exerciseId)?.name || '?')}</td><td class="r num"><b>${r.best1rm === null ? '—' : fmtNum(r.best1rm, 1) + ' kg'}</b><div class="small muted phone-only">${fmtDate(r.best1rmDate)}</div></td><td class="num mcol">${fmtDate(r.best1rmDate)}</td><td class="r num">${fmtNum(r.bestKg)} kg × ${r.bestKgReps}<div class="small muted phone-only">${fmtDate(r.bestKgDate)}</div></td><td class="num mcol">${fmtDate(r.bestKgDate)}</td></tr>`).join('')}</tbody></table></div>` : NO_DATA}</section>`;
}

/** Кардио: вријеме, удаљеност, пулс, минуте по зонама, по седмицама и по врсти кардија */
function cardioHtml(sessions, sets, exMap, from, to, client) {
  const max = hrMax(ageAt(client?.birthDate, to));
  const C = cardioSummary({ sets, sessions, exMap, from, to, hrmax: max });
  const prevP = previousPeriod(from, to);
  const P = cardioSummary({ sets, sessions, exMap, from: prevP.from, to: prevP.to, hrmax: max });
  if (!C.minutes && !P.minutes) return `<section class="card pad stack"><h3>Кардио</h3><p class="small muted">У периоду нема урађеног кардија. Кардио вјежбе (категорија „Кардио“) у тренингу имају поља за трајање, удаљеност, просјечни пулс и зону; у програму се задају трајање, удаљеност и зона.</p></section>`;
  // минуте по седмицама
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const wk = new Map();
  for (let d = weekStart(from); d <= to; d = addDays(d, 7)) wk.set(d, 0);
  for (const x of sets) {
    const s = byId.get(x.sessionId); const e = exMap.get(x.exerciseId);
    if (x.done !== 1 || x.deleted || !s || s.status === 'skipped' || s.date < from || s.date > to || e?.category !== 'Кардио') continue;
    const w = weekStart(s.date); wk.set(w, (wk.get(w) || 0) + (x.durationSec > 0 ? x.durationSec / 60 : 0));
  }
  const weeks = [...wk.entries()].map(([d, m]) => ({ label: fmtDate(d).slice(0, 6), value: Math.round(m) }));
  const dl = (a, b, u) => (b ? `<div class="small ${a > b ? 'up' : a < b ? 'down' : 'same'}">${a >= b ? '+' : ''}${fmtNum(a - b, u === 'km' ? 1 : 0)} ${u} у односу на претходни</div>` : '');
  const zoneTot = C.zones.reduce((a, b) => a + b, 0);
  return `<section class="card pad stack"><h3>Кардио</h3>
      <div class="cmp">
        <div class="c"><div class="lbl">Тренинга са кардиом</div><div class="v">${C.sessions}</div><div class="small muted">Претходно: ${P.sessions}</div></div>
        <div class="c"><div class="lbl">Укупно вријеме</div><div class="v">${fmtInt(C.minutes)} мин</div>${dl(C.minutes, P.minutes, 'мин')}</div>
        <div class="c"><div class="lbl">Удаљеност</div><div class="v">${C.km ? fmtNum(C.km, 1) + ' km' : '—'}</div>${C.km || P.km ? dl(C.km, P.km, 'km') : ''}</div>
        <div class="c"><div class="lbl">Просјечни пулс</div><div class="v">${C.avgHr ?? '—'}</div><div class="small muted">${max ? 'процијењени макс. ' + max : 'отк/мин'}</div></div>
      </div>
      <div class="grid2">
        <div><div class="lbl">Минуте по зонама пулса</div>${barChart(ZONES.map((Z, i) => ({ label: 'зона ' + Z.z, value: C.zones[i] })), { height: 170, label: 'Минуте по зонама' })}
          <p class="small muted">${ZONES.map((Z, i) => { const r = zoneRange(Z.z, max); return `<b>зона ${Z.z}</b> ${Z.name.toLowerCase()}${r ? ' (' + r.lo + '–' + r.hi + ')' : ''}: ${C.zones[i]} мин${zoneTot ? ' (' + Math.round((C.zones[i] / zoneTot) * 100) + ' %)' : ''}`; }).join(' · ')}${C.noZone ? ` · без зоне: ${C.noZone} мин` : ''}</p></div>
        <div><div class="lbl">Минуте кардија по седмицама</div>${barChart(weeks, { height: 170, label: 'Кардио по седмицама' })}</div>
      </div>
      ${C.byEx.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Врста кардија</th><th class="r">Минута</th><th class="r">km</th><th class="r">Просјечни пулс</th><th class="r">Серија</th></tr></thead><tbody>
        ${C.byEx.map((r) => `<tr><td>${esc(exMap.get(r.exerciseId)?.name || '?')}</td><td class="r num">${fmtInt(r.minutes)}</td><td class="r num">${r.km ? fmtNum(r.km, 1) : '—'}</td><td class="r num">${r.avgHr ?? '—'}</td><td class="r num">${r.sets}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <p class="small muted">Зона се рачуна из унесене зоне, а ако није унесена — из просјечног пулса и процијењеног максималног пулса (208 − 0,7 × године).</p></section>`;
}
