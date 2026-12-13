// Картони клијената: списак са кључним показатељима и картон сваког клијента —
// мјерења по групама (почетно, посљедње, промјена, по мјесецима), снага и мјесечни напредак.
import { repo, save, toast, openModal, closeModal, fullName, initials } from '../core.js';
import { esc, fmtDate, fmtNum, parseNum, today, isValidDate, MONTHS, normSearch, fmtInt } from '../../lib/util.js';
import { PARAM, paramSeries } from '../../domain/findings.js';
import { ageAt } from '../../domain/assessment.js';
import { dossierRows, monthlyProgress, strengthByMonth, mainKey, planMeasurementImport } from '../../domain/dossier.js';
import { clientForm } from './clients.js';

const SEX = { m: 'мушки', f: 'женски' };
const VERD = { better: 'up', worse: 'down', same: 'same', neutral: '' };
const ymLabel = (k) => `${MONTHS[Number(k.slice(5)) - 1].slice(0, 3)} ${k.slice(2, 4)}`;
const ymLong = (k) => `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}.`;
const dec = (unit) => (unit === 'kcal' || unit === 'Ω' || unit === 'год.' || unit === 'ниво' ? 0 : unit === '' ? 3 : 1);
const sign = (d, n = 1) => (d === null || d === undefined ? '—' : (d > 0 ? '+' : d < 0 ? '−' : '±') + fmtNum(Math.abs(d), n));
const deltaHtml = (d, verdict, unit) => (d === null ? '<span class="muted">—</span>' : `<b class="${VERD[verdict] || ''}">${sign(d, dec(unit))}</b>`);

/* ------------------------------------------------------------------ */
/* Списак                                                              */
/* ------------------------------------------------------------------ */
const st = { q: '' };

export async function render(main) {
  const [clients, findings, sessions] = await Promise.all([repo.listClients(), repo.listFindings(), repo.listSessions()]);
  const byClient = new Map();
  for (const f of findings) { if (!byClient.has(f.clientId)) byClient.set(f.clientId, []); byClient.get(f.clientId).push(f); }
  const m0 = today().slice(0, 7);
  const doneThisMonth = new Map();
  for (const s of sessions) if (s.status === 'done' && s.date.slice(0, 7) === m0) doneThisMonth.set(s.clientId, (doneThisMonth.get(s.clientId) || 0) + 1);
  const cell = (series, pid) => {
    const k = mainKey(series, pid); if (!k) return '<td class="r muted">—</td>';
    const pts = series.get(k), a = pts[0], b = pts[pts.length - 1], u = PARAM[pid]?.unit || '';
    return `<td class="r num"><b>${fmtNum(b.value, 1)}</b> <span class="small muted">${esc(u)}</span>${pts.length > 1 ? `<div class="small">${sign(b.value - a.value)} од почетка</div>` : ''}</td>`;
  };
  // кратко за телефон: „72,4 кг (−1,2)“
  const short = (series, pid, lbl) => {
    const k = mainKey(series, pid); if (!k) return '';
    const pts = series.get(k), a = pts[0], b = pts[pts.length - 1], u = PARAM[pid]?.unit || '';
    return `${lbl} <strong>${fmtNum(b.value, 1)}</strong>&nbsp;${esc(u)}${pts.length > 1 ? ` (${sign(b.value - a.value)})` : ''}`;
  };
  const list = clients.filter((c) => !st.q || normSearch(`${c.firstName} ${c.lastName}`).includes(normSearch(st.q)));
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Евиденција</div><h1>Картони клијената</h1></div>
      <label class="btn" style="cursor:pointer" title="Датотека са мјерењима: повезује се са клијентом по имену и презимену, без дуплирања">Увоз мјерења (JSON)<input type="file" accept=".json,application/json" data-mimp hidden></label></div>
    <p class="muted small">Прецизни подаци о сваком клијенту на једном мјесту: сва мјерења разврстана по групама, почетна и посљедња вриједност, промјена и стање по мјесецима, снага и мјесечни напредак.</p>
    <div class="card"><div class="pad toolbar"><input class="inp" id="kq" placeholder="Претрага клијента…" value="${esc(st.q)}" style="max-width:360px"></div>
    ${list.length ? `<div class="wide-only tscroll"><table class="tbl"><thead><tr><th>Клијент</th><th>Посљедње мјерење</th><th class="r">Маса</th><th class="r">Тјелесна маст</th><th class="r">Скелетни мишићи (SMM)</th><th class="r">Тренинга овај мј.</th></tr></thead><tbody>
      ${list.map((c) => {
        const fs = byClient.get(c.id) || [], series = paramSeries(fs);
        const lastF = fs.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
        return `<tr class="click" data-go="${c.id}"><td><div class="row" style="gap:10px;flex-wrap:nowrap"><div class="ava">${esc(initials(c))}</div><b>${esc(fullName(c))}</b></div></td>
          <td class="num">${lastF ? fmtDate(lastF.date) : '<span class="muted">нема</span>'}<div class="small muted">${fs.length} ${fs.length === 1 ? 'мјерење' : 'мјерења'}</div></td>
          ${cell(series, 'tezina')}${cell(series, 'mast')}${cell(series, 'misici')}
          <td class="r num">${doneThisMonth.get(c.id) || 0}</td></tr>`;
      }).join('')}</tbody></table></div>
      <div class="cards list">${list.map((c) => {
        const fs = byClient.get(c.id) || [], series = paramSeries(fs);
        const lastF = fs.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
        const vals = [short(series, 'tezina', 'Маса'), short(series, 'mast', 'Маст'), short(series, 'misici', 'SMM')].filter(Boolean).join(' · ');
        return `<a class="litem" href="#/karton/${c.id}"><div class="ava">${esc(initials(c))}</div><div class="grow"><b>${esc(fullName(c))}</b>
          <small>${lastF ? 'Мјерење ' + fmtDate(lastF.date) + ' · ' + fs.length + ' укупно' : 'Још нема мјерења'} · тренинга овај мј.: ${doneThisMonth.get(c.id) || 0}</small>${vals ? `<small style="display:block;margin-top:2px">${vals}</small>` : ''}</div></a>`;
      }).join('')}</div>` : '<p class="empty">Нема клијената.</p>'}</div></div>`;
  const q = main.querySelector('#kq');
  q.oninput = () => { st.q = q.value; const pos = q.selectionStart; render(main).then(() => { const n = main.querySelector('#kq'); n.focus(); n.setSelectionRange(pos, pos); }); };
  main.querySelectorAll('[data-go]').forEach((r) => (r.onclick = () => { location.hash = `#/karton/${r.dataset.go}`; }));
  main.querySelector('[data-mimp]').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    let obj; try { obj = JSON.parse(await file.text()); } catch { toast('Датотека није исправан JSON.'); return; }
    const [all, allF] = await Promise.all([repo.listClients({ includeArchived: true }), repo.listFindings()]);
    importDialog(planMeasurementImport(obj, all, allF), () => render(main));
  };
}

function importDialog(plan, done) {
  const n = plan.items.reduce((a, it) => a + it.add.length, 0);
  const m = openModal({
    title: 'Увоз мјерења',
    body: `<div class="stack">${plan.errors.length ? `<div class="banner bad"><div>${plan.errors.map(esc).join('<br>')}</div></div>` : ''}
      ${plan.items.map((it) => `<div class="card pad"><b>${esc(it.name)}</b> — ${it.existing ? 'постојећи клијент' : '<span class="chip warn">нови клијент</span>'}
        <div class="small">Нових мјерења: <b>${it.add.length}</b>${it.skip ? ` · већ унесено (прескаче се): ${it.skip}` : ''}${Object.keys(it.clientPatch).length && it.existing ? ` · допуњава празна поља: ${Object.keys(it.clientPatch).map((k) => ({ sex: 'пол', heightCm: 'висина', birthDate: 'датум рођења' })[k]).join(', ')}` : ''}</div>
        ${it.add.map((f) => `<div class="small muted">${fmtDate(f.date)} · ${esc(f.title || 'мјерење')} · ${f.values.length} вриједности</div>`).join('')}</div>`).join('') || '<p class="muted">Нема шта да се увезе.</p>'}
      <p class="small muted">Клијент се препознаје по имену и презимену. Постојећи подаци се не мијењају; поновни увоз исте датотеке не прави дупликате.</p></div>`,
    foot: `<button class="btn" data-close>Одустани</button><button class="btn primary" id="mok" ${n || plan.items.some((it) => !it.existing) ? '' : 'disabled'}>Увези</button>`,
  });
  m.querySelector('#mok').onclick = async () => {
    const ok = await save(async () => {
      for (const it of plan.items) {
        let id = it.existing?.id;
        if (!id) id = (await repo.saveClient(it.newClient)).id;
        else if (Object.keys(it.clientPatch).length) await repo.saveClient({ id, ...it.clientPatch });
        for (const f of it.add) await repo.saveFinding({ clientId: id, ...f });
      }
      return true;
    });
    if (ok) { closeModal(); toast(`Увезено мјерења: ${n}.`); done(); }
  };
}

/* ------------------------------------------------------------------ */
/* Картон једног клијента                                              */
/* ------------------------------------------------------------------ */
export async function renderCard(main, [id]) {
  const c = await repo.getClient(id);
  if (!c) { main.innerHTML = '<div class="wrap"><p class="empty card">Клијент није пронађен.</p></div>'; return; }
  main.innerHTML = `<div class="wrap"><a href="#/kartoni" class="muted" style="text-decoration:none">← Сви картони</a><div id="kroot"></div></div>`;
  await renderDossier(main.querySelector('#kroot'), c, { standalone: true });
}

export async function renderDossier(root, c0, { standalone = false } = {}) {
  const c = await repo.getClient(c0.id);
  const re = () => renderDossier(root, c0, { standalone });
  const [findings, sessions, sets, exMap] = await Promise.all([repo.listFindings({ clientId: c.id }), repo.listSessions({ clientId: c.id }), repo.listSets({ clientId: c.id }), repo.exerciseMap()]);
  const day = today();
  const groups = dossierRows(findings, { goal: c.goal });
  const series = paramSeries(findings);
  const age = ageAt(c.birthDate, day);

  // мјесеци са мјерењима (до 12 посљедњих) — колоне табела
  const fMonths = [...new Set(findings.map((f) => f.date.slice(0, 7)))].sort().slice(-12);
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const str = strengthByMonth(sets, byId);
  const sMonths = [...new Set([...str.values()].flatMap((o) => Object.keys(o)))].sort().slice(-12);
  const mp = monthlyProgress({ findings, sessions, sets, exMap, months: 12, today: day });
  const firstActive = mp.rows.findLastIndex((r) => r.done || r.setsDone || Object.keys(r.body).length);
  const mRows = firstActive >= 0 ? mp.rows.slice(0, firstActive + 1) : [];

  // плочице: посљедња вриједност, промјена од почетка и у односу на прошли мјесец
  const tile = (pid, label) => {
    const k = mainKey(series, pid); if (!k) return '';
    const pts = series.get(k), a = pts[0], b = pts[pts.length - 1];
    const prevM = pts.filter((x) => x.date.slice(0, 7) < b.date.slice(0, 7)).pop();
    const row = groups.flatMap((g) => g.rows).find((r) => r.key === k);
    const u = PARAM[pid]?.unit || '';
    return `<div class="c"><div class="lbl">${esc(label)}</div><div class="v num">${fmtNum(b.value, dec(u))} <span class="small muted">${esc(u)}</span></div>
      <div class="small muted">${fmtDate(b.date)}</div>
      ${pts.length > 1 ? `<div class="small">од почетка ${deltaHtml(b.value - a.value, row?.verdict, u)}${prevM ? ` · од прошлог мј. <b>${sign(b.value - prevM.value, dec(u))}</b>` : ''}</div>` : '<div class="small muted">прво мјерење</div>'}</div>`;
  };
  const tiles = [tile('tezina', 'Тјелесна маса'), tile('mast', 'Тјелесна маст'), tile('misici', 'Скелетни мишићи (SMM)'), tile('visceralna', 'Висцерална маст'), tile('struk', 'Обим струка')].join('');

  const groupHtml = (g) => `<section class="card"><div class="pad" style="padding-bottom:6px"><h3>${esc(g.name)}</h3></div>
    <div class="tscroll"><table class="tbl"><thead><tr><th>Параметар</th><th class="r">Почетно</th><th class="r">Посљедње</th><th class="r">Промјена</th>${fMonths.map((m) => `<th class="r mcol">${ymLabel(m)}</th>`).join('')}</tr></thead><tbody>
    ${g.rows.map((r) => `<tr><td>${esc(r.name)} <span class="small muted">${esc(r.unit)}</span></td>
      <td class="r num">${fmtNum(r.first.value, dec(r.unit))}<div class="small muted">${fmtDate(r.first.date)}</div></td>
      <td class="r num"><b>${fmtNum(r.last.value, dec(r.unit))}</b><div class="small muted">${r.n > 1 ? fmtDate(r.last.date) : ''}</div></td>
      <td class="r num">${deltaHtml(r.delta, r.verdict, r.unit)}</td>
      ${fMonths.map((m) => `<td class="r num mcol">${r.monthly[m] !== undefined ? fmtNum(r.monthly[m], dec(r.unit)) : '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div></section>`;

  const strRows = [...str.entries()].map(([exId, o]) => {
    const ms = Object.keys(o).sort();
    return { ex: exMap.get(exId), exId, first: o[ms[0]], firstM: ms[0], best: Math.max(...Object.values(o)), last: o[ms[ms.length - 1]], n: ms.length, o };
  }).filter((r) => r.ex).sort((a, b) => b.n - a.n || a.ex.name.localeCompare(b.ex.name)).slice(0, 15);
  const strengthHtml = strRows.length ? `<section class="card"><div class="pad" style="padding-bottom:6px"><h3>Снага — процијењени 1RM (kg)</h3><p class="small muted">Најбоља серија у мјесецу по Epley формули (до 15 понављања). Промјена = најбољи наспрам првог мјесеца.</p></div>
    <div class="tscroll"><table class="tbl"><thead><tr><th>Вјежба</th><th class="r">Први мј.</th><th class="r">Најбоље</th><th class="r">Промјена</th>${sMonths.map((m) => `<th class="r mcol">${ymLabel(m)}</th>`).join('')}</tr></thead><tbody>
    ${strRows.map((r) => `<tr><td>${esc(r.ex.name)}</td><td class="r num">${fmtNum(r.first, 1)}<div class="small muted">${ymLabel(r.firstM)}</div></td><td class="r num"><b>${fmtNum(r.best, 1)}</b></td>
      <td class="r num">${r.n > 1 ? `<b class="${r.best > r.first ? 'up' : 'same'}">${sign(r.best - r.first)}</b> <span class="small muted">(${sign(((r.best - r.first) / r.first) * 100, 0)} %)</span>` : '<span class="muted">—</span>'}</td>
      ${sMonths.map((m) => `<td class="r num mcol">${r.o[m] ? fmtNum(r.o[m], 1) : '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div></section>` : '';

  const bd = (b, p) => { const x = b[p]; if (!x) return '<span class="muted">—</span>'; const dir = p === 'mast' ? -1 : p === 'misici' ? 1 : 0; const cls = x.delta === null || Math.abs(x.delta) < 0.05 || !dir ? '' : x.delta * dir > 0 ? 'up' : 'down'; return `${fmtNum(x.value, 1)}<div class="small ${cls}">${x.delta === null ? '' : sign(x.delta)}</div>`; };
  const monthHtml = mRows.length ? `<section class="card"><div class="pad" style="padding-bottom:6px"><h3>Напредак по мјесецима</h3><p class="small muted">Промјене тијела у односу на посљедње мјерење прије тог мјесеца. Рекорди = вјежбе код којих је оборен ранији најбољи 1RM.</p></div>
    <p class="small muted phone-only" style="padding:0 14px 6px">↔ Табела је шира од екрана — повуци је прстом лијево-десно.</p><div class="tscroll"><table class="tbl tsticky"><thead><tr><th>Мјесец</th><th class="r">Тренинзи</th><th class="r">Серије</th><th class="r">Обим (kg)</th><th class="r">Маса</th><th class="r">Маст</th><th class="r">Мишићи (SMM)</th><th class="r">Рекорди</th>${mp.mainLifts.filter((id) => exMap.get(id)).map((id) => `<th class="r">${esc(exMap.get(id).name)}</th>`).join('')}</tr></thead><tbody>
    ${mRows.map((r) => `<tr><td><b>${ymLong(r.ym)}</b></td><td class="r num">${r.done}${r.missed || r.skipped ? `<div class="small down">пропуштено ${r.missed + r.skipped}</div>` : ''}</td><td class="r num">${r.setsDone || '—'}</td><td class="r num">${r.volume ? fmtInt(r.volume) : '—'}</td>
      <td class="r num">${bd(r.body, 'tezina')}</td><td class="r num">${bd(r.body, 'mast')}</td><td class="r num">${bd(r.body, 'misici')}</td><td class="r num">${r.prs ? `<b class="up">🏆 ${r.prs}</b>` : '—'}</td>
      ${mp.mainLifts.filter((id) => exMap.get(id)).map((id) => { const l = r.lifts.find((x) => x.exerciseId === id); return `<td class="r num">${l ? `${fmtNum(l.e1, 1)}${l.delta !== null ? `<div class="small ${l.delta > 0.01 ? 'up' : l.delta < -0.01 ? 'down' : 'same'}">${sign(l.delta)}</div>` : ''}` : '<span class="muted">·</span>'}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div></section>` : '';

  root.innerHTML = `<div class="stack" style="gap:14px">
    <div class="card pad"><div class="row" style="gap:16px">
      ${standalone ? `<div class="ava big">${esc(initials(c))}</div>` : ''}
      <div style="flex:1 1 260px;min-width:0">${standalone ? `<div class="eyebrow">Картон клијента</div><h1>${esc(fullName(c))}</h1>` : '<h3>Картон клијента</h3>'}
        <div class="row small muted" style="gap:14px"><span>Пол: <b style="color:var(--fg)">${SEX[c.sex] || '—'}</b></span><span>Старост: <b style="color:var(--fg)">${age !== null ? age + ' год.' : '—'}</b>${!c.birthDate ? ' (унесите датум рођења)' : ''}</span><span>Висина: <b style="color:var(--fg)">${c.heightCm ? fmtNum(c.heightCm) + ' cm' : '—'}</b></span><span>Циљ: <b style="color:var(--fg)">${esc(c.goal || '—')}</b></span><span>Почетак: ${fmtDate(c.startDate)}</span><span>Мјерења: <b style="color:var(--fg)">${findings.length}</b></span><span>Урађених тренинга: <b style="color:var(--fg)">${sessions.filter((s) => s.status === 'done').length}</b></span></div></div>
      <div class="row"><button class="btn primary" data-scale>+ Мјерење са ваге</button><a class="btn" href="#/klijent/${c.id}/nalazi">Остала мјерења и налази</a>${standalone ? `<a class="btn" href="#/klijent/${c.id}">Профил</a>` : ''}<button class="btn" data-edit>Лични подаци</button><a class="btn" href="#/mjesecni/${c.id}">Мјесечни извјештај (PDF)</a></div>
    </div></div>
    ${tiles ? `<div class="cmp">${tiles}</div>` : ''}
    ${groups.length ? groups.map(groupHtml).join('') : '<p class="empty card">Још нема мјерења. Додајте мјерење са ваге или налаз.</p>'}
    ${strengthHtml}
    ${monthHtml}
  </div>`;
  root.querySelector('[data-scale]').onclick = () => scaleDialog(c, re);
  root.querySelector('[data-edit]').onclick = () => clientForm(c, re);
}

/* ------------------------------------------------------------------ */
/* Унос мјерења са ваге за анализу састава тијела (Tanita, InBody…)     */
/* ------------------------------------------------------------------ */
export const SCALE_FIELDS = ['tezina', 'bmi', 'mast', 'masaMasti', 'lbm', 'misici', 'misiciPct', 'pmm', 'vodaKg', 'voda', 'kosti', 'visceralna', 'bmrIzmj', 'metStarost', 'impedanca'];
const SCALE_HINT = { lbm: 'FFM — безмасна маса', misici: 'SMM — скелетни мишићи', misiciPct: 'SMM % тјелесне масе', pmm: 'PMM — укупни мишићи', voda: '% тјелесне масе', bmi: 'празно = из висине' };

function scaleDialog(c, onSaved) {
  const m = openModal({
    title: 'Мјерење са ваге (састав тијела)', wide: true,
    body: `<div class="stack"><div class="fgrid">
      <div class="field"><label for="sd">Датум</label><input id="sd" class="inp" type="date" value="${today()}"></div>
      <div class="field"><label for="sv">Вага / уређај</label><input id="sv" class="inp" value="Tanita" placeholder="нпр. Tanita DC-430, InBody 270"></div></div>
      <p class="small muted">Унесите само оно што вага исписује. Празна поља се не чувају. BMI се рачуна из висине клијента ако није унесен.</p>
      <div class="fgrid">${SCALE_FIELDS.map((pid) => `<div class="field"><label for="sf-${pid}">${esc(PARAM[pid].name)} <span class="muted">(${esc(PARAM[pid].unit)})</span></label><input id="sf-${pid}" data-p="${pid}" class="inp num" inputmode="decimal" placeholder="${esc(SCALE_HINT[pid] || '')}"></div>`).join('')}</div>
      <div class="field"><label for="sn">Напомена</label><input id="sn" class="inp" placeholder="нпр. ујутру, наташте"></div>
      <div class="err" id="serr"></div></div>`,
    foot: '<button class="btn" data-close>Одустани</button><button class="btn primary" id="sok">Сачувај мјерење</button>',
  });
  m.querySelector('#sok').onclick = async () => {
    const date = m.querySelector('#sd').value, err = m.querySelector('#serr');
    if (!isValidDate(date)) { err.textContent = 'Неисправан датум.'; return; }
    const values = [];
    for (const inp of m.querySelectorAll('[data-p]')) {
      const v = parseNum(inp.value);
      if (v === null) continue;
      if (Number.isNaN(v)) { err.textContent = `${PARAM[inp.dataset.p].name}: унесите број.`; inp.focus(); return; }
      values.push({ paramId: inp.dataset.p, name: PARAM[inp.dataset.p].name, unit: PARAM[inp.dataset.p].unit, value: v });
    }
    if (!values.length) { err.textContent = 'Унесите бар једну вриједност.'; return; }
    const w = values.find((v) => v.paramId === 'tezina');
    if (w && c.heightCm && !values.some((v) => v.paramId === 'bmi')) values.push({ paramId: 'bmi', name: PARAM.bmi.name, unit: PARAM.bmi.unit, value: Math.round((w.value / (c.heightCm / 100) ** 2) * 10) / 10, computed: 1 });
    const dev = m.querySelector('#sv').value.trim();
    const ok = await save(() => repo.saveFinding({ clientId: c.id, date, kind: 'body', title: dev ? `Вага: ${dev}` : 'Мјерење са ваге', values, note: m.querySelector('#sn').value.trim() }));
    if (ok) { closeModal(); toast('Мјерење је сачувано у картону.'); onSaved(); }
  };
}
