import { describe, it, expect } from 'vitest';
import { RECIPES } from '../src/data/posno-fit.js';
import { calcShopping, ingredientInfo, isSkipped, fmtQty, okWithoutOil, PF_GROUPS, PF_FREQ } from '../src/data/pf-kalkulator.js';
import { PROGRAM_LIBRARY, planNote } from '../src/data/program-library.js';

const ALL = RECIPES.map((r) => r.code);
const q = (l, n) => l.find((x) => x.name === n)?.qty;

describe('Калкулатор намирница', () => {
  it('свака намирница из рецепата има групу и учесталост куповине', () => {
    const G = new Set(PF_GROUPS.map((g) => g[0])), F = new Set(PF_FREQ.map((f) => f[0]));
    for (const r of RECIPES) for (const [n] of (r.batch || r.std)) {
      if (isSkipped(n)) continue;
      const i = ingredientInfo(n);
      expect(i, `${r.code} ${n}`).toBeTruthy();
      expect(G.has(i[1]) && F.has(i[2]), n).toBe(true);
    }
  });

  it('сви рецепти за једну стандардну порцију дају исте количине као оригинални калкулатор', () => {
    const l = calcShopping(ALL, 1, 0);
    expect(q(l, 'Овсене пахуљице')).toBe(140);
    expect(q(l, 'Маслиново уље')).toBe(160);
    expect(q(l, 'Банана')).toBe(505);
    expect(q(l, 'Паприка')).toBe(900);
    expect(q(l, 'Бадемов напитак (незаслађен)')).toBe(860);
    expect(q(l, 'Биљни протеин')).toBe(135);
    expect(fmtQty(q(l, 'Тиквице'), 'g')).toBe('1,1 kg');
  });

  it('већа порција и број особа повећавају количине; без уља нема уља ни јела на уљу и са рибом', () => {
    const one = q(calcShopping(['7.01'], 1, 0), 'Овсене пахуљице');
    expect(q(calcShopping(['7.01'], 2, 0), 'Овсене пахуљице')).toBe(one * 2);
    expect(q(calcShopping(['7.01'], 0, 1), 'Овсене пахуљице')).toBeGreaterThan(one);
    const no = calcShopping(ALL, 1, 0, { noOil: true });
    expect(q(no, 'Маслиново уље')).toBeUndefined();
    expect(q(no, 'Лосос')).toBeUndefined();
    expect(RECIPES.filter(okWithoutOil).length).toBe(27);
    expect(calcShopping([], 1, 0)).toEqual([]);
  });

  it('готови програми не помињу аутора', () => {
    for (const p of PROGRAM_LIBRARY) expect(JSON.stringify(p) + planNote(p, p.dayList[0])).not.toMatch(/Вукоти|Vukoti|LIFESTYLE/i);
  });
});
