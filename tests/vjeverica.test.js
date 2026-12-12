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
