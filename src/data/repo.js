// Слој приступа подацима (repository). Интерфејс користи САМО ове функције, никад директно базу.
// Касније се може направити друга имплементација истог интерфејса која разговара са API-јем
// (облачна синхронизација, више тренера) без промјене интерфејса.
import { uid, nowIso, today, sortBy } from '../lib/util.js';
import { BUILTIN_EXERCISES } from './exercises-seed.js';
import { DEFAULT_OPTIONS, validateClient, validateSession, validateSet, validateExercise, normalizeTempo } from '../domain/rules.js';
import { validatePayment, validatePackage } from '../domain/membership.js';
import { validateLead } from '../domain/business.js';
import { validateGoal } from '../domain/goals.js';
import { validateRecipe, validateMealPlan, nextOwnCode, emptyWeek } from '../domain/content.js';
import { validateFinding } from '../domain/findings.js';

/** Највећа величина једне приложене датотеке налаза */
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export class ValidationError extends Error {
  constructor(errors) { super(Object.values(errors).join(' ')); this.errors = errors; this.name = 'ValidationError'; }
}
const check = (errs) => { if (Object.keys(errs).length) throw new ValidationError(errs); };
const live = (r) => r && !r.deleted;
const PLAN_FIELDS = ['planReps', 'planWeightKg', 'planDurationSec', 'planDistanceKm', 'planZone'];

/**
 * Посљедњи ранији резултат вјежбе из већ учитаних серија и тренинга клијента (без нових упита у базу).
 * Рачунају се само урађене серије из ранијих, непрескочених тренинга.
 */
export function previousFrom(sets, sessMap, exerciseId, beforeSession) {
  const key = (s) => s.date + (s.time || '') + s.createdAt;
  const bkey = key(beforeSession);
  const by = new Map();
  for (const x of sets) {
    if (x.exerciseId !== exerciseId || x.done !== 1 || x.sessionId === beforeSession.id || x.deleted) continue;
    const s = sessMap.get(x.sessionId);
    if (!s || s.deleted || s.status === 'skipped' || key(s) >= bkey) continue;
    if (!by.has(s.id)) by.set(s.id, { s, sets: [] });
    by.get(s.id).sets.push(x);
  }
  if (!by.size) return null;
  const last = [...by.values()].sort((a, b) => key(b.s).localeCompare(key(a.s)))[0];
  return { session: last.s, sets: sortBy(last.sets, 'position') };
}

export function createRepo(db) {
  const stamp = (rec, isNew) => {
    const t = nowIso();
    if (isNew || !rec.createdAt) rec.createdAt = t;
    // updatedAt мора строго да расте да би спајање увоза препознало измјену
    rec.updatedAt = rec.updatedAt && rec.updatedAt >= t ? new Date(Date.parse(rec.updatedAt) + 1).toISOString() : t;
    if (rec.deleted === undefined) rec.deleted = 0;
    return rec;
  };
  const put = async (table, rec, isNew = false) => { stamp(rec, isNew); await db.table(table).put(rec); return rec; };
  const patch = async (table, id, changes) => {
    const rec = await db.table(table).get(id);
    if (!rec) throw new Error('Запис не постоји.');
    Object.assign(rec, changes);
    return put(table, rec);
  };

  const repo = {
    db,

    /** Почетна припрема: уграђене вјежбе и подразумијеване опције (никад не преписује измјене) */
    async init() {
      await db.open();
      await db.transaction('rw', db.exercises, db.options, async () => {
        const existing = new Set(await db.exercises.toCollection().primaryKeys());
        const missing = BUILTIN_EXERCISES.filter((e) => !existing.has(e.id));
        if (missing.length) await db.exercises.bulkAdd(missing.map((e) => ({ ...e })));
        if (!(await db.options.get('settings'))) await db.options.add({ ...DEFAULT_OPTIONS, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', deleted: 0 });
      });
      // шаблони додати из ранијег издања библиотеке носили су име аутора у напомени — уклонити га
      const SRC = ' Извор: SIMPLE LIFESTYLE PROGRAM — проф. Марко Вукотић.';
      for (const p of await db.programs.toArray()) if (p.note && p.note.includes(SRC)) await put('programs', { ...p, note: p.note.split(SRC).join('') });
    },

    /* ---------------- опције (изборне вриједности) ---------------- */
    async getOptions() { return { ...DEFAULT_OPTIONS, ...((await db.options.get('settings')) || {}) }; },
    async saveOptions(o) { const cur = (await db.options.get('settings')) || { id: 'settings' }; return put('options', { ...cur, ...o, id: 'settings' }); },

    /* ---------------- мета (датум резервне копије и сл.; не извози се) ---------------- */
    async getMeta(key) { return (await db.meta.get(key))?.value ?? null; },
    async setMeta(key, value) { await db.meta.put({ key, value }); },

    /* ---------------- клијенти ---------------- */
    async listClients({ includeArchived = false } = {}) {
      const all = (await db.clients.toArray()).filter(live);
      return sortBy(all.filter((c) => includeArchived || !c.archived), (c) => (c.lastName + ' ' + c.firstName).toLocaleLowerCase('sr'));
    },
    async getClient(id) { const c = await db.clients.get(id); return live(c) ? c : null; },
    async saveClient(data) {
      const isNew = !data.id;
      const base = isNew
        ? { id: uid(), firstName: '', lastName: '', startDate: today(), goal: '', note: '', phone: '', email: '', archived: 0, sex: '', birthDate: '', heightCm: null, activity: null, consentDate: '', consentPhotos: 0, health: null, injuries: [] }
        : (await db.clients.get(data.id)) || {};
      const c = { ...base, ...data, id: base.id || data.id };
      c.firstName = (c.firstName || '').trim(); c.lastName = (c.lastName || '').trim();
      check(validateClient(c));
      return put('clients', c, isNew);
    },
    async setClientArchived(id, archived) { return patch('clients', id, { archived: archived ? 1 : 0 }); },

    /* ---------------- вјежбе ---------------- */
    async listExercises({ includeArchived = false } = {}) {
      const all = (await db.exercises.toArray()).filter(live);
      return sortBy(all.filter((e) => includeArchived || !e.archived), (e) => e.name.toLocaleLowerCase('sr'));
    },
    async exerciseMap() { return new Map((await db.exercises.toArray()).map((e) => [e.id, e])); },
    async saveExercise(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), name: '', category: 'Ноге', type: 'load', note: '', builtin: 0, archived: 0 } : (await db.exercises.get(data.id)) || {};
      const e = { ...base, ...data, id: base.id || data.id };
      e.name = (e.name || '').trim();
      check(validateExercise(e));
      return put('exercises', e, isNew);
    },
    async setExerciseArchived(id, archived) { return patch('exercises', id, { archived: archived ? 1 : 0 }); },

    /* ---------------- програми (шаблони) ---------------- */
    async listPrograms({ clientId, includeArchived = false } = {}) {
      let all = (await db.programs.toArray()).filter(live).filter((p) => includeArchived || !p.archived);
      if (clientId !== undefined) all = all.filter((p) => p.clientId === clientId);
      return sortBy(all, (p) => p.name.toLocaleLowerCase('sr'));
    },
    async getProgram(id) { const p = await db.programs.get(id); return live(p) ? p : null; },
    async saveProgram(data) {
      const p = { name: '', note: '', clientId: null, items: [], archived: 0, ...data };
      p.name = (p.name || '').trim();
      if (!p.name) throw new ValidationError({ name: 'Унесите назив програма.' });
      for (const it of p.items) {
        if (!it.id) it.id = uid();
        for (const s of it.sets) {
          if (s.tempo) { const t = normalizeTempo(s.tempo); if (t === false) throw new ValidationError({ tempo: 'Темпо у облику 3-1-1-0.' }); s.tempo = t; }
          const errs = validateSet({ reps: s.reps, weightKg: s.weightKg, durationSec: s.durationSec, restSec: s.restSec, distanceKm: s.distanceKm ?? null, zone: s.zone ?? null });
          check(errs);
        }
      }
      const isNew = !p.id;
      if (isNew) p.id = uid();
      return put('programs', JSON.parse(JSON.stringify(p)), isNew);
    },
    /** Копија програма (нпр. додјела другом клијенту) — нови id, оригинал остаје непромијењен */
    async copyProgram(id, { clientId = null, name } = {}) {
      const p = await repo.getProgram(id);
      const copy = JSON.parse(JSON.stringify(p));
      delete copy.id; delete copy.createdAt; delete copy.updatedAt; delete copy.demo;
      copy.clientId = clientId; copy.name = name || p.name;
      copy.items.forEach((it) => { it.id = uid(); });
      return repo.saveProgram(copy);
    },
    async setProgramArchived(id, archived) { return patch('programs', id, { archived: archived ? 1 : 0 }); },

    /* ---------------- тренинзи ---------------- */
    async listSessions({ clientId, from, to, status, programName } = {}) {
      // индекси: клијент + датум, датум, клијент — чита се само потребан дио базе
      const lo = from || '0000-00-00', hi = to || '9999-99-99';
      const coll = clientId
        ? (from || to ? db.sessions.where('[clientId+date]').between([clientId, lo], [clientId, hi], true, true) : db.sessions.where('clientId').equals(clientId))
        : (from || to ? db.sessions.where('date').between(lo, hi, true, true) : db.sessions.toCollection());
      let all = (await coll.toArray()).filter(live);
      if (from) all = all.filter((s) => s.date >= from);
      if (to) all = all.filter((s) => s.date <= to);
      if (status) all = all.filter((s) => s.status === status);
      if (programName) all = all.filter((s) => (s.programName || '') === programName);
      return all.sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
    },
    async getSession(id) { const s = await db.sessions.get(id); return live(s) ? s : null; },
    /** Тренинг са вјежбама и серијама, сортирано по редослиједу */
    async getSessionFull(id) {
      const s = await repo.getSession(id);
      if (!s) return null;
      const exs = sortBy((await db.sessionExercises.where('sessionId').equals(id).toArray()).filter(live), 'position');
      const sets = (await db.sets.where('sessionId').equals(id).toArray()).filter(live);
      const bySe = new Map(exs.map((e) => [e.id, []]));
      for (const st of sets) if (bySe.has(st.sessionExerciseId)) bySe.get(st.sessionExerciseId).push(st);
      return { session: s, exercises: exs.map((e) => ({ ...e, sets: sortBy(bySe.get(e.id), 'position') })) };
    },
    async listSets({ clientId, sessionIds } = {}) {
      // по тренинзима: само серије тих тренинга (индекс sessionId), а не цијела база
      let all = sessionIds ? await db.sets.where('sessionId').anyOf([...new Set(sessionIds)]).toArray()
        : clientId ? await db.sets.where('clientId').equals(clientId).toArray() : await db.sets.toArray();
      all = all.filter(live);
      if (sessionIds && clientId) all = all.filter((s) => s.clientId === clientId);
      return all;
    },
    async listSessionExercises({ sessionIds } = {}) {
      if (!sessionIds) return (await db.sessionExercises.toArray()).filter(live);
      return (await db.sessionExercises.where('sessionId').anyOf([...new Set(sessionIds)]).toArray()).filter(live);
    },

    /**
     * Нови тренинг. Ако је дат програм, вјежбе и планиране серије се КОПИРАЈУ у тренинг —
     * каснија измјена шаблона не мијења већ сачуване тренинге.
     */
    async createSession({ clientId, date, time = null, programId = null, status = 'planned', programName = '' }) {
      const program = programId ? await repo.getProgram(programId) : null;
      const s = { id: uid(), clientId, date, time: time || null, programId: program?.id || null, programName: program?.name || programName || '', status, mood: null, sleep: null, note: '' };
      check(validateSession(s));
      await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, async () => {
        await put('sessions', s, true);
        if (program) {
          let pos = 0;
          for (const it of program.items) await repo._addExerciseRows(s, it.exerciseId, pos++, it.sets, it.note || '', it.linkNext);
        }
      });
      return s;
    },
    async _addExerciseRows(session, exerciseId, position, planSets, note = '', linkNext = 0) {
      const se = { id: uid(), sessionId: session.id, clientId: session.clientId, exerciseId, position, note, linkNext: linkNext ? 1 : 0 };
      await put('sessionExercises', se, true);
      let i = 0;
      for (const p of planSets) {
        await put('sets', {
          id: uid(), sessionId: session.id, sessionExerciseId: se.id, clientId: session.clientId, exerciseId, position: i++,
          planReps: p.reps ?? null, planWeightKg: p.weightKg ?? null, planDurationSec: p.durationSec ?? null,
          planDistanceKm: p.distanceKm ?? null, planZone: p.zone ?? null,
          reps: null, weightKg: null, durationSec: null, distanceKm: null, avgHr: null, zone: null,
          tempo: p.tempo ?? null, restSec: p.restSec ?? null, done: 0, note: '',
        }, true);
      }
      return se;
    },
    async updateSession(id, changes) {
      const cur = await db.sessions.get(id);
      const next = { ...cur, ...changes };
      check(validateSession(next));
      return put('sessions', next);
    },
    async deleteSession(id) {
      await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, async () => {
        await patch('sessions', id, { deleted: 1 });
        for (const e of await db.sessionExercises.where('sessionId').equals(id).toArray()) await put('sessionExercises', { ...e, deleted: 1 });
        for (const st of await db.sets.where('sessionId').equals(id).toArray()) await put('sets', { ...st, deleted: 1 });
      });
    },
    /** Копира тренинг на други датум и/или другом клијенту. Одрађене вриједности постају нови план. */
    async copySession(id, { clientId, date, time = null }) {
      const full = await repo.getSessionFull(id);
      const src = full.session;
      const s = { id: uid(), clientId: clientId || src.clientId, date, time, programId: src.programId, programName: src.programName, status: 'planned', mood: null, sleep: null, note: '' };
      check(validateSession(s));
      await db.transaction('rw', db.sessions, db.sessionExercises, db.sets, async () => {
        await put('sessions', s, true);
        let pos = 0;
        for (const e of full.exercises) {
          const plan = e.sets.map((st) => ({
            reps: st.reps ?? st.planReps, weightKg: st.weightKg ?? st.planWeightKg, durationSec: st.durationSec ?? st.planDurationSec,
            distanceKm: st.distanceKm ?? st.planDistanceKm ?? null, zone: st.zone ?? st.planZone ?? null,
            tempo: st.tempo, restSec: st.restSec,
          }));
          await repo._addExerciseRows(s, e.exerciseId, pos++, plan, e.note, e.linkNext);
        }
      });
      return s;
    },
    /** Сачува тренинг као нови шаблон програма */
    async sessionToProgram(id, { name, clientId = null }) {
      const full = await repo.getSessionFull(id);
      return repo.saveProgram({
        name, clientId,
        items: full.exercises.map((e) => ({
          exerciseId: e.exerciseId, note: e.note || '', linkNext: e.linkNext ? 1 : 0,
          sets: e.sets.map((st) => ({ reps: st.reps ?? st.planReps, weightKg: st.weightKg ?? st.planWeightKg, durationSec: st.durationSec ?? st.planDurationSec, distanceKm: st.distanceKm ?? st.planDistanceKm ?? null, zone: st.zone ?? st.planZone ?? null, tempo: st.tempo, restSec: st.restSec })),
        })),
      });
    },

    /* ---------------- вјежбе и серије у тренингу ---------------- */
    async addExerciseToSession(sessionId, exerciseId, setCount = 1) {
      const s = await repo.getSession(sessionId);
      const exs = (await db.sessionExercises.where('sessionId').equals(sessionId).toArray()).filter(live);
      const pos = exs.length ? Math.max(...exs.map((e) => e.position)) + 1 : 0;
      let se;
      await db.transaction('rw', db.sessionExercises, db.sets, async () => {
        se = await repo._addExerciseRows(s, exerciseId, pos, Array.from({ length: setCount }, () => ({})));
      });
      return se;
    },
    async removeSessionExercise(seId) {
      await db.transaction('rw', db.sessionExercises, db.sets, async () => {
        await patch('sessionExercises', seId, { deleted: 1 });
        for (const st of await db.sets.where('sessionExerciseId').equals(seId).toArray()) await put('sets', { ...st, deleted: 1 });
      });
    },
    async updateSessionExercise(seId, changes) { return patch('sessionExercises', seId, changes); },
    /** Помјера вјежбу горе (-1) или доле (+1) */
    async moveSessionExercise(seId, dir) {
      const se = await db.sessionExercises.get(seId);
      const list = sortBy((await db.sessionExercises.where('sessionId').equals(se.sessionId).toArray()).filter(live), 'position');
      const i = list.findIndex((x) => x.id === seId), j = i + dir;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      await db.transaction('rw', db.sessionExercises, async () => {
        for (let k = 0; k < list.length; k++) if (list[k].position !== k) await put('sessionExercises', { ...list[k], position: k });
      });
    },
    /** Нова серија; са copyFromId копира вриједности те серије */
    async addSet(seId, copyFromId = null) {
      const se = await db.sessionExercises.get(seId);
      const sets = sortBy((await db.sets.where('sessionExerciseId').equals(seId).toArray()).filter(live), 'position');
      const last = sets[sets.length - 1];
      const src = copyFromId ? await db.sets.get(copyFromId) : null;
      const rec = {
        id: uid(), sessionId: se.sessionId, sessionExerciseId: seId, clientId: se.clientId, exerciseId: se.exerciseId,
        position: last ? last.position + 1 : 0,
        planReps: src?.planReps ?? null, planWeightKg: src?.planWeightKg ?? null, planDurationSec: src?.planDurationSec ?? null,
        planDistanceKm: src?.planDistanceKm ?? null, planZone: src?.planZone ?? null,
        reps: src?.reps ?? null, weightKg: src?.weightKg ?? null, durationSec: src?.durationSec ?? null,
        distanceKm: src?.distanceKm ?? null, avgHr: src?.avgHr ?? null, zone: src?.zone ?? null,
        tempo: src?.tempo ?? last?.tempo ?? null, restSec: src?.restSec ?? last?.restSec ?? null, done: 0, note: '',
      };
      if (src) {
        // копија се умеће одмах иза изворне серије
        rec.position = src.position + 0.5;
      }
      await put('sets', rec, true);
      if (src) await repo._renumberSets(seId);
      return rec;
    },
    async _renumberSets(seId) {
      const sets = sortBy((await db.sets.where('sessionExerciseId').equals(seId).toArray()).filter(live), 'position');
      for (let k = 0; k < sets.length; k++) if (sets[k].position !== k) await put('sets', { ...sets[k], position: k });
    },
    async getSet(id) { const s = await db.sets.get(id); return live(s) ? s : null; },
    async updateSet(id, changes) {
      const cur = await db.sets.get(id);
      const next = { ...cur, ...changes };
      if ('tempo' in changes && changes.tempo !== null) {
        const t = normalizeTempo(changes.tempo);
        if (t === false) throw new ValidationError({ tempo: 'Темпо у облику 3-1-1-0 (четири броја).' });
        next.tempo = t;
      }
      check(validateSet(next));
      return put('sets', next);
    },
    /** Преноси вриједности претходне серије у ову серију */
    async copyPreviousSet(id) {
      const cur = await db.sets.get(id);
      const sets = sortBy((await db.sets.where('sessionExerciseId').equals(cur.sessionExerciseId).toArray()).filter(live), 'position');
      const i = sets.findIndex((s) => s.id === id);
      if (i <= 0) return cur;
      const p = sets[i - 1];
      return repo.updateSet(id, {
        reps: p.reps ?? p.planReps, weightKg: p.weightKg ?? p.planWeightKg, durationSec: p.durationSec ?? p.planDurationSec,
        distanceKm: p.distanceKm ?? p.planDistanceKm ?? null, avgHr: p.avgHr ?? null, zone: p.zone ?? p.planZone ?? null,
        tempo: p.tempo, restSec: p.restSec,
      });
    },
    async removeSet(id) {
      const st = await patch('sets', id, { deleted: 1 });
      await repo._renumberSets(st.sessionExerciseId);
    },
    /** Примјењује темпо или паузу на све серије вјежбе */
    async applyToAllSets(seId, changes) {
      const sets = (await db.sets.where('sessionExerciseId').equals(seId).toArray()).filter(live);
      await db.transaction('rw', db.sets, async () => { for (const s of sets) await repo.updateSet(s.id, changes); });
    },

    /** Посљедњи ранији тренинг клијента са истом вјежбом: {session, sets} или null */
    async previousResult(clientId, exerciseId, beforeSession) {
      const sets = (await db.sets.where('clientId').equals(clientId).toArray()).filter((s) => live(s) && s.exerciseId === exerciseId && s.sessionId !== beforeSession.id);
      if (!sets.length) return null;
      const sessIds = [...new Set(sets.map((s) => s.sessionId))];
      const sessions = (await db.sessions.bulkGet(sessIds)).filter(live);
      return previousFrom(sets, new Map(sessions.map((s) => [s.id, s])), exerciseId, beforeSession);
    },


    /* ---------------- чланарина (уплате) ---------------- */
    async listPayments({ clientId } = {}) {
      const all = (clientId ? await db.payments.where('clientId').equals(clientId).toArray() : await db.payments.toArray()).filter(live);
      return all.sort((a, b) => (b.periodTo + b.paidDate).localeCompare(a.periodTo + a.paidDate));
    },
    async savePayment(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), clientId: null, paidDate: today(), amount: null, periodFrom: today(), periodTo: today(), method: 'cash', note: '' } : (await db.payments.get(data.id)) || {};
      const p = { ...base, ...data, id: base.id || data.id };
      p.note = (p.note || '').trim();
      check(validatePayment(p));
      return put('payments', p, isNew);
    },
    async deletePayment(id) { return patch('payments', id, { deleted: 1 }); },

    /* ---------------- налази и анализе ---------------- */
    async listFindings({ clientId } = {}) {
      const all = (clientId ? await db.findings.where('clientId').equals(clientId).toArray() : await db.findings.toArray()).filter(live);
      return all.sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    },
    async getFinding(id) { const f = await db.findings.get(id); return live(f) ? f : null; },
    async saveFinding(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), clientId: null, date: today(), kind: 'body', title: '', values: [], text: '', note: '' } : (await db.findings.get(data.id)) || {};
      const f = { ...base, ...data, id: base.id || data.id };
      f.values = (f.values || []).map((v) => ({ id: v.id || uid(), paramId: v.paramId || null, name: (v.name || '').trim(), unit: (v.unit || '').trim(), value: v.value ?? null, refMin: v.refMin ?? null, refMax: v.refMax ?? null, ...(v.computed ? { computed: 1 } : {}), ...(v.method ? { method: v.method } : {}) }));
      check(validateFinding(f));
      return put('findings', JSON.parse(JSON.stringify(f)), isNew);
    },
    /** Брише налаз и његове прилоге (меко брисање, преноси се увозом) */
    async deleteFinding(id) {
      await db.transaction('rw', db.findings, db.attachments, async () => {
        await patch('findings', id, { deleted: 1 });
        for (const a of await db.attachments.where('findingId').equals(id).toArray()) if (!a.deleted) await put('attachments', { ...a, deleted: 1, data: '' });
      });
    },
    /** Прилози без садржаја (брзо за списак) */
    async listAttachments({ findingId, clientId } = {}) {
      let all = findingId ? await db.attachments.where('findingId').equals(findingId).toArray() : clientId ? await db.attachments.where('clientId').equals(clientId).toArray() : await db.attachments.toArray();
      return all.filter(live).map(({ data, ...meta }) => meta).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async getAttachment(id) { const a = await db.attachments.get(id); return live(a) ? a : null; },
    /** dataUrl: садржај датотеке као data: URL (чува се у бази и у резервној копији) */
    async addAttachment({ findingId, name, mime, size, dataUrl, note = '' }) {
      const f = await repo.getFinding(findingId);
      if (!f) throw new Error('Налаз не постоји.');
      if (!size || size > MAX_ATTACHMENT_BYTES) throw new ValidationError({ size: `Датотека је превелика (највише ${MAX_ATTACHMENT_BYTES / 1048576} MB).` });
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) throw new ValidationError({ data: 'Датотеку није могуће прочитати.' });
      return put('attachments', { id: uid(), findingId, clientId: f.clientId, name: name || 'nalaz', mime: mime || 'application/octet-stream', size, data: dataUrl, note }, true);
    },
    async deleteAttachment(id) {
      const a = await db.attachments.get(id);
      return put('attachments', { ...a, deleted: 1, data: '' });
    },

    /* ---------------- Лаб: рецепти и планови исхране ---------------- */
    async listRecipes() { return (await db.recipes.toArray()).filter(live); },
    async saveRecipe(data) {
      let isNew = !data.id;
      let base = isNew ? null : (await db.recipes.get(data.id)) || { id: data.id, code: data.code, baseCode: data.baseCode || null };
      // измјена уграђеног рецепта: увијек исти запис по шифри (и када је раније враћен оригинал)
      if (isNew && data.baseCode) {
        base = (await db.recipes.where('code').equals(data.baseCode).toArray()).find((r) => r.baseCode === data.baseCode) || null;
        if (base) isNew = false;
      }
      if (isNew) {
        const used = (await db.recipes.toArray()).map((r) => r.code);
        base = { id: uid(), code: data.baseCode || nextOwnCode(used), baseCode: null };
      }
      const r = { ...(base || {}), ...data, id: base.id, code: data.baseCode || base.code || data.code, deleted: 0 };
      r.name = (r.name || '').trim(); r.prep = (r.prep || '').trim(); r.tip = (r.tip || '').trim();
      check(validateRecipe(r));
      return put('recipes', JSON.parse(JSON.stringify(r)), isNew);
    },
    async deleteRecipe(id) { return patch('recipes', id, { deleted: 1 }); },
    async listMealPlans() { return (await db.mealPlans.toArray()).filter(live); },
    async getMealPlan(id) { const p = await db.mealPlans.get(id); return live(p) ? p : null; },
    async saveMealPlan(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), name: '', sex: '', kcal: null, note: '', days: emptyWeek() } : (await db.mealPlans.get(data.id)) || {};
      const p = { ...base, ...data, id: base.id || data.id };
      p.name = (p.name || '').trim(); p.note = (p.note || '').trim();
      check(validateMealPlan(p));
      return put('mealPlans', JSON.parse(JSON.stringify(p)), isNew);
    },
    async deleteMealPlan(id) { return patch('mealPlans', id, { deleted: 1 }); },

    /* ---------------- упити (будући клијенти) ---------------- */
    async listLeads() { return (await db.leads.toArray()).filter(live).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')); },
    async getLead(id) { const l = await db.leads.get(id); return live(l) ? l : null; },
    async saveLead(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), name: '', phone: '', instagram: '', source: 'instagram', goal: '', note: '', status: 'new', nextDate: '', clientId: null } : (await db.leads.get(data.id)) || {};
      const l = { ...base, ...data, id: base.id || data.id };
      l.name = (l.name || '').trim();
      check(validateLead(l));
      return put('leads', l, isNew);
    },
    async deleteLead(id) { return patch('leads', id, { deleted: 1 }); },

    /* ---------------- пакети тренинга ---------------- */
    async listPackages({ clientId } = {}) {
      const all = (clientId ? await db.packages.where('clientId').equals(clientId).toArray() : await db.packages.toArray()).filter(live);
      return all.sort((a, b) => (b.startDate + b.createdAt).localeCompare(a.startDate + a.createdAt));
    },
    async savePackage(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), clientId: null, name: '', total: 12, startDate: today(), price: null, paidDate: '', note: '' } : (await db.packages.get(data.id)) || {};
      const p = { ...base, ...data, id: base.id || data.id };
      p.name = (p.name || '').trim(); p.note = (p.note || '').trim();
      check(validatePackage(p));
      return put('packages', p, isNew);
    },
    async deletePackage(id) { return patch('packages', id, { deleted: 1 }); },

    /* ---------------- циљеви ---------------- */
    async listGoals({ clientId } = {}) {
      const all = (clientId ? await db.goals.where('clientId').equals(clientId).toArray() : await db.goals.toArray()).filter(live);
      return all.sort((a, b) => (a.done - b.done) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    },
    async saveGoal(data) {
      const isNew = !data.id;
      const base = isNew ? { id: uid(), clientId: null, title: '', kind: 'param', paramId: null, exerciseId: null, startValue: null, target: null, manualValue: null, unit: '', startDate: today(), deadline: '', done: 0, note: '' } : (await db.goals.get(data.id)) || {};
      const g = { ...base, ...data, id: base.id || data.id };
      g.title = (g.title || '').trim();
      check(validateGoal(g));
      return put('goals', g, isNew);
    },
    async deleteGoal(id) { return patch('goals', id, { deleted: 1 }); },

    /* ---------------- пробни подаци ---------------- */
    async countDemo() {
      let n = 0;
      for (const t of ['clients', 'programs', 'sessions', 'payments', 'findings', 'packages', 'goals']) n += (await db.table(t).toArray()).filter((r) => r.demo && !r.deleted).length;
      return n;
    },
    /** Трајно уклања САМО записе означене као пробни (demo: 1) */
    async removeDemo() {
      const tables = ['clients', 'programs', 'sessions', 'sessionExercises', 'sets', 'payments', 'findings', 'attachments', 'packages', 'goals'];
      await db.transaction('rw', tables.map((t) => db.table(t)), async () => {
        for (const t of tables) {
          const ids = (await db.table(t).toArray()).filter((r) => r.demo).map((r) => r.id);
          await db.table(t).bulkDelete(ids);
        }
      });
    },
  };
  return repo;
}
