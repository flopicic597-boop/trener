// Приступ за клијента: тренер шаље тренинге, клијент (телефон) потврђује и мијења урађено,
// тренер прима САМО дозвољена поља. Тестни сервер има иста правила као klijent-pristup.sql.
import { describe, it, expect } from 'vitest';
import { createDb } from '../src/data/db.js';
import { createRepo } from '../src/data/repo.js';
import { deriveKey, randomSalt, decryptText } from '../src/sync/crypto.js';
import { createTrainerShare, createClientShare, collectShared, newShareCode, normCode } from '../src/sync/share.js';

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

async function setup() {
  const db = createDb('share-' + Math.random());
  const repo = createRepo(db); await repo.init();
  const wife = await repo.saveClient({ firstName: 'Сања', lastName: 'Пајић', goal: 'Снага', note: 'тајна напомена тренера' });
  const other = await repo.saveClient({ firstName: 'Други', lastName: 'Клијент' });
  const s = await repo.createSession({ clientId: wife.id, date: '2026-12-08' });
  await repo.updateSession(s.id, { note: 'приватно: пази на кољено' });
  const se = await repo.addExerciseToSession(s.id, 'ex-e1', 2);
  const sets = (await repo.getSessionFull(s.id)).exercises[0].sets;
  await repo.updateSet(sets[0].id, { planReps: 10, planWeightKg: 40 });
  const old = await repo.createSession({ clientId: wife.id, date: '2026-01-01' }); // старије од 120 дана — не дијели се
  const foreign = await repo.createSession({ clientId: other.id, date: '2026-12-08' });
  return { db, repo, wife, s, se, sets, old, foreign };
}

describe('приступ за клијента', () => {
  it('код за повезивање: 16 знакова, без двосмислених слова', () => {
    const c = newShareCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
    expect(normCode(' abcd efgh-jklm npqr ')).toBe('ABCDEFGHJKLMNPQR');
  });

  it('дијели се само тај клијент, само потребна поља, шифровано', async () => {
    const T = await setup();
    const shared = await collectShared(T.db, T.wife.id, '2026-12-06');
    const ids = shared.map((x) => x.rec.id);
    expect(ids).toContain(T.s.id);
    expect(ids).not.toContain(T.old.id);
    expect(ids).not.toContain(T.foreign.id);
    expect(shared.find((x) => x.tbl === 'clients').rec).not.toHaveProperty('lastName');
    expect(shared.find((x) => x.rec.id === T.s.id).rec).not.toHaveProperty('note');
    expect(shared.map((x) => x.tbl)).toContain('exercises');

    const key = await keyP, S = shareServer();
    const eng = createTrainerShare({ db: T.db, backend: S.backend(TR), key, shareId: 'sh1', clientId: T.wife.id, me: TR, today: '2026-12-06' });
    const r = await eng.sync();
    expect(r.pushed).toBe(shared.length);
    for (const row of S.rows.values()) expect(row.payload).not.toMatch(/Сања|Чучањ|тајна|кољено/);
    expect((await eng.sync()).pushed).toBe(0); // ништа ново
  });

  it('клијент потврђује и мијења килажу; тренер прима само дозвољено', async () => {
    const T = await setup();
    const key = await keyP, S = shareServer();
    const tr = createTrainerShare({ db: T.db, backend: S.backend(TR), key, shareId: 'sh1', clientId: T.wife.id, me: TR, today: '2026-12-06' });
    await tr.sync();

    const P = memStore();
    const cl = createClientShare({ store: P.store, meta: P.meta, backend: S.backend(CL), key });
    const r1 = await cl.sync();
    expect(r1.pulled).toBeGreaterThan(4);
    expect(P.m.get('sessions/' + T.s.id).rec.status).toBe('planned');

    await cl.edit('sets', T.sets[0].id, { done: 1, reps: 12, weightKg: 45, planWeightKg: 999 });
    await cl.edit('sessions', T.s.id, { status: 'done', energy: 4, clientNote: 'Лако ишло', clientDoneAt: '2026-12-08T18:00:00.000Z', date: '2030-01-01' });
    const r2 = await cl.sync();
    expect(r2.pushed).toBe(2);

    const m = await tr.sync();
    expect(m.merged).toBe(2);
    const set = await T.repo.getSet(T.sets[0].id);
    expect(set).toMatchObject({ done: 1, reps: 12, weightKg: 45, planWeightKg: 40 });
    const ses = await T.repo.getSession(T.s.id);
    expect(ses).toMatchObject({ status: 'done', energy: 4, clientNote: 'Лако ишло', date: '2026-12-08', note: 'приватно: пази на кољено' });

    // тренер затим мијења план друге серије → стиже на телефон, а урађено остаје
    await T.repo.updateSet(T.sets[1].id, { planReps: 8 });
    await tr.sync(); await cl.sync();
    expect(P.m.get('sets/' + T.sets[1].id).rec.planReps).toBe(8);
    expect(P.m.get('sets/' + T.sets[0].id).rec).toMatchObject({ reps: 12, weightKg: 45, done: 1 });
  });

  it('измјена на телефону без интернета не губи се кад тренер у међувремену мијења исту серију', async () => {
    const T = await setup();
    const key = await keyP, S = shareServer();
    const tr = createTrainerShare({ db: T.db, backend: S.backend(TR), key, shareId: 'sh1', clientId: T.wife.id, me: TR, today: '2026-12-06' });
    await tr.sync();
    const P = memStore();
    const cl = createClientShare({ store: P.store, meta: P.meta, backend: S.backend(CL), key });
    await cl.sync();
    await cl.edit('sets', T.sets[0].id, { done: 1, reps: 9, weightKg: 42.5 }); // офлајн
    await new Promise((r) => setTimeout(r, 5));
    await T.repo.updateSet(T.sets[0].id, { planWeightKg: 50 }); // тренер касније мијења план
    await tr.sync();
    await cl.sync(); // телефон: преузима план, задржава своје, шаље поново
    expect(P.m.get('sets/' + T.sets[0].id)).toMatchObject({ dirty: 0 });
    expect(P.m.get('sets/' + T.sets[0].id).rec).toMatchObject({ planWeightKg: 50, weightKg: 42.5, reps: 9 });
    await tr.sync();
    expect(await T.repo.getSet(T.sets[0].id)).toMatchObject({ planWeightKg: 50, weightKg: 42.5, reps: 9, done: 1 });
  });

  it('клијент не може да мијења туђе записе ни неисправне вриједности', async () => {
    const T = await setup();
    const key = await keyP, S = shareServer();
    const tr = createTrainerShare({ db: T.db, backend: S.backend(TR), key, shareId: 'sh1', clientId: T.wife.id, me: TR, today: '2026-12-06' });
    await tr.sync();
    const { encryptText } = await import('../src/sync/crypto.js');
    const fset = (await T.repo.listSets({ sessionIds: [T.foreign.id] }));
    // туђа сесија и неисправна килажа (подметнуто директно на сервер)
    await S.backend(CL).push([
      { tbl: 'sessions', id: T.foreign.id, updated_at: '2027-01-01T00:00:00.000Z', deleted: false, payload: await encryptText(key, JSON.stringify({ id: T.foreign.id, status: 'done', updatedAt: '2027-01-01T00:00:00.000Z' })) },
      { tbl: 'sets', id: T.sets[1].id, updated_at: '2027-01-01T00:00:00.000Z', deleted: false, payload: await encryptText(key, JSON.stringify({ id: T.sets[1].id, weightKg: -5, updatedAt: '2027-01-01T00:00:00.000Z' })) },
    ]);
    expect((await tr.sync()).merged).toBe(0);
    expect((await T.repo.getSession(T.foreign.id)).status).toBe('planned');
    expect((await T.repo.getSet(T.sets[1].id)).weightKg).toBe(null);
    expect(fset.length).toBe(0);
    expect(typeof decryptText).toBe('function');
  });
});
