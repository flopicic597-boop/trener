// Лаб: спаја уграђене рецепте и планове („Посно & Фит“) са сопственим из базе.
// Збирке RECIPES / RECIPE / WEEK_PLANS / WEEK_PLAN се мијењају на мјесту, па сви постојећи екрани
// (рецепти, калкулатор, план клијента, штампа) аутоматски виде и сопствени садржај.
//  • рецепт са baseCode замјењује уграђени рецепт исте шифре („измијењен“)
//  • рецепт без baseCode је нови сопствени рецепт (шифра М.01, М.02 …)
import { RECIPES, RECIPE, WEEK_PLANS, WEEK_PLAN, dayRecipeTotals } from './posno-fit.js';

const BASE_RECIPES = RECIPES.slice();
const BASE_RECIPE = Object.fromEntries(BASE_RECIPES.map((r) => [r.code, r]));
const BASE_PLANS = WEEK_PLANS.slice();
for (const p of BASE_PLANS) p.short = p.sex === 'f' ? 'жене' : 'мушкарци';

export const builtinRecipe = (code) => BASE_RECIPE[code] || null;
export const isBuiltinPlan = (id) => BASE_PLANS.some((p) => p.id === id);

const KEYS = ['kcal', 'p', 'c', 'f', 'fib'];
const r1 = (v) => Math.round(v * 10) / 10;

/** Сопствени план из базе → облик као уграђени (збирови по дану, просјек, циљ) */
export function normalizePlan(row) {
  const days = (row.days || []).map((d) => {
    const meals = (d.meals || []).filter((m) => RECIPE[m[1]]);
    const t = dayRecipeTotals({ meals });
    return { day: d.day, type: d.type || '', fish: /риб/i.test(d.type || ''), meals, dodaci: d.dodaci || [], drink: d.drink || '', tot: Object.fromEntries(KEYS.map((k) => [k, r1(t[k])])) };
  });
  const n = days.filter((d) => d.meals.length).length || 1;
  const avg = Object.fromEntries(KEYS.map((k) => [k, r1(days.reduce((a, d) => a + d.tot[k], 0) / n)]));
  const kcal = row.kcal || Math.round(avg.kcal);
  return {
    id: row.id, own: true, name: row.name, short: row.name, sex: row.sex || '', note: row.note || '',
    kcal, protein: Array.isArray(row.protein) ? row.protein : [Math.round(avg.p * 0.95), Math.round(avg.p * 1.05)],
    days, avg,
  };
}

/** Примијени сопствени садржај (живи записи из базе) на збирке у меморији */
export function applyLab(recipeRows = [], planRows = []) {
  const live = (r) => r && !r.deleted && !r.archived;
  const over = new Map(), extra = [];
  for (const r of recipeRows.filter(live)) {
    const rec = { ...r, own: r.baseCode ? 'edit' : 'new' };
    if (r.baseCode && BASE_RECIPE[r.baseCode]) over.set(r.baseCode, { ...rec, code: r.baseCode });
    else if (!r.baseCode) extra.push(rec);
  }
  extra.sort((a, b) => a.code.localeCompare(b.code, 'sr', { numeric: true }));
  RECIPES.length = 0;
  RECIPES.push(...BASE_RECIPES.map((r) => over.get(r.code) || r), ...extra);
  for (const k of Object.keys(RECIPE)) delete RECIPE[k];
  for (const r of RECIPES) RECIPE[r.code] = r;

  WEEK_PLANS.length = 0;
  WEEK_PLANS.push(...BASE_PLANS, ...planRows.filter(live).map(normalizePlan).sort((a, b) => a.name.localeCompare(b.name, 'sr')));
  for (const k of Object.keys(WEEK_PLAN)) delete WEEK_PLAN[k];
  for (const p of WEEK_PLANS) WEEK_PLAN[p.id] = p;
}

/** Учитај из базе и примијени (позива се прије сваког приказа, да се види и оно што је стигло синхронизацијом) */
export async function loadLab(repo) {
  const [recipes, plans] = await Promise.all([repo.listRecipes(), repo.listMealPlans()]);
  applyLab(recipes, plans);
}
