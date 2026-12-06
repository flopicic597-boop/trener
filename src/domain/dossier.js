// Картон клијента: сва мјерења разврстана по групама, почетно/посљедње/промјена и вриједности
// по мјесецима; мјесечни напредак (тренинзи, обим, тијело, снага). Чисте функције — без базе.
import { PARAM, PARAMS, paramSeries, judge, goalDir } from './findings.js';
import { e1rm } from './assessment.js';
import { addMonths, monthStart, normSearch } from '../lib/util.js';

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
