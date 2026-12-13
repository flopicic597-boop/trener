// „Мој тренинг“ → картица Исхрана: сви рецепти тренера (кувар „Посно & Фит“ + његови сопствени и
// измијењени рецепти) и калкулатор калорија (Mifflin-St Jeor) са дневним бројачем шта је поједено.
// Учитава се тек кад се картица отвори (рецепти су велики).
import { esc, fmtNum, parseNum, normSearch, today } from '../lib/util.js';
import { RECIPES, RECIPE, PF_CHAPTERS, PF_CHAPTER, PF_FAST } from '../data/posno-fit.js';
import { applyLab } from '../data/lab.js';
import { nutritionTargets, ACTIVITY } from '../domain/assessment.js';

const n0 = (v) => fmtNum(Math.round(v), 0);
const n1 = (v) => fmtNum(Math.round(v * 10) / 10);
const fst = { q: '', ch: '' };

export const GOALS = { down: 'Мршављење (−15 %)', none: 'Одржавање', up: 'Мишићна маса (+10 %)' };

/** Рецепти тренера: уграђени + његови из базе (замјене по шифри, нови М.01…) */
export function loadRecipes(rows) { applyLab(rows || [], []); return RECIPES; }

/** Узраст из датума рођења */
export function ageFrom(birth, t = today()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth || '')) return null;
  const [y, m, d] = birth.split('-').map(Number), [ty, tm, td] = t.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

/** Подаци за калкулатор: сачувани унос, па профил од тренера, па посљедња тежина */
export function calcInput(saved, client, lastKg) {
  const s = saved || {};
  return {
    sex: s.sex || client?.sex || 'f',
    age: s.age ?? ageFrom(client?.birthDate) ?? null,
    cm: s.cm ?? client?.heightCm ?? null,
    kg: s.kg ?? lastKg ?? null,
    activity: s.activity || client?.activity || 1.375,
    goal: s.goal || client?.vjGoalDir || 'none',
  };
}
export function calcResult(inp) {
  const r = nutritionTargets({ sex: inp.sex, kg: inp.kg, cm: inp.cm, age: inp.age, activity: Number(inp.activity), goalDir: inp.goal });
  if (!r) return null;
  return { ...r, kcal: Math.round(r.kcal / 10) * 10, protein: [Math.round(r.protein[0]), Math.round(r.protein[1])] };
}
/** Збир поједеног данас */
export function eatenTotals(items) {
  return (items || []).reduce((a, x) => ({ kcal: a.kcal + (x.kcal || 0), p: a.p + (x.p || 0), c: a.c + (x.c || 0), f: a.f + (x.f || 0) }), { kcal: 0, p: 0, c: 0, f: 0 });
}

/* ---------------- приказ ---------------- */
const tabs = (sub) => `<nav class="vj-seg" aria-label="Исхрана"><a href="#/hrana" class="${sub === 'r' ? 'on' : ''}">🥗 Рецепти</a><a href="#/hrana/kalk" class="${sub === 'k' ? 'on' : ''}">🔥 Калкулатор калорија</a></nav>`;

function recipeList() {
  const q = normSearch(fst.q.trim());
  const list = RECIPES.filter((r) => (!fst.ch || r.ch === fst.ch) && (!q || normSearch(r.name + ' ' + r.code).includes(q)));
  const own = RECIPES.filter((r) => r.own === 'new').length;
  return `<div class="vj-search"><input id="r-q" type="search" placeholder="Тражи рецепт (нпр. каша, риба, салата)…" value="${esc(fst.q)}" autocomplete="off" enterkeyhint="search"></div>
    <div class="vj-chips" role="tablist"><button type="button" class="${!fst.ch ? 'on' : ''}" data-ch="">Све (${RECIPES.length})</button>${PF_CHAPTERS.filter(([k]) => RECIPES.some((r) => r.ch === k)).map(([k, l]) => `<button type="button" class="${fst.ch === k ? 'on' : ''}" data-ch="${k}">${esc(l)}</button>`).join('')}</div>
    <p class="vj-muted vj-small">${list.length} ${list.length % 10 === 1 && list.length % 100 !== 11 ? 'рецепт' : [2, 3, 4].includes(list.length % 10) && ![12, 13, 14].includes(list.length % 100) ? 'рецепта' : 'рецепата'}${own ? ` · ${own} тренерових` : ''}</p>
    <div class="vj-rlist">${list.map((r) => `<a class="vj-card vj-rcard" href="#/hrana/r/${encodeURIComponent(r.code)}">
      <div class="vj-rtop"><span class="vj-chip">${esc(r.code)}</span><span class="vj-chip">${esc(PF_FAST[r.fast]?.[0] || '')}</span><span class="vj-muted vj-small">⏱ ${r.min} мин</span></div>
      <b>${esc(r.name)}</b><span class="vj-rmac">🔥 ${n0(r.m[0][0])} kcal · 💪 ${n1(r.m[1][0])} g протеина</span></a>`).join('') || '<p class="vj-muted">Нема рецепта за ову претрагу.</p>'}</div>`;
}

export function recipeDetail(code, size = 0) {
  const r = RECIPE[code];
  if (!r) return '<p class="vj-card">Рецепт није пронађен.</p>';
  const rows = r.batch ? r.batch : size ? r.big : r.std;
  return `<article class="vj-recipe">
    <div class="vj-rtop"><span class="vj-chip">${esc(r.code)}</span><span class="vj-chip">${esc(PF_FAST[r.fast]?.[0] || '')}</span><span class="vj-chip">⏱ ${r.min} мин</span><span class="vj-chip">${esc(PF_CHAPTER[r.ch] || '')}</span></div>
    <h1 class="vj-rname">${esc(r.name)}</h1>
    ${r.batch ? `<p class="vj-muted vj-small">Тепсија за ${r.serv} порција — стандардна порција = ${esc(r.unit?.[0] || '')}, већа = ${esc(r.unit?.[1] || '')}.</p>`
      : `<nav class="vj-seg small"><button type="button" data-size="0" class="${size ? '' : 'on'}">Стандардна порција</button><button type="button" data-size="1" class="${size ? 'on' : ''}">Већа порција</button></nav>`}
    <div class="vj-macros">${[['kcal', 0, ''], ['протеини', 1, ' g'], ['УХ', 2, ' g'], ['масти', 3, ' g']].map(([l, k, u]) => `<div><b>${k ? n1(r.m[k][size]) : n0(r.m[k][size])}${u}</b><span>${l}</span></div>`).join('')}</div>
    <section class="vj-card"><h2>Састојци</h2><ul class="vj-ingr">${rows.map(([n, q, u]) => `<li><span>${esc(n)}</span><b>${q == null ? '' : n1(q) + ' ' + esc(u)}</b></li>`).join('')}</ul></section>
    <section class="vj-card"><h2>Припрема</h2><p class="vj-prep">${esc(r.prep || '')}</p>${r.tip ? `<p class="vj-tipbox">💡 ${esc(r.tip)}</p>` : ''}</section>
    <button type="button" class="vj-btn primary big" data-eat="${esc(r.code)}">＋ Поједено данас (${size ? 'већа' : 'стандардна'} порција)</button>
  </article>`;
}

function calcView(c, items) {
  const r = calcResult(c), eaten = eatenTotals(items);
  const sel = (id, opts, v) => `<select id="${id}">${Object.entries(opts).map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const bar = (got, goal, label, unit) => { const pct = goal ? Math.min(100, Math.round((got / goal) * 100)) : 0; const over = goal && got > goal * 1.05; return `<div class="vj-eatbar ${over ? 'over' : ''}"><div class="vj-eatlbl"><span>${label}</span><b>${n0(got)} / ${goal ? n0(goal) : '—'} ${unit}</b></div><div class="vj-bar big"><i style="width:${pct}%"></i></div>${goal ? `<small>${over ? 'преко циља ' + n0(got - goal) : 'остало још ' + n0(Math.max(0, goal - got))} ${unit}</small>` : ''}</div>`; };
  return `<section class="vj-card vj-calc"><h2>Моја дневна потреба</h2>
      <div class="vj-cgrid">
        <label class="vj-f"><span>Пол</span>${sel('c-sex', { f: 'Жена', m: 'Мушкарац' }, c.sex)}</label>
        <label class="vj-f"><span>Године</span><input id="c-age" inputmode="numeric" value="${c.age ?? ''}" placeholder="нпр. 30"></label>
        <label class="vj-f"><span>Висина (cm)</span><input id="c-cm" inputmode="decimal" value="${c.cm ?? ''}" placeholder="нпр. 168"></label>
        <label class="vj-f"><span>Тежина (kg)</span><input id="c-kg" inputmode="decimal" value="${c.kg === null || c.kg === undefined ? '' : fmtNum(c.kg)}" placeholder="нпр. 62"></label>
        <label class="vj-f wide"><span>Активност</span>${sel('c-act', ACTIVITY, c.activity)}</label>
        <label class="vj-f wide"><span>Циљ</span>${sel('c-goal', GOALS, c.goal)}</label>
      </div>
      ${r ? `<div class="vj-cres"><div class="vj-cbig"><b>${n0(r.kcal)}</b><span>kcal дневно</span></div>
        <div class="vj-macros"><div><b>${n0(r.bmr)}</b><span>базални</span></div><div><b>${n0(r.tdee)}</b><span>потрошња</span></div><div><b>${r.protein[0]}–${r.protein[1]}</b><span>g протеина</span></div><div><b>${n1(r.waterL)}</b><span>л воде</span></div></div>
        <p class="vj-muted vj-small">Формула Mifflin-St Jeor. Оријентационо — за посебан режим исхране питај тренера.</p></div>`
        : '<p class="vj-muted vj-small">Попуни пол, године, висину и тежину.</p>'}
    </section>
    <section class="vj-card vj-today"><h2>Поједено данас</h2>
      ${bar(eaten.kcal, r?.kcal, '🔥 Калорије', 'kcal')}${bar(eaten.p, r?.protein[0], '💪 Протеини', 'g')}
      <ul class="vj-eaten">${(items || []).map((x, i) => `<li><div><b>${esc(x.name)}</b><small>${x.size ? esc(x.size) + ' · ' : ''}${n0(x.kcal)} kcal · П ${n1(x.p)} g</small></div><button type="button" class="vj-x" data-del="${i}" aria-label="Обриши">✕</button></li>`).join('') || '<li class="vj-muted vj-small">Још ништа. Додај рецепт (дугме „＋ Поједено данас“ у рецепту) или нешто друго испод.</li>'}</ul>
      <details class="vj-other"><summary>＋ Додај нешто друго</summary>
        <div class="vj-cgrid"><label class="vj-f wide"><span>Шта</span><input id="o-name" placeholder="нпр. јабука, кафа са млијеком"></label>
          <label class="vj-f"><span>kcal</span><input id="o-kcal" inputmode="numeric" placeholder="нпр. 80"></label><label class="vj-f"><span>протеини (g)</span><input id="o-p" inputmode="decimal" placeholder="0"></label></div>
        <button type="button" class="vj-btn primary" id="o-add">Додај</button></details>
    </section>`;
}

export function foodView({ sub, code, size, calc, items }) {
  if (sub === 'd') return `<div class="vj-wrap vj-food"><a href="#/hrana" class="vj-back">‹ Рецепти</a>${recipeDetail(code, size)}</div>`;
  return `<div class="vj-wrap vj-food"><header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>Исхрана</h1></div></header>
    ${tabs(sub)}${sub === 'k' ? calcView(calc, items) : recipeList()}</div>`;
}

/* ---------------- догађаји ---------------- */
export function bindFood(root, { sub, code, saveCalc, addEaten, delEaten, rerender, setSize, toast }) {
  if (sub === 'r') {
    const q = root.querySelector('#r-q');
    q.oninput = () => { fst.q = q.value; const pos = q.selectionStart; rerender().then(() => { const n = root.querySelector('#r-q'); n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* */ } }); };
    root.querySelectorAll('[data-ch]').forEach((b) => (b.onclick = () => { fst.ch = b.dataset.ch; rerender(); }));
  }
  if (sub === 'd') {
    root.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => setSize(Number(b.dataset.size))));
    root.querySelector('[data-eat]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const r = RECIPE[code], i = Number(root.querySelector('[data-size].on')?.dataset.size || 0);
      await addEaten({ name: r.name, code: r.code, size: r.batch ? 'порција' : i ? 'већа порција' : 'стандардна', kcal: r.m[0][i], p: r.m[1][i], c: r.m[2][i], f: r.m[3][i] });
      btn.textContent = '✓ Додато у „Поједено данас“'; toast('Додато у „Поједено данас“ (Калкулатор калорија).');
    });
  }
  if (sub === 'k') {
    const v = (id) => root.querySelector(id).value;
    const read = () => ({ sex: v('#c-sex'), age: parseNum(v('#c-age')), cm: parseNum(v('#c-cm')), kg: parseNum(v('#c-kg')), activity: Number(v('#c-act')), goal: v('#c-goal') });
    root.querySelectorAll('.vj-calc select, .vj-calc input').forEach((el) => (el.onchange = async () => {
      const c = read();
      if ([c.age, c.cm, c.kg].some((x) => Number.isNaN(x))) { toast('Упиши бројеве.', true); return; }
      await saveCalc(c); rerender();
    }));
    root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { await delEaten(Number(b.dataset.del)); rerender(); }));
    root.querySelector('#o-add').onclick = async () => {
      const name = v('#o-name').trim(), kcal = parseNum(v('#o-kcal')), p = parseNum(v('#o-p')) ?? 0;
      if (!name || kcal === null || Number.isNaN(kcal) || kcal < 0 || kcal > 5000 || Number.isNaN(p)) { toast('Упиши шта и колико kcal.', true); return; }
      await addEaten({ name, kcal, p, c: 0, f: 0 }); rerender();
    };
  }
}
