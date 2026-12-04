// „ПОСНО & ФИТ“: седмодневни посни планови (жене/мушкарци), кувар са рецептима (стандардна и већа
// порција), едукативни водич и страница за штампу/PDF за клијента.
import { repo, openModal, fullName } from '../core.js';
import { esc, fmtNum, normSearch, today, fmtDate } from '../../lib/util.js';
import {
  RECIPES, RECIPE, PF_CHAPTERS, PF_CHAPTER, PF_FAST, PORTION, WEEK_PLANS, WEEK_PLAN, PLAN_RULES, PLAN_FASTING, PLAN_WARN,
  HYDRATION, KCAL_ADJUST, PF_DRINKS, PF_GUIDE, suggestWeekPlan, shoppingList,
} from '../../data/posno-fit.js';
import { PF_GROUPS, PF_FREQ, PF_AT_HOME, PF_SHOP_TIPS, calcShopping, fmtQty, okWithoutOil } from '../../data/pf-kalkulator.js';

const st = { sub: 'plan', plan: 'pf-z', ch: '', fast: '', q: '', open: null };
const n0 = (v) => fmtNum(Math.round(v), 0);
const n1 = (v) => fmtNum(v, Number.isInteger(v) ? 0 : 1);
const fastChip = (f) => `<span class="chip ${PF_FAST[f][2]}" title="${esc(PF_FAST[f][1])}">${PF_FAST[f][0]}</span>`;
const macroStr = (r, i) => `${n0(r.m[0][i])} kcal · П ${n1(r.m[1][i])} g · УХ ${n1(r.m[2][i])} g · М ${n1(r.m[3][i])} g`;
const totStr = (t) => `${n0(t.kcal)} kcal · П ${n0(t.p)} g · УХ ${n0(t.c)} g · М ${n0(t.f)} g · влакна ${n0(t.fib)} g`;

/* -------------------- рецепт -------------------- */
export function recipeHtml(r, { print = false } = {}) {
  const ingr = r.batch
    ? `<table class="tbl"><thead><tr><th>Састојци (за ${r.serv} ${r.serv < 5 ? 'порције' : 'порција'})</th><th class="r">Количина</th></tr></thead><tbody>
        ${r.batch.map(([n, q, u]) => `<tr><td>${esc(n)}</td><td class="r num">${q == null ? '' : n1(q) + ' ' + u}</td></tr>`).join('')}</tbody></table>
        <p class="small muted">Подијелити на ${r.serv} једнаких дијелова. Стандардна порција = ${esc(r.unit[0])}, већа = ${esc(r.unit[1])}.</p>`
    : `<table class="tbl"><thead><tr><th>Састојак</th><th class="r">Стандардна</th><th class="r">Већа</th></tr></thead><tbody>
        ${r.std.map(([n, q, u], i) => { const b = r.big[i]; return `<tr><td>${esc(n)}</td><td class="r num">${q == null ? '' : n1(q) + ' ' + u}</td><td class="r num">${b && b[1] != null ? n1(b[1]) + ' ' + b[2] : ''}</td></tr>`; }).join('')}</tbody></table>`;
  return `<div class="stack" style="gap:10px">
    <div class="chips"><span class="chip accent">${esc(r.code)}</span>${fastChip(r.fast)}<span class="chip muted">${r.min} мин</span><span class="chip muted">${esc(PF_CHAPTER[r.ch])}</span></div>
    <div class="tscroll">${ingr}</div>
    <div><div class="lbl">Припрема</div><p>${esc(r.prep)}</p></div>
    <div class="tscroll"><table class="tbl"><thead><tr><th>По порцији</th><th class="r">kcal</th><th class="r">Протеини</th><th class="r">УХ</th><th class="r">Масти</th><th class="r">Влакна</th></tr></thead><tbody>
      ${[0, 1].map((i) => `<tr><td>${i ? 'већа' : 'стандардна'}</td>${r.m.map((v, k) => `<td class="r num">${k ? n1(v[i]) + ' g' : n0(v[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${r.tip ? `<p class="small"><b>Савјет:</b> ${esc(r.tip)}</p>` : ''}${print ? '' : ''}</div>`;
}

export function openRecipe(code) {
  const r = RECIPE[code]; if (!r) return;
  openModal({ title: r.name, body: recipeHtml(r), wide: true, foot: '<button class="btn" data-close>Затвори</button>' });
}

/* -------------------- седмични план -------------------- */
export function weekPlanHtml(plan, { print = false } = {}) {
  return `<div class="stack" style="gap:10px">${plan.days.filter((d) => d.meals.length).map((d) => `<section class="card pad pf-day" style="background:var(--surface-2)">
    <div class="row between" style="align-items:flex-start;gap:8px"><div><h3 style="margin:0">${esc(d.day)}</h3>${d.type ? `<span class="chip ${d.fish ? 'warn' : 'muted'}">${esc(d.type)}</span>` : ''}</div>
      <div class="small muted" style="text-align:right">${totStr(d.tot)}</div></div>
    <div class="tscroll"><table class="tbl"><tbody>${d.meals.filter((m) => RECIPE[m[1]]).map(([slot, code, size]) => { const r = RECIPE[code]; const i = size === 'big' ? 1 : 0; return `<tr>
      <td class="small muted" style="width:120px">${esc(slot)}</td>
      <td><span class="chip accent" style="margin-right:6px">${esc(code)}</span>${print ? `<b>${esc(r.name)}</b>` : `<button class="linkbtn" data-recipe="${code}"><b>${esc(r.name)}</b></button>`}</td>
      <td class="small" style="white-space:nowrap">${PORTION[size]}</td>
      <td class="r small muted" style="white-space:nowrap">${n0(r.m[0][i])} kcal · П ${n1(r.m[1][i])} g</td></tr>`; }).join('')}</tbody></table></div>
    <div class="small"><b>Додаци:</b> ${d.dodaci.length ? esc(d.dodaci.join('; ')) : 'без додатака'}${d.drink ? ` · <b>Напитак:</b> ${esc(d.drink)} (без шећера)` : ''}</div>
  </section>`).join('')}
  <div class="banner info small"><div><b>Дневни просјек:</b> ${totStr(plan.avg)} · циљ плана око ${fmtNum(plan.kcal, 0)} kcal и ${plan.protein[0]}–${plan.protein[1]} g протеина дневно.</div></div></div>`;
}

function rulesHtml() {
  return `<div><div class="lbl">Како се користи план</div><ul class="find">${PLAN_RULES.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
    <div><div class="lbl">Прилагођавање правилима поста</div><ul class="find">${PLAN_FASTING.map(([a, b]) => `<li><b>${esc(a)}:</b> ${esc(b)}</li>`).join('')}</ul></div>
    <div><div class="lbl">Хидратација</div><p class="small">${esc(HYDRATION)}</p>
      <div class="tscroll"><table class="tbl"><tbody>${PF_DRINKS.map(([n, d], i) => `<tr><td class="small muted">${esc(WEEK_PLANS[0].days[i].day)}</td><td><b>${esc(n)}</b></td><td class="small">${esc(d)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

/** Блок „прилагођено клијенту“: циљ kcal и протеини у односу на план */
export function fitHtml(plan, targetKcal, kg) {
  if (!(targetKcal > 0)) return '';
  const diff = Math.round(targetKcal - plan.kcal);
  const sug = suggestWeekPlan(targetKcal);
  const pr = kg ? [Math.round(kg * 1.6), Math.round(kg * 2.2)] : null;
  const abs = Math.abs(diff);
  const adv = abs < 120 ? 'План одговара циљу — користити га како јесте.'
    : diff > 0 ? `Додати око ${n0(abs)} kcal дневно: већа порција код 1–2 оброка или додаци (нпр. ${KCAL_ADJUST.filter(([, , k]) => k <= abs + 30).slice(0, 4).map(([n, g, k]) => `${n} ${g} g ≈ ${k} kcal`).join(', ')}).`
      : `Смањити око ${n0(abs)} kcal дневно: прво изоставити додатке и додато уље (5 g уља ≈ 45 kcal), затим мањи десерт; протеине и поврће задржати.`;
  return `<div class="banner ${abs < 120 ? 'ok' : 'warn'} small"><div><b>Клијент:</b> циљ ≈ ${n0(targetKcal)} kcal${pr ? `, протеини ${pr[0]}–${pr[1]} g (1,6–2,2 g/kg)` : ''}. План: ${fmtNum(plan.kcal, 0)} kcal, ${plan.protein[0]}–${plan.protein[1]} g протеина (разлика ${diff > 0 ? '+' : ''}${n0(diff)} kcal).<br>${esc(adv)}${sug && sug.plan.id !== plan.id ? ` Ближи циљу је „${esc(sug.plan.name)}“ (${fmtNum(sug.plan.kcal, 0)} kcal).` : ''}</div></div>`;
}

function shoppingHtml(plan) {
  const l = shoppingList(plan);
  return `<p class="small muted">Збир свих рецепата седмице за једну особу (без додатака, напитака и зачина). Количине су оквирне — провјерити залихе прије куповине.</p>
    <div class="tscroll"><table class="tbl"><thead><tr><th>Намирница</th><th class="r">Седмично</th></tr></thead><tbody>
    ${l.map((x) => `<tr><td>${esc(x.name)}</td><td class="r num">${x.qty >= 1000 && x.unit === 'g' ? fmtNum(x.qty / 1000, 2) + ' kg' : x.qty >= 1000 && x.unit === 'ml' ? fmtNum(x.qty / 1000, 2) + ' l' : n0(x.qty) + ' ' + x.unit}</td></tr>`).join('')}</tbody></table></div>`;
}

/* -------------------- картица у Исхрани -------------------- */
export async function renderTab(box, { clients = [], kg, tdee, cid } = {}) {
  const SUBS = [['plan', 'Седмични план'], ['recepti', `Рецепти (${RECIPES.length})`], ['kalk', 'Калкулатор намирница'], ['vodic', 'Водич']];
  const draw = () => {
    let body = '';
    if (st.sub === 'plan') {
      if (!WEEK_PLAN[st.plan]) st.plan = WEEK_PLANS[0].id;
      const plan = WEEK_PLAN[st.plan];
      const c = clients.find((x) => x.id === cid);
      body = `<div class="row between" style="flex-wrap:wrap;gap:8px"><div class="seg">${WEEK_PLANS.map((p) => `<button data-plan="${p.id}" class="${st.plan === p.id ? 'on' : ''}">${esc(p.own ? p.short : p.short[0].toUpperCase() + p.short.slice(1))} · ${fmtNum(p.kcal, 0)} kcal</button>`).join('')}</div>
        <div class="row"><button class="btn" data-shop>Листа за куповину</button><a class="btn primary" href="#/posno-stampa/${plan.id}${c ? '/' + c.id : ''}">Штампај / PDF за клијента</a></div></div>
        ${tdee ? fitHtml(plan, tdee, kg) : ''}
        <details class="card pad"><summary class="lbl" style="cursor:pointer">О плану: правила, пост на води, хидратација ▾</summary><div class="stack" style="margin-top:10px">${rulesHtml()}</div></details>
        ${weekPlanHtml(plan)}
        <p class="small muted">${esc(PLAN_WARN)}</p>`;
    } else if (st.sub === 'recepti') {
      const q = normSearch(st.q);
      const list = RECIPES.filter((r) => (!st.ch || r.ch === st.ch) && (!st.fast || r.fast === st.fast || (st.fast === 'voda' && r.fast === 'voda-ulje')) && (!q || normSearch(r.name + ' ' + (r.std || r.batch).map((x) => x[0]).join(' ')).includes(q)));
      body = `<section class="card pad stack">
          <div class="toolbar"><div class="grow field"><label for="pfq">Претрага (назив или намирница, ћирилица или латиница)</label><input id="pfq" class="inp" type="search" value="${esc(st.q)}" placeholder="нпр. сочиво / socivo" autocomplete="off"></div></div>
          <div class="chips"><button class="qchip ${!st.ch ? 'on' : ''}" data-ch="">Сва поглавља</button>${PF_CHAPTERS.map(([k, v]) => `<button class="qchip ${st.ch === k ? 'on' : ''}" data-ch="${k}">${esc(v)}</button>`).join('')}</div>
          <div class="chips"><button class="qchip ${!st.fast ? 'on' : ''}" data-fast="">Сви дани поста</button>${Object.entries(PF_FAST).map(([k, v]) => `<button class="qchip ${st.fast === k ? 'on' : ''}" data-fast="${k}">${esc(v[0])}</button>`).join('')}</div></section>
        ${list.map((r) => `<details class="card pad" ${st.open === r.code ? 'open' : ''} data-rc="${r.code}"><summary style="cursor:pointer;list-style:none"><div class="row between" style="gap:8px;align-items:flex-start"><div class="grow">
          <h3 style="margin:0"><span class="chip accent" style="margin-right:6px">${esc(r.code)}</span>${esc(r.name)}</h3>
          <div class="small muted" style="margin-top:4px">${fastChip(r.fast)} · ${r.min} мин · стандардна: ${macroStr(r, 0)}</div></div><span class="small muted">рецепт ▾</span></div></summary>
          <div style="margin-top:10px">${recipeHtml(r)}</div></details>`).join('') || '<p class="empty card">Нема рецепта за овај избор.</p>'}`;
    } else {
      body = PF_GUIDE.map((g) => `<details class="card pad"><summary style="cursor:pointer;list-style:none"><div class="row between"><h3 style="margin:0">${esc(g.t)}</h3><span class="small muted">▾</span></div></summary>
        <div class="stack" style="margin-top:10px">${g.table ? `<div class="tscroll"><table class="tbl"><thead><tr>${g.table.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${g.table.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
        <ul class="find">${g.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div></details>`).join('')
        + `<section class="card pad"><h3>Корекција енергије — додатна количина намирнице</h3><div class="tscroll"><table class="tbl"><thead><tr><th>Намирница</th><th class="r">Количина</th><th class="r">Енергија</th></tr></thead><tbody>${KCAL_ADJUST.map(([n, g, k]) => `<tr><td>${esc(n)}</td><td class="r num">${g} g</td><td class="r num">${k} kcal</td></tr>`).join('')}</tbody></table></div></section>`;
    }
    box.innerHTML = `<div class="banner info small"><div><b>ПОСНО & ФИТ</b> — посни кувар: ${RECIPES.length} рецепата са стандардном и већом порцијом, седмодневни планови за жене и мушкарце, калкулатор намирница и водич за исхрану током поста уз тренинг.</div></div>
      <nav class="seg">${SUBS.map(([k, v]) => `<button data-sub="${k}" class="${st.sub === k ? 'on' : ''}">${v}</button>`).join('')}</nav>
      <div class="stack">${body}</div>`;
    bind();
  };
  const bind = () => {
    box.querySelectorAll('[data-sub]').forEach((b) => (b.onclick = () => { if (b.dataset.sub === 'kalk') { location.hash = '#/posno-kalkulator'; return; } st.sub = b.dataset.sub; draw(); }));
    box.querySelectorAll('[data-plan]').forEach((b) => (b.onclick = () => { st.plan = b.dataset.plan; draw(); }));
    box.querySelectorAll('[data-recipe]').forEach((b) => (b.onclick = () => openRecipe(b.dataset.recipe)));
    box.querySelectorAll('[data-ch]').forEach((b) => (b.onclick = () => { st.ch = b.dataset.ch; draw(); }));
    box.querySelectorAll('[data-fast]').forEach((b) => (b.onclick = () => { st.fast = b.dataset.fast; draw(); }));
    box.querySelectorAll('[data-rc]').forEach((d) => d.addEventListener('toggle', () => { if (d.open) st.open = d.dataset.rc; }));
    const sh = box.querySelector('[data-shop]'); if (sh) sh.onclick = () => openModal({ title: `Листа за куповину — ${WEEK_PLAN[st.plan].name}`, body: shoppingHtml(WEEK_PLAN[st.plan]), wide: true, foot: '<button class="btn" data-close>Затвори</button>' });
    const q = box.querySelector('#pfq');
    if (q) q.oninput = () => { st.q = q.value; const p = q.selectionStart; draw(); const n = box.querySelector('#pfq'); n.focus(); n.setSelectionRange(p, p); };
  };
  draw();
}

/* -------------------- штампа / PDF -------------------- */
export async function renderPrint(main, [planId, clientId]) {
  const plan = WEEK_PLAN[planId] || WEEK_PLANS[0];
  const c = clientId ? await repo.getClient(clientId) : null;
  const opts = { recipes: true, shop: true, rules: true };
  const draw = () => {
    const codes = [...new Set(plan.days.flatMap((d) => d.meals.map((m) => m[1])))].sort((a, b) => a.localeCompare(b, 'sr', { numeric: true }));
    main.innerHTML = `<div class="wrap report">
      <div class="noprint card pad stack">
        <a href="${c ? '#/klijent/' + c.id : '#/ishrana/posno-fit'}" class="muted" style="text-decoration:none">← ${c ? esc(fullName(c)) : 'Исхрана'}</a>
        <div class="row between"><div class="row">${[['rules', 'Правила и хидратација'], ['recipes', 'Рецепти'], ['shop', 'Листа за куповину']].map(([k, v]) => `<label class="row small" style="gap:6px"><input type="checkbox" data-opt="${k}" ${opts[k] ? 'checked' : ''}> ${v}</label>`).join('')}</div>
          <button class="btn primary big" id="print">Сачувај као PDF / Штампај</button></div>
        <p class="small muted">На Android-у: <b>Штампај → „Сачувај као PDF“</b>. На рачунару: штампач „Сачувај као PDF“ / „Microsoft Print to PDF“. PDF затим пошаљите клијенту.</p></div>
      <article class="paper">
        <header class="row between"><div><div class="eyebrow">Седмодневни посни план исхране</div><h1>${esc(plan.name)}</h1>
          <div class="muted">${c ? esc(fullName(c)) + ' · ' : ''}циљ око ${fmtNum(plan.kcal, 0)} kcal и ${plan.protein[0]}–${plan.protein[1]} g протеина дневно</div></div>
          <div class="muted small" style="text-align:right">ПОСНО & ФИТ<br>${fmtDate(today())}</div></header>
        ${weekPlanHtml(plan, { print: true })}
        ${opts.rules ? `<h2>Како користити план</h2>${rulesHtml()}` : ''}
        ${opts.recipes ? `<h2>Рецепти из плана</h2>${codes.map((code) => `<section class="pf-recipe" style="break-inside:avoid;margin-bottom:14px"><h3>${esc(RECIPE[code].name)}</h3>${recipeHtml(RECIPE[code], { print: true })}</section>`).join('')}` : ''}
        ${opts.shop ? `<h2>Листа за куповину (1 особа, 7 дана)</h2>${shoppingHtml(plan)}` : ''}
        <p class="small muted" style="margin-top:18px">${esc(PLAN_WARN)}</p>
      </article></div>`;
    main.querySelectorAll('[data-opt]').forEach((i) => (i.onchange = () => { opts[i.dataset.opt] = i.checked; draw(); }));
    main.querySelector('#print').onclick = () => { const t = document.title; document.title = `Plan ishrane ${c ? c.firstName + ' ' + c.lastName : plan.id}`; window.print(); setTimeout(() => { document.title = t; }, 1000); };
  };
  draw();
}

/* -------------------- калкулатор намирница -------------------- */
const KALK_KEY = 'pf-kalkulator';
const FAST_FILTERS = [
  ['', 'Сва јела', () => true],
  ['voda', 'Може на води', okWithoutOil],
  ['ulje', 'Само на уљу', (r) => r.fast === 'ulje'],
  ['riba', 'Са рибом', (r) => r.fast === 'riba'],
];
function loadKalk() {
  const d = { codes: [], w: 1, m: 0, noOil: false, view: 'grp', fast: '' };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KALK_KEY) || '{}') }; } catch { return d; }
}
const ppl = (n, one, few, many) => { const v = fmtNum(n, 1); const i = Math.floor(n); return `${v} ${!Number.isInteger(n) ? few : i % 10 === 1 && i % 100 !== 11 ? one : i % 10 >= 2 && i % 10 <= 4 && (i % 100 < 12 || i % 100 > 14) ? few : many}`; };

function kalkListHtml(items, view) {
  const row = (x) => `<tr><td><b>${esc(x.name)}</b>${x.note ? `<div class="small muted">${esc(x.note)}</div>` : ''}<div class="small muted">${x.codes.map((c) => `${esc(c)} ${esc(RECIPE[c].name)}`).join(', ')}</div></td>
    <td class="r num" style="white-space:nowrap;vertical-align:top"><b>${fmtQty(x.qty, x.unit)}</b></td>
    <td class="small muted" style="white-space:nowrap;vertical-align:top">${view === 'grp' ? esc(PF_FREQ.find((f) => f[0] === x.freq)[1]) : esc(PF_GROUPS.find((g) => g[0] === x.group)[1])}</td></tr>`;
  const sections = view === 'grp'
    ? PF_GROUPS.map(([k, t]) => [t, '', items.filter((x) => x.group === k)])
    : PF_FREQ.map(([k, t, d]) => [t, d, items.filter((x) => x.freq === k)]);
  return sections.filter(([, , l]) => l.length).map(([t, d, l]) => `<section class="pf-shop" style="break-inside:avoid-page;margin-bottom:14px">
    <h3 style="margin:0 0 4px">${esc(t)} <span class="small muted">(${l.length})</span></h3>${d ? `<p class="small muted" style="margin:0 0 6px">${esc(d)}</p>` : ''}
    <div class="tscroll"><table class="tbl"><tbody>${l.map(row).join('')}</tbody></table></div></section>`).join('');
}

export async function renderCalc(main) {
  const s = loadKalk();
  const save = () => { try { localStorage.setItem(KALK_KEY, JSON.stringify(s)); } catch { /* */ } };
  const sel = () => new Set(s.codes);
  const usable = (r) => !s.noOil || okWithoutOil(r);

  const recipesHtml = () => {
    const f = FAST_FILTERS.find((x) => x[0] === s.fast) || FAST_FILTERS[0];
    const chosen = sel();
    return PF_CHAPTERS.map(([ch, title]) => {
      const list = RECIPES.filter((r) => r.ch === ch && f[2](r));
      if (!list.length) return '';
      const n = list.filter((r) => chosen.has(r.code) && usable(r)).length;
      return `<details class="card pad" open style="background:var(--surface-2)"><summary style="cursor:pointer;list-style:none"><div class="row between" style="gap:8px">
          <h3 style="margin:0">${esc(title)} <span class="small muted" data-chn="${ch}">${n ? `· изабрано ${n}` : ''}</span></h3>
          <button class="btn" data-all="${ch}" type="button">${n === list.filter(usable).length ? 'Поништи' : 'Изабери све'}</button></div></summary>
        <div class="stack" style="gap:6px;margin-top:8px">${list.map((r) => {
          const off = !usable(r);
          return `<label class="row" style="gap:10px;align-items:flex-start;${off ? 'opacity:.45' : 'cursor:pointer'}">
            <input type="checkbox" data-code="${r.code}" ${chosen.has(r.code) && !off ? 'checked' : ''} ${off ? 'disabled' : ''} style="width:20px;height:20px;margin-top:2px;flex:none">
            <span class="grow"><span class="chip accent" style="margin-right:6px">${esc(r.code)}</span><b>${esc(r.name)}</b> ${fastChip(r.fast)}
              <span class="small muted" style="display:block">${n0(r.m[0][0])} kcal / ${n0(r.m[1][0])} g протеина · већа порција ${n0(r.m[0][1])} kcal / ${n0(r.m[1][1])} g</span></span></label>`;
        }).join('')}</div></details>`;
    }).join('');
  };

  const resultHtml = () => {
    const codes = s.codes.filter((c) => RECIPE[c] && usable(RECIPE[c]));
    if (!codes.length) return '<p class="empty">Изаберите бар једно јело у кораку 1.</p>';
    if (!(s.w + s.m > 0)) return '<p class="empty">Упишите за колико особа се кува у кораку 2.</p>';
    const items = calcShopping(codes, s.w, s.m, { noOil: s.noOil });
    return `<header class="row between" style="align-items:flex-start;gap:8px"><div><div class="eyebrow">Посно & Фит</div><h1>Листа намирница</h1>
        <div class="muted">${ppl(codes.length, 'јело', 'јела', 'јела')} · ${ppl(s.w, 'стандардна порција', 'стандардне порције', 'стандардних порција')} · ${ppl(s.m, 'већа порција', 'веће порције', 'већих порција')}${s.noOil ? ' · без додатог уља' : ''}</div></div>
        <div class="muted small" style="text-align:right">${fmtDate(today())}</div></header>
      <div class="noprint row between" style="flex-wrap:wrap;gap:8px;margin:10px 0">
        <div class="seg">${[['grp', 'По групама'], ['freq', 'По учесталости куповине']].map(([k, v]) => `<button type="button" data-view="${k}" class="${s.view === k ? 'on' : ''}">${v}</button>`).join('')}</div>
        <button class="btn primary" id="kprint" type="button">Штампај / сачувај као PDF</button></div>
      ${kalkListHtml(items, s.view)}
      <section style="break-inside:avoid-page"><h3>Провјерити код куће</h3><p class="small">${esc(PF_AT_HOME)}</p>
        <p class="small muted">Рецепти наводе ове намирнице „по укусу“ или у ситним количинама, па нису сабране.</p></section>
      <section style="break-inside:avoid-page"><h3>Како испланирати куповину</h3><ul class="find">${PF_SHOP_TIPS.map(([a, b]) => `<li><b>${esc(a)}.</b> ${esc(b)}</li>`).join('')}</ul></section>
      <p class="small muted">Количине су оријентационе, рачунају се према рецептима (свако изабрано јело се спрема једном) и заокружене су навише. Правила поста зависе од црквеног календара и личног благослова; за конкретне дане посавјетовати се са свештеником.</p>`;
  };

  main.innerHTML = `<div class="wrap report">
    <div class="noprint stack">
      <a href="#/ishrana/posno-fit" class="muted" style="text-decoration:none">← Посно & Фит</a>
      <div class="phead"><div><div class="eyebrow">Исхрана · Посно & Фит</div><h1>Калкулатор намирница</h1></div></div>
      <p class="small muted">Изаберите јела која ће клијент (или породица) спремати, упишите број особа — апликација сабира све намирнице и дијели их по групама или по томе колико често се купују. Избор се памти на овом уређају.</p>
      <section class="card pad stack">
        <div class="row between" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">1. Јела која ће се спремати</h2><span class="chip accent" id="kcount"></span></div>
        <div class="chips" id="kfast"></div>
        <label class="row" style="gap:10px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="knooil" ${s.noOil ? 'checked' : ''} style="width:20px;height:20px;margin-top:2px;flex:none">
          <span><b>Спрема се без додатог уља (пост на води)</b><span class="small muted" style="display:block">Јела која траже уље или рибу постају недоступна, а маслиново уље излази са листе.</span></span></label>
        <div class="row" style="flex-wrap:wrap;gap:8px"><span class="small muted">Брзи избор:</span>${WEEK_PLANS.map((p) => `<button class="btn" type="button" data-fromplan="${p.id}">Јела из плана — ${esc(p.short)}</button>`).join('')}<button class="btn" type="button" id="kclear">Поништи избор</button></div>
        <div class="stack" id="krecipes" style="gap:10px"></div></section>
      <section class="card pad stack"><h2 style="margin:0">2. За колико особа се кува?</h2>
        <div class="row" style="flex-wrap:wrap;gap:16px">
          <div class="field"><label for="kw">Жене — стандардна порција</label><input id="kw" class="inp num" type="number" min="0" step="0.5" value="${s.w}" style="max-width:140px"></div>
          <div class="field"><label for="km">Мушкарци — већа порција</label><input id="km" class="inp num" type="number" min="0" step="0.5" value="${s.m}" style="max-width:140px"></div></div>
        <p class="small muted"><b>Шта је порција?</b> Стандардна порција одговара одраслој, физички активној особи са око 1.750 kcal дневно, а већа особи са око 2.450 kcal дневно. То су оквирне вриједности, а не правило везано за пол — ако некоме одговара већа порција, упишите га у поље „Мушкарци“.<br>
          <b>Дјеца:</b> процијените који дио стандардне порције дијете поједе и упишите га у поље „Жене“ (нпр. пола порције = 0,5). За тачне количине питати педијатра.</p></section>
    </div>
    <article class="paper" id="kresult"></article></div>`;

  const $ = (q) => main.querySelector(q);
  const drawCount = () => { const n = s.codes.filter((c) => RECIPE[c] && usable(RECIPE[c])).length; $('#kcount').textContent = `изабрано ${n} од ${RECIPES.length}`; };
  const drawResult = () => {
    $('#kresult').innerHTML = resultHtml(); drawCount();
    main.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { s.view = b.dataset.view; save(); drawResult(); }));
    const p = $('#kprint'); if (p) p.onclick = () => { const t = document.title; document.title = 'Lista namirnica'; window.print(); setTimeout(() => { document.title = t; }, 1000); };
  };
  const drawFast = () => {
    $('#kfast').innerHTML = FAST_FILTERS.map(([k, v, fn]) => `<button type="button" class="qchip ${s.fast === k ? 'on' : ''}" data-kf="${k}">${v}${k ? ` (${RECIPES.filter(fn).length})` : ''}</button>`).join('');
    main.querySelectorAll('[data-kf]').forEach((b) => (b.onclick = () => { s.fast = b.dataset.kf; save(); drawFast(); drawRecipes(); }));
  };
  const drawRecipes = () => {
    $('#krecipes').innerHTML = recipesHtml();
    main.querySelectorAll('[data-code]').forEach((i) => (i.onchange = () => {
      const set = sel(); if (i.checked) set.add(i.dataset.code); else set.delete(i.dataset.code);
      s.codes = [...set]; save(); drawRecipes(); drawResult();
    }));
    main.querySelectorAll('[data-all]').forEach((b) => (b.onclick = (e) => {
      e.preventDefault();
      const f = (FAST_FILTERS.find((x) => x[0] === s.fast) || FAST_FILTERS[0])[2];
      const list = RECIPES.filter((r) => r.ch === b.dataset.all && f(r) && usable(r)).map((r) => r.code);
      const set = sel(); const all = list.every((c) => set.has(c));
      list.forEach((c) => (all ? set.delete(c) : set.add(c)));
      s.codes = [...set]; save(); drawRecipes(); drawResult();
    }));
  };
  $('#knooil').onchange = (e) => { s.noOil = e.target.checked; save(); drawRecipes(); drawResult(); };
  $('#kclear').onclick = () => { s.codes = []; save(); drawRecipes(); drawResult(); };
  main.querySelectorAll('[data-fromplan]').forEach((b) => (b.onclick = () => {
    const p = WEEK_PLAN[b.dataset.fromplan];
    s.codes = [...new Set(p.days.flatMap((d) => d.meals.map((m) => m[1])))];
    if (p.sex === 'm') { s.m = Math.max(s.m, 1); } else { s.w = Math.max(s.w, 1); }
    $('#kw').value = s.w; $('#km').value = s.m;
    save(); drawRecipes(); drawResult();
  }));
  for (const [id, key] of [['#kw', 'w'], ['#km', 'm']]) $(id).oninput = (e) => { const v = parseFloat(String(e.target.value).replace(',', '.')); s[key] = v >= 0 ? v : 0; save(); drawResult(); };
  drawFast(); drawRecipes(); drawResult();
}
