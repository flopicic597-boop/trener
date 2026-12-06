// Мјесечни извјештај за клијента (PDF): шта је урађено у мјесецу и какав је напредак.
// „Сачувај као PDF“ користи штампање прегледача.
import { repo, fullName } from '../core.js';
import { esc, today, fmtDate, fmtNum, MONTHS, MONTHS_CAP, addMonths } from '../../lib/util.js';
import { monthReport, prevMonth, mainKey } from '../../domain/dossier.js';
import { paramSeries, PARAM } from '../../domain/findings.js';
import { lineChart, barChart } from '../../charts/charts.js';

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
  const pct = (v) => (v === null ? '—' : `<b class="${v > 0.5 ? 'up' : v < -0.5 ? 'down' : 'same'}">${sign(v, 0)} %</b>`);
  // графикони тијела: од почетка до краја мјесеца
  const series = paramSeries(findings.filter((f) => f.date <= R.to));
  const bodyCharts = [['tezina', 'Тјелесна маса'], ['mast', 'Тјелесна маст'], ['misici', 'Скелетни мишићи (SMM)'], ['struk', 'Обим струка']].map(([pid, l]) => {
    const k = mainKey(series, pid); const pts = k ? series.get(k) : [];
    return pts.length > 1 ? `<div><div class="lbl">${l} (${esc(PARAM[pid].unit)})</div>${lineChart([{ name: l, points: pts.map((p) => ({ x: p.date, y: p.value })) }], { height: 170, label: l })}</div>` : '';
  }).filter(Boolean);
  const strGroups = R.groups.filter((g) => g.startPct !== null);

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
        ${R.minutes ? tile('Вријеме тренинга', fmtNum(R.minutes / 60, 1) + ' h') : ''}
        ${tile('Нови рекорди', R.prs || '—', R.prs ? 'оборен ранији најбољи 1RM' : '')}
      </div>
      ${R.avg.energy !== null || R.avg.soreness !== null || R.avg.stress !== null || R.avg.sleep !== null ? `<div class="cmp" style="margin-top:10px">
        ${tile('Енергија', scale('energy'), 'просјек, 1 = слаба, 5 = јака')}
        ${tile('Бол у мишићима', scale('soreness'), 'просјек, 1 = слаб, 5 = јак')}
        ${tile('Стрес', scale('stress'), 'просјек, 1 = слаб, 5 = јак')}
        ${tile('Сан', R.avg.sleep === null ? '—' : fmtNum(R.avg.sleep, 1) + ' h', 'просјек')}
      </div>` : ''}

      <div class="lbl" style="margin-top:12px">Одржани тренинзи по мјесецима</div>
      ${barChart(R.history.map((h) => ({ label: MONTHS[Number(h.ym.slice(5)) - 1].slice(0, 3), value: h.done, cls: h.ym === m ? '' : 'prev' })), { height: 160, label: 'Тренинзи по мјесецима' })}

      ${R.sessions.length ? `<h2>Тренинзи</h2><table class="tbl"><thead><tr><th>Датум</th><th>Тренинг</th><th class="r">Серије</th></tr></thead><tbody>
        ${R.sessions.map((s) => `<tr><td class="num">${fmtDate(s.date)}</td><td>${esc(s.name)}</td><td class="r num">${s.sets}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">У овом мјесецу нема одржаних тренинга.</p>'}

      ${R.groups.length ? `<h2>Снага по мишићним групама</h2><table class="tbl"><thead><tr><th>Мишићна група</th><th class="r">Серија у мјесецу</th><th class="r">Напредак у мјесецу</th><th class="r">Од почетка</th><th class="r">Рекорди</th></tr></thead><tbody>
        ${R.groups.map((g) => `<tr><td>${esc(g.name)}</td><td class="r num">${g.sets}</td><td class="r num">${pct(g.monthPct)}</td><td class="r num">${pct(g.startPct)}</td><td class="r num">${g.prs ? '🏆 ' + g.prs : '—'}</td></tr>`).join('')}</tbody></table>
        ${strGroups.length ? `<div class="lbl" style="margin-top:12px">Снага од почетка сарадње (%)</div>${barChart(strGroups.map((g) => ({ label: g.name, value: Math.max(0, Math.round(g.startPct)) })), { height: 170, label: 'Напредак снаге по групама' })}` : ''}
        <p class="small muted">Снага = процијењени максимум (1RM) из најбољих серија. „Напредак у мјесецу“ = наспрам најбољег прије овог мјесеца; „Од почетка“ = наспрам првог мјесеца тренинга. Просјек свих вјежби мишићне групе.</p>` : ''}

      ${bodyCharts.length ? `<h2>Тијело кроз вријеме</h2><div class="grid2">${bodyCharts.join('')}</div>` : ''}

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
