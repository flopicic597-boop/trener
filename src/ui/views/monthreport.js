// Мјесечни извјештај за клијента (PDF): шта је урађено у мјесецу и какав је напредак.
// Документ (.doc) има сопствени изглед за папир (бијела страна, А4), независно од теме апликације.
// „Сачувај као PDF“ користи штампање прегледача.
import { repo, fullName } from '../core.js';
import { esc, today, fmtDate, fmtNum, MONTHS, MONTHS_CAP, addMonths } from '../../lib/util.js';
import { monthReport, prevMonth, mainKey, monthNarrative } from '../../domain/dossier.js';
import { paramSeries, PARAM } from '../../domain/findings.js';
import { lineChart, barChart } from '../../charts/charts.js';
import { FIG_CATS, shadeFor } from '../../body/progressfig.js';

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
  const bodyRow = (b) => `<tr><td>${esc(b.name)}</td><td class="u">${esc(b.unit)}</td><td class="n">${b.before ? fmtNum(b.before.value, dec(b.unit)) : '—'}</td><td class="n"><b>${fmtNum(b.now.value, dec(b.unit))}</b></td><td class="n ${VERD[b.verdict]}">${b.delta === null ? '—' : sign(b.delta, dec(b.unit))}${b.verdict === 'better' ? ' ✓' : ''}</td></tr>`;
  const bodyTable = (rows) => `<table class="dt"><thead><tr><th>Параметар</th><th class="u">Јед.</th><th class="n">Прије</th><th class="n">Сада</th><th class="n">Промјена</th></tr></thead><tbody>${rows.map(bodyRow).join('')}</tbody></table>`;
  const dates = [...new Set(R.body.map((b) => b.now.date))].sort();
  const prevDates = [...new Set(R.body.filter((b) => b.before).map((b) => b.before.date))].sort();

  // мишићне партије: напредак у мјесецу (и од почетка), серије, рекорди
  const pctTxt = (v) => (v === null || v === undefined ? '—' : `${sign(v, 0)} %`);
  const arrow = (v) => (v === null || v === undefined ? '' : v > 0.5 ? '▲ ' : v < -0.5 ? '▼ ' : '= ');
  const grp = R.groups.filter((g) => g.sets || g.monthPct !== null);
  const figPct = Object.fromEntries(FIG_CATS.map((k) => [k, R.groups.find((g) => g.name === k)?.monthPct ?? null]));
  const figSets = Object.fromEntries(FIG_CATS.map((k) => [k, R.groups.find((g) => g.name === k)?.sets || 0]));
  const hasFig = FIG_CATS.some((k) => figSets[k] > 0 || figPct[k] !== null);
  const figMax = Math.max(1, ...Object.values(figPct).filter((v) => v !== null && v > 0));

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
        <p class="doc-note">Мјерење: ${dates.map(fmtDate).join(', ')}${prevDates.length ? ` · поређење са мјерењем од ${fmtDate(prevDates[prevDates.length - 1])}` : ''} · ✓ = промјена у жељеном смјеру</p>
        ${mainBody.length ? bodyTable(mainBody) : ''}
        ${bodyCharts.length ? `<div class="doc-charts">${bodyCharts.join('')}</div>` : ''}
        ${otherBody.length ? `<h3>Остала мјерења</h3>${bodyTable(otherBody)}` : ''}</section>` : `<section class="doc-sec"><h2>Мјерења тијела</h2><p class="doc-note">У овом мјесецу није било мјерења тијела.</p>${bodyCharts.length ? `<div class="doc-charts">${bodyCharts.join('')}</div>` : ''}</section>`}

      ${hasFig ? `<section class="doc-sec doc-fig-sec"><h2>Напредак по мишићним партијама</h2>
        <div class="doc-fig" id="docfig"><p class="doc-note">Учитавам 3Д модел тијела…</p></div>
        <div class="doc-legend"><span><i style="background:${shadeFor(figMax, figMax)}"></i>већи напредак</span><span><i style="background:${shadeFor(figMax / 3, figMax)}"></i>мањи напредак</span><span><i style="background:${shadeFor(0, figMax)}"></i>без напретка / без поређења</span><span><i style="background:${shadeFor(null, figMax)}"></i>без вјежби у мјесецу</span></div>
        <p class="doc-note">Проценат = промјена снаге у овом мјесецу у односу на најбоље резултате прије њега; ако раније није било резултата, у односу на први тренинг у мјесецу (процијењени максимум за једно понављање, просјек вјежби партије).${R.groups.some((g) => g.inMonth) ? ' Партије означене са * поређене су унутар мјесеца.' : ''}</p></section>` : ''}

      <section class="doc-sec"><h2>Процјена</h2>
        <div class="doc-two">
          <div>${grp.length ? `<table class="dt"><thead><tr><th>Мишићна партија</th><th class="n">Серије</th><th class="n">Овај мјесец</th><th class="n">Од почетка</th><th class="n">Рекорди</th></tr></thead><tbody>
            ${grp.map((g) => `<tr><td><b>${esc(g.name)}</b>${g.inMonth ? " *" : ""}</td><td class="n">${g.sets}</td><td class="n ${g.monthPct > 0.5 ? 'good' : g.monthPct < -0.5 ? 'bad' : ''}">${arrow(g.monthPct)}${pctTxt(g.monthPct)}</td><td class="n">${pctTxt(g.startPct)}</td><td class="n">${g.prs ? '★ ' + g.prs : '—'}</td></tr>`).join('')}
            <tr class="tot"><td>Укупно</td><td class="n"><b>${R.setsDone || 0}</b></td><td colspan="3"></td></tr></tbody></table>
            <p class="doc-note">▲ напредак · ▼ пад · = без промјене. Серије = урађене серије у мјесецу.</p>` : '<p class="doc-note">У овом мјесецу нема урађених серија.</p>'}</div>
          <div>${self.length || R.avg.sleep !== null ? `<table class="dt"><tbody>${self.map(([k, l, h]) => `<tr><td>${l} <span class="doc-hint">${h}</span></td><td class="n"><b>${fmtNum(R.avg[k], 1)}</b> / 5</td></tr>`).join('')}${R.avg.sleep !== null ? `<tr><td>Сан <span class="doc-hint">просјек по ноћи</span></td><td class="n"><b>${fmtNum(R.avg.sleep, 1)}</b> h</td></tr>` : ''}</tbody></table>` : '<p class="doc-note">Нема унесених оцјена енергије, бола, стреса и сна.</p>'}
            <table class="dt"><tbody>${R.minutes ? `<tr><td>Вријеме тренинга</td><td class="n"><b>${fmtNum(R.minutes / 60, 1)}</b> h</td></tr>` : ''}<tr><td>Пропуштено тренинга</td><td class="n"><b>${R.missed + R.skipped}</b></td></tr></tbody></table>
            <figure><figcaption>Одржани тренинзи по мјесецима</figcaption>${barChart(R.history.map((h) => ({ label: MONTHS[Number(h.ym.slice(5)) - 1].slice(0, 3), value: h.done, cls: h.ym === m ? '' : 'prev' })), { height: 130, label: 'Тренинзи по мјесецима' })}</figure></div>
        </div></section>

      <section class="doc-sec doc-comment" id="cmout">${st.comment[ckey] ? `<h2>Коментар тренера</h2><p>${esc(st.comment[ckey]).replace(/\n/g, '<br>')}</p>` : ''}</section>

      <footer class="doc-foot">Процјене (максимум снаге, % масти) израчунате су по стандардним формулама и служе за праћење напретка. Извјештај није медицински налаз.${hasFig ? ' 3Д модел: Z-Anatomy (CC BY-SA 4.0).' : ''} · Израђено ${fmtDate(day)}</footer>
    </article></div>`;

  const figReady = hasFig ? drawFigure(main.querySelector('#docfig'), figPct, figSets) : Promise.resolve();
  main.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(Number(b.dataset.m))));
  const cm = main.querySelector('#cm');
  cm.oninput = () => { st.comment[ckey] = cm.value; main.querySelector('#cmout').innerHTML = cm.value.trim() ? `<h2>Коментар тренера</h2><p>${esc(cm.value).replace(/\n/g, '<br>')}</p>` : ''; };
  main.querySelector('#print').onclick = async () => { const pb = main.querySelector('#print'); pb.disabled = true; pb.textContent = 'Припремам слику тијела…'; await figReady; pb.disabled = false; pb.textContent = 'Сачувај као PDF / Штампај'; const t = document.title; document.title = `Mjesecni izvjestaj ${c.firstName} ${c.lastName} ${m}`; window.print(); setTimeout(() => { document.title = t; }, 1000); };
}

// 3Д слика тијела (напријед/позади) са ознакама процента по партији
async function drawFigure(box, pct, sets = {}) {
  try {
    const { renderProgressFigure } = await import('../../body/progressfig.js');
    const F = await renderProgressFigure(pct, { w: 280, h: 500, sets });
    if (!box.isConnected) return;
    const M = 190, W = F.w + 2 * M, H = F.h;
    const view = (v, title) => {
      const cols = { L: [], R: [] };
      v.anchors.forEach((a) => cols[a.x < F.w / 2 ? 'L' : 'R'].push(a));
      const out = [];
      for (const [k, arr] of Object.entries(cols)) {
        arr.sort((p, q) => p.y - q.y); let last = -1e9;
        for (const a of arr) {
          const y = Math.max(a.y, last + 64); last = y;
          const v2 = pct[a.cat]; const t = v2 === null ? (sets[a.cat] ? sets[a.cat] + ' серија' : 'без вјежби') : (Math.abs(v2) < 0.5 ? '= 0 %' : (v2 > 0 ? '▲ ' : '▼ ') + sign(v2, 0) + ' %');
          const tx = k === 'L' ? M - 12 : M + F.w + 12, anc = k === 'L' ? 'end' : 'start';
          out.push(`<line x1="${M + a.x}" y1="${a.y}" x2="${k === 'L' ? M - 6 : M + F.w + 6}" y2="${y - 6}" class="ld"/><circle cx="${M + a.x}" cy="${a.y}" r="4" class="dot"/>
            <text x="${tx}" y="${y - 10}" text-anchor="${anc}" class="cat">${a.cat}</text><text x="${tx}" y="${y + 16}" text-anchor="${anc}" class="pc">${t}</text>`);
        }
      }
      return `<figure><svg viewBox="0 0 ${W} ${H + 34}" role="img" aria-label="${title}"><image href="${v.url}" x="${M}" y="0" width="${F.w}" height="${F.h}"/>${out.join('')}<text x="${W / 2}" y="${H + 26}" text-anchor="middle" class="vt">${title}</text></svg></figure>`;
    };
    box.innerHTML = view(F.front, 'Напријед') + view(F.back, 'Позади');
  } catch (e) {
    console.error('3Д слика тијела', e);
    box.innerHTML = '<p class="doc-note">3Д модел тијела није могао да се учита на овом уређају; проценти су у табели испод.</p>';
  }
}
