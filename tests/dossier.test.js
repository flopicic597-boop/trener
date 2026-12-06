import { describe, it, expect } from 'vitest';
import { dossierRows, monthlyProgress, mainKey, monthList, strengthByMonth } from '../src/domain/dossier.js';
import { exerciseBests, suggestKg, e1rm } from '../src/domain/assessment.js';
import { paramSeries, PARAM } from '../src/domain/findings.js';

const F = (id, date, values) => ({ id, clientId: 'c', date, kind: 'body', createdAt: date + 'T10:00:00Z', deleted: 0, values });
const findings = [
  F('f1', '2026-07-14', [{ paramId: 'tezina', value: 91.4 }, { paramId: 'mast', value: 23.9 }, { paramId: 'misici', value: 38 }, { paramId: 'pmm', value: 60.5 }, { paramId: 'glukoza', value: 5 }]),
  F('f2', '2026-08-20', [{ paramId: 'tezina', value: 88.9 }, { paramId: 'mast', value: 20.5 }, { paramId: 'misici', value: 40.4 }]),
  F('f3', '2026-08-28', [{ paramId: 'tezina', value: 88.1 }, { paramId: 'mast', value: 18, method: 'navy' }]),
];

describe('Tanita параметри', () => {
  it('нови параметри постоје у каталогу', () => {
    for (const id of ['vodaKg', 'pmm', 'kosti', 'bmrIzmj', 'metStarost', 'impedanca']) expect(PARAM[id]).toBeTruthy();
  });
});

describe('картон', () => {
  it('разврстава по групама, почетно/посљедње/промјена, мјесечне вриједности', () => {
    const g = dossierRows(findings, { goal: 'смањење масти' });
    const ids = g.map((x) => x.id);
    expect(ids).toEqual(['osnovno', 'sastav', 'lab']);
    const w = g[0].rows.find((r) => r.key === 'tezina');
    expect(w.first).toEqual({ date: '2026-07-14', value: 91.4 });
    expect(w.last.value).toBe(88.1);
    expect(w.delta).toBeCloseTo(-3.3, 5);
    expect(w.verdict).toBe('better'); // циљ смањење → маса доле је боље
    expect(w.monthly).toEqual({ '2026-07': 91.4, '2026-08': 88.1 }); // посљедње у мјесецу
    // методе се не мијешају: ваге „mast“ и „mast@navy“ су засебни редови
    const sastav = g.find((x) => x.id === 'sastav').rows.map((r) => r.key);
    expect(sastav).toContain('mast'); expect(sastav).toContain('mast@navy');
    expect(sastav.indexOf('mast')).toBeLessThan(sastav.indexOf('pmm'));
  });
  it('главни кључ = метода са највише мјерења', () => {
    const s = paramSeries(findings);
    expect(mainKey(s, 'mast')).toBe('mast');
    expect(mainKey(s, 'struk')).toBe(null);
  });
  it('листа мјесеци', () => {
    expect(monthList('2026-03-15', 4)).toEqual(['2025-12', '2026-01', '2026-02', '2026-03']);
  });
});

describe('мјесечни напредак и максимуми', () => {
  const exMap = new Map([['bench', { id: 'bench', type: 'load' }], ['plank', { id: 'plank', type: 'time' }]]);
  const sessions = [
    { id: 's1', clientId: 'c', date: '2026-07-20', status: 'done' },
    { id: 's2', clientId: 'c', date: '2026-08-10', status: 'done' },
    { id: 's3', clientId: 'c', date: '2026-08-12', status: 'skipped' },
    { id: 's4', clientId: 'c', date: '2026-08-15', status: 'planned' },
    { id: 's5', clientId: 'c', date: '2026-08-25', status: 'done' },
  ];
  const S = (id, sessionId, exerciseId, reps, weightKg, done = 1, durationSec = null) => ({ id, sessionId, exerciseId, reps, weightKg, done, durationSec, deleted: 0 });
  const sets = [
    S('a', 's1', 'bench', 8, 60), S('b', 's1', 'bench', 6, 65),
    S('c', 's2', 'bench', 8, 65), S('d', 's2', 'plank', null, null, 1, 60),
    S('e', 's3', 'bench', 5, 100), // прескочен тренинг — не рачуна се
    S('f', 's5', 'bench', 5, 70), S('g', 's5', 'bench', 10, 50, 0), // незавршена серија
  ];
  it('максимуми по вјежби', () => {
    const b = exerciseBests(sets, new Map(sessions.map((s) => [s.id, s])));
    const bench = b.get('bench');
    expect(bench.top).toEqual({ kg: 70, reps: 5, date: '2026-08-25' });
    expect(bench.e1.value).toBeCloseTo(e1rm(65, 8), 5); // 65×8 = 82,3 > 70×5 = 81,7
    expect(bench.reps.reps).toBe(8);
    expect(b.get('plank').dur.sec).toBe(60);
    // искључен тренинг који се управо попуњава
    expect(exerciseBests(sets, new Map(sessions.map((s) => [s.id, s])), { excludeSessionId: 's5' }).get('bench').top.kg).toBe(65);
  });
  it('приједлог кг из 1RM', () => {
    expect(suggestKg(100, 1)).toBe(100);
    expect(suggestKg(100, 10)).toBe(75); // 100/1,333 = 75
    expect(suggestKg(82.33, 8)).toBe(65);
    expect(suggestKg(null, 8)).toBe(null);
  });
  it('мјесечни преглед', () => {
    const mp = monthlyProgress({ findings, sessions, sets, exMap, months: 3, today: '2026-08-31' });
    expect(mp.rows.map((r) => r.ym)).toEqual(['2026-08', '2026-07', '2026-06']);
    const [aug, jul] = mp.rows;
    expect(jul.done).toBe(1); expect(jul.volume).toBe(8 * 60 + 6 * 65);
    expect(aug.done).toBe(2); expect(aug.skipped).toBe(1); expect(aug.missed).toBe(1);
    expect(aug.setsDone).toBe(3); expect(aug.volume).toBe(8 * 65 + 5 * 70);
    expect(aug.body.tezina.value).toBe(88.1);
    expect(aug.body.tezina.delta).toBeCloseTo(-3.3, 5);
    expect(aug.body.mast.key).toBe('mast');
    expect(aug.prs).toBe(1);
    expect(aug.lifts[0].exerciseId).toBe('bench');
    expect(strengthByMonth(sets, new Map(sessions.map((s) => [s.id, s]))).get('bench')['2026-07']).toBeCloseTo(e1rm(65, 6), 5);
  });
});

describe('увоз мјерења по имену', () => {
  const file = { format: 'trener-mjerenja', version: 1, clients: [
    { firstName: 'Петар', lastName: 'Петровић', sex: 'm', heightCm: 180, findings: [{ date: '2026-07-14', title: 'Вага', values: [{ paramId: 'tezina', value: 91.4 }, { paramId: 'pmm', value: 60.5 }] }] },
    { firstName: 'Ана', lastName: 'Петровић', sex: 'f', heightCm: 168, findings: [{ date: '2026-07-14', values: [{ paramId: 'tezina', value: 58.2 }] }] },
  ] };
  it('препознаје постојећег клијента и латиницу, допуњава само празна поља', async () => {
    const { planMeasurementImport } = await import('../src/domain/dossier.js');
    const clients = [{ id: 'x', firstName: 'Petar', lastName: 'Petrovic', sex: 'm', heightCm: null, deleted: 0 }];
    const p = planMeasurementImport(file, clients, []);
    expect(p.ok).toBe(true);
    expect(p.items[0].existing.id).toBe('x');
    expect(p.items[0].clientPatch).toEqual({ heightCm: 180 });
    expect(p.items[1].existing).toBe(null);
    expect(p.items[1].newClient).toMatchObject({ firstName: 'Ана', sex: 'f', heightCm: 168, startDate: '2026-07-14' });
    expect(p.items[0].add[0].values[1]).toMatchObject({ paramId: 'pmm', unit: 'kg', value: 60.5 });
  });
  it('поновни увоз не дуплира', async () => {
    const { planMeasurementImport } = await import('../src/domain/dossier.js');
    const clients = [{ id: 'x', firstName: 'Петар', lastName: 'Петровић', deleted: 0 }];
    const findings = [{ id: 'f', clientId: 'x', date: '2026-07-14', deleted: 0, values: [{ paramId: 'pmm', value: 60.5 }, { paramId: 'tezina', value: 91.4 }] }];
    const p = planMeasurementImport(file, clients, findings);
    expect(p.items[0].add.length).toBe(0); expect(p.items[0].skip).toBe(1);
  });
  it('одбија непознат формат и параметар', async () => {
    const { planMeasurementImport } = await import('../src/domain/dossier.js');
    expect(planMeasurementImport({ format: 'x' }, [], []).ok).toBe(false);
    const bad = planMeasurementImport({ format: 'trener-mjerenja', clients: [{ firstName: 'A', lastName: 'B', findings: [{ date: '2026-01-01', values: [{ paramId: 'nepostoji', value: 1 }] }] }] }, [], []);
    expect(bad.ok).toBe(false);
  });
});

describe('мјесечни извјештај', () => {
  it('урађено и напредак у мјесецу', async () => {
    const { monthReport, prevMonth } = await import('../src/domain/dossier.js');
    expect(prevMonth('2026-12-06')).toBe('2026-11');
    expect(prevMonth('2026-01-15')).toBe('2025-12');
    const exMap = new Map([['bench', { id: 'bench', type: 'load', category: 'Груди' }]]);
    const sessions = [
      { id: 'a', date: '2026-07-20', status: 'done' },
      { id: 'b', date: '2026-08-05', status: 'done', programName: 'Горњи', energy: 4, soreness: 2, durationMin: 60 },
      { id: 'c', date: '2026-08-19', status: 'done', programName: 'Горњи', energy: 2, soreness: 4, durationMin: 60 },
      { id: 'd', date: '2026-08-21', status: 'skipped' },
      { id: 'e', date: '2026-08-28', status: 'planned' },
    ];
    const S = (id, sessionId, reps, weightKg) => ({ id, sessionId, exerciseId: 'bench', reps, weightKg, done: 1, deleted: 0 });
    const sets = [S('1', 'a', 8, 60), S('2', 'b', 8, 62.5), S('3', 'c', 6, 70), S('4', 'c', 6, 70)];
    const findings = [
      { id: 'f1', date: '2026-07-14', createdAt: 'x', deleted: 0, values: [{ paramId: 'tezina', value: 80 }] },
      { id: 'f2', date: '2026-08-14', createdAt: 'x', deleted: 0, values: [{ paramId: 'tezina', value: 78.5 }, { paramId: 'struk', value: 90 }] },
    ];
    const R = monthReport({ findings, sessions, sets, exMap, month: '2026-08', goal: 'смањење масти', today: '2026-09-02' });
    expect(R.from).toBe('2026-08-01'); expect(R.to).toBe('2026-08-31');
    expect(R.done).toBe(2); expect(R.skipped).toBe(1); expect(R.missed).toBe(1);
    expect(R.setsDone).toBe(3); expect(R.volume).toBe(8 * 62.5 + 2 * 6 * 70);
    expect(R.minutes).toBe(120); expect(R.avg.energy).toBe(3); expect(R.avg.soreness).toBe(3);
    expect(R.sessions.map((s) => s.sets)).toEqual([1, 2]);
    const b = R.exercises[0];
    expect(b.top).toEqual({ kg: 70, reps: 6 }); expect(b.pr).toBe(true); expect(R.prs).toBe(1);
    expect(b.delta).toBeCloseTo(70 * 1.2 - 60 * (1 + 8 / 30), 5);
    const w = R.body.find((x) => x.key === 'tezina');
    expect(w.before.value).toBe(80); expect(w.now.value).toBe(78.5); expect(w.verdict).toBe('better');
    expect(R.body.find((x) => x.key === 'struk').before).toBe(null);
    expect(R.groups[0]).toMatchObject({ name: 'Груди', sets: 3, prs: 1, sharePct: 100, maxKg: 70 });
    expect(R.groups[0].startPct).toBeCloseTo((84 / 76 - 1) * 100, 5);
    expect(R.history.map((h) => h.done)).toEqual([0, 0, 0, 0, 1, 2]);
  });
});

describe('сажетак мјесечног извјештаја', () => {
  it('реченице за клијента, без назива вјежби, правилна множина', async () => {
    const { monthNarrative } = await import('../src/domain/dossier.js');
    const R = { done: 21, missed: 1, skipped: 1, prs: 3, setsDone: 100, strengthSets: 100,
      body: [{ key: 'tezina', delta: -4.2 }, { key: 'misici', delta: 0.4 }, { key: 'struk', delta: null }],
      groups: [{ name: 'Леђа', sets: 40, sharePct: 40, maxKg: 80 }, { name: 'Ноге', sets: 52, sharePct: 52, maxKg: 120 }, { name: 'Руке', sets: 8, sharePct: 8, maxKg: 12.5 }] };
    const t = monthNarrative(R, 'новембру');
    expect(t[0]).toBe('У новембру сте одрадили 21 тренинг, а пропуштено је 2.');
    expect(t[1]).toBe('Мјерења: тјелесна маса мања за 4,2 kg, скелетни мишићи већи за 0,4 kg.');
    expect(t[2]).toBe('Урађено је 100 серија вјежби снаге. Расподјела по мишићним групама: Ноге 52 % (макс. 120 kg), Леђа 40 % (макс. 80 kg), Руке 8 % (макс. 12,5 kg).');
    expect(t[3]).toBe('Оборена су 3 лична рекорда.');
    expect(monthNarrative({ ...R, done: 0, prs: 0, body: [], groups: [] }, 'јулу')).toEqual(['У јулу није било одржаних тренинга.']);
  });
});

describe('напредак партије без ранијих резултата', () => {
  it('први мјесец: поређење првог тренинга у мјесецу са најбољим каснијим', async () => {
    const { monthReport } = await import('../src/domain/dossier.js');
    const exMap = new Map([['sq', { id: 'sq', type: 'load', category: 'Ноге' }], ['curl', { id: 'curl', type: 'load', category: 'Руке' }]]);
    const sessions = [{ id: 'a', date: '2026-11-03', status: 'done' }, { id: 'b', date: '2026-11-24', status: 'done' }];
    const S = (id, sessionId, exerciseId, reps, weightKg) => ({ id, sessionId, exerciseId, reps, weightKg, done: 1, deleted: 0 });
    const sets = [S('1', 'a', 'sq', 5, 100), S('2', 'b', 'sq', 5, 110), S('3', 'a', 'curl', 10, 12)];
    const R = monthReport({ findings: [], sessions, sets, exMap, month: '2026-11', goal: '', today: '2026-12-06' });
    const legs = R.groups.find((g) => g.name === 'Ноге'), arms = R.groups.find((g) => g.name === 'Руке');
    expect(legs.monthPct).toBeCloseTo(10, 5); expect(legs.inMonth).toBe(true);
    expect(arms.monthPct).toBe(null); expect(arms.sets).toBe(1); // само један дан — нема поређења
  });
});
