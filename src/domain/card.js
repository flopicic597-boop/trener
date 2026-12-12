// Картица напретка за Instagram (story): највећи помаци клијента у изабраном периоду.
// Само бројеви које клијент може да покаже — килаже на вјежбама, тјелесна маса, број тренинга.
import { addDays, daysBetween } from '../lib/util.js';
import { paramSeries } from './findings.js';
import { mainKey } from './dossier.js';

/**
 * sets/sessions: клијентови; exMap: id → вјежба; findings: мјерења; from/to: период (yyyy-mm-dd).
 * Враћа { weeks, sessionsDone, lifts: [{ name, from, to, gain }], body: { from, to, diff } | null }.
 * Помак на вјежби = највећа килажа у ПРВОМ тренингу периода са том вјежбом → највећа у периоду.
 */
export function cardData({ sets, sessions, exMap, findings = [], from, to }) {
  const sess = new Map(sessions.filter((s) => !s.deleted && s.status !== 'skipped' && s.date >= from && s.date <= to).map((s) => [s.id, s]));
  const byEx = new Map();
  for (const x of sets) {
    const s = sess.get(x.sessionId);
    if (!s || x.deleted || x.done !== 1 || !(x.weightKg > 0)) continue;
    const ex = exMap.get(x.exerciseId);
    if (!ex || ex.type !== 'load') continue;
    if (!byEx.has(x.exerciseId)) byEx.set(x.exerciseId, []);
    byEx.get(x.exerciseId).push({ date: s.date, kg: x.weightKg });
  }
  const lifts = [];
  for (const [id, arr] of byEx) {
    const first = arr.reduce((m, a) => (a.date < m ? a.date : m), arr[0].date);
    const start = Math.max(...arr.filter((a) => a.date === first).map((a) => a.kg));
    const best = Math.max(...arr.map((a) => a.kg));
    if (best > start) lifts.push({ name: exMap.get(id).name, from: start, to: best, gain: best - start, pct: (best - start) / start });
  }
  lifts.sort((a, b) => b.gain - a.gain || b.pct - a.pct);
  const sessionsDone = [...sess.values()].filter((s) => s.status === 'done').length;
  let body = null;
  const series = paramSeries(findings.filter((f) => !f.deleted));
  const k = mainKey(series, 'tezina');
  if (k) {
    const pts = series.get(k).filter((p) => p.date >= addDays(from, -14) && p.date <= to);
    if (pts.length > 1) body = { from: pts[0].value, to: pts[pts.length - 1].value, diff: pts[pts.length - 1].value - pts[0].value };
  }
  return { weeks: Math.max(1, Math.round((daysBetween(from, to) + 1) / 7)), sessionsDone, lifts: lifts.slice(0, 3), body };
}

/** Како се клијент приказује на картици (уз пристанак): име, иницијали или без имена */
export function cardName(c, mode) {
  if (!c || mode === 'none') return '';
  if (mode === 'initials') return `${(c.firstName || '')[0] || ''}.${(c.lastName || '')[0] ? ' ' + c.lastName[0] + '.' : ''}`.trim();
  return c.firstName || '';
}
