import { describe, it, expect, afterEach } from 'vitest';
import { createDb } from '../src/data/db.js';
import { createRepo } from '../src/data/repo.js';
import { RECIPES, RECIPE, WEEK_PLANS, WEEK_PLAN } from '../src/data/posno-fit.js';
import { applyLab, loadLab, builtinRecipe } from '../src/data/lab.js';
import { calcShopping } from '../src/data/pf-kalkulator.js';
import { exportBackup, validateBackup } from '../src/io/backup.js';
import { emptyWeek } from '../src/domain/content.js';

let n = 0;
const mk = async () => { const db = createDb('lab-test-' + (++n) + '-' + Date.now()); const repo = createRepo(db); await repo.init(); return { db, repo }; };
const own = (over = {}) => ({ name: 'Мој шејк', ch: 'smuti', fast: 'voda', min: 5, serv: 1, std: [['Банана', 100, 'g'], ['Мој посебан прах', 30, 'g']], big: [['Банана', 150, 'g'], ['Мој посебан прах', 45, 'g']], prep: 'Измиксати.', tip: '', m: [[300, 450], [25, 37], [40, 60], [5, 7], [4, 6]], ...over });

afterEach(() => applyLab([], []));

describe('Лаб: сопствени рецепти и планови', () => {
  it('нови рецепт добија шифру М.01 и појављује се у збирци и калкулатору', async () => {
    const { repo } = await mk();
    const r = await repo.saveRecipe(own());
    expect(r.code).toBe('М.01');
    await loadLab(repo);
    expect(RECIPES.length).toBe(57);
    expect(RECIPE['М.01'].own).toBe('new');
    const l = calcShopping(['М.01'], 2, 0);
    expect(l.find((x) => x.name === 'Банана').qty).toBe(200);
    expect(l.find((x) => x.name === 'Мој посебан прах').group).toBe('ostalo');
    expect((await repo.saveRecipe(own({ name: 'Други' }))).code).toBe('М.02');
  });

  it('измјена уграђеног рецепта га замјењује, а „врати оригинал“ враћа књижни рецепт', async () => {
    const { repo } = await mk();
    const base = builtinRecipe('7.01');
    const a = await repo.saveRecipe({ ...JSON.parse(JSON.stringify(base)), baseCode: '7.01', name: 'Овсена каша — моја' });
    await loadLab(repo);
    expect(RECIPES.length).toBe(56);
    expect(RECIPE['7.01'].name).toBe('Овсена каша — моја');
    // поновна измјена не прави други запис
    const b = await repo.saveRecipe({ ...JSON.parse(JSON.stringify(base)), baseCode: '7.01', name: 'Друга измјена' });
    expect(b.id).toBe(a.id);
    await repo.deleteRecipe(a.id);
    await loadLab(repo);
    expect(RECIPE['7.01'].name).toBe(base.name);
  });

  it('сопствени план исхране: збирови по дану из рецепата, у листи планова и у резервној копији', async () => {
    const { db, repo } = await mk();
    const days = emptyWeek();
    days[0].meals = [['Доручак', '7.01', 'std'], ['Ручак', '11.06', 'big']];
    const p = await repo.saveMealPlan({ name: 'Јелена — посни план', sex: 'f', days });
    await loadLab(repo);
    expect(WEEK_PLANS.length).toBe(3);
    const w = WEEK_PLAN[p.id];
    expect(w.days[0].tot.kcal).toBeCloseTo(RECIPE['7.01'].m[0][0] + RECIPE['11.06'].m[0][1], 0);
    expect(w.kcal).toBeGreaterThan(0);
    const file = await exportBackup(db);
    expect(file.formatVersion).toBe(4);
    expect(file.data.mealPlans.length).toBe(1);
    expect(validateBackup(file).ok).toBe(true);
    await expect(repo.saveMealPlan({ name: '', days })).rejects.toThrow();
  });
});
