// Аутоматска прогресија оптерећења — правила из стручне литературе:
//  • ACSM Position Stand (Ratamess и сар., Med Sci Sports Exerc 2009;41:687–708): оптерећење се
//    повећава 2–10 % кад клијент може урадити 1–2 понављања више од циљаног броја.
//  • NSCA, Essentials of Strength Training and Conditioning (правило „2 за 2“): мањи кораци за
//    горњи дио тијела и мале мишиће (≈1–2 кг), већи за доњи дио тијела и велике вјежбе (≈2–5 кг).
//  • Двострука прогресија (опсег понављања, нпр. 8–12): прво се додају понављања, па тек на
//    врху опсега килажа, а понављања се враћају на дно опсега.
//  • Ауторегулација по напору (RPE; Helms и сар., Strength Cond J 2016): ако је тренинг био
//    преблизу отказа (RPE 9–10), килажа се не диже; ако је био лак (RPE ≤ 6), корак може бити већи.
//  • Застој: ако циљ није испуњен ни у два узастопна тренинга, килажа се спушта ~10 % па се
//    поново гради (класична линеарна прогресија).
import { muscleOf, secondaryOf, familyOf } from '../data/muscle-groups.js';

/** Класе корака: проценат тренутне килаже, ограничен на [min, max] кг и заокружен на round кг */
export const STEP_CLASS = {
  lowerBig: { label: 'Доњи дио тијела — велике вјежбе', pct: 0.05, min: 2.5, max: 5, round: 2.5 },
  lowerSmall: { label: 'Доњи дио тијела — изолација и листови', pct: 0.04, min: 1.25, max: 2.5, round: 1.25 },
  upperBig: { label: 'Горњи дио тијела — велике вјежбе', pct: 0.04, min: 1.25, max: 2.5, round: 1.25 },
  upperSmall: { label: 'Мали мишићи (руке, бочно и задње раме, кор)', pct: 0.05, min: 1, max: 2, round: 0.5 },
};
const LOWER = ['Глутеус', 'Предња ложа', 'Задња ложа', 'Адуктори'];
const SMALL = ['Бицепс', 'Трицепс', 'Подлактице', 'Средње раме', 'Задње раме', 'Кор'];

/** Класа корака за вјежбу: по мишићној групи и да ли је сложена (има помоћне групе) */
export function stepClass(ex) {
  const m = muscleOf(ex);
  const compound = secondaryOf(ex).length > 0;
  if (m === 'Листови') return 'lowerSmall';
  if (LOWER.includes(m) || familyOf(m) === 'Ноге') return compound ? 'lowerBig' : 'lowerSmall';
  if (SMALL.includes(m)) return 'upperSmall';
  return compound ? 'upperBig' : 'upperSmall';
}

const roundTo = (v, r) => Math.round(v / r) * r;
/** Корак у кг за вјежбу на килажи kg (сопствени корак тренера има предност); mult 2 = лак тренинг */
export function stepKg(ex, kg, mult = 1) {
  if (ex?.progStep > 0) return ex.progStep * mult;
  const c = STEP_CLASS[stepClass(ex)];
  const raw = Math.min(c.max, Math.max(c.min, kg * c.pct)) * mult;
  // највише 10 % тренутне килаже (горња граница ACSM), али никад мање од најмањег корака
  return Math.max(c.round, roundTo(Math.min(raw, Math.max(c.min, kg * 0.10)), c.round));
}

const plural = (n) => (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'серије' : 'серија');
const live = (xs) => (xs || []).filter((x) => !x.deleted);

/** Испуњен тренинг: све серије урађене и свака до циљаних понављања/трајања */
function hitOf(ex, sets) {
  const done = sets.filter((x) => x.done === 1);
  if (!sets.length || done.length !== sets.length) return false;
  if (ex.type === 'time') return done.every((x) => (x.durationSec || 0) > 0 && (x.planDurationSec == null || x.durationSec >= x.planDurationSec));
  return done.every((x) => x.reps > 0 && x.reps >= (x.planReps ?? 0));
}

/**
 * ex: вјежба; prevSets: СВЕ серије вјежбе са претходног тренинга; o.rpe: напор тог тренинга (1–10);
 * o.prev2Sets: серије са тренинга прије тога (за застој).
 * Враћа null или { dir: 'up'|'reps'|'hold'|'down', kind: 'kg'|'reps'|'sec', from, to, reps?, reason, rule }.
 */
export function progression(ex, prevSets, o = {}) {
  const sets = live(prevSets);
  if (!sets.length || !ex) return null;
  const done = sets.filter((x) => x.done === 1);
  if (!done.length) return null;
  const allDone = done.length === sets.length;
  const notAll = `урађено ${done.length} од ${sets.length} ${plural(sets.length)}`;
  const rpe = o.rpe || null;
  const hard = rpe >= 9, easy = !!rpe && rpe <= 6;

  if (ex.type === 'time') {
    const best = Math.max(...done.map((x) => x.durationSec || 0));
    if (!best) return null;
    const hit = hitOf(ex, sets);
    const step = Math.max(5, roundTo(best * 0.1, 5));
    if (hit && !hard) return { dir: 'up', kind: 'sec', from: best, to: best + step, reason: 'све серије урађене до краја', rule: '+~10 % трајања' };
    return { dir: 'hold', kind: 'sec', from: best, to: best, reason: hit ? `тренинг је био тежак (RPE ${rpe})` : allDone ? 'нису све серије трајале колико је планирано' : notAll, rule: 'исто трајање' };
  }

  const rMin = ex.repMin > 0 ? ex.repMin : null, rMax = ex.repMax > 0 ? ex.repMax : null;
  const range = !!(rMin && rMax && rMax > rMin);
  const minReps = Math.min(...done.map((x) => x.reps || 0));

  if (ex.type === 'bw') {
    const reps = Math.max(...done.map((x) => x.reps || 0));
    if (!reps) return null;
    const hit = range ? allDone && minReps >= rMin : hitOf(ex, sets);
    if (range && allDone && minReps >= rMax && !hard) return { dir: 'up', kind: 'reps', from: reps, to: rMin, reason: `све серије на врху опсега (${rMax})`, rule: `додај оптерећење или тежу варијанту, понављања поново од ${rMin}` };
    if (hit && !hard) return { dir: 'reps', kind: 'reps', from: reps, to: range ? Math.min(rMax, minReps + 1) : reps + 1, reason: 'све серије са свим понављањима', rule: '+1 понављање' };
    return { dir: 'hold', kind: 'reps', from: reps, to: reps, reason: hit ? `тренинг је био тежак (RPE ${rpe})` : allDone ? 'нису сва понављања урађена' : notAll, rule: 'исто' };
  }

  // спољно оптерећење
  const kg = Math.max(...done.map((x) => x.weightKg || 0));
  if (!kg) return null;
  const cls = ex.progStep > 0 ? null : STEP_CLASS[stepClass(ex)];
  const ruleTxt = (s) => (cls ? `${cls.label}: +${String(s).replace('.', ',')} кг` : `Ваш корак: +${String(s).replace('.', ',')} кг`);
  const hitRange = (xs) => xs.length > 0 && xs.every((x) => x.done === 1 && x.reps >= rMin);
  const hitNow = range ? hitRange(sets) : hitOf(ex, sets);

  // застој: циљ није испуњен ни прошли ни претпрошли пут → спусти ~10 %
  const prev2 = live(o.prev2Sets);
  if (!hitNow && prev2.length && !(range ? hitRange(prev2) : hitOf(ex, prev2))) {
    const r = cls ? cls.round : 0.5;
    const to = Math.max(r, roundTo(kg * 0.9, r));
    if (to < kg) return { dir: 'down', kind: 'kg', from: kg, to, reps: range ? rMin : null, reason: 'циљ није испуњен ни у два узастопна тренинга (застој)', rule: 'спусти ~10 % и поново гради' };
  }

  if (range) {
    if (allDone && minReps >= rMax) {
      if (hard) return { dir: 'hold', kind: 'kg', from: kg, to: kg, reps: rMax, reason: `врх опсега, али тренинг је био тежак (RPE ${rpe})`, rule: 'исто — подигни кад буде лакше' };
      const s = stepKg(ex, kg, easy ? 2 : 1);
      return { dir: 'up', kind: 'kg', from: kg, to: kg + s, reps: rMin, reason: `све серије на врху опсега (${rMax} пон.)${easy ? `, лако (RPE ${rpe})` : ''}`, rule: `${ruleTxt(s)}, понављања поново ${rMin}` };
    }
    if (hitNow) return { dir: 'reps', kind: 'kg', from: kg, to: kg, reps: Math.min(rMax, minReps + 1), reason: `у опсегу ${rMin}–${rMax}`, rule: 'иста килажа, +1 понављање' };
    return { dir: 'hold', kind: 'kg', from: kg, to: kg, reps: rMin, reason: allDone ? `испод опсега (${rMin}–${rMax})` : notAll, rule: 'иста килажа' };
  }

  if (hitNow && hard) return { dir: 'hold', kind: 'kg', from: kg, to: kg, reason: `све урађено, али тренинг је био тежак (RPE ${rpe})`, rule: 'исто — подигни кад буде лакше' };
  if (hitNow) { const s = stepKg(ex, kg, easy ? 2 : 1); return { dir: 'up', kind: 'kg', from: kg, to: kg + s, reason: `све серије са свим понављањима${easy ? `, лако (RPE ${rpe})` : ''}`, rule: ruleTxt(s) }; }
  return { dir: 'hold', kind: 'kg', from: kg, to: kg, reason: allDone ? 'нису сва понављања урађена' : notAll, rule: 'иста килажа' };
}
