// Картон клијента: сва мјерења разврстана по групама, почетно/посљедње/промјена и вриједности
// по мјесецима; мјесечни напредак (тренинзи, обим, тијело, снага). Чисте функције — без базе.
import { PARAM, PARAMS, paramSeries, judge, goalDir } from './findings.js';
import { e1rm } from './assessment.js';
import { groupOf, isCardio, isMobility, MUSCLE_GROUPS, secondaryOf, needsMuscle } from '../data/muscle-groups.js';
import { cardioSummary } from './cardio.js';
import { addMonths, addDays, monthStart, normSearch } from '../lib/util.js';

const sf = PARAMS.filter((p) => p.id.startsWith('sf_')).map((p) => p.id);
const byKind = (k) => PARAMS.filter((p) => p.kind === k).map((p) => p.id);

/** Групе картона (редослијед параметара = редослијед приказа) */
export const DOSSIER_GROUPS = [
  { id: 'osnovno', name: 'Основно', params: ['tezina', 'bmi'] },
  { id: 'sastav', name: 'Састав тијела (вага / BIA, калипер, процјене)', params: ['mast', 'masaMasti', 'lbm', 'misici', 'misiciPct', 'pmm', 'ffmi', 'vodaKg', 'voda', 'kosti', 'visceralna', 'bmrIzmj', 'metStarost', 'impedanca'] },
  { id: 'obimi', name: 'Обими и односи', params: ['struk', 'kukovi', 'grudi', 'nadlaktica', 'butina', 'potkoljenica', 'vrat', 'whr', 'whtr'] },
  { id: 'nabori', name: 'Кожни набори', params: ['sumaNabora', ...sf] },
  { id: 'srce', name: 'Срце и притисак', params: ['pritisakS', 'pritisakD', 'puls', 'vo2'] },
  { id: 'kondicija', name: 'Кондиција и покретљивост', params: byKind('fitness').filter((id) => id !== 'vo2') },
  { id: 'lab', name: 'Лабораторија', params: byKind('lab') },
];

const ym = (d) => d.slice(0, 7);

/** Посљедњих n мјесеци закључно са мјесецом датума `to` (YYYY-MM, најстарији први) */
export function monthList(to, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(ym(addMonths(monthStart(to), -i)));
  return out;
}

/**
 * Редови картона. Сваки кључ мјерења (параметар + метода) је један ред:
 * { key, paramId, name, unit, dir, first, last, delta, verdict, n, monthly: {YYYY-MM: вриједност} }
 * Мјесечна вриједност = посљедње мјерење у том мјесецу.
 */
export function dossierRows(findings, { goal = '' } = {}) {
  const series = paramSeries(findings);
  const rows = [];
  for (const [key, pts] of series) {
    const first = pts[0], last = pts[pts.length - 1];
    const p = PARAM[first.paramId];
    let dir = p ? p.dir : 'none';
    if (dir === 'goal') dir = goalDir(goal);
    const monthly = {};
    for (const x of pts) monthly[ym(x.date)] = x.value;
    rows.push({
      key, paramId: first.paramId, name: last.name, unit: last.unit || p?.unit || '', dir,
      first: { date: first.date, value: first.value }, last: { date: last.date, value: last.value },
      delta: pts.length > 1 ? last.value - first.value : null,
      verdict: pts.length > 1 ? judge(dir, first.value, last.value, last.ref) : 'neutral',
      ref: last.ref, n: pts.length, monthly,
    });
  }
  const used = new Set();
  const groups = DOSSIER_GROUPS.map((g) => {
    const order = new Map(g.params.map((id, i) => [id, i]));
    const rs = rows.filter((r) => order.has(r.paramId)).sort((a, b) => order.get(a.paramId) - order.get(b.paramId) || a.key.localeCompare(b.key));
    rs.forEach((r) => used.add(r.key));
    return { id: g.id, name: g.name, rows: rs };
  });
  const rest = rows.filter((r) => !used.has(r.key));
  groups.push({ id: 'ostalo', name: 'Остало', rows: rest });
  return groups.filter((g) => g.rows.length);
}

/** Кључ параметра са највише мјерења (нпр. „mast“ са ваге или „mast@caliper“) — да се не мијешају методе */
export function mainKey(series, paramId) {
  let best = null;
  for (const [k, pts] of series) {
    if (k !== paramId && !k.startsWith(paramId + '@')) continue;
    if (!best || pts.length > best.n || (pts.length === best.n && k === paramId)) best = { key: k, n: pts.length };
  }
  return best ? best.key : null;
}

/** Најбољи процијењени 1RM по вјежби и мјесецу: Map(exerciseId → {YYYY-MM: e1RM}) */
export function strengthByMonth(sets, sessionsById) {
  const m = new Map();
  for (const s of sets) {
    if (s.done !== 1 || s.deleted) continue;
    const ses = sessionsById.get(s.sessionId);
    if (!ses || ses.deleted || ses.status === 'skipped') continue;
    const e = e1rm(s.weightKg, s.reps);
    if (!e) continue;
    const o = m.get(s.exerciseId) || {};
    const k = ym(ses.date);
    o[k] = Math.max(o[k] || 0, e);
    m.set(s.exerciseId, o);
  }
  return m;
}

/**
 * Напредак по мјесецима (најновији први):
 * { ym, done, skipped, missed, volume, setsDone, prs, body: {tezina|mast|misici: {key, value, delta}}, lifts: [{exerciseId, e1, delta}] }
 * delta тијела = посљедња вриједност у мјесецу − посљедња вриједност прије тог мјесеца.
 * prs = број вјежби код којих је у мјесецу оборен ранији најбољи 1RM.
 */
export function monthlyProgress({ findings, sessions, sets, exMap, months = 12, today }) {
  const live = sessions.filter((s) => !s.deleted);
  const byId = new Map(live.map((s) => [s.id, s]));
  const list = monthList(today, months);
  const series = paramSeries(findings);
  const bodyKeys = Object.fromEntries(['tezina', 'mast', 'misici'].map((p) => [p, mainKey(series, p)]));
  const str = strengthByMonth(sets, byId);
  // главне вјежбе: највише мјесеци са резултатом
  const mainLifts = [...str.entries()].sort((a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length).slice(0, 4).map(([id]) => id);
  const out = [];
  for (const k of list) {
    const ss = live.filter((s) => ym(s.date) === k);
    const row = { ym: k, done: ss.filter((s) => s.status === 'done').length, skipped: ss.filter((s) => s.status === 'skipped').length, missed: ss.filter((s) => s.status === 'planned' && s.date < today).length, volume: 0, setsDone: 0, prs: 0, body: {}, lifts: [] };
    for (const x of sets) {
      const ses = byId.get(x.sessionId);
      if (!ses || ym(ses.date) !== k || x.done !== 1 || x.deleted || ses.status === 'skipped') continue;
      row.setsDone++;
      if (exMap.get(x.exerciseId)?.type === 'load' && x.reps > 0 && x.weightKg > 0) row.volume += x.reps * x.weightKg;
    }
    for (const [p, key] of Object.entries(bodyKeys)) {
      if (!key) continue;
      const pts = series.get(key);
      const inM = pts.filter((x) => ym(x.date) === k), before = pts.filter((x) => ym(x.date) < k);
      if (!inM.length) continue;
      const v = inM[inM.length - 1].value, b = before.length ? before[before.length - 1].value : null;
      row.body[p] = { key, value: v, delta: b === null ? null : v - b };
    }
    for (const [id, o] of str) {
      if (!(o[k] > 0)) continue;
      const prevBest = Math.max(0, ...Object.entries(o).filter(([m]) => m < k).map(([, v]) => v));
      if (prevBest > 0 && o[k] > prevBest + 0.01) row.prs++;
      if (mainLifts.includes(id)) row.lifts.push({ exerciseId: id, e1: o[k], delta: prevBest > 0 ? o[k] - prevBest : null });
    }
    row.lifts.sort((a, b) => mainLifts.indexOf(a.exerciseId) - mainLifts.indexOf(b.exerciseId));
    row.volume = Math.round(row.volume);
    out.push(row);
  }
  return { rows: out.reverse(), bodyKeys, mainLifts };
}

/* ------------------------------------------------------------------ */
/* Увоз мјерења из датотеке (повезује се са клијентом по имену)         */
/* ------------------------------------------------------------------ */
export const MEASURE_FORMAT = 'trener-mjerenja';
const nameKey = (c) => normSearch(`${c.firstName || ''} ${c.lastName || ''}`).replace(/\s+/g, ' ').trim();
const valuesSig = (f) => (f.values || []).filter((v) => v.paramId).map((v) => `${v.paramId}@${v.method || ''}=${v.value}`).sort().join('|');

/**
 * План увоза: за сваког клијента из датотеке — постојећи клијент (исто име и презиме) или нови;
 * мјерења која већ постоје (исти датум и исте вриједности) се прескачу, па поновни увоз не дуплира.
 * Постојећем клијенту се допуњавају САМО празна поља (пол, висина, датум рођења).
 * Враћа { ok, errors[], items: [{ name, existing, clientPatch, newClient, add: [налази], skip }] }
 */
export function planMeasurementImport(obj, clients, findings) {
  const errors = [];
  if (!obj || obj.format !== MEASURE_FORMAT || !Array.isArray(obj.clients)) return { ok: false, errors: ['Ово није датотека са мјерењима (формат „trener-mjerenja“).'], items: [] };
  const byName = new Map(clients.filter((c) => !c.deleted).map((c) => [nameKey(c), c]));
  const items = [];
  obj.clients.forEach((x, i) => {
    if (!x || !String(x.firstName || '').trim() || !String(x.lastName || '').trim()) { errors.push(`Клијент #${i + 1}: недостаје име или презиме.`); return; }
    const existing = byName.get(nameKey(x)) || null;
    const info = {};
    for (const k of ['sex', 'heightCm', 'birthDate']) if (x[k] !== undefined && x[k] !== null && x[k] !== '' && (!existing || !existing[k])) info[k] = x[k];
    const have = new Set(existing ? findings.filter((f) => f.clientId === existing.id && !f.deleted).map((f) => f.date + '#' + valuesSig(f)) : []);
    const add = []; let skip = 0;
    for (const f of x.findings || []) {
      if (!f || !/^\d{4}-\d{2}-\d{2}$/.test(f.date || '') || !Array.isArray(f.values)) { errors.push(`${x.firstName} ${x.lastName}: неисправно мјерење.`); continue; }
      const bad = f.values.find((v) => !PARAM[v.paramId] || typeof v.value !== 'number' || !Number.isFinite(v.value));
      if (bad) { errors.push(`${x.firstName} ${x.lastName}, ${f.date}: непознат параметар или вриједност (${bad.paramId}).`); continue; }
      const sig = f.date + '#' + valuesSig(f);
      if (have.has(sig)) { skip++; continue; }
      have.add(sig);
      add.push({ date: f.date, kind: f.kind || 'body', title: f.title || '', note: f.note || '', values: f.values.map((v) => ({ paramId: v.paramId, name: PARAM[v.paramId].name, unit: PARAM[v.paramId].unit, value: v.value, ...(v.method ? { method: v.method } : {}) })) });
    }
    items.push({ name: `${x.firstName} ${x.lastName}`.trim(), existing, clientPatch: info, newClient: existing ? null : { firstName: String(x.firstName).trim(), lastName: String(x.lastName).trim(), goal: x.goal || '', note: x.note || '', ...(add.length ? { startDate: add.map((f) => f.date).sort()[0] } : {}), ...info }, add, skip });
  });
  return { ok: !errors.length, errors, items };
}

/* ------------------------------------------------------------------ */
/* Мјесечни извјештај за клијента                                       */
/* ------------------------------------------------------------------ */
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Претходни мјесец у односу на дан (YYYY-MM) */
export const prevMonth = (day) => ym(addMonths(monthStart(day), -1));

/**
 * Шта је урађено у мјесецу `month` (YYYY-MM) и какав је напредак:
 * { month, from, to, done, skipped, missed, planned, setsDone, volume, minutes, avg: {mood, sleep, rpe, soreness, energy, stress},
 *   sessions: [{date, name, sets, volume}], exercises: [{exerciseId, sessions, sets, top, e1, prevE1, delta, pr}],
 *   body: [{key, paramId, name, unit, dir, before, now, delta, verdict}], prs }
 */
export function monthReport({ findings, sessions, sets, exMap, month, goal = '', today, hrmax = null }) {
  const from = month + '-01', to = addMonths(from, 1).slice(0, 8) + '01';
  const inM = (d) => d >= from && d < to;
  const live = sessions.filter((s) => !s.deleted);
  const byId = new Map(live.map((s) => [s.id, s]));
  const ms = live.filter((s) => inM(s.date)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const done = ms.filter((s) => s.status === 'done');
  const R = { month, from, to: isoPrev(to), done: done.length, skipped: ms.filter((s) => s.status === 'skipped').length, missed: 0, planned: ms.length, setsDone: 0, volume: 0, minutes: 0, avg: {}, sessions: [], exercises: [], body: [], prs: 0 };
  R.missed = ms.filter((s) => s.status === 'planned' && s.date < today).length;
  for (const k of ['mood', 'sleep', 'rpe', 'soreness', 'energy', 'stress']) R.avg[k] = avg(done.map((s) => s[k]).filter((v) => typeof v === 'number'));
  R.minutes = done.reduce((a, s) => a + (s.durationMin > 0 ? s.durationMin : 0), 0);
  const perSes = new Map(done.map((s) => [s.id, { date: s.date, name: s.programName || 'Тренинг', sets: 0, volume: 0 }]));
  const perEx = new Map();
  const before = new Map(); // најбољи 1RM прије мјесеца
  for (const x of sets) {
    if (x.done !== 1 || x.deleted) continue;
    const ses = byId.get(x.sessionId);
    if (!ses || ses.status === 'skipped') continue;
    const e = e1rm(x.weightKg, x.reps);
    if (ses.date < from) { if (e) before.set(x.exerciseId, Math.max(before.get(x.exerciseId) || 0, e)); continue; }
    if (!inM(ses.date)) continue;
    const ex = exMap.get(x.exerciseId);
    const vol = ex?.type === 'load' && x.reps > 0 && x.weightKg > 0 ? x.reps * x.weightKg : 0;
    R.setsDone++; R.volume += vol;
    const ps = perSes.get(x.sessionId); if (ps) { ps.sets++; ps.volume += vol; }
    const o = perEx.get(x.exerciseId) || { exerciseId: x.exerciseId, ses: new Set(), sets: 0, top: null, e1: null, reps: null, dur: null, day: new Map() };
    if (e) o.day.set(ses.date, Math.max(o.day.get(ses.date) || 0, e));
    o.ses.add(x.sessionId); o.sets++;
    if (x.weightKg > 0 && x.reps > 0 && (!o.top || x.weightKg > o.top.kg || (x.weightKg === o.top.kg && x.reps > o.top.reps))) o.top = { kg: x.weightKg, reps: x.reps };
    if (e && (!o.e1 || e > o.e1)) o.e1 = e;
    if (x.reps > 0 && (!o.reps || x.reps > o.reps)) o.reps = x.reps;
    if (x.durationSec > 0 && (!o.dur || x.durationSec > o.dur)) o.dur = x.durationSec;
    perEx.set(x.exerciseId, o);
  }
  R.volume = Math.round(R.volume);
  R.sessions = [...perSes.values()].map((s) => ({ ...s, volume: Math.round(s.volume) }));
  R.exercises = [...perEx.values()].map((o) => {
    const prev = before.get(o.exerciseId) || null;
    const pr = !!(o.e1 && prev && o.e1 > prev + 0.01);
    if (pr) R.prs++;
    // напредак унутар мјесеца: први дан у мјесецу наспрам најбољег каснијег (кад нема ранијих резултата)
    const days = [...o.day.keys()].sort();
    const inMonth = days.length > 1 ? { first: o.day.get(days[0]), best: Math.max(...days.slice(1).map((d) => o.day.get(d))) } : null;
    return { exerciseId: o.exerciseId, sessions: o.ses.size, sets: o.sets, top: o.top, e1: o.e1, prevE1: prev, delta: o.e1 && prev ? o.e1 - prev : null, pr, reps: o.reps, dur: o.dur, inMonth };
  }).sort((a, b) => b.sets - a.sets);
  // мишићне групе (предње раме, бицепс, глутеус…; без кардија и мобилности): серије, удио, макс. kg, напредак снаге.
  // Серија се рачуна 1 главној групи вјежбе и 0,5 свакој помоћној (нпр. потисак са клупе: груди 1, трицепс и предње раме по 0,5).
  // Увијек су наведене све мишићне групе (и оне без рада); вјежбе без мишићне групе иду под своју категорију.
  const str = strengthByMonth(sets, byId);
  const blank = (name) => ({ name, sets: 0, secSets: 0, prs: 0, m: [], s: [], maxKg: null });
  const groups = new Map(MUSCLE_GROUPS.map((g) => [g, blank(g)]));
  R.unclassified = [];
  for (const e of R.exercises) {
    const ex = exMap.get(e.exerciseId);
    if (!ex || isCardio(ex) || isMobility(ex)) continue;
    const cat = groupOf(ex);
    if (needsMuscle(ex)) R.unclassified.push({ exerciseId: e.exerciseId, name: ex.name, category: ex.category, sets: e.sets });
    for (const sg of secondaryOf(ex)) { const h = groups.get(sg) || blank(sg); h.secSets += e.sets; groups.set(sg, h); }
    const g = groups.get(cat) || blank(cat);
    g.sets += e.sets; if (e.pr) g.prs++;
    if (e.top && (g.maxKg === null || e.top.kg > g.maxKg)) g.maxKg = e.top.kg;
    if (e.e1 && e.prevE1) g.m.push((e.e1 - e.prevE1) / e.prevE1);
    else if (e.inMonth) { g.m.push((e.inMonth.best - e.inMonth.first) / e.inMonth.first); g.inMonth = true; }
    const o = str.get(e.exerciseId) || {};
    const first = Object.keys(o).sort()[0];
    if (e.e1 && first && first < month) g.s.push((e.e1 - o[first]) / o[first]);
    groups.set(cat, g);
  }
  // work = серије главне групе + 0,5 × серије у којима је група помоћна; sharePct = удио у укупном раду мјесеца (збир 100 %);
  // maxKg = највећа килажа у вјежбама којима је то главна група
  R.strengthSets = [...groups.values()].reduce((a, g) => a + g.sets, 0);
  const work = (g) => g.sets + 0.5 * g.secSets;
  const totalWork = [...groups.values()].reduce((a, g) => a + work(g), 0);
  R.groups = [...groups.values()].map((g) => ({ name: g.name, sets: g.sets, secSets: g.secSets, work: work(g), sharePct: totalWork ? (work(g) / totalWork) * 100 : null, maxKg: g.maxKg, prs: g.prs, inMonth: !!g.inMonth, monthPct: g.m.length ? avg(g.m) * 100 : null, startPct: g.s.length ? avg(g.s) * 100 : null, unclassified: !MUSCLE_GROUPS.includes(g.name) }))
    .filter((g) => !g.unclassified || g.work > 0);
  // кардио у мјесецу и у претходном мјесецу (за поређење)
  R.cardio = cardioSummary({ sets, sessions, exMap, from, to: R.to, hrmax });
  const pFrom = addMonths(from, -1);
  R.cardioPrev = cardioSummary({ sets, sessions, exMap, from: pFrom, to: addDays(from, -1), hrmax });
  // тренинзи по мјесецима (посљедњих 6 закључно са овим)
  R.history = monthList(from, 6).map((k) => ({ ym: k, done: live.filter((x) => x.status === 'done' && ym(x.date) === k).length }));
  // мјерења: посљедња вриједност у мјесецу наспрам посљедње прије мјесеца
  const series = paramSeries(findings);
  for (const g of dossierRows(findings, { goal })) for (const r of g.rows) {
    const pts = series.get(r.key);
    const inside = pts.filter((p) => inM(p.date)), prior = pts.filter((p) => p.date < from);
    if (!inside.length) continue;
    const now = inside[inside.length - 1], b = prior.length ? prior[prior.length - 1] : (inside.length > 1 ? inside[0] : null);
    const delta = b ? now.value - b.value : null;
    R.body.push({ key: r.key, paramId: r.paramId, group: g.name, name: r.name, unit: r.unit, dir: r.dir, before: b ? { date: b.date, value: b.value } : null, now: { date: now.date, value: now.value }, delta, verdict: b ? judge(r.dir, b.value, now.value, now.ref) : 'neutral' });
  }
  return R;
}
const isoPrev = (firstOfNext) => addDays(firstOfNext, -1);

/** Кратак сажетак мјесеца у реченицама, за клијента (без назива вјежби) */
export function monthNarrative(R, monthName) {
  const out = [];
  const n = (x, d = 1) => String(Math.round(Math.abs(x) * 10 ** d) / 10 ** d).replace('.', ',');
  const pl = (k, one, few, many) => (k % 10 === 1 && k % 100 !== 11 ? one : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14) ? few : many);
  const tr = (k) => pl(k, 'тренинг', 'тренинга', 'тренинга');
  const miss = R.missed + R.skipped;
  if (R.done) out.push(`У ${monthName} сте одрадили ${R.done} ${tr(R.done)}${miss ? `, а пропуштено је ${miss}` : ' без иједног пропуста'}.`);
  else out.push(`У ${monthName} није било одржаних тренинга.`);
  const body = (pid, lbl, unit) => {
    const b = R.body.find((x) => x.key === pid);
    if (!b || b.delta === null || Math.abs(b.delta) < 0.05) return null;
    return `${lbl} ${b.delta < 0 ? 'мања' : 'већа'} за ${n(b.delta)} ${unit}`;
  };
  const bs = [body('tezina', 'тјелесна маса', 'kg'), body('mast', 'тјелесна маст', '%'), body('misici', 'скелетни мишићи', 'kg'), body('struk', 'обим струка', 'cm')].filter(Boolean)
    .map((t) => t.replace('скелетни мишићи мања', 'скелетни мишићи мањи').replace('скелетни мишићи већа', 'скелетни мишићи већи').replace('обим струка мања', 'обим струка мањи').replace('обим струка већа', 'обим струка већи'));
  if (bs.length) out.push(`Мјерења: ${bs.join(', ')}.`);
  const worked = R.groups.filter((g) => (g.work ?? g.sets) > 0).sort((a, b) => (b.work ?? b.sets) - (a.work ?? a.sets));
  if (worked.length && R.strengthSets) {
    const list = worked.map((g) => `${g.name} ${n(g.sharePct, 0)} %${g.maxKg ? ` (макс. ${n(g.maxKg)} kg)` : ''}`);
    out.push(`${pl(R.strengthSets, 'Урађена је', 'Урађене су', 'Урађено је')} ${R.strengthSets} ${pl(R.strengthSets, 'серија', 'серије', 'серија')} вјежби снаге. Расподјела по мишићним групама: ${list.join(', ')}.`);
    const idle = R.groups.filter((g) => !g.unclassified && !(g.work ?? g.sets)).map((g) => g.name);
    if (idle.length) out.push(`Без рада у овом мјесецу: ${idle.join(', ')}.`);
  }
  const C = R.cardio;
  if (C && C.minutes) {
    const bits = [`${C.minutes} мин у ${C.sessions} ${pl(C.sessions, 'тренингу', 'тренинга', 'тренинга')}`];
    if (C.km) bits.push(`${n(C.km)} km`);
    if (C.avgHr) bits.push(`просјечни пулс ${C.avgHr}`);
    const P = R.cardioPrev;
    const cmp = !P || !P.minutes ? '' : C.minutes === P.minutes ? ' (исто као прошлог мјесеца)' : ` (${C.minutes > P.minutes ? 'више' : 'мање'} за ${Math.abs(C.minutes - P.minutes)} мин него прошлог мјесеца)`;
    out.push(`Кардио: ${bits.join(', ')}${cmp}.`);
  }
  if (R.prs) out.push(`${pl(R.prs, 'Оборен је', 'Оборена су', 'Оборено је')} ${R.prs} ${pl(R.prs, 'лични рекорд', 'лична рекорда', 'личних рекорда')}.`);
  return out;
}
