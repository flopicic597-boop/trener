// Приступ за клијента: тренер дијели са клијентом САМО његове тренинге (план, вјежбе, серије).
// Записи се шифрују посебним кључем везе (из кода за повезивање, PBKDF2) и шаљу у
// trener_share_records. Клијент на телефону потврђује тренинг и мијења урађено (понављања,
// килаже, трајање…). Тренер при преузимању узима од клијента САМО та поља, у постојеће записе
// тог клијента — клијент не може да дода, обрише или прочита ништа друго.
import { nowIso } from '../lib/util.js';
import { encryptText, decryptText } from './crypto.js';
import { validateSet, validateSessionExtra } from '../domain/rules.js';
import { cleanNuts, cleanExNotes, validateClientCheckin, nutTotals, nutPoints } from '../domain/nuts.js';
import { goalDir } from '../domain/findings.js';

/** Тежина из профила клијента: запис у везу као 'sessions' са id „chk-ГГГГ-ММ-ДД“ (сервер клијенту
 *  дозвољава само тренинге и серије, па тако не треба мијењати сервер); тренер је уписује у Мјерења. */
export const CHECKIN_PREFIX = 'chk-';
export const isCheckinId = (id) => typeof id === 'string' && id.startsWith(CHECKIN_PREFIX);
export const checkinId = (date) => CHECKIN_PREFIX + date;
export const weightFindingId = (clientId, date) => `vjw-${clientId}-${date}`;

export const SHARE_DAYS_BACK = 120; // колико старих тренинга клијент види (поред будућих)

/** Поља која се дијеле (тренерове напомене о тренингу, налази, уплате и сл. се НЕ дијеле) */
const KEEP = {
  clients: ['id', 'firstName', 'vjFun', 'vjGoal', 'vjDone', 'vjPts', 'vjFood', 'sex', 'birthDate', 'heightCm', 'activity', 'vjGoalDir', 'createdAt', 'updatedAt', 'deleted'],
  exercises: ['id', 'name', 'category', 'type', 'videoUrl', 'createdAt', 'updatedAt', 'deleted'],
  sessions: ['id', 'clientId', 'date', 'time', 'programName', 'status', 'energy', 'soreness', 'stress', 'mood', 'sleep', 'bodyWeightKg', 'clientNote', 'clientDoneAt', 'clientNuts', 'clientExNotes', 'clientEasy', 'clientCycle', 'createdAt', 'updatedAt', 'deleted'],
  sessionExercises: ['id', 'sessionId', 'exerciseId', 'position', 'note', 'createdAt', 'updatedAt', 'deleted'],
  sets: ['id', 'sessionId', 'sessionExerciseId', 'exerciseId', 'position', 'planReps', 'planWeightKg', 'planDurationSec', 'planDistanceKm', 'planZone',
    'reps', 'weightKg', 'durationSec', 'distanceKm', 'avgHr', 'zone', 'tempo', 'restSec', 'done', 'createdAt', 'updatedAt', 'deleted'],
  // тјелесна маса из тренерових мјерења (да клијент види цијелу криву)
  weights: ['id', 'date', 'kg', 'createdAt', 'updatedAt', 'deleted'],
  // рецепти тренера (само кад је укључено „Рецепти и калкулатор“)
  recipes: ['id', 'code', 'baseCode', 'name', 'ch', 'fast', 'min', 'serv', 'std', 'big', 'batch', 'unit', 'prep', 'tip', 'm', 'archived', 'createdAt', 'updatedAt', 'deleted'],
};
export const SHARE_TABLES = Object.keys(KEEP);

/** Поља која клијент смије да мијења */
export const CLIENT_FIELDS = {
  sets: ['done', 'reps', 'weightKg', 'durationSec', 'distanceKm', 'avgHr', 'zone'],
  sessions: ['status', 'energy', 'soreness', 'stress', 'mood', 'sleep', 'bodyWeightKg', 'clientNote', 'clientDoneAt', 'clientNuts', 'clientExNotes', 'clientEasy', 'clientCycle'],
};
const CLIENT_STATUS = ['planned', 'active', 'done'];

export function toShared(tbl, r) {
  const o = {};
  for (const k of KEEP[tbl]) if (r[k] !== undefined) o[k] = r[k];
  o.deleted = r.deleted ? 1 : 0;
  return o;
}
export const pick = (rec, keys) => Object.fromEntries(keys.filter((k) => rec[k] !== undefined).map((k) => [k, rec[k]]));

/** Вријеме измјене које је сигурно новије од претходног (и кад сат уређаја касни) */
export function laterIso(prev) {
  const now = nowIso();
  if (!prev || now > prev) return now;
  return new Date(Date.parse(prev) + 1).toISOString();
}

/* ---------------- код за повезивање ---------------- */
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O, 1/I
/** 16 знакова (80 бита), у групама по 4 */
export function newShareCode() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const s = [...b].map((x) => ALPHA[x % 32]).join('');
  return s.match(/.{4}/g).join('-');
}
export const normCode = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1');

/* ---------------- тренер: шта се дијели ---------------- */
/** Сви записи за клијента: његови тренинзи од (данас − 120 дана), вјежбе у њима, серије, називи вјежби */
export async function collectShared(db, clientId, today) {
  const from = new Date(Date.parse(today) - SHARE_DAYS_BACK * 864e5).toISOString().slice(0, 10);
  const allSessions = await db.sessions.where('clientId').equals(clientId).toArray();
  const sessions = allSessions.filter((s) => s.date >= from);
  const ids = new Set(sessions.map((s) => s.id));
  const ses = (await db.sessionExercises.toArray()).filter((e) => ids.has(e.sessionId));
  const sets = (await db.sets.where('clientId').equals(clientId).toArray()).filter((x) => ids.has(x.sessionId));
  const exIds = new Set(ses.filter((e) => !e.deleted).map((e) => e.exerciseId));
  const exercises = (await db.exercises.bulkGet([...exIds])).filter(Boolean);
  let client = await db.clients.get(clientId);
  if (client?.vjFun) {
    // бодови вјеверице из СВИХ тренинга; запис се поново шаље кад стигну нови љешници
    const nutAt = allSessions.filter((s) => s.clientNuts).map((s) => s.updatedAt).sort().pop() || '';
    client = { ...client, vjPts: nutPoints(nutTotals(allSessions)), updatedAt: nutAt > client.updatedAt ? nutAt : client.updatedAt };
  }
  const weights = (await db.findings.where('clientId').equals(clientId).toArray()).map((f) => {
    const v = (f.values || []).find((x) => x.paramId === 'tezina' && typeof x.value === 'number');
    return v || f.deleted ? { id: f.id, date: f.date, kg: v ? v.value : null, createdAt: f.createdAt, updatedAt: f.updatedAt, deleted: f.deleted || !v ? 1 : 0 } : null;
  }).filter((w) => w && w.date >= from);
  // калкулатор калорија: пол, датум рођења, висина, активност и смјер циља — само кад је укључено
  if (client) {
    client = client.vjFood ? { ...client, vjGoalDir: goalDir(client.goal) } : { ...client };
    if (!client.vjFood) for (const k of ['sex', 'birthDate', 'heightCm', 'activity']) delete client[k];
  }
  const recipes = client?.vjFood ? await db.recipes.toArray() : [];
  return [
    ...(client ? [['clients', client]] : []), ...weights.map((r) => ['weights', r]), ...recipes.map((r) => ['recipes', r]), ...exercises.map((r) => ['exercises', r]), ...sessions.map((r) => ['sessions', r]),
    ...ses.map((r) => ['sessionExercises', r]), ...sets.map((r) => ['sets', r]),
  ].filter(([, r]) => r.updatedAt).map(([tbl, r]) => ({ tbl, rec: toShared(tbl, r) }));
}

/**
 * Тренер: преузета измјена клијента → у локални запис, само дозвољена поља.
 * Примјењује се само на постојећи (необрисан) запис ТОГ клијента и само ако је ова верзија
 * клијента новија од претходно примијењене (clientAt). Враћа true ако је запис измијењен.
 */
export async function mergeFromClient(db, tbl, rec, clientId) {
  if (!CLIENT_FIELDS[tbl] || !rec?.id) return false;
  const local = await db.table(tbl).get(rec.id);
  if (!local || local.deleted || local.clientId !== clientId) return false;
  if (local.clientAt && !(rec.updatedAt > local.clientAt)) return false;
  const ch = pick(rec, CLIENT_FIELDS[tbl]);
  if (tbl === 'sessions') {
    if (local.status === 'skipped' || (ch.status !== undefined && !CLIENT_STATUS.includes(ch.status))) delete ch.status;
    if (typeof ch.clientNote === 'string') ch.clientNote = ch.clientNote.slice(0, 2000);
    if ('clientNuts' in ch) ch.clientNuts = cleanNuts(ch.clientNuts);
    if ('clientExNotes' in ch) ch.clientExNotes = cleanExNotes(ch.clientExNotes);
    if (Object.keys(validateSessionExtra({ ...local, ...ch })).length || validateClientCheckin({ ...local, ...ch })) return false;
  } else {
    ch.done = ch.done ? 1 : 0;
    if (Object.keys(validateSet({ ...local, ...ch })).length) return false;
  }
  const same = (a, b) => (a && typeof a === 'object') || (b && typeof b === 'object') ? JSON.stringify(a ?? null) === JSON.stringify(b ?? null) : (a ?? null) === (b ?? null);
  const changed = Object.keys(ch).some((k) => !same(local[k], ch[k]));
  await db.table(tbl).put({ ...local, ...ch, clientAt: rec.updatedAt, ...(changed ? { updatedAt: laterIso(local.updatedAt) } : {}) });
  if (tbl === 'sessions' && 'bodyWeightKg' in ch && (local.bodyWeightKg ?? null) !== (ch.bodyWeightKg ?? null)) await recordClientWeight(db, clientId, local.date, ch.bodyWeightKg ?? null);
  return changed;
}

/** Тежина коју је клијент унио → мјерење „Тјелесна маса“ тог дана (један запис по дану; null = брише) */
export async function recordClientWeight(db, clientId, date, kg) {
  const id = weightFindingId(clientId, date), cur = await db.findings.get(id);
  const at = laterIso(cur?.updatedAt);
  if (kg === null || kg === undefined) {
    if (cur && !cur.deleted) await db.findings.put({ ...cur, deleted: 1, updatedAt: at });
    return !!cur;
  }
  if (cur && !cur.deleted && cur.values?.[0]?.value === kg) return false;
  await db.findings.put({ id, clientId, date, kind: 'body', title: 'Тежина (са телефона)', text: '', note: 'Унесено у апликацији „Мој тренинг“.',
    values: [{ id: id + '-v', paramId: 'tezina', name: 'Тјелесна маса', unit: 'kg', value: kg, refMin: null, refMax: null }],
    createdAt: cur?.createdAt || at, updatedAt: at, deleted: 0 });
  return true;
}

/** Тренер: унос тежине из профила клијента (id „chk-датум“) */
export async function mergeCheckin(db, rec, clientId, today) {
  if (!rec || !isCheckinId(rec.id)) return false;
  const date = rec.id.slice(CHECKIN_PREFIX.length);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || rec.date !== date || (today && Date.parse(date) > Date.parse(today) + 864e5)) return false; // дан унапријед: временске зоне
  const kg = rec.bodyWeightKg ?? null;
  if (kg !== null && validateClientCheckin({ bodyWeightKg: kg })) return false;
  const key = `share.chk.${clientId}.${date}`, seen = (await db.meta.get(key))?.value;
  if (seen && !(rec.updatedAt > seen)) return false;
  const r = await recordClientWeight(db, clientId, date, kg === null ? null : Math.round(kg * 10) / 10);
  await db.meta.put({ key, value: rec.updatedAt });
  return r;
}

/**
 * Тренер: размјена са једном везом.
 * backend: { push(rows) → [{tbl,id}] одбијених, pull(since, limit) → [{tbl,id,updated_at,deleted,payload,author,server_at}] }
 */
export function createTrainerShare({ db, backend, key, shareId, clientId, me, today }) {
  const mk = (k) => `share.${shareId}.${k}`;
  const getMeta = async (k, d = null) => (await db.meta.get(mk(k)))?.value ?? d;
  const setMeta = (k, v) => db.meta.put({ key: mk(k), value: v });
  const B = (tbl, id) => `${shareId}/${tbl}/${id}`;

  async function pull(res) {
    let since = await getMeta('pullFrom', '1970-01-01T00:00:00.000Z'), last = null;
    for (;;) {
      const rows = await backend.pull(since, 500);
      for (const row of rows) {
        last = row.server_at;
        if (row.author === me || !CLIENT_FIELDS[row.tbl]) continue;
        let rec;
        try { rec = JSON.parse(await decryptText(key, row.payload)); } catch { continue; }
        if (row.tbl === 'sessions' && isCheckinId(row.id)) { if (rec.id === row.id && await mergeCheckin(db, rec, clientId, today)) res.merged++; continue; }
        if (await mergeFromClient(db, row.tbl, rec, clientId)) res.merged++;
      }
      if (rows.length < 500) break;
      since = last;
    }
    if (last) await setMeta('pullFrom', new Date(Date.parse(last) - 2 * 60 * 1000).toISOString());
  }

  async function push(res) {
    const all = await collectShared(db, clientId, today);
    const bases = new Map((await db.shareBase.bulkGet(all.map((x) => B(x.tbl, x.rec.id)))).filter(Boolean).map((b) => [b.key, b.v]));
    const out = [];
    for (const { tbl, rec } of all) {
      if (bases.get(B(tbl, rec.id)) === rec.updatedAt) continue;
      out.push({ tbl, rec, row: { tbl, id: rec.id, updated_at: rec.updatedAt, deleted: !!rec.deleted, payload: await encryptText(key, JSON.stringify(rec)) } });
    }
    for (let i = 0; i < out.length; i += 200) {
      const part = out.slice(i, i + 200);
      const rej = new Set((await backend.push(part.map((p) => p.row))).map((x) => x.tbl + '/' + x.id));
      await db.shareBase.bulkPut(part.filter((p) => !rej.has(p.tbl + '/' + p.rec.id)).map((p) => ({ key: B(p.tbl, p.rec.id), v: p.rec.updatedAt })));
      res.pushed += part.length - rej.size; res.rejected += rej.size;
    }
  }

  return {
    async sync() {
      const res = { pushed: 0, merged: 0, rejected: 0 };
      await pull(res);
      await push(res);
      if (res.rejected) await pull(res);
      return res;
    },
  };
}

/** Брише податке о слању за везу (нпр. послије новог кода) — све се шаље поново */
export async function resetShare(db, shareId) {
  await db.shareBase.where('key').startsWith(shareId + '/').delete();
  await db.meta.delete(`share.${shareId}.pullFrom`);
}

/* ---------------- клијент (телефон) ---------------- */
/**
 * Клијентска страна. store: { get(k), put(row), all(), dirty() } над редовима
 * { k: 'tbl/id', tbl, id, rec, dirty: 0|1 }; meta: { get(k), set(k, v) }.
 */
export function createClientShare({ store, meta, backend, key }) {
  async function pull(res) {
    let since = (await meta.get('pullFrom')) || '1970-01-01T00:00:00.000Z', last = null;
    for (;;) {
      const rows = await backend.pull(since, 500);
      for (const row of rows) {
        last = row.server_at;
        if (!SHARE_TABLES.includes(row.tbl)) continue;
        let rec;
        try { rec = JSON.parse(await decryptText(key, row.payload)); } catch { throw new Error('Код за повезивање више не важи — затражите нови код од тренера.'); }
        const k = row.tbl + '/' + row.id, cur = await store.get(k);
        if (cur?.dirty && CLIENT_FIELDS[row.tbl] && !rec.deleted) {
          // моја непослата измјена остаје, а остало (план, распоред) стиже од тренера
          const merged = { ...rec, ...pick(cur.rec, CLIENT_FIELDS[row.tbl]), updatedAt: laterIso(rec.updatedAt > cur.rec.updatedAt ? rec.updatedAt : cur.rec.updatedAt) };
          await store.put({ k, tbl: row.tbl, id: row.id, rec: merged, dirty: 1 });
        } else if (!cur || !(cur.rec.updatedAt > rec.updatedAt) || rec.deleted) {
          await store.put({ k, tbl: row.tbl, id: row.id, rec, dirty: 0 });
        }
        res.pulled++;
      }
      if (rows.length < 500) break;
      since = last;
    }
    if (last) await meta.set('pullFrom', new Date(Date.parse(last) - 2 * 60 * 1000).toISOString());
  }
  async function push(res) {
    const list = (await store.dirty()).filter((x) => CLIENT_FIELDS[x.tbl]);
    if (!list.length) return;
    const rows = [];
    for (const x of list) rows.push({ tbl: x.tbl, id: x.id, updated_at: x.rec.updatedAt, deleted: false, payload: await encryptText(key, JSON.stringify(x.rec)) });
    const rej = new Set((await backend.push(rows)).map((r) => r.tbl + '/' + r.id));
    for (const x of list) {
      if (rej.has(x.k)) { res.rejected++; continue; }
      const cur = await store.get(x.k);
      if (cur && cur.rec.updatedAt === x.rec.updatedAt) await store.put({ ...cur, dirty: 0 });
      res.pushed++;
    }
  }
  return {
    async sync() {
      const res = { pushed: 0, pulled: 0, rejected: 0, at: null };
      await pull(res);
      await push(res);
      if (res.rejected) { await pull(res); await push(res); }
      res.at = nowIso();
      await meta.set('lastAt', res.at);
      return res;
    },
    /** Тежина из профила (један запис по дану; kg = null брише унос тог дана) */
    async checkin(date, kg) {
      const id = checkinId(date), k = 'sessions/' + id, cur = await store.get(k);
      const at = laterIso(cur?.rec?.updatedAt);
      const rec = { id, kind: 'checkin', date, bodyWeightKg: kg, createdAt: cur?.rec?.createdAt || at, updatedAt: at, deleted: 0 };
      await store.put({ k, tbl: 'sessions', id, rec, dirty: 1 });
      return rec;
    },
    /** Измјена на телефону (само дозвољена поља) */
    async edit(tbl, id, changes) {
      const k = tbl + '/' + id, cur = await store.get(k);
      if (!cur || !CLIENT_FIELDS[tbl]) return null;
      const rec = { ...cur.rec, ...pick(changes, CLIENT_FIELDS[tbl]), updatedAt: laterIso(cur.rec.updatedAt) };
      await store.put({ ...cur, rec, dirty: 1 });
      return rec;
    },
  };
}

/** Supabase backend за везу */
export function shareBackend(sb, shareId) {
  return {
    async push(rows) {
      const { data, error } = await sb.rpc('trener_share_push', { p_share: shareId, records: rows });
      if (error) throw new Error('Слање на сервер: ' + error.message);
      return (data || []).map((r) => ({ tbl: r.r_tbl, id: r.r_id }));
    },
    async pull(since, limit) {
      const { data, error } = await sb.from('trener_share_records').select('tbl,id,updated_at,deleted,payload,author,server_at')
        .eq('share_id', shareId).gt('server_at', since).order('server_at', { ascending: true }).limit(limit);
      if (error) throw new Error('Преузимање са сервера: ' + error.message);
      return data || [];
    },
  };
}
