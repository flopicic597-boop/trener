// ЛАБ — радионица за садржај: програми, вјежбе, рецепти и седмични планови исхране.
// Овдје се садржај прави и мијења; клијентима се додјељује у Евиденцији (картон клијента).
import { repo, save, queueSave, confirmDlg, toast, openModal, ICONS } from '../core.js';
import { esc, fmtNum, normSearch, parseNum } from '../../lib/util.js';
import { RECIPES, RECIPE, PF_CHAPTERS, PF_CHAPTER, PF_FAST, PORTION, WEEK_PLANS, WEEK_PLAN, PF_DRINKS, dayRecipeTotals } from '../../data/posno-fit.js';
import { isBuiltinPlan, loadLab } from '../../data/lab.js';
import { RECIPE_FASTS, UNITS, MEAL_SLOTS, validateRecipe } from '../../domain/content.js';
import { PROGRAM_LIBRARY } from '../../data/program-library.js';
import { recipeHtml, weekPlanHtml } from './posnofit.js';

const n0 = (v) => fmtNum(Math.round(v), 0);
const n1 = (v) => fmtNum(v, Number.isInteger(v) ? 0 : 1);
const totStr = (t) => `${n0(t.kcal)} kcal · П ${n0(t.p)} g · УХ ${n0(t.c)} g · М ${n0(t.f)} g`;
const fastChip = (f) => `<span class="chip ${PF_FAST[f][2]}">${esc(PF_FAST[f][0])}</span>`;
const ownChip = (r) => (r.own === 'new' ? '<span class="chip ok">сопствени</span>' : r.own === 'edit' ? '<span class="chip warn">измијењен</span>' : '');
const clone = (o) => JSON.parse(JSON.stringify(o));
const back = (href, label) => `<a href="${href}" class="muted" style="text-decoration:none">← ${esc(label)}</a>`;

/* ======================== почетна Лаба ======================== */
export async function renderHome(main) {
  const [programs, exercises] = await Promise.all([repo.listPrograms(), repo.listExercises()]);
  const ownR = RECIPES.filter((r) => r.own === 'new').length;
  const editR = RECIPES.filter((r) => r.own === 'edit').length;
  const ownP = WEEK_PLANS.filter((p) => p.own).length;
  const tiles = [
    ['programi', ICONS.list, 'Моји програми', programs.length, 'Шаблони тренинга: вјежбе, серије, понављања, темпо и одмор. Додјела и заказивање клијенту.', ['#/programi', '+ Нови програм', 'newprog']],
    ['gotovi-programi', ICONS.list, 'Готови програми', PROGRAM_LIBRARY.length, 'Провјерени програми спремни за копирање у ваше шаблоне и прилагођавање.', null],
    ['biblioteka', ICONS.dumbbell, 'Библиотека вјежби', exercises.length, 'Све вјежбе са категоријом и врстом мјерења. Додајте сопствене или измијените постојеће.', null],
    ['recepti', ICONS.food, 'Рецепти', RECIPES.length, `${ownR} сопствених · ${editR} измијењених. Састојци по порцији, макронутријенти, припрема.`, ['#/recept/novi', '+ Нови рецепт']],
    ['planovi-ishrane', ICONS.cal, 'Планови исхране', WEEK_PLANS.length, `${ownP} сопствених. Седмични јеловник од рецепата, са дневним збиром и просјеком.`, ['', '+ Нови план', 'newplan']],
    ['posno-kalkulator', ICONS.card, 'Калкулатор намирница', null, 'Листа за куповину за изабрана јела и број особа — укључује и ваше рецепте.', null],
  ];
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Радионица за садржај</div><h1>Лаб</h1></div></div>
    <p class="muted">Овдје правите и мијењате садржај. Клијенту га додјељујете у <a href="#/klijenti">Евиденцији</a> — програм преко „Додијели / Закажи“, план исхране у картону клијента (Исхрана).</p>
    <div class="lab-tiles">${tiles.map(([k, ico, t, n, d, act]) => `<section class="lab-tile">
      <a class="lab-tile-main" href="#/${k}"><span class="lab-ico">${ico}</span><span class="grow"><b>${esc(t)}</b>${n === null ? '' : `<span class="lab-n">${n}</span>`}</span></a>
      <p class="small muted">${esc(d)}</p>
      <div class="row"><a class="btn sm" href="#/${k}">Отвори</a>${act ? (act[2] ? `<button class="btn sm primary" data-act="${act[2]}">${esc(act[1])}</button>` : `<a class="btn sm primary" href="${act[0]}">${esc(act[1])}</a>`) : ''}</div></section>`).join('')}</div>
    <section class="card pad stack"><h2 style="margin:0">Како ради Лаб</h2>
      <ol class="find">
        <li><b>Уграђени садржај остаје сачуван.</b> Када измијените уграђени рецепт, чува се ваша верзија; оригинал враћате једним кликом.</li>
        <li><b>Сопствени рецепти</b> добијају шифре М.01, М.02 … и одмах се појављују у Посно & Фит, калкулатору намирница и у избору јела за планове.</li>
        <li><b>План исхране</b> слажете од рецепата (стандардна или већа порција); дневни збир и седмични просјек рачунају се сами. План затим бирате клијенту и штампате као PDF.</li>
        <li><b>Све иде у резервну копију и синхронизацију</b> заједно са евиденцијом клијената.</li>
      </ol></section></div>`;
  main.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
    if (b.dataset.act === 'newprog') { const p = await save(() => repo.saveProgram({ name: 'Нови програм', items: [] })); if (p) location.hash = `#/program/${p.id}`; }
    if (b.dataset.act === 'newplan') newPlan();
  }));
}

/* ======================== рецепти ======================== */
const rs = { q: '', ch: '', fast: '', own: '', lim: 30 };
const PAGE = 30; // рецепата по „страни“ — дугме „Прикажи још“

export async function renderRecipes(main) {
  const draw = () => {
    const q = normSearch(rs.q);
    const list = RECIPES.filter((r) => (!rs.ch || r.ch === rs.ch) && (!rs.fast || r.fast === rs.fast)
      && (!rs.own || (rs.own === 'base' ? !r.own : r.own === rs.own))
      && (!q || normSearch(r.code + ' ' + r.name + ' ' + (r.std || r.batch).map((x) => x[0]).join(' ')).includes(q)));
    const cnt = (f) => RECIPES.filter(f).length;
    main.innerHTML = `<div class="wrap">
      ${back('#/lab', 'Лаб')}
      <div class="phead"><div><div class="eyebrow">Лаб · ${RECIPES.length} рецепата</div><h1>Рецепти</h1></div>
        <div class="row"><a class="btn big" href="#/posno-kalkulator">Калкулатор намирница</a><a class="btn primary big" href="#/recept/novi">+ Нови рецепт</a></div></div>
      <section class="card pad stack">
        <div class="toolbar"><div class="grow field"><label for="rq">Претрага (шифра, назив или намирница)</label><input id="rq" class="inp" type="search" value="${esc(rs.q)}" placeholder="нпр. сочиво / socivo / М.01" autocomplete="off"></div>
          <div class="field"><label for="rf">Пост</label><select id="rf" class="inp"><option value="">Сви</option>${RECIPE_FASTS.map((k) => `<option value="${k}" ${rs.fast === k ? 'selected' : ''}>${esc(PF_FAST[k][0])}</option>`).join('')}</select></div></div>
        <div class="seg">${[['', 'Сви', RECIPES.length], ['new', 'Сопствени', cnt((r) => r.own === 'new')], ['edit', 'Измијењени', cnt((r) => r.own === 'edit')], ['base', 'Уграђени', cnt((r) => !r.own)]].map(([k, v, n]) => `<button data-own="${k}" class="${rs.own === k ? 'on' : ''}">${v} (${n})</button>`).join('')}</div>
        <div class="chips"><button class="qchip ${!rs.ch ? 'on' : ''}" data-ch="">Сва поглавља</button>${PF_CHAPTERS.map(([k, v]) => `<button class="qchip ${rs.ch === k ? 'on' : ''}" data-ch="${k}">${esc(v)}</button>`).join('')}</div>
      </section>
      <p class="small muted">Приказано ${Math.min(rs.lim, list.length)} од ${list.length}</p>
      <section class="card list">${list.slice(0, rs.lim).map((r) => `<div class="litem" style="cursor:default">
        <div class="grow"><b><span class="chip accent" style="margin-right:6px">${esc(r.code)}</span>${esc(r.name)}</b>
          <small>${esc(PF_CHAPTER[r.ch] || '')} · ${r.min} мин · ${n0(r.m[0][0])} / ${n0(r.m[0][1])} kcal · П ${n1(r.m[1][0])} g</small>
          <div class="chips" style="margin-top:4px">${fastChip(r.fast)}${ownChip(r)}</div></div>
        <div class="row lab-acts"><button class="btn sm" data-view="${esc(r.code)}">Погледај</button><a class="btn sm primary" href="#/recept/${encodeURIComponent(r.code)}">Измијени</a>
          <a class="btn sm" href="#/recept/novi/${encodeURIComponent(r.code)}" title="Нови рецепт на основу овога">Копирај</a>
          ${r.own === 'new' ? `<button class="btn sm ghost" data-del="${esc(r.code)}">Обриши</button>` : r.own === 'edit' ? `<button class="btn sm ghost" data-reset="${esc(r.code)}">Врати оригинал</button>` : ''}</div></div>`).join('') || '<p class="empty">Нема рецепта за овај избор.</p>'}
        ${list.length > rs.lim ? `<div class="pad"><button class="btn big" data-more style="width:100%">Прикажи још (${Math.min(PAGE, list.length - rs.lim)} од преосталих ${list.length - rs.lim})</button></div>` : ''}</section></div>`;
    bind();
  };
  const bind = () => {
    const q = main.querySelector('#rq');
    main.querySelector('[data-more]')?.addEventListener('click', () => { const y = window.scrollY; rs.lim += PAGE; draw(); window.scrollTo(0, y); });
    q.oninput = () => { rs.q = q.value; rs.lim = PAGE; const p = q.selectionStart; draw(); const n = main.querySelector('#rq'); n.focus(); n.setSelectionRange(p, p); };
    main.querySelector('#rf').onchange = (e) => { rs.fast = e.target.value; rs.lim = PAGE; draw(); };
    main.querySelectorAll('[data-own]').forEach((b) => (b.onclick = () => { rs.own = b.dataset.own; rs.lim = PAGE; draw(); }));
    main.querySelectorAll('[data-ch]').forEach((b) => (b.onclick = () => { rs.ch = b.dataset.ch; rs.lim = PAGE; draw(); }));
    main.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => {
      const r = RECIPE[b.dataset.view];
      const m = openModal({ title: r.name, body: recipeHtml(r), wide: true, foot: `<button class="btn" data-close>Затвори</button><a class="btn primary" href="#/recept/${encodeURIComponent(r.code)}">Измијени</a>` });
      m.querySelector('a.btn.primary').addEventListener('click', () => m.remove());
    }));
    main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const r = RECIPE[b.dataset.del];
      const used = WEEK_PLANS.filter((p) => p.days.some((d) => d.meals.some((m) => m[1] === r.code)));
      if (!(await confirmDlg(`Обрисати рецепт <b>${esc(r.code)} ${esc(r.name)}</b>?${used.length ? `<br><br>Користи се у плану: ${used.map((p) => esc(p.name)).join(', ')} — тамо ће тај оброк нестати.` : ''}`, { okText: 'Обриши', danger: true }))) return;
      if (await save(() => repo.deleteRecipe(r.id))) { await loadLab(repo); toast('Рецепт је обрисан.'); draw(); }
    }));
    main.querySelectorAll('[data-reset]').forEach((b) => (b.onclick = async () => {
      const r = RECIPE[b.dataset.reset];
      if (!(await confirmDlg(`Вратити оригинални рецепт <b>${esc(r.code)}</b>? Ваша измјена ће бити уклоњена.`, { okText: 'Врати оригинал' }))) return;
      if (await save(() => repo.deleteRecipe(r.id))) { await loadLab(repo); toast('Враћен је оригинални рецепт.'); draw(); }
    }));
  };
  draw();
}

/* ---------------- уређивач рецепта ---------------- */
const BIG = 1.4; // уобичајени однос веће и стандардне порције
const EMPTY_M = () => [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
const M_LABELS = [['Енергија', 'kcal'], ['Протеини', 'g'], ['Угљени хидрати', 'g'], ['Масти', 'g'], ['Влакна', 'g']];
let ingNames = null;
const ingredientNames = () => ingNames || (ingNames = [...new Set(RECIPES.flatMap((r) => (r.std || r.batch).map((x) => x[0])))].sort((a, b) => a.localeCompare(b, 'sr')));

export async function renderRecipeEditor(main, [code, from]) {
  const isNew = code === 'novi';
  let D; // нацрт рецепта који се уређује
  let kind = ''; // 'new' | 'edit-base' | 'edit-own' | 'edit-override'
  if (isNew) {
    const src = from ? RECIPE[from] : null;
    D = src ? { ...clone(src), name: src.name + ' (моја верзија)' } : { name: '', ch: 'dorucak', fast: 'voda', min: 15, serv: 1, std: [['', null, 'g']], big: [['', null, 'g']], prep: '', tip: '', m: EMPTY_M() };
    delete D.id; delete D.own; delete D.code; delete D.createdAt; delete D.updatedAt; delete D.deleted;
    D.baseCode = null; kind = 'new';
  } else {
    const r = RECIPE[code];
    if (!r) { main.innerHTML = `<div class="wrap">${back('#/recepti', 'Рецепти')}<p class="empty card">Рецепт није пронађен.</p></div>`; return; }
    D = clone(r); delete D.own;
    if (!r.own) { D.baseCode = r.code; kind = 'edit-base'; } else kind = r.own === 'edit' ? 'edit-override' : 'edit-own';
  }
  if (!D.batch && (!D.big || D.big.length !== D.std.length)) D.big = D.std.map((x) => [...x]);
  let errs = {};

  const unitSel = (u, attr) => `<select class="inp" ${attr} aria-label="Јединица"><option value="" ${!u ? 'selected' : ''}>—</option>${[...new Set([...UNITS, ...(u ? [u] : [])])].map((x) => `<option ${x === u ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  const qv = (q) => (q === null || q === undefined ? '' : fmtNum(q, 1));

  const ingHtml = () => D.batch
    ? `<div class="ing-head ing-b small muted"><span>Намирница</span><span>Количина (цијела тепсија)</span><span>Јединица</span><span></span></div>
      ${D.batch.map(([n, q, u], i) => `<div class="ingrow ing-b" data-i="${i}">
        <input class="inp" list="ingList" data-f="n" value="${esc(n)}" placeholder="нпр. Хељдино брашно" aria-label="Намирница">
        <input class="inp num" inputmode="decimal" data-f="q" value="${qv(q)}" placeholder="по укусу" aria-label="Количина">
        ${unitSel(u, 'data-f="u"')}<button class="btn ghost icon" data-rm="${i}" title="Уклони" aria-label="Уклони састојак">✕</button></div>`).join('')}`
    : `<div class="ing-head small muted"><span>Намирница</span><span>Стандардна</span><span>Већа</span><span>Јединица</span><span></span></div>
      ${D.std.map(([n, q, u], i) => `<div class="ingrow" data-i="${i}">
        <input class="inp" list="ingList" data-f="n" value="${esc(n)}" placeholder="нпр. Овсене пахуљице (суве)" aria-label="Намирница">
        <input class="inp num" inputmode="decimal" data-f="q" value="${qv(q)}" placeholder="по укусу" aria-label="Стандардна порција">
        <input class="inp num" inputmode="decimal" data-f="b" value="${qv(D.big[i] ? D.big[i][1] : null)}" placeholder="по укусу" aria-label="Већа порција">
        ${unitSel(u, 'data-f="u"')}<button class="btn ghost icon" data-rm="${i}" title="Уклони" aria-label="Уклони састојак">✕</button></div>`).join('')}`;

  const err = (k) => (errs[k] ? `<div class="small" style="color:var(--bad)">${esc(errs[k])}</div>` : '');
  const draw = () => {
    const title = isNew ? 'Нови рецепт' : D.name || 'Рецепт';
    const y = window.scrollY;
    main.innerHTML = `<div class="wrap lab-ed">
      ${back('#/recepti', 'Рецепти')}
      <div class="phead"><div><div class="eyebrow">Лаб · рецепт ${esc(D.code || D.baseCode || 'нова шифра М.xx')}</div><h1>${esc(title)}</h1></div>
        <div class="row"><a class="btn big" href="#/recepti">Одустани</a><button class="btn primary big" data-save>Сачувај рецепт</button></div></div>
      ${kind === 'edit-base' ? '<div class="banner info small"><div><b>Уграђени рецепт.</b> Измјене се чувају као ваша верзија под истом шифром — планови и калкулатор ће користити њу. Оригинал можете вратити у сваком тренутку („Врати оригинал“ у списку рецепата).</div></div>' : ''}
      ${kind === 'edit-override' ? `<div class="banner warn small"><div><b>Ово је ваша измјена уграђеног рецепта ${esc(D.baseCode)}.</b> Оригинал се враћа из списка рецепата.</div></div>` : ''}
      ${Object.keys(errs).length ? `<div class="banner bad"><div><b>Рецепт није сачуван.</b> ${Object.values(errs).map(esc).join(' ')}</div></div>` : ''}
      <section class="card pad stack"><h2 style="margin:0">Основно</h2>
        <div class="fgrid">
          <div class="field full"><label for="rn">Назив рецепта</label><input id="rn" class="inp" value="${esc(D.name)}" placeholder="нпр. Чорба од сочива са поврћем">${err('name')}</div>
          <div class="field"><label for="rc">Поглавље</label><select id="rc" class="inp">${PF_CHAPTERS.map(([k, v]) => `<option value="${k}" ${D.ch === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label for="rfa">Врста поста</label><select id="rfa" class="inp">${RECIPE_FASTS.map((k) => `<option value="${k}" ${D.fast === k ? 'selected' : ''}>${esc(PF_FAST[k][0])} — ${esc(PF_FAST[k][1])}</option>`).join('')}</select></div>
          <div class="field"><label for="rmin">Вријеме припреме (мин)</label><input id="rmin" class="inp num" inputmode="numeric" value="${D.min ?? ''}">${err('min')}</div>
        </div></section>
      <section class="card pad stack">
        <div class="row between" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">Састојци</h2>
          <div class="seg"><button data-mode="std" class="${D.batch ? '' : 'on'}">По порцији</button><button data-mode="batch" class="${D.batch ? 'on' : ''}">Тепсија (више порција)</button></div></div>
        <p class="small muted">${D.batch ? 'Количине за цијелу тепсију/туру; апликација их дијели на број порција.' : 'Количине за једну стандардну и једну већу порцију. Празна количина = „по укусу“ (не улази у листу за куповину).'} Назив бирајте из понуде када год можете — тада калкулатор зна у коју групу намирница спада.</p>
        ${D.batch ? `<div class="fgrid"><div class="field"><label for="rserv">Број порција у тепсији</label><input id="rserv" class="inp num" inputmode="numeric" value="${D.serv ?? ''}">${err('serv')}</div>
          <div class="field"><label for="rbig">Већа порција</label><select id="rbig" class="inp"><option value="1,5" ${D.unit && D.unit[1].startsWith('2') ? '' : 'selected'}>1,5 дио</option><option value="2" ${D.unit && D.unit[1].startsWith('2') ? 'selected' : ''}>2 дијела</option></select></div></div>` : ''}
        <div class="ing">${ingHtml()}</div>${err('ingr')}
        <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn" data-add>+ Додај састојак</button>${D.batch ? '' : `<button class="btn ghost" data-bigfill title="Попуни празна поља веће порције">Већа = стандардна × ${fmtNum(BIG, 1)}</button>`}</div>
        <datalist id="ingList">${ingredientNames().map((n) => `<option value="${esc(n)}">`).join('')}</datalist></section>
      <section class="card pad stack"><h2 style="margin:0">Енергија и макронутријенти по порцији</h2>
        <div class="tscroll"><table class="tbl lab-m"><thead><tr><th></th><th class="r">Стандардна</th><th class="r">Већа</th></tr></thead><tbody>
          ${M_LABELS.map(([l, u], k) => `<tr><td>${l} <span class="muted small">(${u})</span></td>${[0, 1].map((i) => `<td class="r"><input class="inp num" inputmode="decimal" data-m="${k}" data-mi="${i}" value="${fmtNum(D.m[k][i], 1)}" aria-label="${l} — ${i ? 'већа' : 'стандардна'}"></td>`).join('')}</tr>`).join('')}
        </tbody></table></div>${err('m')}
        <div class="row"><button class="btn ghost" data-mfill>Већа = стандардна × ${fmtNum(BIG, 1)}</button></div>
        <p class="small muted">Вриједности унесите из апликације за нутритивне вриједности или са декларације. Користе се за дневни збир у плановима исхране.</p></section>
      <section class="card pad stack"><h2 style="margin:0">Припрема</h2>
        <div class="field"><label for="rprep">Поступак</label><textarea id="rprep" class="inp" rows="5">${esc(D.prep || '')}</textarea></div>
        <div class="field"><label for="rtip">Савјет (необавезно)</label><textarea id="rtip" class="inp" rows="2">${esc(D.tip || '')}</textarea></div></section>
      <div class="row lab-savebar"><a class="btn big" href="#/recepti">Одустани</a><button class="btn primary big" data-save>Сачувај рецепт</button></div></div>`;
    window.scrollTo(0, y);
    bind();
  };

  const num = (v, def = null) => { const n = parseNum(v); return n === null ? def : Number.isNaN(n) ? NaN : n; };
  /** пренеси унос из обрасца у нацрт */
  const sync = () => {
    const $ = (s) => main.querySelector(s);
    D.name = $('#rn').value; D.ch = $('#rc').value; D.fast = $('#rfa').value; D.min = num($('#rmin').value, 0);
    D.prep = $('#rprep').value; D.tip = $('#rtip').value;
    main.querySelectorAll('[data-m]').forEach((i) => { D.m[+i.dataset.m][+i.dataset.mi] = num(i.value, 0); });
    const rows = [...main.querySelectorAll('.ingrow')].map((row) => {
      const g = (f) => row.querySelector(`[data-f="${f}"]`);
      return { n: g('n').value.trim(), q: num(g('q').value), b: g('b') ? num(g('b').value) : null, u: g('u').value };
    });
    if (D.batch) {
      D.batch = rows.map((r) => [r.n, r.q, r.u]);
      D.serv = num($('#rserv').value, 0);
      D.unit = $('#rbig').value === '2' ? ['1 дио', '2 дијела'] : ['1 дио', '1,5 дио'];
    } else {
      D.std = rows.map((r) => [r.n, r.q, r.u]);
      D.big = rows.map((r) => [r.n, r.b, r.u]);
    }
  };

  const bind = () => {
    main.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
      sync();
      const toBatch = b.dataset.mode === 'batch';
      if (toBatch === !!D.batch) return;
      if (toBatch) { D.batch = D.std.map(([n, q, u]) => [n, q, u]); D.serv = 1; D.unit = ['1 дио', '1,5 дио']; D.std = undefined; D.big = undefined; }
      else {
        const s = D.serv || 1, f = D.unit && D.unit[1].startsWith('2') ? 2 : 1.5;
        D.std = D.batch.map(([n, q, u]) => [n, q == null ? null : Math.round((q / s) * 10) / 10, u]);
        D.big = D.batch.map(([n, q, u]) => [n, q == null ? null : Math.round((q / s) * f * 10) / 10, u]);
        D.batch = undefined; D.unit = undefined; D.serv = 1;
      }
      draw();
    }));
    main.querySelector('[data-add]').onclick = () => {
      sync();
      if (D.batch) D.batch.push(['', null, 'g']); else { D.std.push(['', null, 'g']); D.big.push(['', null, 'g']); }
      draw();
      const rows = main.querySelectorAll('.ingrow'); rows[rows.length - 1].querySelector('input').focus();
    };
    main.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => {
      sync(); const i = +b.dataset.rm;
      if (D.batch) D.batch.splice(i, 1); else { D.std.splice(i, 1); D.big.splice(i, 1); }
      draw();
    }));
    const bf = main.querySelector('[data-bigfill]');
    if (bf) bf.onclick = () => { sync(); D.std.forEach(([n, q, u], i) => { if (q != null && (D.big[i][1] == null || Number.isNaN(D.big[i][1]))) D.big[i] = [n, Math.round(q * BIG * 10) / 10, u]; }); draw(); };
    main.querySelector('[data-mfill]').onclick = () => { sync(); D.m = D.m.map(([a]) => [a, Math.round(a * BIG * 10) / 10]); draw(); };
    main.querySelectorAll('[data-save]').forEach((b) => (b.onclick = doSave));
  };

  const doSave = async () => {
    sync();
    // празни редови се не чувају
    if (D.batch) D.batch = D.batch.filter((r) => r[0]);
    else { const keep = D.std.map((r) => !!r[0]); D.std = D.std.filter((_, i) => keep[i]); D.big = D.big.filter((_, i) => keep[i]); }
    errs = validateRecipe({ ...D, code: D.code || D.baseCode || 'М.00', name: (D.name || '').trim() });
    const badNum = [D.min, D.serv, ...D.m.flat(), ...(D.batch || [...D.std, ...D.big]).map((r) => r[1])].some((v) => typeof v === 'number' && Number.isNaN(v));
    if (badNum) errs.num = 'Неки број није исправан (користите цифре и зарез).';
    if (Object.keys(errs).length) {
      if (!D.batch && !D.std.length) { D.std = [['', null, 'g']]; D.big = [['', null, 'g']]; }
      if (D.batch && !D.batch.length) D.batch = [['', null, 'g']];
      draw(); window.scrollTo(0, 0); return;
    }
    const data = { ...D };
    if (D.batch) { data.std = undefined; data.big = undefined; } else { data.batch = undefined; data.unit = undefined; data.serv = 1; }
    const r = await save(() => repo.saveRecipe(data));
    if (!r) return;
    await loadLab(repo);
    toast(`Рецепт ${r.code} је сачуван.`);
    location.hash = '#/recepti';
  };

  draw();
}

/* ======================== планови исхране ======================== */
async function newPlan(fromId) {
  const src = fromId ? WEEK_PLAN[fromId] : null;
  const data = src
    ? { name: src.name + ' (копија)', sex: src.sex || '', kcal: src.own ? (src.kcal || null) : src.kcal, note: src.note || '', days: src.days.map((d) => ({ day: d.day, type: d.type || '', meals: d.meals.map((m) => [...m]), dodaci: [...(d.dodaci || [])], drink: d.drink || '' })) }
    : { name: 'Нови план исхране' };
  const p = await save(() => repo.saveMealPlan(data));
  if (p) { await loadLab(repo); location.hash = `#/plan-ishrane/${p.id}`; }
}

export async function renderMealPlans(main) {
  const draw = () => {
    main.innerHTML = `<div class="wrap">
      ${back('#/lab', 'Лаб')}
      <div class="phead"><div><div class="eyebrow">Лаб · ${WEEK_PLANS.length} планова</div><h1>Планови исхране</h1></div>
        <div class="row"><button class="btn primary big" data-new>+ Нови план</button></div></div>
      <p class="small muted">Седмични јеловник од рецепата. Уграђене планове не мијењате директно — направите копију и уредите је. Клијенту план бирате у његовом картону (Исхрана), а штампате га као PDF.</p>
      <section class="card list">${WEEK_PLANS.map((p) => `<div class="litem" style="cursor:default">
        <div class="grow"><b>${esc(p.name)}</b>
          <small>${p.sex === 'f' ? 'жене · ' : p.sex === 'm' ? 'мушкарци · ' : ''}${p.days.length} дана · циљ ≈ ${fmtNum(p.kcal, 0)} kcal · просјек ${n0(p.avg.kcal)} kcal, П ${n0(p.avg.p)} g</small>
          <div class="chips" style="margin-top:4px">${p.own ? '<span class="chip ok">сопствени</span>' : '<span class="chip muted">уграђени</span>'}</div></div>
        <div class="row lab-acts"><button class="btn sm" data-view="${p.id}">Погледај</button>
          ${p.own ? `<a class="btn sm primary" href="#/plan-ishrane/${p.id}">Уреди</a>` : ''}
          <button class="btn sm ${p.own ? '' : 'primary'}" data-copy="${p.id}">${p.own ? 'Копирај' : 'Копирај и уреди'}</button>
          <a class="btn sm" href="#/posno-stampa/${p.id}">Штампај</a>
          ${p.own ? `<button class="btn sm ghost" data-del="${p.id}">Обриши</button>` : ''}</div></div>`).join('')}</section></div>`;
    main.querySelector('[data-new]').onclick = () => newPlan();
    main.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => newPlan(b.dataset.copy)));
    main.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => {
      const p = WEEK_PLAN[b.dataset.view];
      openModal({ title: p.name, body: weekPlanHtml(p, { print: true }), wide: true, foot: '<button class="btn" data-close>Затвори</button>' });
    }));
    main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const p = WEEK_PLAN[b.dataset.del];
      const clients = (await repo.listClients()).filter((c) => c.weekPlanId === p.id);
      if (!(await confirmDlg(`Обрисати план <b>${esc(p.name)}</b>?${clients.length ? `<br><br>План је изабран код ${clients.length} ${clients.length === 1 ? 'клијента' : 'клијената'} — код њих ће остати без плана.` : ''}`, { okText: 'Обриши', danger: true }))) return;
      if (await save(() => repo.deleteMealPlan(p.id))) { await loadLab(repo); toast('План је обрисан.'); draw(); }
    }));
  };
  draw();
}

/* ---------------- уређивач плана исхране ---------------- */
const DAY_TYPES = ['', 'на води', 'на уљу', 'са рибом / морским плодовима', 'мрсно'];

export async function renderMealPlanEditor(main, [id]) {
  const P = await repo.getMealPlan(id);
  if (!P || isBuiltinPlan(id)) { main.innerHTML = `<div class="wrap">${back('#/planovi-ishrane', 'Планови исхране')}<p class="empty card">План није пронађен.</p></div>`; return; }
  const OPTS = PF_CHAPTERS.map(([ch, t]) => {
    const l = RECIPES.filter((r) => r.ch === ch);
    return l.length ? `<optgroup label="${esc(t)}">${l.map((r) => `<option value="${esc(r.code)}">${esc(r.code)} ${esc(r.name)} · ${n0(r.m[0][0])}/${n0(r.m[0][1])} kcal</option>`).join('')}</optgroup>` : '';
  }).join('');
  const recSel = (code) => `<select class="inp" data-f="r" aria-label="Рецепт"><option value="">— изаберите јело —</option>${OPTS.replace(`value="${esc(code)}"`, `value="${esc(code)}" selected`)}</select>`;
  const KEYS = ['kcal', 'p', 'c', 'f', 'fib'];
  const avgOf = () => {
    const t = P.days.map((d) => dayRecipeTotals({ meals: d.meals.filter((m) => m[1]) }));
    const n = P.days.filter((d) => d.meals.some((m) => m[1])).length || 1;
    return Object.fromEntries(KEYS.map((k) => [k, t.reduce((a, x) => a + x[k], 0) / n]));
  };
  const persist = () => {
    if (!(P.name || '').trim()) return;
    const clean = { ...P, days: P.days.map((d) => ({ ...d, meals: d.meals.filter((m) => m[1]) })) };
    queueSave('mealplan-' + P.id, () => repo.saveMealPlan(clean));
  };

  const dayHtml = (d, di) => {
    const t = dayRecipeTotals({ meals: d.meals.filter((m) => m[1]) });
    return `<section class="card pad stack lab-day" data-d="${di}">
      <div class="row between" style="flex-wrap:wrap;gap:8px;align-items:flex-start">
        <div class="row" style="gap:10px;flex-wrap:wrap"><h3 style="margin:0">${esc(d.day)}</h3>
          <select class="inp" data-dt style="width:auto" aria-label="Врста дана">${DAY_TYPES.map((x) => `<option value="${esc(x)}" ${x === (d.type || '') ? 'selected' : ''}>${x ? esc(x) : 'врста дана (необавезно)'}</option>`).join('')}</select></div>
        <div class="small muted" data-tot="${di}" style="text-align:right">${totStr(t)}</div></div>
      <div class="stack" style="gap:8px">${d.meals.map((m, mi) => `<div class="mealrow" data-m="${mi}">
        <select class="inp" data-f="s" aria-label="Оброк">${[...new Set([...MEAL_SLOTS, m[0]])].map((s) => `<option ${s === m[0] ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        ${recSel(m[1])}
        <select class="inp" data-f="p" aria-label="Порција">${Object.entries(PORTION).map(([k, v]) => `<option value="${k}" ${m[2] === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <button class="btn ghost icon" data-rm="${mi}" title="Уклони оброк" aria-label="Уклони оброк">✕</button></div>`).join('') || '<p class="small muted">Још нема оброка за овај дан.</p>'}</div>
      <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn sm" data-addm>+ Оброк</button>${d.meals.length ? '' : '<button class="btn sm ghost" data-five>Додај 5 уобичајених оброка</button>'}${di ? '<button class="btn sm ghost" data-prev>Копирај претходни дан</button>' : ''}</div>
      <div class="fgrid">
        <div class="field"><label>Додаци (један по реду)</label><textarea class="inp" rows="2" data-dod placeholder="нпр. Банана 100 g">${esc((d.dodaci || []).join('\n'))}</textarea></div>
        <div class="field"><label>Напитак (необавезно)</label><input class="inp" data-drink list="drinkList" value="${esc(d.drink || '')}" placeholder="нпр. Чај од нане"></div></div>
    </section>`;
  };

  const draw = () => {
    const y = window.scrollY;
    const avg = avgOf();
    main.innerHTML = `<div class="wrap lab-ed">
      ${back('#/planovi-ishrane', 'Планови исхране')}
      <div class="phead"><div><div class="eyebrow">Лаб · план исхране</div><h1>${esc(P.name || 'План исхране')}</h1></div>
        <div class="row"><a class="btn big" href="#/posno-stampa/${P.id}">Штампај / PDF</a><a class="btn primary big" href="#/planovi-ishrane">Готово</a></div></div>
      <p class="small muted">Измјене се чувају саме. Дневни збир рачуна се из рецепата (без додатака); седмични просјек из дана који имају оброке.</p>
      <section class="card pad fgrid">
        <div class="field full"><label for="pn">Назив плана</label><input id="pn" class="inp" value="${esc(P.name)}" placeholder="нпр. Посни план — 2.000 kcal">${(P.name || '').trim() ? '' : '<div class="small" style="color:var(--bad)">Унесите назив — без њега се план не чува.</div>'}</div>
        <div class="field"><label for="ps">Намијењен</label><select id="ps" class="inp">${[['', 'свима'], ['f', 'женама (стандардна порција)'], ['m', 'мушкарцима (већа порција)']].map(([k, v]) => `<option value="${k}" ${(P.sex || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label for="pk">Циљне kcal дневно (необавезно)</label><input id="pk" class="inp num" inputmode="numeric" value="${P.kcal ?? ''}" placeholder="${n0(avg.kcal)}"></div>
        <div class="field full"><label for="pnote">Напомена</label><input id="pnote" class="inp" value="${esc(P.note || '')}" placeholder="нпр. за клијенте са тренингом 3× седмично"></div></section>
      <div class="banner info small lab-avg"><div><b>Седмични просјек:</b> <span id="pavg">${totStr(avg)} · влакна ${n0(avg.fib)} g</span></div></div>
      ${P.days.map(dayHtml).join('')}
      <datalist id="drinkList">${PF_DRINKS.map(([n]) => `<option value="${esc(n)}">`).join('')}</datalist></div>`;
    window.scrollTo(0, y);
    bind();
  };

  const refreshTotals = () => {
    P.days.forEach((d, di) => { const el = main.querySelector(`[data-tot="${di}"]`); if (el) el.textContent = totStr(dayRecipeTotals({ meals: d.meals.filter((m) => m[1]) })); });
    const a = avgOf(); main.querySelector('#pavg').textContent = `${totStr(a)} · влакна ${n0(a.fib)} g`;
    main.querySelector('#pk').placeholder = n0(a.kcal);
  };

  const bind = () => {
    const $ = (s) => main.querySelector(s);
    $('#pn').oninput = (e) => { P.name = e.target.value; main.querySelector('h1').textContent = P.name || 'План исхране'; persist(); };
    $('#pn').onchange = () => draw();
    $('#ps').onchange = (e) => { P.sex = e.target.value; persist(); };
    $('#pk').oninput = (e) => { const n = parseNum(e.target.value); P.kcal = n === null || Number.isNaN(n) || n < 800 || n > 6000 ? null : Math.round(n); persist(); };
    $('#pnote').oninput = (e) => { P.note = e.target.value; persist(); };
    main.querySelectorAll('.lab-day').forEach((sec) => {
      const d = P.days[+sec.dataset.d];
      sec.querySelector('[data-dt]').onchange = (e) => { d.type = e.target.value; persist(); };
      sec.querySelector('[data-dod]').oninput = (e) => { d.dodaci = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); persist(); };
      sec.querySelector('[data-drink]').oninput = (e) => { d.drink = e.target.value.trim(); persist(); };
      sec.querySelectorAll('.mealrow').forEach((row) => {
        const m = d.meals[+row.dataset.m];
        row.querySelector('[data-f="s"]').onchange = (e) => { m[0] = e.target.value; persist(); };
        row.querySelector('[data-f="r"]').onchange = (e) => { m[1] = e.target.value; refreshTotals(); persist(); };
        row.querySelector('[data-f="p"]').onchange = (e) => { m[2] = e.target.value; refreshTotals(); persist(); };
      });
      sec.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { d.meals.splice(+b.dataset.rm, 1); persist(); draw(); }));
      sec.querySelector('[data-addm]').onclick = () => {
        const used = d.meals.map((m) => m[0]);
        d.meals.push([MEAL_SLOTS.find((s) => !used.includes(s)) || MEAL_SLOTS[1], '', P.sex === 'm' ? 'big' : 'std']); draw();
      };
      const five = sec.querySelector('[data-five]');
      if (five) five.onclick = () => { d.meals = MEAL_SLOTS.map((s) => [s, '', P.sex === 'm' ? 'big' : 'std']); draw(); };
      const prev = sec.querySelector('[data-prev]');
      if (prev) prev.onclick = async () => {
        const di = +sec.dataset.d, p = P.days[di - 1];
        if (d.meals.length && !(await confirmDlg(`Замијенити оброке за ${esc(d.day)} оброцима из дана ${esc(p.day)}?`, { okText: 'Копирај' }))) return;
        d.meals = p.meals.map((m) => [...m]); d.type = p.type; d.dodaci = [...(p.dodaci || [])]; d.drink = p.drink || '';
        persist(); draw();
      };
    });
  };

  draw();
}

