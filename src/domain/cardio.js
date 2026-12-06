// Кардио: зоне пулса и преглед урађеног кардија (вријеме, удаљеност, пулс, минуте по зонама).
// Серија кардио вјежбе: durationSec, distanceKm, avgHr (просјечни пулс), zone (1–5);
// план: planDurationSec, planDistanceKm, planZone.
import { isCardio } from '../data/muscle-groups.js';

export const ZONES = [
  { z: 1, name: 'Опоравак', lo: 50, hi: 60 },
  { z: 2, name: 'Аеробна основа', lo: 60, hi: 70 },
  { z: 3, name: 'Темпо', lo: 70, hi: 80 },
  { z: 4, name: 'Праг', lo: 80, hi: 90 },
  { z: 5, name: 'Максимум', lo: 90, hi: 100 },
];

/** Процијењени максимални пулс (Tanaka: 208 − 0,7 × године); null без година */
export const hrMax = (age) => (typeof age === 'number' && age > 0 ? Math.round(208 - 0.7 * age) : null);

/** Опсег пулса за зону: { lo, hi } у откуцајима/мин, или null */
export function zoneRange(z, max) {
  const Z = ZONES[z - 1];
  return Z && max ? { lo: Math.round((max * Z.lo) / 100), hi: Math.round((max * Z.hi) / 100) } : null;
}

/** Зона из пулса (кад зона није унесена), или null */
export function zoneOfHr(hr, max) {
  if (!hr || !max) return null;
  const p = (hr / max) * 100;
  if (p < 50) return null;
  return Math.min(5, Math.max(1, Math.floor((p - 50) / 10) + 1));
}

/**
 * Преглед кардија у периоду [from, to] за завршене серије кардио вјежби у одржаним тренинзима.
 * { sessions, minutes, km, avgHr, zones: [мин за зону 1..5], noZone (мин),
 *   byEx: [{exerciseId, sessions, sets, minutes, km, avgHr, speedKmh, paceMinKm}] }
 * Брзина и темпо рачунају се само из серија у којима су унесени и трајање и удаљеност.
 */
export function cardioSummary({ sets, sessions, exMap, from, to, hrmax = null }) {
  const byId = new Map(sessions.filter((s) => !s.deleted).map((s) => [s.id, s]));
  const out = { sessions: 0, minutes: 0, km: 0, avgHr: null, zones: [0, 0, 0, 0, 0], noZone: 0, byEx: [] };
  const ses = new Set(), ex = new Map();
  let hrSum = 0, hrMin = 0;
  for (const x of sets) {
    if (x.done !== 1 || x.deleted) continue;
    const s = byId.get(x.sessionId);
    if (!s || s.status === 'skipped' || s.date < from || s.date > to) continue;
    const e = exMap.get(x.exerciseId);
    if (!isCardio(e)) continue;
    ses.add(s.id);
    const min = x.durationSec > 0 ? x.durationSec / 60 : 0;
    out.minutes += min;
    if (x.distanceKm > 0) out.km += x.distanceKm;
    if (x.avgHr > 0 && min > 0) { hrSum += x.avgHr * min; hrMin += min; }
    const z = x.zone >= 1 && x.zone <= 5 ? x.zone : zoneOfHr(x.avgHr, hrmax);
    if (z) out.zones[z - 1] += min; else out.noZone += min;
    const o = ex.get(x.exerciseId) || { exerciseId: x.exerciseId, ses: new Set(), sets: 0, minutes: 0, km: 0, hrSum: 0, hrMin: 0, spKm: 0, spMin: 0 };
    o.ses.add(s.id); o.sets++; o.minutes += min; if (x.distanceKm > 0) o.km += x.distanceKm;
    if (x.distanceKm > 0 && min > 0) { o.spKm += x.distanceKm; o.spMin += min; }
    if (x.avgHr > 0 && min > 0) { o.hrSum += x.avgHr * min; o.hrMin += min; }
    ex.set(x.exerciseId, o);
  }
  out.sessions = ses.size;
  out.avgHr = hrMin ? Math.round(hrSum / hrMin) : null;
  out.minutes = Math.round(out.minutes);
  out.km = Math.round(out.km * 100) / 100;
  out.zones = out.zones.map((m) => Math.round(m));
  out.noZone = Math.round(out.noZone);
  out.byEx = [...ex.values()].map((o) => {
    const sp = o.spKm && o.spMin ? o.spKm / (o.spMin / 60) : null;
    return { exerciseId: o.exerciseId, sessions: o.ses.size, sets: o.sets, minutes: Math.round(o.minutes), km: Math.round(o.km * 100) / 100, avgHr: o.hrMin ? Math.round(o.hrSum / o.hrMin) : null,
      speedKmh: sp ? Math.round(sp * 10) / 10 : null, paceMinKm: sp ? 60 / sp : null };
  }).sort((a, b) => b.minutes - a.minutes);
  return out;
}

/** Темпо у облику „5:30 мин/km“ (из минута по километру) */
export function fmtPace(minKm) {
  if (!minKm || !isFinite(minKm)) return '—';
  let m = Math.floor(minKm), sec = Math.round((minKm - m) * 60);
  if (sec === 60) { m++; sec = 0; }
  return `${m}:${String(sec).padStart(2, '0')}`;
}
