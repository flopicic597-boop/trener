// „Мој тренинг“ — праћење циклуса. Подаци остају САМО на телефону (тренер их не види);
// тренеру иде само „лакши дан“ на тренингу, а фаза само ако она то сама укључи.
import { addDays } from '../lib/util.js';

export const PHASES = {
  m: { name: 'Менструација', ico: '🩸', short: 'менструација' },
  f: { name: 'Фоликуларна фаза', ico: '🌱', short: 'фоликуларна' },
  o: { name: 'Овулација', ico: '🌸', short: 'овулација' },
  l: { name: 'Лутеална фаза', ico: '🌙', short: 'лутеална' },
  p: { name: 'ПМС дани', ico: '☁️', short: 'ПМС' },
};
export const ADVICE = {
  m: 'Нормално је да је данас теже. Слободно ради лакше — мање килаже (−10 до 20 %) или серију мање, дужи одмор. Лагано кретање често ублажи грчеве.',
  f: 'Енергија расте — одлично вријеме за теже килаже и нове рекорде 💪',
  o: 'Снага је на врхунцу, али су зглобови осјетљивији — добро се загриј и пази на технику.',
  l: 'Тренирај умјерено и пиј доста воде. Глад је већа — протеини и влакна помажу.',
  p: 'Могући су умор, надутост и промјене расположења. Смањи интензитет ако треба — и лакши тренинг је тренинг. 💕',
};
export const SYMPTOMS = [['grcevi', 'Грчеви'], ['umor', 'Умор'], ['nadutost', 'Надутост'], ['glavobolja', 'Главобоља'], ['grudi', 'Осјетљиве груди'], ['nervoza', 'Нервоза'], ['slatko', 'Жудња за слатким'], ['dobro', 'Осјећам се одлично']];

const D0 = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const diffDays = (a, b) => Math.round((D0(b) - D0(a)) / 86400000);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

/** Очисти и сортирај уносе: [{ start, end? }] */
export function cleanPeriods(list) {
  const out = (Array.isArray(list) ? list : []).filter((p) => isDate(p?.start)).map((p) => ({ start: p.start, ...(isDate(p.end) && p.end >= p.start ? { end: p.end } : {}) }));
  out.sort((a, b) => a.start.localeCompare(b.start));
  return out.filter((p, i) => !i || p.start !== out[i - 1].start);
}

/** Просјечна дужина циклуса и менструације (посљедњих 6), или подразумијевано / ручно */
export function cycleStats(c) {
  const ps = cleanPeriods(c?.periods);
  const lens = [];
  for (let i = 1; i < ps.length; i++) { const d = diffDays(ps[i - 1].start, ps[i].start); if (d >= 18 && d <= 45) lens.push(d); }
  const pl = ps.filter((p) => p.end).map((p) => diffDays(p.start, p.end) + 1).filter((d) => d >= 2 && d <= 10);
  const avg = (a) => Math.round(a.slice(-6).reduce((x, y) => x + y, 0) / a.slice(-6).length);
  return {
    len: lens.length ? avg(lens) : Math.min(45, Math.max(18, Number(c?.len) || 28)),
    plen: pl.length ? avg(pl) : Math.min(10, Math.max(2, Number(c?.plen) || 5)),
    measured: lens.length,
  };
}

/** Фаза за дан циклуса */
export function phaseOf(day, len, plen, bleeding) {
  const ov = len - 14;
  if (bleeding || day <= plen) return 'm';
  if (day >= ov - 1 && day <= ov + 1) return 'o';
  if (day < ov - 1) return 'f';
  if (day > len - 5) return 'p';
  return 'l';
}

/** Све о једном дану: { day, phase, bleeding, predicted, fertile, ovulation } или null (прије првог уноса) */
export function dayInfo(c, date) {
  const ps = cleanPeriods(c?.periods);
  if (!ps.length) return null;
  const { len, plen } = cycleStats(c);
  let i = -1;
  for (let k = 0; k < ps.length; k++) if (ps[k].start <= date) i = k;
  if (i < 0) return null;
  const p = ps[i], last = i === ps.length - 1;
  const raw = diffDays(p.start, date);
  // унесена менструација (крај или подразумијевана дужина док траје)
  const pend = p.end || addDays(p.start, plen - 1);
  const bleedingLogged = date <= pend;
  if (!last || raw < len) {
    const day = raw + 1;
    return { day, phase: phaseOf(day, len, plen, bleedingLogged), bleeding: bleedingLogged, predicted: false, fertile: day >= len - 19 && day <= len - 13, ovulation: day === len - 14 };
  }
  // послије посљедњег уноса: прогноза наредних циклуса
  const day = (raw % len) + 1;
  return { day, phase: phaseOf(day, len, plen, false), bleeding: false, predicted: day <= plen, fertile: day >= len - 19 && day <= len - 13, ovulation: day === len - 14 };
}

/** Данас: дан, фаза, сљедећа менструација, кашњење, да ли траје */
export function todayInfo(c, t) {
  const ps = cleanPeriods(c?.periods);
  if (!ps.length) return null;
  const { len, plen } = cycleStats(c), p = ps[ps.length - 1];
  const raw = diffDays(p.start, t);
  if (raw < 0) return null;
  const ongoing = !p.end && raw < 10;
  const late = raw >= len && !ongoing ? raw - len + 1 : 0;
  const day = raw + 1;
  const next = addDays(p.start, len * Math.max(1, Math.ceil((raw + 1) / len)));
  return { day, len, plen, ongoing, late, phase: late ? 'p' : phaseOf(day, len, plen, ongoing || (!p.end && day <= plen) || (p.end && t <= p.end)), next: late ? null : next, inDays: late ? 0 : diffDays(t, next) };
}

/** Почетак менструације (на тај дан); ако је унос у року од 10 дана од постојећег, помјери га */
export function startPeriod(c, date) {
  const ps = cleanPeriods(c?.periods).filter((p) => Math.abs(diffDays(p.start, date)) > 9 || p.start === date);
  if (!ps.some((p) => p.start === date)) ps.push({ start: date });
  return { ...c, periods: cleanPeriods(ps) };
}
/** Крај менструације: посљедња која је почела до тог дана (највише 10 дана раније) */
export function endPeriod(c, date) {
  const ps = cleanPeriods(c?.periods);
  const p = [...ps].reverse().find((x) => x.start <= date && diffDays(x.start, date) < 10);
  if (p) p.end = date;
  return { ...c, periods: ps };
}
export function removePeriod(c, start) { return { ...c, periods: cleanPeriods(c?.periods).filter((p) => p.start !== start) }; }
export function periodAt(c, date) {
  const { plen } = cycleStats(c);
  return cleanPeriods(c?.periods).find((p) => p.start <= date && date <= (p.end || addDays(p.start, plen - 1))) || null;
}

/* ---------------- трудноћа ---------------- */
// Величина бебе по седмици (оријентационо, за осјећај — не медицински податак)
const SIZES = [[4, 'зрно мака'], [5, 'зрно сусама'], [6, 'зрно сочива'], [7, 'боровница'], [8, 'малина'], [9, 'трешња'], [10, 'јагода'], [11, 'смоква'], [12, 'шљива'], [13, 'лимета'], [14, 'лимун'], [15, 'јабука'], [16, 'авокадо'], [17, 'крушка'], [18, 'паприка'], [19, 'парадајз'], [20, 'банана'], [21, 'шаргарепа'], [22, 'папаја'], [23, 'грејпфрут'], [24, 'кукуруз'], [25, 'карфиол'], [26, 'зелена салата'], [27, 'броколи'], [28, 'патлиџан'], [29, 'тиквица'], [30, 'краставац'], [31, 'кокос'], [32, 'кељ'], [33, 'ананас'], [34, 'диња'], [35, 'медена диња'], [36, 'зелена салата (главица)'], [37, 'блитва'], [38, 'празилук'], [39, 'мала лубеница'], [40, 'лубеница']];
export const PREG_ADVICE = {
  1: 'Први триместар: тренирај као и прије, али без претјеривања — умор и мучнина су нормални. Пиј доста воде и не прегријавај се. Одмах реци тренеру за трудноћу. 💕',
  2: 'Други триместар: умјерено (можеш причати док вјежбаш). Избјегавај дуго лежање на леђима, вјежбе са ризиком пада и ударца, и јако напињање стомака. Вјежбе за карлично дно су одличне.',
  3: 'Трећи триместар: лакше килаже, више одмора, ширина става и равнотежа су на првом мјесту. Шетња, пливање и лагане вјежбе снаге. Стани одмах ако осјетиш бол, вртоглавицу или крварење.',
  0: 'Послије порођаја: тренинг настави тек кад ти љекар дозволи (обично око 6 седмица, послије царског реза дуже). Почни од дисања, карличног дна и шетње.',
};

/** Седмица трудноће из првог дана посљедње менструације (или из термина порођаја) */
export function pregInfo(preg, t) {
  if (!preg) return null;
  const lmp = isDate(preg.lmp) ? preg.lmp : isDate(preg.due) ? addDays(preg.due, -280) : null;
  if (!lmp) return null;
  if (preg.born && isDate(preg.born)) return { born: preg.born, weeksSince: Math.floor(diffDays(preg.born, t) / 7), tri: 0 };
  const d = diffDays(lmp, t);
  if (d < 0 || d > 44 * 7) return null;
  const week = Math.floor(d / 7), day = d % 7, due = addDays(lmp, 280);
  const tri = week < 14 ? 1 : week < 28 ? 2 : 3;
  const size = [...SIZES].reverse().find(([w]) => week >= w)?.[1] || '';
  return { lmp, week, day, due, tri, size, toDue: diffDays(t, due), pct: Math.min(100, Math.round((d / 280) * 100)) };
}
