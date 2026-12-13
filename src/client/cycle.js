// „Мој тренинг“ — праћење циклуса и трудноће. Подаци остају САМО на телефону (тренер их не види);
// тренеру иде само „лакши дан“ на тренингу, а фаза само ако она то сама укључи.
//
// На чему се заснива (сажето):
//  • FIGO систем 1 (Munro и сар., Int J Gynecol Obstet 2018): нормалан циклус 24–38 дана,
//    менструација до 8 дана, разлика најкраћег и најдужег циклуса до 7–9 дана.
//  • ACOG Committee Opinion 651: менструални циклус као „витални знак“; изостанак 3 мјесеца
//    (90 дана) = секундарна аменореја → љекар.
//  • Bull и сар., npj Digital Medicine 2019 (~600.000 циклуса): дан овулације доста варира,
//    лутеална фаза у просјеку ~12–13 дана → без теста се рачуна овулација ≈ дужина − 13.
//  • Wilcox и сар., NEJM 1995: плодни прозор = 5 дана прије овулације и дан овулације.
//  • Позитиван LH тест → овулација обично у наредних 24–36 сати (рачуна се дан послије).
//  • IOC консензус о REDs (Mountjoy и сар., Br J Sports Med 2023): премало енергије у односу
//    на тренинг ремети циклус; стрес, нагли губитак тежине, болест и путовања помјерају овулацију.
//  • ACOG Committee Opinion 804 (2020): вјежбање у трудноћи.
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
export const FLOW = [['', 'Нема'], ['k', 'Капљице'], ['l', 'Слабо'], ['s', 'Средње'], ['j', 'Јако']];
export const PAIN = [[0, 'Без бола'], [1, 'Благ'], [2, 'Јак'], [3, 'Не могу нормално да функционишем']];
export const SYMPTOMS = [['grcevi', 'Грчеви'], ['umor', 'Умор'], ['nadutost', 'Надутост'], ['glavobolja', 'Главобоља'], ['grudi', 'Осјетљиве груди'], ['nervoza', 'Нервоза'], ['tuga', 'Тужна / плачљива'], ['slatko', 'Жудња за слатким'], ['akne', 'Акне'], ['mucnina', 'Мучнина'], ['dobro', 'Осјећам се одлично']];
export const FACTORS = [['stres', 'Велики стрес'], ['bolest', 'Болест / температура'], ['put', 'Путовање / друга временска зона'], ['lijek', 'Нови лијек или контрацепција'], ['dijeta', 'Дијета / једем мало'], ['trening', 'Много јачи тренинг'], ['san', 'Лош сан'], ['alkohol', 'Алкохол'], ['dojenje', 'Дојење']];
export const LUTEAL = 13;

const D0 = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const diffDays = (a, b) => Math.round((D0(b) - D0(a)) / 86400000);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const round1 = (v) => Math.round(v * 10) / 10;
export const dayLog = (c, d) => c?.days?.[d] || {};

/** Очисти и сортирај уносе: [{ start, end? }] */
export function cleanPeriods(list) {
  const out = (Array.isArray(list) ? list : []).filter((p) => isDate(p?.start)).map((p) => ({ start: p.start, ...(isDate(p.end) && p.end >= p.start ? { end: p.end } : {}) }));
  out.sort((a, b) => a.start.localeCompare(b.start));
  return out.filter((p, i) => !i || p.start !== out[i - 1].start);
}
/** Први позитиван LH тест у распону [от, до) */
function lhIn(c, from, to) {
  return Object.keys(c?.days || {}).filter((d) => d >= from && (!to || d < to) && c.days[d]?.lh === 1).sort()[0] || null;
}

/** Завршени циклуси: [{ start, next, len, plen, ovDay (из LH или null), luteal }] */
export function cycles(c) {
  const ps = cleanPeriods(c?.periods), out = [];
  for (let i = 1; i < ps.length; i++) {
    const p = ps[i - 1], len = diffDays(p.start, ps[i].start);
    const lh = lhIn(c, p.start, ps[i].start), ovDay = lh ? diffDays(p.start, lh) + 2 : null;
    out.push({ start: p.start, next: ps[i].start, len, plen: p.end ? diffDays(p.start, p.end) + 1 : null, ovDay, luteal: ovDay ? len - ovDay + 1 : null });
  }
  return out;
}

/** Просјеци (посљедњих 6 циклуса), варијација и лутеална фаза */
export function cycleStats(c) {
  const cs = cycles(c);
  const ok = cs.filter((x) => x.len >= 18 && x.len <= 60).slice(-6);
  const pl = cs.map((x) => x.plen).filter((d) => d >= 1 && d <= 15).slice(-6);
  const lut = cs.map((x) => x.luteal).filter((d) => d >= 8 && d <= 18).slice(-6);
  const lens = ok.map((x) => x.len);
  return {
    len: lens.length ? Math.round(avg(lens)) : Math.min(45, Math.max(18, Number(c?.len) || 28)),
    plen: pl.length ? Math.round(avg(pl)) : Math.min(10, Math.max(2, Number(c?.plen) || 5)),
    luteal: lut.length ? Math.round(avg(lut)) : LUTEAL,
    lutealMeasured: lut.length,
    variation: lens.length >= 3 ? Math.max(...lens) - Math.min(...lens) : null,
    shortest: lens.length ? Math.min(...lens) : null,
    longest: lens.length ? Math.max(...lens) : null,
    measured: lens.length,
  };
}

/** Фаза за дан циклуса (ov = дан овулације у циклусу) */
export function phaseOf(day, len, plen, bleeding, ov = len - LUTEAL) {
  if (bleeding || day <= plen) return 'm';
  if (day >= ov - 1 && day <= ov + 1) return 'o';
  if (day < ov - 1) return 'f';
  if (day > len - 5) return 'p';
  return 'l';
}

/** Све о једном дану: { day, phase, bleeding, predicted, fertile, ovulation, ovConfirmed } или null */
export function dayInfo(c, date) {
  const ps = cleanPeriods(c?.periods);
  if (!ps.length) return null;
  const st = cycleStats(c);
  let i = -1;
  for (let k = 0; k < ps.length; k++) if (ps[k].start <= date) i = k;
  if (i < 0) return null;
  const p = ps[i], last = i === ps.length - 1, raw = diffDays(p.start, date);
  const pend = p.end || addDays(p.start, st.plen - 1), bleeding = date <= pend || ['l', 's', 'j'].includes(dayLog(c, date).flow);
  if (!last) {
    const len = diffDays(p.start, ps[i + 1].start), lh = lhIn(c, p.start, ps[i + 1].start), ov = lh ? diffDays(p.start, lh) + 2 : len - st.luteal, day = raw + 1;
    return { day, phase: phaseOf(day, len, st.plen, bleeding, ov), bleeding, predicted: false, fertile: day >= ov - 5 && day <= ov, ovulation: day === ov, ovConfirmed: !!lh };
  }
  const lh = lhIn(c, p.start, null), ov = lh ? diffDays(p.start, lh) + 2 : st.len - st.luteal, len = lh ? ov + st.luteal - 1 : st.len;
  if (raw < len) {
    const day = raw + 1;
    return { day, phase: phaseOf(day, len, st.plen, bleeding, ov), bleeding, predicted: false, fertile: day >= ov - 5 && day <= ov, ovulation: day === ov, ovConfirmed: !!lh };
  }
  // прогноза наредних циклуса
  const day = ((raw - len) % st.len) + 1, ov2 = st.len - st.luteal;
  return { day, phase: phaseOf(day, st.len, st.plen, false, ov2), bleeding: false, predicted: day <= st.plen, fertile: day >= ov2 - 5 && day <= ov2, ovulation: day === ov2, ovConfirmed: false };
}

/** Данас: дан, фаза, сљедећа менструација, кашњење, да ли траје, да ли је овулација потврђена */
export function todayInfo(c, t) {
  const ps = cleanPeriods(c?.periods);
  if (!ps.length) return null;
  const st = cycleStats(c), p = ps[ps.length - 1], raw = diffDays(p.start, t);
  if (raw < 0) return null;
  const lh = lhIn(c, p.start, null), ov = lh ? diffDays(p.start, lh) + 2 : st.len - st.luteal;
  const expLen = lh ? ov + st.luteal - 1 : st.len, next = addDays(p.start, expLen);
  const ongoing = !p.end && raw < 10;
  const late = raw >= expLen && !ongoing ? raw - expLen + 1 : 0;
  const day = raw + 1;
  const bleeding = ongoing || (p.end && t <= p.end) || (!p.end && day <= st.plen);
  return { day, len: expLen, plen: st.plen, ongoing, late, sinceStart: raw, ovDay: ov, ovConfirmed: !!lh, phase: late ? 'p' : phaseOf(day, expLen, st.plen, bleeding, ov), next: late ? null : next, inDays: late ? 0 : diffDays(t, next) };
}

/** Почетак менструације; унос у року од 9 дана од постојећег помјера постојећи */
export function startPeriod(c, date) {
  const ps = cleanPeriods(c?.periods).filter((p) => Math.abs(diffDays(p.start, date)) > 9 || p.start === date);
  if (!ps.some((p) => p.start === date)) ps.push({ start: date });
  return { ...c, periods: cleanPeriods(ps) };
}
/** Крај менструације: посљедња која је почела до тог дана (највише 15 дана раније) */
export function endPeriod(c, date) {
  const ps = cleanPeriods(c?.periods);
  const p = [...ps].reverse().find((x) => x.start <= date && diffDays(x.start, date) < 15);
  if (p) p.end = date;
  return { ...c, periods: ps };
}
export function removePeriod(c, start) { return { ...c, periods: cleanPeriods(c?.periods).filter((p) => p.start !== start) }; }
export function periodAt(c, date) {
  const { plen } = cycleStats(c);
  return cleanPeriods(c?.periods).find((p) => p.start <= date && date <= (p.end || addDays(p.start, plen - 1))) || null;
}
/** Дневни унос: { flow, pain, sym[], fac[], lh } */
export function setDay(c, date, patch) {
  const days = { ...(c?.days || {}) };
  const cur = { ...(days[date] || {}), ...patch };
  for (const k of Object.keys(cur)) if (cur[k] === '' || cur[k] === null || (Array.isArray(cur[k]) && !cur[k].length)) delete cur[k];
  if (Object.keys(cur).length) days[date] = cur; else delete days[date];
  // чува се посљедње 2 године
  const lim = addDays(date, -730);
  for (const d of Object.keys(days)) if (d < lim) delete days[d];
  return { ...c, days };
}

/* ---------------- упозорења (FIGO / ACOG) ---------------- */
/** [{ lvl: 'info' | 'warn' | 'doc', t: текст }] — сортирано од најважнијег */
export function flags(c, t) {
  const out = [], cs = cycles(c), st = cycleStats(c), ti = todayInfo(c, t), ps = cleanPeriods(c?.periods);
  if (ti) {
    if (ti.sinceStart >= 90 && !ti.ongoing) out.push({ lvl: 'doc', t: `Менструација није дошла ${ti.sinceStart} дана (3 мјесеца или више). То се зове аменореја — јави се гинекологу.` });
    else if (ti.late >= 7) out.push({ lvl: 'warn', t: `Касни ${ti.late} дана. Ако је трудноћа могућа, уради тест (најпоузданији је од 7. дана кашњења). Ако је негативан, а менструација не дође још 2–3 седмице, јави се гинекологу.` });
    else if (ti.late >= 1) out.push({ lvl: 'info', t: `Касни ${ti.late} ${ti.late === 1 ? 'дан' : 'дана'}. Кашњење до 7 дана је често и најчешће безазлено. Ако је трудноћа могућа, тест је поуздан од првог дана изостанка.` });
  }
  const recent = cs.slice(-6);
  const outRange = recent.filter((x) => x.len < 24 || x.len > 38);
  if (outRange.length >= 2) out.push({ lvl: 'doc', t: `${outRange.length} од посљедњих ${recent.length} циклуса је ван нормалног распона 24–38 дана (${outRange.map((x) => x.len).join(', ')} дана). Вриједи показати гинекологу.` });
  else if (outRange.length === 1) out.push({ lvl: 'info', t: `Један циклус је трајао ${outRange[0].len} дана (нормално 24–38). Повремено одступање је уобичајено.` });
  if (st.variation !== null && st.variation > 9) out.push({ lvl: 'warn', t: `Циклуси су неправилни: разлика најкраћег (${st.shortest}) и најдужег (${st.longest}) је ${st.variation} дана (нормално до 7–9).` });
  const longP = cs.slice(-6).filter((x) => x.plen > 8);
  if (longP.length) out.push({ lvl: 'doc', t: `Менструација је трајала дуже од 8 дана (${longP.map((x) => x.plen).join(', ')} дана). Јави се гинекологу.` });
  // јако крварење и бол
  const lastStart = ps.slice(-6)[0]?.start || '0000';
  const dd = Object.entries(c?.days || {}).filter(([d]) => d >= lastStart);
  const heavyByPeriod = ps.slice(-6).map((p) => dd.filter(([d, v]) => v.flow === 'j' && d >= p.start && diffDays(p.start, d) < 12).length);
  if (heavyByPeriod.some((n) => n >= 3)) out.push({ lvl: 'doc', t: 'Јако крварење 3 или више дана. Ако мијењаш улошке/тампоне на сат–два или имаш угрушке веће од 2–3 cm, јави се гинекологу (провјера анемије).' });
  const spot = dd.filter(([d, v]) => ['k', 'l', 's', 'j'].includes(v.flow) && !periodAt(c, d) && !ps.some((p) => d >= addDays(p.start, -2) && d < p.start)).map(([d]) => d);
  if (spot.length >= 2) out.push({ lvl: 'doc', t: `Крварење/капљице између менструација (${spot.length} дана). Покажи гинекологу.` });
  else if (spot.length === 1) out.push({ lvl: 'info', t: 'Једном су забиљежене капљице између менструација — око овулације то може бити нормално. Прати да ли се понавља.' });
  const pain = dd.filter(([, v]) => v.pain === 3).length;
  if (pain >= 2) out.push({ lvl: 'doc', t: 'Бол који те спречава у свакодневним обавезама више пута. Јаки менструални болови нису „нормални“ — јави се гинекологу (нпр. провјера ендометриозе).' });
  const order = { doc: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
}

/* ---------------- зашто касни: фактори из њених података ---------------- */
/**
 * ctx: { sessions: [{date, status, stress, sleep}], sets: [{date}], weights: [{date, kg}], eaten: [{date, kcal}], tdee }
 * Враћа [{ k, t }] — само оно што њени подаци показују у овом циклусу.
 */
export function lateFactors(c, t, ctx = {}) {
  const ps = cleanPeriods(c?.periods); if (!ps.length) return [];
  const from = ps[ps.length - 1].start, base0 = addDays(from, -90);
  const inCyc = (d) => d >= from && d <= t, inBase = (d) => d >= base0 && d < from;
  const out = [];
  const ses = (ctx.sessions || []).filter((s) => s.status === 'done');
  const stressNow = ses.filter((s) => inCyc(s.date) && s.stress).map((s) => s.stress), stressBase = ses.filter((s) => inBase(s.date) && s.stress).map((s) => s.stress);
  if (stressNow.length >= 2 && (avg(stressNow) >= 4 || (stressBase.length >= 2 && avg(stressNow) - avg(stressBase) >= 1))) out.push({ k: 'stres', t: `Стрес у упитнику је повишен: просјек ${round1(avg(stressNow))}/5 у овом циклусу${stressBase.length >= 2 ? ` (прије ${round1(avg(stressBase))}/5)` : ''}.` });
  const sleepNow = ses.filter((s) => inCyc(s.date) && s.sleep).map((s) => s.sleep);
  if (sleepNow.length >= 2 && avg(sleepNow) < 6.5) out.push({ k: 'san', t: `Мало сна: просјек ${round1(avg(sleepNow))} h по упитнику.` });
  const days = Math.max(7, diffDays(from, t) + 1), setsNow = (ctx.sets || []).filter((x) => inCyc(x.date)).length, setsBase = (ctx.sets || []).filter((x) => inBase(x.date)).length;
  const wNow = (setsNow / days) * 7, wBase = (setsBase / 90) * 7;
  if (wBase >= 5 && wNow >= wBase * 1.4) out.push({ k: 'trening', t: `Тренинг је појачан: око ${Math.round(wNow)} серија седмично, а прије ${Math.round(wBase)} (+${Math.round((wNow / wBase - 1) * 100)} %).` });
  const ws = (ctx.weights || []).filter((w) => w.date >= addDays(t, -56) && w.date <= t).sort((a, b) => a.date.localeCompare(b.date));
  if (ws.length >= 2) {
    const dkg = ws[ws.length - 1].kg - ws[0].kg, pct = (dkg / ws[0].kg) * 100;
    if (dkg <= -2 || pct <= -3) out.push({ k: 'tezina', t: `Тежина је пала ${round1(-dkg)} kg за ${Math.max(1, Math.round(diffDays(ws[0].date, ws[ws.length - 1].date) / 7))} седм. Нагли губитак тежине може одложити овулацију.` });
    else if (dkg >= 3) out.push({ k: 'tezina', t: `Тежина је порасла ${round1(dkg)} kg за кратко вријеме.` });
  }
  const eat = (ctx.eaten || []).filter((e) => inCyc(e.date) && e.kcal > 0);
  if (eat.length >= 4 && ctx.tdee && avg(eat.map((e) => e.kcal)) < ctx.tdee * 0.7) out.push({ k: 'energija', t: `Према бројачу калорија уносиш око ${Math.round(avg(eat.map((e) => e.kcal)))} kcal, а трошиш око ${Math.round(ctx.tdee)}. Премало енергије уз тренинг (REDs) често помјера или прекида циклус — реци тренеру.` });
  const logged = {};
  for (const [d, v] of Object.entries(c?.days || {})) if (inCyc(d)) for (const f of v.fac || []) logged[f] = (logged[f] || 0) + 1;
  for (const [k, l] of FACTORS) if (logged[k] && !out.some((x) => x.k === k)) out.push({ k, t: `${l} — забиљежила си ${logged[k]} ${logged[k] === 1 ? 'пут' : 'пута'} у овом циклусу.` });
  return out;
}

/* ---------------- обрасци: кад се који симптом јавља ---------------- */
export function patterns(c) {
  const by = {};
  for (const [d, v] of Object.entries(c?.days || {})) {
    if (!v.sym?.length) continue;
    const inf = dayInfo(c, d); if (!inf || inf.predicted) continue;
    for (const s of v.sym) { by[s] = by[s] || { n: 0, ph: {} }; by[s].n++; by[s].ph[inf.phase] = (by[s].ph[inf.phase] || 0) + 1; }
  }
  const out = [];
  for (const [k, l] of SYMPTOMS) {
    const b = by[k]; if (!b || b.n < 3 || k === 'dobro') continue;
    const [ph, n] = Object.entries(b.ph).sort((a, z) => z[1] - a[1])[0];
    if (n / b.n >= 0.5) out.push({ k, t: `${l} ти се најчешће јавља у фази „${PHASES[ph].short}“ (${n} од ${b.n} пута).` });
  }
  return out;
}

/* ---------------- извјештај за гинеколога ---------------- */
export function report(c, t, name = '') {
  const cs = cycles(c).slice(-12), st = cycleStats(c), ti = todayInfo(c, t), fl = flags(c, t);
  const fmt = (d) => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.${d.slice(0, 4)}.`;
  const symCount = {};
  for (const [d, v] of Object.entries(c?.days || {})) if (d >= addDays(t, -180)) for (const s of v.sym || []) symCount[s] = (symCount[s] || 0) + 1;
  const painDays = Object.entries(c?.days || {}).filter(([d, v]) => d >= addDays(t, -180) && v.pain >= 2).length;
  const L = [];
  L.push(`Менструални календар${name ? ' — ' + name : ''} (извјештај ${fmt(t)})`, '');
  L.push(`Просјечан циклус: ${st.len} дана${st.measured ? ` (из ${st.measured} циклуса; најкраћи ${st.shortest}, најдужи ${st.longest})` : ' (процјена)'}`);
  L.push(`Просјечно трајање менструације: ${st.plen} дана`);
  if (st.lutealMeasured) L.push(`Лутеална фаза (по LH тестовима): ~${st.luteal} дана`);
  if (ti) L.push(`Посљедња менструација: ${fmt(cleanPeriods(c.periods).slice(-1)[0].start)}${ti.late ? ` — касни ${ti.late} дана` : ''}`);
  L.push('', 'Циклуси (почетак → дужина / трајање менструације):');
  for (const x of cs.reverse()) L.push(`• ${fmt(x.start)} → ${x.len} дана${x.plen ? ` / ${x.plen} дана` : ''}${x.ovDay ? ` / LH+ ${x.ovDay - 1}. дан` : ''}`);
  const sym = Object.entries(symCount).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${SYMPTOMS.find((s) => s[0] === k)?.[1] || k} (${n})`);
  if (sym.length) L.push('', `Симптоми (6 мјесеци, број дана): ${sym.join(', ')}`);
  if (painDays) L.push(`Дани са јаким болом (6 мјесеци): ${painDays}`);
  if (fl.length) L.push('', 'Напомене апликације:', ...fl.map((f) => '• ' + f.t));
  L.push('', 'Подаци су унијети ручно у апликацији „Мој тренинг“.');
  return L.join('\n');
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
