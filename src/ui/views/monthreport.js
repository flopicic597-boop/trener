// Мјесечни извјештај за клијента (PDF): шта је урађено у мјесецу и какав је напредак.
// Документ (.doc) има сопствени изглед за папир (бијела страна, А4), независно од теме апликације.
// „Сачувај као PDF“ користи штампање прегледача.
import { repo, fullName } from '../core.js';
import { esc, today, fmtDate, fmtNum, MONTHS, MONTHS_CAP, addMonths } from '../../lib/util.js';
import { monthReport, prevMonth, mainKey, monthNarrative } from '../../domain/dossier.js';
import { paramSeries, PARAM } from '../../domain/findings.js';
import { lineChart, barChart } from '../../charts/charts.js';
import { FIG_CATS, shadeFor } from '../../body/progressfig.js';
import { ageAt } from '../../domain/assessment.js';
import { ZONES, hrMax, zoneRange, fmtPace } from '../../domain/cardio.js';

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
  const hrmax = hrMax(ageAt(c.birthDate, addMonths(m + '-01', 1)));
  const R = monthReport({ findings, sessions, sets, exMap, month: m, goal: c.goal, today: day, hrmax });
  const C = R.cardio, CP = R.cardioPrev;
  const cDelta = (a, b, u, d = 0) => (!b ? '' : Math.abs(a - b) < (d ? 0.05 : 0.5) ? '<span class="doc-hint">као прошли мјесец</span>' : `<span class="doc-hint">${a > b ? '+' : '−'}${fmtNum(Math.abs(a - b), d)} ${u} у односу на прошли мјесец</span>`);
  const zTot = C.zones.reduce((a, b) => a + b, 0);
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
  // увијек све мишићне групе (и оне без рада у мјесецу); вјежбе без мишићне групе на крају, по категорији
  const grp = R.groups;
  const anyWork = R.groups.some((g) => g.work > 0);
  const gOf = (k) => R.groups.find((g) => g.name === k);
  const figSets = Object.fromEntries(FIG_CATS.map((k) => [k, gOf(k)?.work || 0]));
  const figPct = Object.fromEntries(FIG_CATS.map((k) => [k, figSets[k] > 0 ? gOf(k).sharePct : null]));
  const figKg = Object.fromEntries(FIG_CATS.map((k) => [k, gOf(k)?.maxKg ?? null]));
  const figMain = Object.fromEntries(FIG_CATS.map((k) => [k, gOf(k)?.sets || 0]));
  const hasFig = anyWork;
  const secTot = R.groups.reduce((a, g) => a + g.secSets, 0);
  const half = (x) => (x ? fmtNum(x, x % 1 ? 1 : 0) : '0');
  // кардио по врсти (трака, бицикл…), са брзином/темпом и поређењем са прошлим мјесецом
  const cName = (id) => exMap.get(id)?.name || 'Кардио';
  const cPrev = new Map(CP.byEx.map((b) => [b.exerciseId, b]));
  const spDelta = (b) => { const p = cPrev.get(b.exerciseId); if (!b.speedKmh || !p?.speedKmh) return ''; const d = b.speedKmh - p.speedKmh; return Math.abs(d) < 0.05 ? '<span class="doc-hint">као прошли мј.</span>' : `<span class="doc-hint">${d > 0 ? 'брже' : 'спорије'} за ${fmtNum(Math.abs(d), 1)} km/h</span>`; };
  const minDelta = (b) => { const p = cPrev.get(b.exerciseId); if (!p?.minutes) return '<span class="doc-hint">ново</span>'; const d = b.minutes - p.minutes; return d === 0 ? '' : `<span class="doc-hint">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>`; };
  const figMax = Math.max(1, ...Object.values(figPct).filter((v) => v !== null && v > 0));

  const self = [['energy', 'Енергија', '1 слаба – 5 јака'], ['soreness', 'Бол у мишићима', '1 слаб – 5 јак'], ['stress', 'Стрес', '1 слаб – 5 јак']].filter(([k]) => R.avg[k] !== null);

  main.innerHTML = `<div class="wrap report">
    <div class="noprint card pad stack">
      <a href="#/klijent/${c.id}" class="muted" style="text-decoration:none">← ${esc(fullName(c))}</a>
      <div class="row between"><div class="row"><button class="btn icon" data-m="-1" aria-label="Претходни мјесец">‹</button><b style="min-width:150px;text-align:center">${label(m)}</b><button class="btn icon" data-m="1" aria-label="Сљедећи мјесец">›</button></div>
        <button class="btn primary big" id="print">Сачувај као PDF / Штампај</button></div>
      <div class="field"><label for="cm">Коментар тренера (иде у извјештај)</label><textarea id="cm" class="inp" rows="3" placeholder="нпр. Одличан мјесец — снага расте, маст опада. У децембру повећавамо…">${esc(st.comment[ckey] || '')}</textarea></div>
      ${R.unclassified.length ? `<div class="banner bad small"><div><b>⚠ ${R.unclassified.length === 1 ? 'Једна вјежба нема' : R.unclassified.length + ' вјежби нема'} мишићну групу</b> па се у извјештају рачуна${R.unclassified.length === 1 ? '' : 'ју'} само по категорији: ${R.unclassified.map((u) => `${esc(u.name)} (${esc(u.category)}, ${u.sets} сер.)`).join(', ')}. <a href="#/biblioteka/bez-grupe">Отворите библиотеку</a> и изаберите мишићну групу — извјештај ће се одмах исправити.</div></div>` : ''}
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

      ${hasFig ? `<section class="doc-sec doc-fig-sec"><h2>Рад по мишићним групама</h2>
        <div class="doc-fig" id="docfig"><p class="doc-note">Учитавам 3Д модел тијела…</p></div>
        <div class="doc-legend"><span><i style="background:${shadeFor(figMax, figMax)}"></i>више рада</span><span><i style="background:${shadeFor(figMax / 3, figMax)}"></i>мање рада</span><span><i style="background:${shadeFor(null, figMax)}"></i>без рада у мјесецу (0 %)</span></div>
        <p class="doc-note">Проценат = удио мишићне групе у укупном раду снаге у мјесецу (све групе заједно = 100 %; кардио се рачуна засебно). Серија се рачуна цијела главној групи вјежбе и пола помоћним групама — нпр. потисак са клупе: груди 1, трицепс и предње раме по ½. Макс. = највећа подигнута килажа у вјежбама којима је то главна група.</p></section>` : ''}

      <section class="doc-sec"><h2>Процјена</h2>
        <div class="doc-two">
          <div><table class="dt dt-mg"><thead><tr><th>Мишићна група</th><th class="n">Серије<span class="doc-hint">главна</span></th><th class="n">Серије<span class="doc-hint">помоћна</span></th><th class="n">Удио</th><th class="n">Макс. kg</th><th class="n">Рек.</th></tr></thead><tbody>
            ${grp.map((g) => `<tr class="${g.work ? '' : 'zero'}"><td><b>${esc(g.name)}</b>${g.unclassified ? ' <span class="doc-hint">без мишићне групе</span>' : ''}</td><td class="n">${g.sets}</td><td class="n">${g.secSets || '—'}</td><td class="n"><b>${g.work && g.sharePct !== null ? fmtNum(g.sharePct, g.sharePct < 1 ? 1 : 0) + ' %' : '0 %'}</b></td><td class="n">${g.maxKg ? fmtNum(g.maxKg, 1) : '—'}</td><td class="n">${g.prs ? '★ ' + g.prs : '—'}</td></tr>`).join('')}
            <tr class="tot"><td>Укупно</td><td class="n"><b>${R.strengthSets || 0}</b></td><td class="n">${secTot || '—'}</td><td class="n"><b>${anyWork ? '100 %' : '—'}</b></td><td colspan="2"></td></tr></tbody></table>
            <p class="doc-note">Серије главна = серије вјежби којима је то главна група; помоћна = серије у којима група помаже (рачуна се ½). Удио = проценат укупног рада снаге у мјесецу.${anyWork ? '' : ' У овом мјесецу нема урађених серија вјежби снаге.'}</p></div>
          <div>${self.length || R.avg.sleep !== null ? `<table class="dt"><tbody>${self.map(([k, l, h]) => `<tr><td>${l} <span class="doc-hint">${h}</span></td><td class="n"><b>${fmtNum(R.avg[k], 1)}</b> / 5</td></tr>`).join('')}${R.avg.sleep !== null ? `<tr><td>Сан <span class="doc-hint">просјек по ноћи</span></td><td class="n"><b>${fmtNum(R.avg.sleep, 1)}</b> h</td></tr>` : ''}</tbody></table>` : '<p class="doc-note">Нема унесених оцјена енергије, бола, стреса и сна.</p>'}
            <table class="dt"><tbody>${R.minutes ? `<tr><td>Вријеме тренинга</td><td class="n"><b>${fmtNum(R.minutes / 60, 1)}</b> h</td></tr>` : ''}<tr><td>Пропуштено тренинга</td><td class="n"><b>${R.missed + R.skipped}</b></td></tr></tbody></table>
            <figure><figcaption>Одржани тренинзи по мјесецима</figcaption>${barChart(R.history.map((h) => ({ label: MONTHS[Number(h.ym.slice(5)) - 1].slice(0, 3), value: h.done, cls: h.ym === m ? '' : 'prev' })), { height: 130, label: 'Тренинзи по мјесецима' })}</figure></div>
        </div></section>

      ${C.minutes || CP.minutes ? `<section class="doc-sec doc-cardio"><h2>Кардио</h2>
        <div class="doc-two">
          <div><table class="dt"><tbody>
            <tr><td>Тренинга са кардиом</td><td class="n"><b>${C.sessions}</b></td></tr>
            <tr><td>Укупно вријеме ${cDelta(C.minutes, CP.minutes, 'мин')}</td><td class="n"><b>${C.minutes}</b> мин</td></tr>
            ${C.km || CP.km ? `<tr><td>Удаљеност ${cDelta(C.km, CP.km, 'km', 1)}</td><td class="n"><b>${fmtNum(C.km, 1)}</b> km</td></tr>` : ''}
            ${C.avgHr ? `<tr><td>Просјечни пулс${hrmax ? ` <span class="doc-hint">процијењени макс. ${hrmax}</span>` : ''}</td><td class="n"><b>${C.avgHr}</b> отк/мин</td></tr>` : ''}
          </tbody></table>
          ${C.byEx.length ? `<table class="dt dt-cardio"><thead><tr><th>Врста кардија</th><th class="n">Мин</th><th class="n">km</th><th class="n">Брзина<span class="doc-hint">km/h</span></th><th class="n">Темпо<span class="doc-hint">мин/km</span></th><th class="n">Пулс</th></tr></thead><tbody>
            ${C.byEx.map((b) => `<tr><td><b>${esc(cName(b.exerciseId))}</b> <span class="doc-hint">${b.sessions}× </span></td><td class="n">${b.minutes} ${minDelta(b)}</td><td class="n">${b.km ? fmtNum(b.km, 1) : '—'}</td><td class="n"><b>${b.speedKmh ? fmtNum(b.speedKmh, 1) : '—'}</b> ${spDelta(b)}</td><td class="n">${fmtPace(b.paceMinKm)}</td><td class="n">${b.avgHr || '—'}</td></tr>`).join('')}</tbody></table>
            <p class="doc-note">Брзина и темпо рачунају се из унесеног времена и удаљености. Поређење (+/− минута, брже/спорије) је у односу на исту врсту кардија прошлог мјесеца.</p>` : ''}</div>
          <div><figure><figcaption>Минуте по зонама пулса</figcaption>${barChart(ZONES.map((Z, i) => ({ label: 'зона ' + Z.z, value: C.zones[i] })), { height: 130, label: 'Минуте по зонама пулса' })}</figure>
            <p class="doc-note">${ZONES.map((Z, i) => { const r = zoneRange(Z.z, hrmax); return `зона ${Z.z} (${Z.name.toLowerCase()})${r ? ' ' + r.lo + '–' + r.hi : ''}${zTot ? ' — ' + Math.round((C.zones[i] / zTot) * 100) + ' %' : ''}`; }).join(' · ')}${C.noZone ? ` · без зоне: ${C.noZone} мин` : ''}</p></div>
        </div></section>` : ''}

      <section class="doc-sec doc-comment" id="cmout">${st.comment[ckey] ? `<h2>Коментар тренера</h2><p>${esc(st.comment[ckey]).replace(/\n/g, '<br>')}</p>` : ''}</section>

      <footer class="doc-foot">Процјене (максимум снаге, % масти) израчунате су по стандардним формулама и служе за праћење напретка. Извјештај није медицински налаз.${hasFig ? ' 3Д модел: Z-Anatomy (CC BY-SA 4.0).' : ''} · Израђено ${fmtDate(day)}</footer>
    </article></div>`;

  const figReady = hasFig ? drawFigure(main.querySelector('#docfig'), figPct, figSets, figKg, figMain) : Promise.resolve();
  main.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(Number(b.dataset.m))));
  const cm = main.querySelector('#cm');
  cm.oninput = () => { st.comment[ckey] = cm.value; main.querySelector('#cmout').innerHTML = cm.value.trim() ? `<h2>Коментар тренера</h2><p>${esc(cm.value).replace(/\n/g, '<br>')}</p>` : ''; };
  main.querySelector('#print').onclick = async () => { const pb = main.querySelector('#print'); pb.disabled = true; pb.textContent = 'Припремам слику тијела…'; await figReady; pb.disabled = false; pb.textContent = 'Сачувај као PDF / Штампај'; const t = document.title; document.title = `Mjesecni izvjestaj ${c.firstName} ${c.lastName} ${m}`; window.print(); setTimeout(() => { document.title = t; }, 1000); };
}

// 3Д слика тијела (напријед/позади) са ознакама процента по партији
async function drawFigure(box, pct, sets = {}, kg = {}, main = {}) {
  try {
    const { renderProgressFigure } = await import('../../body/progressfig.js');
    const F = await renderProgressFigure(pct, { w: 280, h: 500, sets });
    if (!box.isConnected) return;
    const M = 190, W = F.w + 2 * M, H = F.h;
    const view = (v, title) => {
      const cols = { L: [], R: [] }; let maxY = H;
      v.anchors.forEach((a) => cols[a.x < F.w / 2 ? 'L' : 'R'].push(a));
      const out = [];
      for (const [k, arr] of Object.entries(cols)) {
        arr.sort((p, q) => p.y - q.y); let last = -1e9;
        for (const a of arr) {
          // ознаке за све групе; група без рада: „0 %“
          const y = Math.max(a.y, last + 80); last = y; maxY = Math.max(maxY, y + 50);
          const v2 = pct[a.cat], on = sets[a.cat] > 0;
          const t = on && v2 !== null ? fmtNum(v2, v2 < 1 ? 1 : 0) + ' %' : '0 %';
          const t2 = kg[a.cat] ? 'макс. ' + fmtNum(kg[a.cat], 1) + ' kg' : on && !main[a.cat] ? 'као помоћна' : on ? '' : 'без рада';
          const tx = k === 'L' ? M - 12 : M + F.w + 12, anc = k === 'L' ? 'end' : 'start';
          out.push(`<line x1="${M + a.x}" y1="${a.y}" x2="${k === 'L' ? M - 6 : M + F.w + 6}" y2="${y - 6}" class="ld"/><circle cx="${M + a.x}" cy="${a.y}" r="4" class="dot"/>
            <text x="${tx}" y="${y - 10}" text-anchor="${anc}" class="cat${on ? '' : ' off'}">${a.cat}</text><text x="${tx}" y="${y + 16}" text-anchor="${anc}" class="pc${on ? '' : ' off'}">${t}</text>${t2 ? `<text x="${tx}" y="${y + 40}" text-anchor="${anc}" class="kg">${t2}</text>` : ''}`);
        }
      }
      return `<figure><svg viewBox="0 0 ${W} ${maxY + 34}" role="img" aria-label="${title}"><image href="${v.url}" x="${M}" y="0" width="${F.w}" height="${F.h}"/>${out.join('')}<text x="${W / 2}" y="${maxY + 26}" text-anchor="middle" class="vt">${title}</text></svg></figure>`;
    };
    box.innerHTML = view(F.front, 'Напријед') + view(F.back, 'Позади');
  } catch (e) {
    console.error('3Д слика тијела', e);
    box.innerHTML = '<p class="doc-note">3Д модел тијела није могао да се учита на овом уређају; проценти и килаже су у табели испод.</p>';
  }
}
