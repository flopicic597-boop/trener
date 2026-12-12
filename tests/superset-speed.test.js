import { describe, it, expect } from 'vitest';
import { createDb } from '../src/data/db.js';
import { createRepo, previousFrom } from '../src/data/repo.js';
import { supersetGroups, groupLabel, deloadItems } from '../src/domain/superset.js';
import { MUSCLE_FAMILIES, MUSCLE_GROUPS, familyOf, subLabel } from '../src/data/muscle-groups.js';

let n = 0;
async function fresh() {
  const db = createDb('ss-' + ++n + '-' + Math.random());
  const repo = createRepo(db);
  await repo.init();
  return { db, repo };
}

describe('Суперсерије и кружни тренинг', () => {
  it('групе се изводе из linkNext: A1–A2 суперсерија, B1–B3 кружни', () => {
    const g = supersetGroups([{ linkNext: 1 }, {}, {}, { linkNext: 1 }, { linkNext: 1 }, {}, { linkNext: 1 }]);
    expect(g.map((x) => (x ? groupLabel(x) : null))).toEqual(['Суперсерија A1', 'Суперсерија A2', null, 'Кружни B1', 'Кружни B2', 'Кружни B3', null]);
    expect(g[1].last).toBe(true);
    expect(g[4].last).toBe(false);
  });
  it('веза се чува у програму и преноси у заказани тренинг и његову копију', async () => {
    const { repo } = await fresh();
    const c = await repo.saveClient({ firstName: 'Ана', lastName: 'А' });
    const p = await repo.saveProgram({ name: 'Супер', items: [{ exerciseId: 'ex-e3', linkNext: 1, sets: [{ reps: 10 }] }, { exerciseId: 'ex-e5', sets: [{ reps: 10 }] }] });
    const s = await repo.createSession({ clientId: c.id, date: '2026-12-01', programId: p.id });
    let full = await repo.getSessionFull(s.id);
    expect(full.exercises.map((e) => e.linkNext)).toEqual([1, 0]);
    const cp = await repo.copySession(s.id, { date: '2026-12-08' });
    full = await repo.getSessionFull(cp.id);
    expect(full.exercises.map((e) => e.linkNext)).toEqual([1, 0]);
    const back = await repo.sessionToProgram(s.id, { name: 'Назад' });
    expect(back.items.map((i) => i.linkNext)).toEqual([1, 0]);
  });
});

describe('Седмица растерећења (deload)', () => {
  it('око половине серија, килажа ~90 % на 1,25 кг, вријеме ~75 %; кардио задржава интервале', () => {
    const items = [
      { id: 'a', exerciseId: 'sq', sets: Array.from({ length: 4 }, () => ({ reps: 8, weightKg: 100, durationSec: null })) },
      { id: 'b', exerciseId: 'pl', sets: Array.from({ length: 3 }, () => ({ reps: null, weightKg: null, durationSec: 60 })) },
      { id: 'c', exerciseId: 'run', sets: [{ durationSec: 1200 }, { durationSec: 60 }] },
    ];
    const d = deloadItems(items, (id) => id === 'run');
    expect(d[0].sets).toHaveLength(2);
    expect(d[0].sets[0]).toMatchObject({ reps: 8, weightKg: 90 });
    expect(d[1].sets).toHaveLength(2);
    expect(d[1].sets[0].durationSec).toBe(45);
    expect(d[2].sets.map((s) => s.durationSec)).toEqual([900, 45]);
    expect(d[0].id).toBeUndefined();
    expect(items[0].sets).toHaveLength(4); // оригинал непромијењен
    expect(deloadItems([{ exerciseId: 'x', sets: [{ reps: 5, weightKg: 62.5 }] }])[0].sets[0].weightKg).toBe(56.25);
  });
});

describe('Мишићне групе: партије и подгрупе', () => {
  it('свака група је тачно у једној партији (рамена, руке, ноге…)', () => {
    const all = MUSCLE_FAMILIES.flatMap(([, gs]) => gs);
    expect(all.slice().sort()).toEqual(MUSCLE_GROUPS.slice().sort());
    expect(familyOf('Задње раме')).toBe('Рамена');
    expect(familyOf('Листови')).toBe('Ноге');
    expect(familyOf('Бицепс')).toBe('Руке');
    expect(subLabel('Леђа')).toBe('Широки и средња леђа');
  });
});

describe('Брже учитавање', () => {
  it('серије по тренинзима и тренинзи по датуму дају исто што и пуно читање', async () => {
    const { repo } = await fresh();
    const a = await repo.saveClient({ firstName: 'А', lastName: 'А' }), b = await repo.saveClient({ firstName: 'Б', lastName: 'Б' });
    const p = await repo.saveProgram({ name: 'П', items: [{ exerciseId: 'ex-e1', sets: [{ reps: 5 }, { reps: 5 }] }] });
    const s1 = await repo.createSession({ clientId: a.id, date: '2026-12-01', programId: p.id });
    const s2 = await repo.createSession({ clientId: a.id, date: '2026-12-10', programId: p.id });
    const s3 = await repo.createSession({ clientId: b.id, date: '2026-12-05', programId: p.id });
    expect((await repo.listSets({ sessionIds: [s1.id, s3.id] })).length).toBe(4);
    expect((await repo.listSets({ sessionIds: [] })).length).toBe(0);
    expect((await repo.listSets({ sessionIds: [s1.id, s3.id], clientId: a.id })).length).toBe(2);
    expect((await repo.listSessions({ from: '2026-12-02', to: '2026-12-31' })).map((s) => s.id).sort()).toEqual([s2.id, s3.id].sort());
    expect((await repo.listSessions({ clientId: a.id, from: '2026-12-02' })).map((s) => s.id)).toEqual([s2.id]);
    expect((await repo.listSessionExercises({ sessionIds: [s2.id] })).length).toBe(1);
  });
  it('претходни резултат из учитаних података = исто као из базе', async () => {
    const { repo } = await fresh();
    const c = await repo.saveClient({ firstName: 'А', lastName: 'А' });
    const p = await repo.saveProgram({ name: 'П', items: [{ exerciseId: 'ex-e1', sets: [{ reps: 5, weightKg: 50 }] }] });
    const old = await repo.createSession({ clientId: c.id, date: '2026-12-01', programId: p.id });
    const skip = await repo.createSession({ clientId: c.id, date: '2026-12-03', programId: p.id });
    const now = await repo.createSession({ clientId: c.id, date: '2026-12-05', programId: p.id });
    for (const s of [old, skip]) { const f = await repo.getSessionFull(s.id); await repo.updateSet(f.exercises[0].sets[0].id, { done: 1, reps: 5, weightKg: s === old ? 50 : 70 }); }
    await repo.updateSession(skip.id, { status: 'skipped' });
    const fromDb = await repo.previousResult(c.id, 'ex-e1', now);
    const sets = await repo.listSets({ clientId: c.id }), sess = await repo.listSessions({ clientId: c.id });
    const mem = previousFrom(sets, new Map(sess.map((x) => [x.id, x])), 'ex-e1', now);
    expect(mem.session.id).toBe(old.id);
    expect(fromDb.session.id).toBe(old.id);
    expect(mem.sets.map((x) => x.weightKg)).toEqual([50]);
  });
});
