import { describe, it, expect } from 'vitest';
import { RECIPES, RECIPE, WEEK_PLANS, PF_CHAPTER, PF_FAST, dayRecipeTotals, shoppingList, suggestWeekPlan } from '../src/data/posno-fit.js';

describe('Посно & Фит', () => {
  it('рецепти су потпуни (шифра, поглавље, пост, састојци, макронутријенти)', () => {
    expect(RECIPES.length).toBe(56);
    expect(new Set(RECIPES.map((r) => r.code)).size).toBe(RECIPES.length);
    for (const r of RECIPES) {
      expect(PF_CHAPTER[r.ch], r.code).toBeTruthy();
      expect(PF_FAST[r.fast], r.code).toBeTruthy();
      expect(r.name && r.prep && r.tip, r.code).toBeTruthy();
      expect(/[a-z]{3}/i.test(r.name + r.prep), r.code + ' има латиницу').toBe(false);
      if (r.batch) { expect(r.batch.length).toBeGreaterThan(2); expect(r.serv).toBeGreaterThan(1); }
      else { expect(r.std.length).toBe(r.big.length); expect(r.std.length).toBeGreaterThan(2); }
      expect(r.m.length).toBe(5);
      for (const [a, b] of r.m) { expect(a).toBeGreaterThanOrEqual(0); expect(b).toBeGreaterThanOrEqual(a); }
    }
  });

  it('сви оброци у плановима постоје, а збир рецепата одговара дневном збиру из плана', () => {
    for (const p of WEEK_PLANS) {
      expect(p.days.length).toBe(7);
      for (const d of p.days) {
        for (const [, code] of d.meals) expect(RECIPE[code], `${p.id} ${d.day} ${code}`).toBeTruthy();
        const t = dayRecipeTotals(d);
        // PDF збир = рецепти + додаци, па рецепти никад нису изнад збира, а без додатака су скоро исти
        expect(t.kcal, `${p.id} ${d.day}`).toBeLessThanOrEqual(d.tot.kcal + 5);
        if (!d.dodaci.length) expect(Math.abs(t.kcal - d.tot.kcal), `${p.id} ${d.day}`).toBeLessThan(10);
      }
    }
  });

  it('листа за куповину сабира намирнице, а препорука бира ближи план', () => {
    const l = shoppingList(WEEK_PLANS[0]);
    expect(l.length).toBeGreaterThan(30);
    expect(l.every((x) => x.qty > 0)).toBe(true);
    expect(suggestWeekPlan(1800).plan.id).toBe('pf-z');
    expect(suggestWeekPlan(2600).plan.id).toBe('pf-m');
    expect(suggestWeekPlan(null)).toBe(null);
  });
});
