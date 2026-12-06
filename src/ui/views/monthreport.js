// Мјесечни извјештај за клијента (PDF): шта је урађено у мјесецу и какав је напредак.
// „Сачувај као PDF“ користи штампање прегледача.
import { repo, fullName } from '../core.js';
import { esc, today, fmtDate, fmtNum, fmtInt, MONTHS_CAP, addMonths, fmtDuration } from '../../lib/util.js';
import { monthReport, prevMonth } from '../../domain/dossier.js';

const st = { comment: {} };
const label = (m) => `${MONTHS_CAP[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}.`;
const dec = (u) => (u === 'kcal' || u === 'Ω' || u === 'год.' || u === 'ниво' ? 0 : u === '' ? 3 : 1);
const sign = (d, n = 1) => (d === null || d === undefined ? '—' : (d > 0 ? '+' : d < 0 ? '−' : '±') + fmtNum(Math.abs(d), n));
const VERD = { better: ['up', '▲'], worse: ['down', '▼'], same: ['same', ''], neutral: ['', ''] };

export async function render(main, [clientId, month]) {
  const c = await repo.getClient(clientId);
  if (!c) { main.innerHTML = '<div class="wrap"><p class="empty card">Клијент није пронађен.</p></div>'; return; }
  const day = today();
  const m = /^\d{4}-\d{2}$/.test(month || '') ? month : prevMonth(day);
  const [sessions, sets, exMap, findings] = await Promise.all([repo.listSessions({ clientId }), repo.listSets({ clientId }), repo.exerciseMap(), repo.listFindings({ clientId })]);
  const R = monthReport({ findings, sessions, sets, exMap, month: m, goal: c.goal, today: day });
  const go = (k) => { location.hash = `#/mjesecni/${clientId}/${addMonths(m + '-01', k).slice(0, 7)}`; };
  const ckey = c.id + m;
  const tile = (l, v, sub = '') => `<div class="c"><div class="lbl">${l}</div><div class="v">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
  const scale = (k) => (R.avg[k] === null ? '—' : fmtNum(R.avg[k], 1));
  const exName = (id) => esc(exMap.get(id)?.name || '?');
  const best = (e) => {
    const ex = exMap.get(e.exerciseId);
    if (ex?.type === 'time') return e.dur ? fmtDuration(e.dur) : '—';
    if (e.top) return `${fmtNum(e.top.kg)} kg × ${e.top.reps}`;
    return e.reps ? `${e.reps} пон.` : '—';
  };

  main.innerHTML = `<div class="wrap report">
    <div class="noprint card pad stack">
      <a href="#/klijent/${c.id}" class="muted" style="text-decoration:none">← ${esc(fullName(c))}</a>
      <div class="row between"><div class="row"><button class="btn icon" data-m="-1" aria-label="Претходни мјесец">‹</button><b style="min-width:150px;text-align:center">${label(m)}</b><button class="btn icon" data-m="1" aria-label="Сљедећи мјесец">›</button></div>
        <button class="btn primary big" id="print">Сачувај као PDF / Штампај</button></div>
      <div class="field"><label for="cm">Коментар тренера (иде у извјештај)</label><textarea id="cm" class="inp" rows="3" placeholder="нпр. Одличан мјесец — снага расте, маст опада; у сљедећем мјесецу…">${esc(st.comment[ckey] || '')}</textarea></div>
      <p class="small muted">На Android-у: <b>Штампај → „Сачувај као PDF“</b>. На рачунару: штампач „Сачувај као PDF“ / „Microsoft Print to PDF“. Затим PDF пошаљите клијенту.</p>
    </div>

    <article class="paper">
      <header class="row between"><div><div class="eyebrow">Мјесечни извјештај</div><h1>${esc(fullName(c))}</h1>
        <div class="muted">${label(m)} (${fmtDate(R.from)} – ${fmtDate(R.to)})${c.goal ? ' · циљ: ' + esc(c.goal) : ''}</div></div>
        <div class="muted small" style="text-align:right">Тренер<br>${fmtDate(day)}</div></header>

      <h2>Шта је урађено</h2>
      <div class="cmp">
        ${tile('Тренинга одржано', R.done, R.missed + R.skipped ? `пропуштено: ${R.missed + R.skipped}` : R.done ? 'без пропуста' : '')}
        ${tile('Урађених серија', R.setsDone || '—')}
        ${tile('Подигнуто укупно', R.volume ? fmtInt(R.volume) + ' kg' : '—', 'збир kg × понављања')}
        ${R.minutes ? tile('Вријеме тренинга', fmtNum(R.minutes / 60, 1) + ' h') : ''}
        ${tile('Нови рекорди', R.prs || '—', R.prs ? 'оборен ранији најбољи 1RM' : '')}
      </div>
      ${R.avg.energy !== null || R.avg.soreness !== null || R.avg.stress !== null || R.avg.sleep !== null ? `<div class="cmp" style="margin-top:10px">
        ${tile('Енергија', scale('energy'), 'просјек, 1 = слаба, 5 = јака')}
        ${tile('Бол у мишићима', scale('soreness'), 'просјек, 1 = слаб, 5 = јак')}
        ${tile('Стрес', scale('stress'), 'просјек, 1 = слаб, 5 = јак')}
        ${tile('Сан', R.avg.sleep === null ? '—' : fmtNum(R.avg.sleep, 1) + ' h', 'просјек')}
      </div>` : ''}

      ${R.sessions.length ? `<h2>Тренинзи</h2><table class="tbl"><thead><tr><th>Датум</th><th>Тренинг</th><th class="r">Серије</th><th class="r">Подигнуто (kg)</th></tr></thead><tbody>
        ${R.sessions.map((s) => `<tr><td class="num">${fmtDate(s.date)}</td><td>${esc(s.name)}</td><td class="r num">${s.sets}</td><td class="r num">${s.volume ? fmtInt(s.volume) : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">У овом мјесецу нема одржаних тренинга.</p>'}

      ${R.exercises.length ? `<h2>Вјежбе и снага</h2><table class="tbl"><thead><tr><th>Вјежба</th><th class="r">Тренинга</th><th class="r">Серија</th><th class="r">Најбоља серија</th><th class="r">Процијењени 1RM</th><th class="r">Напредак</th></tr></thead><tbody>
        ${R.exercises.map((e) => `<tr><td>${exName(e.exerciseId)}${e.pr ? ' 🏆' : ''}</td><td class="r num">${e.sessions}</td><td class="r num">${e.sets}</td><td class="r num">${best(e)}</td><td class="r num">${e.e1 ? fmtNum(e.e1, 1) + ' kg' : '—'}</td>
          <td class="r num">${e.delta === null ? (e.e1 && !e.prevE1 ? '<span class="small muted">први пут</span>' : '—') : `<b class="${e.delta > 0.01 ? 'up' : e.delta < -0.01 ? 'down' : 'same'}">${sign(e.delta)} kg</b>`}</td></tr>`).join('')}</tbody></table>
        <p class="small muted">Напредак = најбољи процијењени 1RM у мјесецу наспрам најбољег прије овог мјесеца. 🏆 = нови лични рекорд.</p>` : ''}

      ${R.body.length ? `<h2>Мјерења тијела</h2><table class="tbl"><thead><tr><th>Параметар</th><th class="r">Прије</th><th class="r">Сада</th><th class="r">Промјена</th></tr></thead><tbody>
        ${R.body.map((b) => `<tr><td>${esc(b.name)} <span class="small muted">${esc(b.unit)}</span></td>
          <td class="r num">${b.before ? fmtNum(b.before.value, dec(b.unit)) + `<br><span class="small muted">${fmtDate(b.before.date)}</span>` : '—'}</td>
          <td class="r num"><b>${fmtNum(b.now.value, dec(b.unit))}</b><br><span class="small muted">${fmtDate(b.now.date)}</span></td>
          <td class="r num ${VERD[b.verdict][0]}">${sign(b.delta, dec(b.unit))} ${VERD[b.verdict][1]}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">У овом мјесецу није било мјерења тијела.</p>'}

      <div id="cmout">${st.comment[ckey] ? `<h2>Коментар тренера</h2><p>${esc(st.comment[ckey]).replace(/\n/g, '<br>')}</p>` : ''}</div>
      <p class="small muted" style="margin-top:18px">Процјене (1RM, % масти) су израчунате по стандардним формулама и служе за праћење напретка. Извјештај није медицински налаз.</p>
    </article></div>`;

  main.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(Number(b.dataset.m))));
  const cm = main.querySelector('#cm');
  cm.oninput = () => { st.comment[ckey] = cm.value; main.querySelector('#cmout').innerHTML = cm.value.trim() ? `<h2>Коментар тренера</h2><p>${esc(cm.value).replace(/\n/g, '<br>')}</p>` : ''; };
  main.querySelector('#print').onclick = () => { const t = document.title; document.title = `Mjesecni izvjestaj ${c.firstName} ${c.lastName} ${m}`; window.print(); setTimeout(() => { document.title = t; }, 1000); };
}
