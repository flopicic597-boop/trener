// Лаб: провјера сопствених рецепата и седмичних планова исхране.
// Рецепт: { code, baseCode (шифра уграђеног рецепта који замјењује, или null), name, ch, fast, min,
//   std/big: [[намирница, количина, јединица]] (по порцији) ИЛИ batch + serv + unit (тепсија за више порција),
//   prep, tip, m: [[kcal стандардна, већа], [протеини], [УХ], [масти], [влакна]] }
// План: { name, sex ('f' | 'm' | ''), kcal (циљ, необавезно), days: [{ day, type, meals: [[оброк, шифра рецепта, 'std' | 'big']], dodaci: [], drink }] }

export const RECIPE_FASTS = ['voda', 'voda-ulje', 'ulje', 'riba'];
export const UNITS = ['g', 'ml', 'ком', 'кашика', 'кашичица', 'прстохват'];
export const MEAL_SLOTS = ['Доручак', 'Ужина', 'Ручак', 'Десерт уз ручак', 'Вечера'];
export const DAYS = ['Понедјељак', 'Уторак', 'Сриједа', 'Четвртак', 'Петак', 'Субота', 'Недјеља'];

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const okQty = (q) => q === null || (num(q) && q >= 0 && q <= 100000);
const okRow = (r) => Array.isArray(r) && typeof r[0] === 'string' && r[0].trim() !== '' && okQty(r[1]) && typeof r[2] === 'string';

export function validateRecipe(r) {
  const e = {};
  if (!(r.name || '').trim()) e.name = 'Унесите назив рецепта.';
  if (!(r.code || '').trim()) e.code = 'Недостаје шифра рецепта.';
  if (!RECIPE_FASTS.includes(r.fast)) e.fast = 'Изаберите врсту поста.';
  if (!(r.ch || '').trim()) e.ch = 'Изаберите поглавље.';
  if (r.batch) {
    if (!Array.isArray(r.batch) || !r.batch.length || !r.batch.every(okRow)) e.ingr = 'Провјерите састојке (назив и количина).';
    if (!(num(r.serv) && r.serv >= 1 && r.serv <= 100)) e.serv = 'Број порција мора бити између 1 и 100.';
  } else {
    if (!Array.isArray(r.std) || !r.std.length || !r.std.every(okRow)) e.ingr = 'Додајте бар један састојак са називом.';
    else if (!Array.isArray(r.big) || r.big.length !== r.std.length || !r.big.every(okRow)) e.ingr = 'Свака намирница треба количину за стандардну и већу порцију.';
  }
  if (!Array.isArray(r.m) || r.m.length !== 5 || !r.m.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => num(v) && v >= 0 && v <= 10000))) e.m = 'Провјерите енергију и макронутријенте (бројеви, 0 или више).';
  if (!(num(r.min) && r.min >= 0 && r.min <= 1440)) e.min = 'Вријеме припреме је у минутама (0–1440).';
  return e;
}

export function validateMealPlan(p) {
  const e = {};
  if (!(p.name || '').trim()) e.name = 'Унесите назив плана.';
  if (!Array.isArray(p.days) || p.days.length < 1 || p.days.length > 14) e.days = 'План треба да има од 1 до 14 дана.';
  else if (!p.days.every((d) => d && typeof d.day === 'string' && Array.isArray(d.meals) && d.meals.every((m) => Array.isArray(m) && typeof m[0] === 'string' && typeof m[1] === 'string' && (m[2] === 'std' || m[2] === 'big')))) e.days = 'Неисправан оброк у плану.';
  if (p.kcal !== null && p.kcal !== undefined && !(num(p.kcal) && p.kcal >= 800 && p.kcal <= 6000)) e.kcal = 'Циљне калорије између 800 и 6000 (или празно).';
  return e;
}

/** Слободна шифра за нови сопствени рецепт: М.01, М.02 … */
export function nextOwnCode(usedCodes) {
  const used = new Set(usedCodes);
  for (let i = 1; i < 1000; i++) { const c = 'М.' + String(i).padStart(2, '0'); if (!used.has(c)) return c; }
  return 'М.' + Date.now();
}

/** Празан седмични план: 7 дана × 5 оброка без изабраних рецепата */
export function emptyWeek() {
  return DAYS.map((day) => ({ day, type: '', meals: [], dodaci: [], drink: '' }));
}
