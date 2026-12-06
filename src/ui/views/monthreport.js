// Мјесечни извјештај за клијента (PDF): шта је урађено у мјесецу и какав је напредак.
// Документ (.doc) има сопствени изглед за папир (бијела страна, А4), независно од теме апликације.
// „Сачувај као PDF“ користи штампање прегледача.
import { repo, fullName } from '../core.js';
import { esc, today, fmtDate, fmtDateShort, fmtNum, MONTHS, MONTHS_CAP, addMonths } from '../../lib/util.js';
import { monthReport, prevMonth, mainKey, monthNarrative } from '../../domain/dossier.js';
import { paramSeries, PARAM } from '../../domain/findings.js';
import { lineChart, barChart } from '../../charts/charts.js';

const st = { comment: {} };
const MONTHS_LOC = ['јануару', 'фебруару', 'марту', 'априлу', 'мају', 'јуну', 'јулу', 'августу', 'септембру', 'октобру', 'новембру', 'децембру'];
const label = (m) => `${MONTHS_CAP[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}.`;
const dec = (u) => (u === 'kcal' || u === 'Ω' || u === 'год.' || u === 'ниво' ? 0 : u === '' ? 3 : 1);
const sign = (d, n = 1) => (d === null || d === undefined ? '—' : (d > 0 ? '+' : d < 0 ? '−' : '±') + fmtNum(Math.abs(d), n));
const VERD = { better: 'good', worse: 'bad', same: '', neutral: '' };
// главна мјерења (остала иду у мању табелу)
const KEY_BODY = ['tezina', 'bmi', 'mast', 'masaMasti', 'misici', 'misiciPct', 'pmm', 'lbm', 'visceralna', 'metStarost', 'struk', 'kukovi', 'grudi', 'nadlaktica', 'butina', 'potkoljenica', 'vrat', 'whr', 'whtr', 'pritisakS', 'pritisakD', 'puls'];

export async function render(main, [clientId, month]) {
  const c = await repo.getClient(clientId);
  if (!c) { main.innerHTML = '<div class="wrap"><p class="empty card">Клијент није пронађен.</p></div>'; return; }
  const day = today();
  const m = /^\d{4}-\d{2}$/.test(month || '') ? month : prevMonth(day);
  const mi = Number(m.slice(5)) - 1;
  const [sessions, sets, exMap, findings] = await Promise.all([repo.listSessions({ clientId }), repo.listSets({ clientId }), repo.exerciseMap(), repo.listFindings({ clientId })]);
  const R = monthReport({ findings, sessions, sets, exMap, month: m, goal: c.goal, today: day });
  const go = (k) => { location.hash = `#/mjesecni/${clientId}/${addMonths(m + '-01', k).slice(0, 7)}`; };
  const ckey = c.id + m;
  const summary = monthNarrative(R, MONTHS_LOC[mi]);
  const attPct = R.done + R.missed + R.skipped ? Math.round((R.done / (R.done + R.missed + R.skipped)) * 100) : null;
  const w = R.body.find((b) => b.key === 'tezina'), f = R.body.find((b) => b.key === 'mast');

  // графикони тијела: од почетка до краја мјесеца
  const series = paramSeries(findings.filter((x) => x.date <= R.to));
  const bodyCharts = [['tezina', 'Тјелесна маса'], ['mast', 'Тјелесна маст'], ['misici', 'Скелетни мишићи'], ['struk', 'Обим струка']].map(([pid, l]) => {
    const k = mainKey(series, pid); const pts = k ? series.get(k) : [];
    return pts.length > 1 ? `<figure><figcaption>${l} <span>${esc(PARAM[pid].unit)}</span></figcaption>${lineChart([{ name: l, points: [...new Map(pts.map((p) => [p.date, { x: p.date, y: p.value }])).values()] }], { height: 150, label: l })}</figure>` : '';
  }).filter(Boolean);

  const mainBody = R.body.filter((b) => KEY_BODY.includes(b.paramId)).sort((a, b) => KEY_BODY.indexOf(a.paramId) - KEY_BODY.indexOf(b.paramId));
  const otherBody = R.body.filter((b) => !KEY_BODY.includes(b.paramId));
  const bodyRow = (b) => `<tr><td>${esc(b.name)}</td><td class="u">${esc(b.unit)}</td><td class="n">${b.before ? fmtNum(b.before.value, dec(b.unit)) : '—'}</td><td class="n"><b>${fmtNum(b.now.value, dec(b.unit))}</b></td><td class="n ${VERD[b.verdict]}">${b.delta === null ? '—' : sign(b.delta, dec(b.unit))}</td></tr>`;
  const bodyTable = (rows) => `<table class="dt"><thead><tr><th>Параметар</th><th class="u">Јед.</th><th class="n">Прије</th><th class="n">Сада</th><th class="n">Промјена</th></tr></thead><tbody>${rows.map(bodyRow).join('')}</tbody></table>`;
  const dates = [...new Set(R.body.map((b) => b.now.date))].sort();
  const prevDates = [...new Set(R.body.filter((b) => b.before).map((b) => b.before.date))].sort();

  // снага по мишићним групама: хоризонталне траке (од почетка), уз промјену у мјесецу
  const strG = R.groups.filter((g) => g.startPct !== null || g.monthPct !== null);
  const maxPct = Math.max(5, ...strG.map((g) => Math.abs(g.startPct ?? g.monthPct ?? 0)));
  const pctTxt = (v) => (v === null ? '—' : `${sign(v, 0)} %`);
  const groupRows = strG.map((g) => { const v = g.startPct ?? g.monthPct; return `<div class="hb">
    <div class="hb-l">${esc(g.name)}</div>
    <div class="hb-t"><div class="hb-f ${v < 0 ? 'neg' : ''}" style="width:${Math.min(100, (Math.abs(v) / maxPct) * 100).toFixed(1)}%"></div></div>
    <div class="hb-v">${pctTxt(g.startPct)}</div><div class="hb-m ${g.monthPct > 0.5 ? 'good' : g.monthPct < -0.5 ? 'bad' : ''}">${pctTxt(g.monthPct)}</div><div class="hb-r">${g.prs ? '★ ' + g.prs : ''}</div></div>`; }).join('');

  const self = [['energy', 'Енергија', '1 слаба – 5 јака'], ['soreness', 'Бол у мишићима', '1 слаб – 5 јак'], ['stress', 'Стрес', '1 слаб – 5 јак']].filter(([k]) => R.avg[k] !== null);

  main.innerHTML = `<div class="wrap report">
    <div class="noprint card pad stack">
      <a href="#/klijent/${c.id}" class="muted" style="text-decoration:none">← ${esc(fullName(c))}</a>
      <div class="row between"><div class="row"><button class="btn icon" data-m="-1" aria-label="Претходни мјесец">‹</button><b style="min-width:150px;text-align:center">${label(m)}</b><button class="btn icon" data-m="1" aria-label="Сљедећи мјесец">›</button></div>
        <button class="btn primary big" id="print">Сачувај као PDF / Штампај</button></div>
      <div class="field"><label for="cm">Коментар тренера (иде у извјештај)</label><textarea id="cm" class="inp" rows="3" placeholder="нпр. Одличан мјесец — снага расте, маст опада. У децембру повећавамо…">${esc(st.comment[ckey] || '')}</textarea></div>
      <p class="small muted">Испод је преглед документа онако како ће изгледати у PDF-у. На Android-у: <b>Штампај → „Сачувај као PDF“</b>; на рачунару: штампач „Сачувај као PDF“ / „Microsoft Print to PDF“.</p>
    </div>

    <article class="doc">
      <header class="doc-head">
        <img src="ikona-lf-192.png" alt="" width="54" height="54">
        <div class="doc-title"><div class="doc-kicker">Мјесечни извјештај о напретку</div><h1>${esc(fullName(c))}</h1></div>
        <div class="doc-meta"><b>${label(m)}</b><span>${fmtDate(R.from)} – ${fmtDate(R.to)}</span>${c.goal ? `<span>Циљ: ${esc(c.goal)}</span>` : ''}</div>
      </header>

      <section class="doc-kpis">
        <div><span class="k">${R.done}</span><span class="l">одржаних тренинга</span></div>
        <div><span class="k">${attPct === null ? '—' : attPct + ' %'}</span><span class="l">долазност</span></div>
        <div><span class="k">${w && w.delta !== null ? sign(w.delta) + ' kg' : w ? fmtNum(w.now.value, 1) + ' kg' : '—'}</span><span class="l">${w && w.delta !== null ? 'тјелесна маса' : 'тјелесна маса (тренутно)'}</span></div>
        <div><span class="k">${f && f.delta !== null ? sign(f.delta) + ' %' : f ? fmtNum(f.now.value, 1) + ' %' : '—'}</span><span class="l">${f && f.delta !== null ? 'тјелесна маст' : 'тјелесна маст (тренутно)'}</span></div>
        <div><span class="k">${R.prs || '—'}</span><span class="l">личних рекорда</span></div>
      </section>

      <section class="doc-sec doc-summary"><h2>Сажетак</h2>${summary.map((t) => `<p>${esc(t)}</p>`).join('')}</section>

      ${R.body.length ? `<section class="doc-sec"><h2>Мјерења тијела</h2>
        <p class="doc-note">Мјерење: ${dates.map(fmtDate).join(', ')}${prevDates.length ? ` · поређење са мјерењем од ${fmtDate(prevDates[prevDates.length - 1])}` : ''} · зелено = промјена у жељеном смјеру</p>
        ${mainBody.length ? bodyTable(mainBody) : ''}
        ${bodyCharts.length ? `<div class="doc-charts">${bodyCharts.join('')}</div>` : ''}
        ${otherBody.length ? `<h3>Остала мјерења</h3>${bodyTable(otherBody)}` : ''}</section>` : `<section class="doc-sec"><h2>Мјерења тијела</h2><p class="doc-note">У овом мјесецу није било мјерења тијела.</p>${bodyCharts.length ? `<div class="doc-charts">${bodyCharts.join('')}</div>` : ''}</section>`}

      ${strG.length ? `<section class="doc-sec"><h2>Снага по мишићним групама</h2>
        <div class="hb hb-head"><div class="hb-l">Мишићна група</div><div class="hb-t"></div><div class="hb-v">од почетка</div><div class="hb-m">овај мјесец</div><div class="hb-r">рекорди</div></div>
        ${groupRows}
        <p class="doc-note">Снага се рачуна из најбољих серија (процијењени максимум за једно понављање) као просјек свих вјежби мишићне групе. „Од почетка“ = у односу на први мјесец тренинга; „овај мјесец“ = у односу на најбоље резултате прије овог мјесеца.</p></section>` : ''}

      <section class="doc-sec doc-two">
        <div><h2>Тренинзи</h2>
          <figure><figcaption>Одржани тренинзи по мјесецима</figcaption>${barChart(R.history.map((h) => ({ label: MONTHS[Number(h.ym.slice(5)) - 1].slice(0, 3), value: h.done, cls: h.ym === m ? '' : 'prev' })), { height: 150, label: 'Тренинзи по мјесецима' })}</figure>
          ${R.sessions.length ? `<ul class="doc-dates">${R.sessions.map((s) => `<li><b>${fmtDateShort(s.date)}</b> ${esc(s.name.replace(/\s*\(пробни\)/, ''))}</li>`).join('')}</ul>` : ''}</div>
        <div><h2>Самопроцјена</h2>
          ${self.length || R.avg.sleep !== null ? `<table class="dt"><tbody>${self.map(([k, l, h]) => `<tr><td>${l}<div class="doc-note">${h}</div></td><td class="n"><b>${fmtNum(R.avg[k], 1)}</b> / 5</td></tr>`).join('')}${R.avg.sleep !== null ? `<tr><td>Сан<div class="doc-note">просјечно по ноћи</div></td><td class="n"><b>${fmtNum(R.avg.sleep, 1)}</b> h</td></tr>` : ''}</tbody></table>` : '<p class="doc-note">Нема унесених оцјена.</p>'}
          <table class="dt"><tbody><tr><td>Урађених серија</td><td class="n"><b>${R.setsDone || '—'}</b></td></tr>${R.minutes ? `<tr><td>Вријеме тренинга</td><td class="n"><b>${fmtNum(R.minutes / 60, 1)}</b> h</td></tr>` : ''}<tr><td>Пропуштено</td><td class="n"><b>${R.missed + R.skipped}</b></td></tr></tbody></table></div>
      </section>

      <section class="doc-sec doc-comment" id="cmout">${st.comment[ckey] ? `<h2>Коментар тренера</h2><p>${esc(st.comment[ckey]).replace(/\n/g, '<br>')}</p>` : ''}</section>

      <footer class="doc-foot">Процјене (максимум снаге, % масти) израчунате су по стандардним формулама и служе за праћење напретка. Извјештај није медицински налаз. · Израђено ${fmtDate(day)}</footer>
    </article></div>`;

  main.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(Number(b.dataset.m))));
  const cm = main.querySelector('#cm');
  cm.oninput = () => { st.comment[ckey] = cm.value; main.querySelector('#cmout').innerHTML = cm.value.trim() ? `<h2>Коментар тренера</h2><p>${esc(cm.value).replace(/\n/g, '<br>')}</p>` : ''; };
  main.querySelector('#print').onclick = () => { const t = document.title; document.title = `Mjesecni izvjestaj ${c.firstName} ${c.lastName} ${m}`; window.print(); setTimeout(() => { document.title = t; }, 1000); };
}
