import { describe, it, expect } from 'vitest';
import { PROGRAM_LIBRARY } from '../src/data/program-library.js';

// Мишићне групе по вјежбама из програма Upper & Lower (мушкарци)
const GROUPS = {
  'квадрицепс': ['ex-v19', 'ex-e18', 'ex-v21', 'ex-x6', 'ex-x2', 'ex-s20', 'ex-s39', 'ex-e1', 'ex-x4'],
  'задња ложа и глутеус': ['ex-s19', 'ex-e8', 'ex-e13', 'ex-v24'],
  'груди': ['ex-v7', 'ex-v9', 'ex-e3', 'ex-v8', 'ex-x33', 'ex-x32', 'ex-e9'],
  'леђа': ['ex-x20', 'ex-v2', 'ex-e14', 'ex-e6', 'ex-x21', 'ex-v11', 'ex-s24'],
  'рамена': ['ex-e15', 'ex-v14', 'ex-e20', 'ex-x40', 'ex-x42', 'ex-e4'],
  'бицепс': ['ex-s37', 'ex-x58', 'ex-v16', 'ex-x50', 'ex-x52'],
  'трицепс': ['ex-e11', 'ex-x54', 'ex-x30', 'ex-v17', 'ex-v18', 'ex-x36', 'ex-s38'],
};

describe('Upper & Lower 3× седмично (мушкарци)', () => {
  const weeks = PROGRAM_LIBRARY.filter((p) => p.cat === 'sl-m3');
  it('4 седмице × 3 тренинга = 12 тренинга мјесечно', () => {
    expect(weeks.length).toBe(4);
    for (const w of weeks) expect(w.dayList.length).toBe(3);
  });
  it('свака мишићна група најмање 2 пута седмично, кор на сваком тренингу', () => {
    for (const w of weeks) {
      for (const [g, ids] of Object.entries(GROUPS)) {
        const n = w.dayList.filter((d) => d.items.some((x) => ids.includes(x.id))).length;
        expect(n, `${w.name}: ${g}`).toBeGreaterThanOrEqual(2);
      }
      for (const d of w.dayList) expect(d.items.some((x) => /^Кор/.test(x.note || '')), `${w.name}: ${d.name}`).toBe(true);
    }
  });
  it('вјежбе су из петодневног програма за мушкарце', () => {
    const src = new Set(PROGRAM_LIBRARY.filter((p) => p.cat === 'sl-m').flatMap((p) => p.dayList.flatMap((d) => d.items.map((x) => x.id))));
    for (const w of weeks) for (const d of w.dayList) for (const x of d.items) expect(src.has(x.id), `${d.name}: ${x.id}`).toBe(true);
  });
});
