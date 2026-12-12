// Аутоматска прогресија: ако је клијент прошли пут урадио СВЕ серије са свим планираним
// понављањима, данас предлажемо мало више (кг, понављање или секунде). Иначе — исто.

export const STEP_KG = 2.5;   // спољно оптерећење
export const STEP_REPS = 1;   // сопствена тежина
export const STEP_SEC = 5;    // вјежбе на вријеме

/**
 * ex: вјежба; prevSets: СВЕ серије те вјежбе са претходног тренинга (и неурађене).
 * Враћа null (нема чиме да се упореди) или { up: bool, kind: 'kg'|'reps'|'sec', from, to, reason }.
 */
export function progression(ex, prevSets, step = {}) {
  const sets = (prevSets || []).filter((x) => !x.deleted);
  if (!sets.length || !ex || ex.type === undefined) return null;
  const done = sets.filter((x) => x.done === 1);
  if (!done.length) return null;
  const allDone = done.length === sets.length;
  if (ex.type === 'time') {
    const best = Math.max(...done.map((x) => x.durationSec || 0));
    if (!best) return null;
    const hit = allDone && done.every((x) => x.planDurationSec == null || (x.durationSec || 0) >= x.planDurationSec);
    return { up: hit, kind: 'sec', from: best, to: hit ? best + (step.sec ?? STEP_SEC) : best, reason: hit ? 'све серије урађене до краја' : allDone ? 'нису све серије трајале колико је планирано' : `урађено ${done.length} од ${sets.length} ${sets.length % 10 >= 2 && sets.length % 10 <= 4 && (sets.length % 100 < 12 || sets.length % 100 > 14) ? "серије" : "серија"}` };
  }
  const repsHit = (x) => x.reps != null && x.reps > 0 && (x.planReps == null || x.reps >= x.planReps);
  const hit = allDone && done.every(repsHit);
  const why = hit ? 'све серије са свим понављањима' : allDone ? 'нису сва понављања урађена' : `урађено ${done.length} од ${sets.length} ${sets.length % 10 >= 2 && sets.length % 10 <= 4 && (sets.length % 100 < 12 || sets.length % 100 > 14) ? "серије" : "серија"}`;
  if (ex.type === 'load') {
    const kg = Math.max(...done.map((x) => x.weightKg || 0));
    if (!kg) return null;
    return { up: hit, kind: 'kg', from: kg, to: hit ? kg + (step.kg ?? STEP_KG) : kg, reason: why };
  }
  const reps = Math.max(...done.map((x) => x.reps || 0));
  if (!reps) return null;
  return { up: hit, kind: 'reps', from: reps, to: hit ? reps + (step.reps ?? STEP_REPS) : reps, reason: why };
}
