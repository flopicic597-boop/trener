// Мјесечни извјештај за клијента на једном А4 листу: оцјена, побједе, графикон снаге, календар долазака,
// како се осјећао/ла, 3Д аватар (спреда, профил, позади) са напретком зона, нови рекорди, рад по мишићним
// групама, тренинзи у мјесецу, кардио и коментар тренера. Документ има свој изглед за папир, независно од теме.
import { repo } from '../core.js';
import { esc, today, fmtNum, fmtDate, addMonths, addDays } from '../../lib/util.js';
import { monthReport, prevMonth, strengthByMonth } from '../../domain/dossier.js';
import { FIG_CATS } from '../../body/shade.js';
import { ageAt } from '../../domain/assessment.js';
import { paramSeries } from '../../domain/findings.js';
import { groupOf as groupOfName } from '../../data/muscle-groups.js';

export const TRAINER = { name: 'Филип Лопичић', title: 'сертификовани персонални тренер' };
const MON_GEN = ['јануар', 'фебруар', 'март', 'април', 'мај', 'јун', 'јул', 'август', 'септембар', 'октобар', 'новембар', 'децембар'];
const MON_LOC = ['јануару', 'фебруару', 'марту', 'априлу', 'мају', 'јуну', 'јулу', 'августу', 'септембру', 'октобру', 'новембру', 'децембру'];
const MON_SHORT = ['јан', 'феб', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'нов', 'дец'];
const label = (m) => `${MON_GEN[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}.`;
const st = { comment: {}, pick: {}, on: {} };

/** боја зоне по раду: тамније = већи удио зоне у серијама мјесеца (раст снаге пише уз зону) */
export const LEVELS = [[15, '#9a3412', '15 % рада и више'], [8, '#e07a3f', '8–14 %'], [0, '#f7c9a1', '1–7 %']];
const NONE = '#f1ede8'; // зона без рада
const CHART = ['#c2410c', '#b08442'];
const DAY = ['нед', 'пон', 'уто', 'сри', 'чет', 'пет', 'суб'];
const dayName = (d) => DAY[new Date(d + 'T12:00').getDay()];
export function zoneColor(g) {
  if (!g || !g.work) return NONE;
  const p = g.sharePct ?? 0;
  return (LEVELS.find(([min]) => p >= min) || LEVELS[LEVELS.length - 1])[1];
}

/** оцјена мјесеца: долазност, рекорди и број тренинга */
export function gradeOf(R) {
  const all = R.done + R.missed + R.skipped, att = all ? R.done / all : 0;
  let p = att >= 0.9 ? 3 : att >= 0.75 ? 2 : att >= 0.5 ? 1 : 0;
  p += R.prs >= 3 ? 2 : R.prs >= 1 ? 1 : 0;
  p += R.done >= 8 ? 1 : 0;
  return !R.done ? '—' : p >= 5 ? 'A' : p >= 3 ? 'B' : p >= 1 ? 'C' : 'D';
}

/** припремљени коментари (ж/м облик) и који највише одговара мјесецу */
export function comments(c) {
  const f = c.sex !== 'm', g = (zf, zm) => (f ? zf : zm);
  return [
    ['odlican', 'Одличан мјесец', `Најбољи мјесец до сада. ${g('Редовна си', 'Редован си')}, снага расте из седмице у седмицу — само тако настављамо.`],
    ['stabilan', 'Стабилан напредак', 'Сигуран и стабилан мјесец. Напредак је можда тих, али је сталан — тако се граде трајни резултати.'],
    ['manje', 'Мање долазака', 'Овај мјесец је било мање тренинга. Ништа страшно — важно је да се вратимо ритму од 2–3 тренинга седмично.'],
    ['povratak', 'Повратак послије паузе', `${g('Добро дошла', 'Добро дошао')} назад! Први мјесец послије паузе служи да тијело поново ухвати ритам — ${g('одлично си почела', 'одлично си почео')}.`],
    ['umor', 'Умор и стрес', 'Мјесец је био напоран (сан и стрес). Сљедећи мјесец идемо мало лакше, да се тијело опорави и напредак настави.'],
  ];
}
export function suggestComment(R, prevDone) {
  const all = R.done + R.missed + R.skipped, att = all ? R.done / all : 0;
  if (R.done && !prevDone) return 'povratak';
  if (all && att < 0.6) return 'manje';
  if ((R.avg.stress ?? 0) >= 4 || (R.avg.sleep && R.avg.sleep < 6.5)) return 'umor';
  if (att >= 0.85 && R.prs >= 2) return 'odlican';
  return 'stabilan';
}

export async function render(main, [clientId, month]) {
  const c = await repo.getClient(clientId);
  if (!c) { main.innerHTML = '<div class="wrap"><p class="empty card">Клијент није пронађен.</p></div>'; return; }
  const day = today();
  const m = /^\d{4}-\d{2}$/.test(month || '') ? month : prevMonth(day);
  const mi = Number(m.slice(5)) - 1;
  const [sessions, sets, exMap, findings] = await Promise.all([repo.listSessions({ clientId }), repo.listSets({ clientId }), repo.exerciseMap(), repo.listFindings({ clientId })]);
  const R = monthReport({ findings, sessions, sets, exMap, month: m, goal: c.goal, today: day, hrmax: null });
  const prevR = R.history[R.history.length - 2];
  const gOf = (k) => R.groups.find((g) => g.name === k);
  const exName = (id) => exMap.get(id)?.name || 'Вјежба';
  const all = R.done + R.missed + R.skipped, att = all ? Math.round((R.done / all) * 100) : null;
  const f = c.sex !== 'm';

  // ---- побједе мјесеца (три) ----
  const prs = R.exercises.filter((e) => e.pr).sort((a, b) => (b.delta || 0) - (a.delta || 0));
  const bestZone = R.groups.filter((g) => g.work && g.monthPct > 0.5).sort((a, b) => b.monthPct - a.monthPct)[0];
  // низ: највише седмица заредом са бар једним тренингом (у овом мјесецу)
  const wk = (d) => Math.floor((Date.parse(d + 'T12:00') / 864e5 + 3) / 7);
  const weeks = [...new Set(sessions.filter((s) => !s.deleted && s.status === 'done' && s.date.startsWith(m)).map((s) => wk(s.date)))].sort((a, b) => a - b);
  let streak = 0, run = 0; weeks.forEach((w, i) => { run = i && w === weeks[i - 1] + 1 ? run + 1 : 1; streak = Math.max(streak, run); });
  // три различите побједе (бројеви тренинга, долазности и рекорда су већ у реду испод)
  const wins = [];
  if (prs[0]) wins.push(['trophy', `${esc(exName(prs[0].exerciseId))}`, `${prs[0].top ? `${fmtNum(prs[0].top.kg)} kg × ${prs[0].top.reps} · ` : ''}нови рекорд`]);
  if (bestZone) wins.push(['up', `${bestZone.name} +${fmtNum(bestZone.monthPct, 0)} %`, 'највећи раст снаге у мјесецу']);
  if (streak >= 2) wins.push(['flame', `${streak} седмица заредом`, 'без иједне седмице паузе']);
  else if (R.done && !R.missed && !R.skipped) wins.push(['flame', 'Без пропуштеног', 'сви заказани тренинзи одрађени']);
  if (wins.length < 3 && prs[1]) wins.push(['medal', `${esc(exName(prs[1].exerciseId))}`, `${prs[1].top ? `${fmtNum(prs[1].top.kg)} kg × ${prs[1].top.reps} · ` : ''}нови рекорд`]);
  const winIco = { trophy: '🏆', flame: '🔥', medal: '🥇', up: '📈' };

  // ---- графикон снаге: двије најрађеније вјежбе, посљедња 4 мјесеца ----
  const byId = new Map(sessions.filter((s) => !s.deleted).map((s) => [s.id, s]));
  const str = strengthByMonth(sets, byId);
  const months = [-3, -2, -1, 0].map((k) => addMonths(m + '-01', k).slice(0, 7));
  const lines = R.exercises.filter((e) => str.get(e.exerciseId) && months.filter((k) => str.get(e.exerciseId)[k]).length >= 2).slice(0, 2)
    .map((e) => ({ name: exName(e.exerciseId), pts: months.map((k) => str.get(e.exerciseId)[k] || null) }));
  const chart = strengthChart(lines, months);

  // ---- календар долазака ----
  const first = m + '-01', nDays = Number(addDays(addMonths(first, 1), -1).slice(8));
  const stOf = new Map();
  for (const s of sessions) if (!s.deleted && s.date.startsWith(m)) {
    const k = s.status === 'done' ? 'd' : s.status === 'skipped' || (s.status === 'planned' && s.date < day) ? 'x' : 'p';
    if (stOf.get(s.date) !== 'd') stOf.set(s.date, k);
  }
  const lead = (new Date(first + 'T12:00').getDay() + 6) % 7;
  const cal = `${['П', 'У', 'С', 'Ч', 'П', 'С', 'Н'].map((d) => `<b>${d}</b>`).join('')}${'<i></i>'.repeat(lead)}${Array.from({ length: nDays }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`; return `<i class="${stOf.get(d) || ''}">${i + 1}</i>`; }).join('')}`;

  // ---- коментар ----
  const ckey = c.id + m, opts = comments(c), sug = suggestComment(R, prevR?.done);
  if (!(ckey in st.pick)) { st.pick[ckey] = sug; st.comment[ckey] = opts.find((o) => o[0] === sug)[2]; st.on[ckey] = true; }

  // ---- зоне, мишићне групе, кардио, тренинзи ----
  const worked = R.groups.filter((g) => g.work > 0 && !g.unclassified).sort((a, b) => b.sharePct - a.sharePct);
  const idle = R.groups.filter((g) => !g.unclassified && !g.work).map((g) => g.name.toLowerCase());
  const maxShare = Math.max(1, ...worked.map((g) => g.sharePct));
  const C = R.cardio;
  const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);
  const self = [['energy', 'Енергија', ['врло слаба', 'слаба', 'средња', 'добра', 'одлична']], ['soreness', 'Бол у мишићима', ['без бола', 'благ', 'средњи', 'јак', 'врло јак']], ['stress', 'Стрес', ['низак', 'благ', 'средњи', 'висок', 'врло висок']]].filter(([k]) => R.avg[k] !== null);
  const sesRows = sessions.filter((s) => !s.deleted && s.date.startsWith(m) && (s.status === 'done' || s.status === 'skipped' || (s.status === 'planned' && s.date < day)))
    .sort((a, b) => a.date.localeCompare(b.date));
  // серије и подигнути килограми по тренингу (само вјежбе са тегом)
  const setsOf = new Map(), kgOf = new Map();
  for (const x of sets) if (x.done === 1 && !x.deleted) {
    setsOf.set(x.sessionId, (setsOf.get(x.sessionId) || 0) + 1);
    if (exMap.get(x.exerciseId)?.type === 'load' && x.reps > 0 && x.weightKg > 0) kgOf.set(x.sessionId, (kgOf.get(x.sessionId) || 0) + x.reps * x.weightKg);
  }
  const kgAll = sesRows.reduce((a, s) => a + (s.status === 'done' ? kgOf.get(s.id) || 0 : 0), 0);
  // нови рекорди: кратак назив, зона, резултат и колико је јаче; по зони, па по напретку
  const short = (n) => n.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const zoneOf = (id) => { const ex = exMap.get(id); return ex ? R.groups.find((g) => g.name === groupOfName(ex))?.name || '' : ''; };
  const prRows = prs.map((e) => ({ e, z: zoneOf(e.exerciseId) })).sort((a, b) => a.z.localeCompare(b.z, 'sr') || (b.e.delta || 0) - (a.e.delta || 0));
  const PRMAX = 5;
  // тренинзи редом по датуму: прва половина у лијевој, друга у десној колони; одрађени су нумерисани
  let nn = 0; const numbered = sesRows.map((s) => ({ s, n: s.status === 'done' ? ++nn : null }));
  const half = Math.ceil(numbered.length / 2), halves = numbered.length > 6 ? [numbered.slice(0, half), numbered.slice(half)] : [numbered];
  // године (на крају мјесеца), висина из профила и посљедња тежина до краја мјесеца (мјерења или упитник прије тренинга)
  const age = c.birthDate ? ageAt(c.birthDate, R.to) : null;
  const wPts = [...(paramSeries(findings).values())].flat().filter((x) => x.paramId === 'tezina' && x.date <= R.to)
    .concat(sessions.filter((s) => !s.deleted && s.date <= R.to && s.bodyWeightKg > 0).map((s) => ({ date: s.date, value: s.bodyWeightKg })))
    .sort((a, b) => a.date.localeCompare(b.date));
  const kg = wPts.length ? wPts[wPts.length - 1].value : null;
  const bio = [age !== null && age > 0 ? `${age} год.` : '', c.heightCm > 0 ? `${fmtNum(c.heightCm)} cm` : '', kg ? `${fmtNum(kg, 1)} kg` : ''].filter(Boolean);
  const top = `<header class="mp-top"><span><b>${TRAINER.name}</b> · ${TRAINER.title}</span></header><div class="mp-title">Мјесечни извјештај · ${label(m)}</div>`;

  main.innerHTML = `<div class="wrap report">
    <div class="phead noprint"><div><a class="small" href="#/klijent/${c.id}">← ${esc(c.firstName)} ${esc(c.lastName)}</a><h1>Мјесечни извјештај</h1></div>
      <div class="row"><a class="btn" href="#/mjesecni/${c.id}/${addMonths(m + '-01', -1).slice(0, 7)}">‹</a><b>${label(m)}</b><a class="btn" href="#/mjesecni/${c.id}/${addMonths(m + '-01', 1).slice(0, 7)}">›</a>
      <button class="btn primary big" id="print">Сачувај као PDF / Штампај</button></div></div>

    <section class="card pad stack noprint" id="cmt"><div class="row between"><h3>Коментар тренера</h3>
      <label class="row small" style="gap:6px"><input type="checkbox" id="cmton" ${st.on[ckey] ? 'checked' : ''}> прикажи у PDF-у</label></div>
      <p class="small muted">Изабери припремљени текст, па га измијени по потреби. Предлог је изабран према мјесецу.</p>
      <div class="mp-opts">${opts.map(([k, t, x]) => `<label class="mp-opt ${st.pick[ckey] === k ? 'on' : ''}"><input type="radio" name="cm" value="${k}" ${st.pick[ckey] === k ? 'checked' : ''}><span><b>${t}</b>${k === sug ? ' <span class="chip ok">предлог</span>' : ''}<br><span class="small muted">${esc(x)}</span></span></label>`).join('')}</div>
      <textarea class="inp" id="cmtxt" rows="3">${esc(st.comment[ckey])}</textarea></section>

    <article class="mpdf one">${top}
      <div class="mp-head"><div><h1>${esc(c.firstName)} ${esc(c.lastName)}</h1>${c.goal || bio.length ? `<p>${c.goal ? `Циљ: ${esc(c.goal)}` : ''}${bio.length ? `${c.goal ? '<span class="mp-sep"> · </span>' : ''}<span class="mp-bio">${bio.join(' · ')}</span>` : ''}</p>` : ''}
          <p class="mp-stats"><b>${R.done}</b> тренинга · <b>${att !== null ? att + ' %' : '—'}</b> долазност · <b>${R.prs}</b> личних рекорда${kgAll ? ` · <b>${fmtNum(Math.round(kgAll / 100) / 10, 1)} t</b> подигнуто` : ''}</p></div>
        <div class="mp-ring"><b>${gradeOf(R)}</b><small>оцјена<br>мјесеца</small></div></div>
      <div class="mp-wins">${wins.slice(0, 3).map(([i, t, s], n) => `<div class="w${n}"><span>${winIco[i]}</span><p><b>${t}</b><small>${s}</small></p></div>`).join('')}</div>
      <div class="mp-three">
        <section class="mp-card"><h2>Снага · процијењени максимум (kg)</h2>${chart}</section>
        <section class="mp-card"><h2>Доласци у ${MON_LOC[mi]}</h2><div class="mp-cal">${cal}</div>
          <div class="mp-leg"><span><i class="d"></i>тренинг</span><span><i class="x"></i>пропуштен</span></div></section>
        <section class="mp-card"><h2>Како си се ${f ? 'осјећала' : 'осјећао'}</h2>
          ${self.length ? self.map(([k, l, words]) => { const v = R.avg[k]; return `<div class="mp-feel"><div><span>${l}</span><em>${words[Math.min(4, Math.max(0, Math.round(v) - 1))]}</em></div><p>${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= Math.round(v) ? 'on' : ''}"></i>`).join('')}</p></div>`; }).join('') : '<p class="mp-note">Упитник није попуњаван.</p>'}
          ${R.avg.sleep ? `<p class="mp-note">Сан просјечно <b>${fmtNum(R.avg.sleep, 1)} h</b></p>` : ''}</section>
      </div>
      <section class="mp-card"><div class="mp-fh"><h2>Рад и напредак по зонама</h2><div class="mp-legend">${LEVELS.map(([, col, t]) => `<span><i style="background:${col}"></i>${t}</span>`).join('')}<span><i style="background:${NONE}"></i>без рада</span></div></div>
        <div class="mp-fig" id="mpfig"><p class="mp-note">Учитавам 3Д модел…</p></div></section>
      <div class="mp-two">
        <section class="mp-card"><h2>Нови лични рекорди</h2>
          ${prRows.length ? `<table class="mp-tb"><tr><th>Вјежба</th><th class="l">Зона</th><th>Резултат</th><th>Јаче</th></tr>${prRows.slice(0, PRMAX).map(({ e, z }) => `<tr><td>${esc(short(exName(e.exerciseId)))}</td><td class="l mu">${z.toLowerCase()}</td><td><b>${e.top ? `${fmtNum(e.top.kg)} × ${e.top.reps}` : '—'}</b></td><td class="up">${e.delta ? `+${fmtNum(e.delta, 1)} kg` : ''}</td></tr>`).join('')}</table>
            ${prRows.length > PRMAX ? `<p class="mp-note">и још ${prRows.length - PRMAX} ${prRows.length - PRMAX === 1 ? 'рекорд' : 'рекорда'}</p>` : ''}` : '<p class="mp-note">Овај мјесец без нових рекорда.</p>'}</section>
        <section class="mp-card"><h2>Рад по мишићним групама</h2>
          ${worked.length ? worked.slice(0, 7).map((g) => `<div class="mp-bar"><span>${g.name}</span><i><b style="width:${(g.sharePct / maxShare) * 100}%"></b></i><em>${fmtNum(g.sharePct, 0)} %</em></div>`).join('') : '<p class="mp-note">Нема тренинга снаге.</p>'}
          ${idle.length ? `<p class="mp-note">Без рада: ${idle.join(', ')}.</p>` : ''}</section>
      </div>
      <div class="mp-two w2">
        <section class="mp-card"><h2>Тренинзи у мјесецу</h2>
          <div class="mp-ses">${halves.map((part) => `<table class="mp-tb"><tr><th class="l">#</th><th class="l">Датум</th><th>Серије</th><th>Подигнуто</th></tr>${part.map(({ s, n }) => s.status === 'done'
            ? `<tr><td class="l mu">${n}.</td><td class="l"><span class="mp-dn">${dayName(s.date)}</span>${fmtDate(s.date).slice(0, 6)}</td><td>${setsOf.get(s.id) || '—'}</td><td><b>${kgOf.get(s.id) ? fmtNum(Math.round(kgOf.get(s.id))) + ' kg' : '—'}</b></td></tr>`
            : `<tr class="miss"><td class="l"></td><td class="l"><span class="mp-dn">${dayName(s.date)}</span>${fmtDate(s.date).slice(0, 6)}</td><td colspan="2">пропуштен</td></tr>`).join('')}</table>`).join('')}</div>
          <p class="mp-total">Укупно <b>${R.done}</b> ${R.done === 1 ? 'тренинг' : 'тренинга'}${kgAll ? ` · подигнуто <b>${fmtNum(Math.round(kgAll))} kg</b>` : ''}</p></section>
        <section class="mp-card"><h2>Кардио</h2>
          ${C.sessions ? `<p class="mp-stats"><b>${hm(C.minutes)}</b> укупно · <b>${C.sessions}</b> ${C.sessions === 1 ? 'пут' : 'пута'}</p>
          <table class="mp-tb"><tr><th>Врста</th><th>Пута</th><th>Вријеме</th></tr>${C.byEx.map((b) => `<tr><td>${esc(short(exName(b.exerciseId)))}</td><td>${b.sessions}</td><td>${hm(b.minutes)}</td></tr>`).join('')}</table>` : '<p class="mp-note">Овај мјесец без кардија.</p>'}</section>
      </div>
      <blockquote class="mp-quote" id="q" ${st.on[ckey] ? '' : 'hidden'}><p>„${esc(st.comment[ckey])}“</p><cite><b>— ${TRAINER.name}</b><br>${TRAINER.title}</cite></blockquote>
    </article></div>`;

  // коментар: избор, измјена, укључи/искључи
  const q = main.querySelector('#q'), tx = main.querySelector('#cmtxt');
  const syncQ = () => { q.querySelector('p').textContent = `„${st.comment[ckey]}“`; q.hidden = !st.on[ckey] || !st.comment[ckey].trim(); };
  main.querySelectorAll('[name="cm"]').forEach((r) => (r.onchange = () => {
    st.pick[ckey] = r.value; st.comment[ckey] = opts.find((o) => o[0] === r.value)[2]; tx.value = st.comment[ckey];
    main.querySelectorAll('.mp-opt').forEach((l) => l.classList.toggle('on', l.contains(r))); syncQ();
  }));
  tx.oninput = () => { st.comment[ckey] = tx.value; syncQ(); };
  main.querySelector('#cmton').onchange = (e) => { st.on[ckey] = e.target.checked; syncQ(); };
  main.querySelector('#print').onclick = () => {
    // ако клијент има много тренинга/рекорда, страна се благо смањи да све стане на један А4 лист
    const pg = main.querySelector('.mpdf'); pg.style.zoom = ''; pg.style.height = 'auto';
    const full = pg.scrollHeight; pg.style.height = '';
    if (full > 1123) { const z = Math.floor((1123 / full) * 1000) / 1000; pg.style.zoom = String(z); pg.style.setProperty('--ph', `${Math.ceil(1123 / z)}px`); }
    window.addEventListener('afterprint', () => { pg.style.zoom = ''; pg.style.removeProperty('--ph'); }, { once: true });
    const t = document.title; document.title = `Izvjestaj ${c.firstName} ${c.lastName} ${m}`; window.print(); document.title = t; };

  const box = main.querySelector('#mpfig');
  try {
    const { renderProgressFigure } = await import('../../body/progressfig.js');
    const pct = Object.fromEntries(FIG_CATS.map((k) => [k, gOf(k)?.monthPct ?? null]));
    const F = await renderProgressFigure(pct, { w: 250, h: 520, views: ['front', 'side', 'back'], colorFor: (cat) => (cat ? zoneColor(gOf(cat)) : '#f4f1ed') });
    if (!box.isConnected) return;
    box.innerHTML = [['front', 'Спреда'], ['side', 'Из профила'], ['back', 'Позади']].map(([k, t]) => viewSvg(F[k], F.w, F.h, t, gOf)).join('');
  } catch (e) {
    console.error('3Д аватар', e);
    box.innerHTML = '<p class="mp-note">3Д модел није могао да се учита на овом уређају.</p>';
  }
}

/** линијски графикон снаге (до двије вјежбе): мрежа са килограмима, испуна испод главне линије, вриједност на свакој тачки */
function strengthChart(lines, months) {
  if (!lines.length) return '<p class="mp-note">Још нема довољно мјерења снаге за графикон.</p>';
  const vals = lines.flatMap((l) => l.pts).filter(Boolean);
  const step = (Math.max(...vals) - Math.min(...vals)) > 40 ? 20 : 10;
  const lo = Math.max(0, Math.floor((Math.min(...vals) - step / 2) / step) * step), hi = Math.ceil((Math.max(...vals) + step / 2) / step) * step;
  const L = 34, R = 290, T = 12, B = 118;
  const X = (i) => L + 14 + i * ((R - L - 28) / (months.length - 1)), Y = (v) => B - ((v - lo) / (hi - lo || 1)) * (B - T);
  const grid = []; for (let v = lo; v <= hi + 0.1; v += step) grid.push(v);
  const cols = [CHART[0], CHART[1]];
  const line = (l, n) => {
    const p = l.pts.map((v, i) => (v ? [X(i), Y(v), v] : null)).filter(Boolean);
    const d = p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const area = n === 0 && p.length > 1 ? `<path d="${d} L${p[p.length - 1][0].toFixed(1)},${B} L${p[0][0].toFixed(1)},${B} Z" fill="url(#mpg)"/>` : '';
    return `${area}<path d="${d}" fill="none" stroke="${cols[n]}" stroke-width="${n ? 2 : 2.6}" stroke-linecap="round" stroke-linejoin="round"${n ? ' stroke-dasharray="5 4"' : ''}/>
      ${p.map(([x, y, v]) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#fff" stroke="${cols[n]}" stroke-width="2"/><text x="${x}" y="${y + (n ? 15 : -8)}" text-anchor="middle" class="pv" fill="${cols[n]}">${fmtNum(v, 0)}</text>`).join('')}`;
  };
  return `<svg class="mp-chart" viewBox="0 0 300 138" role="img" aria-label="Раст снаге">
    <defs><linearGradient id="mpg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cols[0]}" stop-opacity=".22"/><stop offset="1" stop-color="${cols[0]}" stop-opacity="0"/></linearGradient></defs>
    ${grid.map((v) => `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end" class="mx">${v}</text>`).join('')}
    ${lines.map(line).join('')}
    ${months.map((k, i) => `<text x="${X(i)}" y="${B + 15}" text-anchor="middle" class="mx">${MON_SHORT[Number(k.slice(5)) - 1]}</text>`).join('')}</svg>
  <div class="mp-cl">${lines.map((l, n) => `<span><i style="background:${cols[n]}"></i>${esc(l.name.replace(/\s*\(.*?\)\s*/g, ' ').trim())}</span>`).join('')}</div>`;
}

/** један поглед: слика модела у средини, називи у правилним колонама лијево и десно, праве линије са једним прегибом.
 *  Уз сваку зону: удио у раду мјесеца (зелено) и раст снаге у односу на прошли мјесец (кад постоји поређење). */
function viewSvg(v, w, h, title, gOf) {
  const M = 168, W = w + 2 * M, GAP = 84, BOTTOM = h + 2;
  const cols = { L: [], R: [] };
  v.anchors.forEach((a) => cols[a.x < w / 2 ? 'L' : 'R'].push(a));
  const pct = (x) => fmtNum(Math.abs(x), Math.abs(x) < 1 ? 1 : 0) + ' %';
  const out = [];
  for (const [k, arr] of Object.entries(cols)) {
    arr.sort((p, q) => p.y - q.y);
    // натписи иду наниже без преклапања; ако посљедњи излази испод слике, цијела колона се помјери навише
    const ys = []; let last = -1e9;
    for (const a of arr) { last = Math.max(a.y, last + GAP); ys.push(last); }
    const over = ys.length ? ys[ys.length - 1] + 48 - BOTTOM : 0;
    if (over > 0) for (let i = ys.length - 1, lim = BOTTOM - 48; i >= 0; i--) { ys[i] = Math.min(ys[i], lim); lim = ys[i] - GAP; }
    arr.forEach((a, i) => {
      const ly = ys[i];
      const g = gOf(a.cat), p = g?.monthPct, worked = !!g?.work;
      const ax = M + a.x, edge = k === 'L' ? M - 4 : M + w + 4, tx = k === 'L' ? M - 14 : M + w + 14, an = k === 'L' ? 'end' : 'start';
      const pts = Math.abs(ly - a.y) < 1 ? `${ax},${a.y} ${tx + (k === 'L' ? 4 : -4)},${a.y}` : `${ax},${a.y} ${edge},${a.y} ${edge},${ly} ${tx + (k === 'L' ? 4 : -4)},${ly}`;
      const lines = [`<text x="${tx}" y="${ly - 4}" text-anchor="${an}" class="nm">${a.cat}</text>`];
      if (!worked) lines.push(`<text x="${tx}" y="${ly + 22}" text-anchor="${an}" class="pc off">без рада</text>`);
      else {
        lines.push(`<text x="${tx}" y="${ly + 22}" text-anchor="${an}" class="wk">${pct(g.sharePct ?? 0)} рада</text>`);
        if (typeof p === 'number') lines.push(`<text x="${tx}" y="${ly + 46}" text-anchor="${an}" class="pc${p > 0 ? '' : ' off'}">снага ${p > 0 ? '+' : p < 0 ? '−' : ''}${pct(p)}</text>`);
      }
      out.push(`<polyline points="${pts}" class="ln"/><circle cx="${ax}" cy="${a.y}" r="4" class="dt"/>${lines.join('')}`);
    });
  }
  return `<figure><svg viewBox="0 0 ${W} ${h + 40}" role="img" aria-label="${title}"><image href="${v.url}" x="${M}" y="0" width="${w}" height="${h}"/>${out.join('')}<text x="${W / 2}" y="${h + 30}" text-anchor="middle" class="vt">${title}</text></svg></figure>`;
}
