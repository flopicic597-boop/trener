// „Вјеверица“ и упитник у апликацији клијента: љешници, биљешке по вјежби, маса/расположење/сан.
import { describe, it, expect } from 'vitest';
import { createDb } from '../src/data/db.js';
import { createRepo } from '../src/data/repo.js';
import { deriveKey, randomSalt } from '../src/sync/crypto.js';
import { createTrainerShare, createClientShare, collectShared, normCode } from '../src/sync/share.js';
import { countNuts, cleanNuts, cleanExNotes, nutTotals, validateClientCheckin } from '../src/domain/nuts.js';

const TR = 'trener', CL = 'klijent';
function shareServer() {
  const rows = new Map();
  let clock = Date.parse('2026-12-06T10:00:00.000Z');
  const tick = () => new Date(++clock).toISOString();
  const backend = (who) => ({
    async push(list) {
      const rej = [];
      for (const r of list) {
        if (who === CL && (!['sessions', 'sets'].includes(r.tbl) || r.deleted)) throw new Error('RLS');
        const k = r.tbl + '/' + r.id, cur = rows.get(k);
        if (cur && !(r.updated_at > cur.updated_at)) { rej.push({ tbl: r.tbl, id: r.id }); continue; }
        rows.set(k, { ...r, author: who, server_at: tick() });
      }
      return rej;
    },
    async pull(since, limit) { return [...rows.values()].filter((r) => r.server_at > since).sort((a, b) => a.server_at.localeCompare(b.server_at)).slice(0, limit); },
  });
  return { rows, backend };
}
function memStore() {
  const m = new Map(), meta = new Map();
  return {
    store: { get: async (k) => m.get(k) || null, put: async (r) => { m.set(r.k, structuredClone(r)); }, all: async () => [...m.values()], dirty: async () => [...m.values()].filter((x) => x.dirty) },
    meta: { get: async (k) => meta.get(k) ?? null, set: async (k, v) => { meta.set(k, v); } },
    m,
  };
}
const keyP = deriveKey(normCode('ABCD-EFGH-JKLM-NPQR'), randomSalt(), 1000);

describe('љешници', () => {
  it('мали = урађена серија, велики = све серије урађене', () => {
    expect(countNuts([{ done: 1 }, { done: 1 }, { done: 0 }])).toEqual({ s: 2, b: 0 });
    expect(countNuts([{ done: 1 }, { done: 1 }, { done: 0, deleted: 1 }])).toEqual({ s: 2, b: 1 });
    expect(countNuts([])).toEqual({ s: 0, b: 0 });
  });
  it('провјера онога што стиже са телефона', () => {
    expect(cleanNuts({ s: 5, b: 1 })).toEqual({ s: 5, b: 1 });
    expect(cleanNuts({ s: -1, b: 0 })).toBeNull();
    expect(cleanNuts({ s: 3, b: 2 })).toBeNull();
    expect(cleanNuts('x')).toBeNull();
    expect(cleanExNotes({ a: '  боли раме ', b: '', c: 5 })).toEqual({ a: 'боли раме' });
    expect(cleanExNotes({ a: 'x'.repeat(900) }).a).toHaveLength(500);
    expect(cleanExNotes([])).toBeNull();
  });
  it('укупно рачуна само потврђене тренинге', () => {
    const t = nutTotals([{ status: 'done', clientNuts: { s: 8, b: 1 } }, { status: 'done', clientNuts: { s: 3, b: 0 } }, { status: 'planned', clientNuts: { s: 9, b: 1 } }, { status: 'done' }]);
    expect(t).toEqual({ s: 11, b: 1, sessions: 2 });
  });
  it('упитник: распони', () => {
    expect(validateClientCheckin({ mood: 4, sleep: 7.5, bodyWeightKg: 62.4 })).toBe('');
    expect(validateClientCheckin({ mood: 6 })).not.toBe('');
    expect(validateClientCheckin({ sleep: 30 })).not.toBe('');
    expect(validateClientCheckin({ bodyWeightKg: 5 })).not.toBe('');
  });
});

describe('пренос са телефона до тренера', () => {
  async function setup() {
    const db = createDb('vj-' + Math.random());
    const repo = createRepo(db); await repo.init();
    const wife = await repo.saveClient({ firstName: 'Сања', lastName: 'Пајић' });
    const s = await repo.createSession({ clientId: wife.id, date: '2026-12-08' });
    const se = await repo.addExerciseToSession(s.id, 'ex-e1', 2);
    const key = await keyP, S = shareServer();
    const tr = createTrainerShare({ db, backend: S.backend(TR), key, shareId: 'sh1', clientId: wife.id, me: TR, today: '2026-12-06' });
    return { db, repo, wife, s, se, key, S, tr };
  }

  it('тренер укључи „Вјеверицу“ → стиже на телефон; љешници, упитник и биљешке стижу тренеру', async () => {
    const T = await setup();
    await T.repo.saveClient({ id: T.wife.id, vjFun: 1 });
    const shared = await collectShared(T.db, T.wife.id, '2026-12-06');
    expect(shared.find((x) => x.tbl === 'clients').rec.vjFun).toBe(1);
    await T.tr.sync();

    const P = memStore();
    const cl = createClientShare({ store: P.store, meta: P.meta, backend: T.S.backend(CL), key: T.key });
    await cl.sync();
    expect(P.m.get('clients/' + T.wife.id).rec.vjFun).toBe(1);

    const seId = typeof T.se === 'string' ? T.se : T.se.id;
    await cl.edit('sessions', T.s.id, { mood: 4, sleep: 7.5, bodyWeightKg: 62.4, soreness: 2 });
    await cl.edit('sessions', T.s.id, { status: 'done', clientDoneAt: '2026-12-08T18:00:00.000Z', clientNuts: { s: 2, b: 1 }, clientExNotes: { [seId]: 'мало боли раме' } });
    await cl.sync();
    await T.tr.sync();
    const ses = await T.repo.getSession(T.s.id);
    expect(ses).toMatchObject({ status: 'done', mood: 4, sleep: 7.5, bodyWeightKg: 62.4, soreness: 2, clientNuts: { s: 2, b: 1 }, clientExNotes: { [seId]: 'мало боли раме' } });
  });

  it('неисправан упитник или подметнути љешници се одбијају', async () => {
    const T = await setup();
    await T.tr.sync();
    const P = memStore();
    const cl = createClientShare({ store: P.store, meta: P.meta, backend: T.S.backend(CL), key: T.key });
    await cl.sync();
    await cl.edit('sessions', T.s.id, { bodyWeightKg: 900 });
    await cl.sync(); await T.tr.sync();
    expect((await T.repo.getSession(T.s.id)).bodyWeightKg ?? null).toBeNull();
    await cl.edit('sessions', T.s.id, { bodyWeightKg: 61, clientNuts: { s: 99999, b: 1 } });
    await cl.sync(); await T.tr.sync();
    const ses = await T.repo.getSession(T.s.id);
    expect(ses.bodyWeightKg).toBe(61);
    expect(ses.clientNuts).toBeNull();
  });
});

describe('профил клијента: тежина и вјеверица', () => {
  async function setup() {
    const db = createDb('vjp-' + Math.random());
    const repo = createRepo(db); await repo.init();
    const wife = await repo.saveClient({ firstName: 'Сања', lastName: 'Пајић', vjFun: 1 });
    const s = await repo.createSession({ clientId: wife.id, date: '2026-12-08' });
    await repo.addExerciseToSession(s.id, 'ex-e1', 2);
    const key = await keyP, S = shareServer();
    const tr = createTrainerShare({ db, backend: S.backend(TR), key, shareId: 'sh1', clientId: wife.id, me: TR, today: '2026-12-10' });
    await tr.sync();
    const P = memStore();
    const cl = createClientShare({ store: P.store, meta: P.meta, backend: S.backend(CL), key });
    await cl.sync();
    return { db, repo, wife, s, tr, cl, P };
  }

  it('тежина из профила стиже тренеру у мјерења (Тјелесна маса) и враћа се на телефон', async () => {
    const T = await setup();
    await T.cl.checkin('2026-12-10', 62.3);
    await T.cl.sync(); await T.tr.sync();
    const f = (await T.repo.listFindings({ clientId: T.wife.id })).find((x) => x.date === '2026-12-10');
    expect(f.values[0]).toMatchObject({ paramId: 'tezina', value: 62.3, unit: 'kg' });
    // исправка истог дана мијења исто мјерење
    await T.cl.checkin('2026-12-10', 62.1);
    await T.cl.sync(); await T.tr.sync();
    const fs2 = (await T.repo.listFindings({ clientId: T.wife.id })).filter((x) => x.date === '2026-12-10' && !x.deleted);
    expect(fs2).toHaveLength(1);
    expect(fs2[0].values[0].value).toBe(62.1);
    await T.cl.sync();
    expect([...T.P.m.values()].some((r) => r.tbl === 'weights' && r.rec.kg === 62.1)).toBe(true);
  });

  it('тежина из упитника уз тренинг такође иде у мјерења', async () => {
    const T = await setup();
    await T.cl.edit('sessions', T.s.id, { bodyWeightKg: 63 });
    await T.cl.sync(); await T.tr.sync();
    const f = (await T.repo.listFindings({ clientId: T.wife.id })).find((x) => x.date === '2026-12-08');
    expect(f.values[0].value).toBe(63);
  });

  it('неисправна тежина или датум у будућности се одбијају', async () => {
    const T = await setup();
    await T.cl.checkin('2026-12-20', 60);
    await T.cl.checkin('2026-12-09', 900);
    await T.cl.sync(); await T.tr.sync();
    expect((await T.repo.listFindings({ clientId: T.wife.id })).length).toBe(0);
  });

  it('бодови свих тренинга и награда стижу на телефон', async () => {
    const T = await setup();
    await T.cl.edit('sessions', T.s.id, { status: 'done', clientDoneAt: '2026-12-08T18:00:00.000Z', clientNuts: { s: 10, b: 1 } });
    await T.cl.sync(); await T.tr.sync();
    await T.repo.saveClient({ id: T.wife.id, vjGoal: { text: 'Масажа', n: 100, from: 0 } });
    await T.tr.sync(); await T.cl.sync();
    const c = T.P.m.get('clients/' + T.wife.id).rec;
    expect(c.vjPts).toBe(15);
    expect(c.vjGoal).toMatchObject({ text: 'Масажа', n: 100 });
  });

  it('ниво вјеверице и напредак награде', async () => {
    const { squirrelLevel, goalProgress, nutPoints } = await import('../src/domain/nuts.js');
    expect(nutPoints({ s: 10, b: 2 })).toBe(20);
    expect(squirrelLevel(120)).toMatchObject({ have: ['scarf', 'hat'], left: 30 });
    expect(squirrelLevel(400).next).toBeNull();
    expect(goalProgress({ text: 'Вечера', n: 50, from: 100 }, 130)).toMatchObject({ got: 30, left: 20, won: false, pct: 60 });
    expect(goalProgress({ text: 'Вечера', n: 50, from: 100 }, 160).won).toBe(true);
    expect(goalProgress({ text: '', n: 50 }, 10)).toBeNull();
  });
});

describe('исхрана у апликацији клијента', () => {
  it('рецепти и подаци за калкулатор иду само кад тренер укључи', async () => {
    const db = createDb('vjf-' + Math.random());
    const repo = createRepo(db); await repo.init();
    const c = await repo.saveClient({ firstName: 'Сања', lastName: 'Пајић', sex: 'f', heightCm: 168, birthDate: '1994-05-20', goal: 'Смањење тежине' });
    await repo.saveRecipe({ name: 'Мој смути', ch: 'uzine', fast: 'voda', min: 5, std: [['Банана', 100, 'g']], big: [['Банана', 150, 'g']], m: [[90, 135], [1, 2], [23, 34], [0, 0], [3, 4]] });
    let sh = await collectShared(db, c.id, '2026-12-10');
    expect(sh.some((x) => x.tbl === 'recipes')).toBe(false);
    expect(sh.find((x) => x.tbl === 'clients').rec).not.toHaveProperty('heightCm');
    await repo.saveClient({ id: c.id, vjFood: 1 });
    sh = await collectShared(db, c.id, '2026-12-10');
    expect(sh.find((x) => x.tbl === 'recipes').rec).toMatchObject({ name: 'Мој смути', fast: 'voda' });
    expect(sh.find((x) => x.tbl === 'clients').rec).toMatchObject({ heightCm: 168, sex: 'f', vjGoalDir: 'down' });
  });

  it('калкулатор: узраст, унос и дневни збир', async () => {
    const { ageFrom, calcInput, calcResult, eatenTotals, loadRecipes } = await import('../src/client/food.js');
    expect(ageFrom('1994-05-20', '2026-05-19')).toBe(31);
    expect(ageFrom('1994-05-20', '2026-05-20')).toBe(32);
    const inp = calcInput(null, { sex: 'f', birthDate: '1994-05-20', heightCm: 168, activity: 1.55, vjGoalDir: 'down' }, 62.4);
    expect(inp).toMatchObject({ sex: 'f', cm: 168, kg: 62.4, goal: 'down' });
    const r = calcResult(inp);
    expect(r.kcal % 10).toBe(0);
    expect(r.kcal).toBeGreaterThan(1500);
    expect(eatenTotals([{ kcal: 400, p: 30 }, { kcal: 80, p: 0 }])).toMatchObject({ kcal: 480, p: 30 });
    const all = loadRecipes([{ id: 'x', code: 'М.01', baseCode: null, name: 'Мој смути', ch: 'uzine', fast: 'voda', min: 5, std: [], big: [], m: [[90, 135], [1, 2], [23, 34], [0, 0], [3, 4]] }]);
    expect(all.some((x) => x.name === 'Мој смути')).toBe(true);
    expect(all.length).toBeGreaterThan(50);
  });
});

describe('списак за куповину', () => {
  it('сабира исте састојке', async () => {
    const { shopRows, loadRecipes } = await import('../src/client/food.js');
    loadRecipes([]);
    const one = shopRows({ items: [{ code: '7.01', size: 0 }] });
    const two = shopRows({ items: [{ code: '7.01', size: 0 }, { code: '7.01', size: 0 }] });
    expect(two.length).toBe(one.length);
    const a = one.find((x) => x.qty), b = two.find((x) => x.key === a.key);
    expect(b.qty).toBeCloseTo(a.qty * 2);
  });
});
