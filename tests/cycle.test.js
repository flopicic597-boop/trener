import { describe, it, expect } from 'vitest';
import { cycleStats, dayInfo, todayInfo, startPeriod, endPeriod, removePeriod, pregInfo, setDay, flags, lateFactors, patterns, report, cycles } from '../src/client/cycle.js';
import { validateClientCheckin } from '../src/domain/nuts.js';

const c = { periods: [{ start: '2026-10-01', end: '2026-10-05' }, { start: '2026-10-30', end: '2026-11-03' }, { start: '2026-11-28', end: '2026-12-02' }] };

describe('циклус', () => {
  it('просјек из уноса', () => {
    expect(cycleStats(c)).toMatchObject({ len: 29, plen: 5, measured: 2, luteal: 13 });
    expect(cycleStats({})).toMatchObject({ len: 28, plen: 5 });
    expect(cycleStats({ len: 31, plen: 4 })).toMatchObject({ len: 31, plen: 4 });
  });
  it('фазе по дану (овулација ≈ дужина − 13)', () => {
    expect(dayInfo(c, '2026-11-29')).toMatchObject({ day: 2, phase: 'm', bleeding: true });
    expect(dayInfo(c, '2026-12-05').phase).toBe('f');
    expect(dayInfo(c, '2026-12-13')).toMatchObject({ day: 16, phase: 'o', ovulation: true });
    expect(dayInfo(c, '2026-12-24').phase).toBe('p');
    expect(dayInfo(c, '2026-12-28')).toMatchObject({ day: 2, predicted: true });
    expect(dayInfo(c, '2026-09-01')).toBe(null);
  });
  it('позитиван LH тест помјера овулацију и прогнозу', () => {
    const x = setDay(c, '2026-12-15', { lh: 1 });
    const ti = todayInfo(x, '2026-12-16');
    expect(ti).toMatchObject({ ovConfirmed: true, ovDay: 19 });
    expect(ti.next).toBe('2026-12-29'); // LH+ 18. дан → овулација 19. → 28.11 + (19 + 13 − 1)
    expect(dayInfo(x, '2026-12-16')).toMatchObject({ ovulation: true, ovConfirmed: true });
  });
  it('данас, сљедећа и кашњење', () => {
    expect(todayInfo(c, '2026-12-13')).toMatchObject({ day: 16, next: '2026-12-27', inDays: 14, late: 0 });
    expect(todayInfo(c, '2026-12-30')).toMatchObject({ late: 4 });
  });
  it('унос, крај и брисање', () => {
    let x = startPeriod({}, '2026-12-01');
    x = startPeriod(x, '2026-12-03');
    expect(x.periods).toEqual([{ start: '2026-12-03' }]);
    x = endPeriod(x, '2026-12-07');
    expect(x.periods[0].end).toBe('2026-12-07');
    expect(removePeriod(x, '2026-12-03').periods).toEqual([]);
  });
  it('дневни унос: празно се брише', () => {
    let x = setDay({}, '2026-12-10', { flow: 's', sym: ['umor'] });
    expect(x.days['2026-12-10']).toEqual({ flow: 's', sym: ['umor'] });
    x = setDay(x, '2026-12-10', { flow: '', sym: [] });
    expect(x.days['2026-12-10']).toBeUndefined();
  });
});

describe('упозорења по FIGO/ACOG', () => {
  it('нормалан циклус — без упозорења', () => { expect(flags(c, '2026-12-13')).toEqual([]); });
  it('кашњење: инфо, па упозорење, па 90 дана → љекар', () => {
    expect(flags(c, '2026-12-29')[0].lvl).toBe('info');
    expect(flags(c, '2027-01-05')[0].lvl).toBe('warn');
    expect(flags(c, '2027-03-01')[0]).toMatchObject({ lvl: 'doc' });
  });
  it('циклуси ван 24–38 и дуга менструација', () => {
    const x = { periods: [{ start: '2026-06-01', end: '2026-06-10' }, { start: '2026-06-20' }, { start: '2026-07-10' }, { start: '2026-08-30' }] };
    const f = flags(x, '2026-09-05').map((y) => y.t).join(' | ');
    expect(f).toMatch(/ван нормалног распона/);
    expect(f).toMatch(/дуже од 8 дана/);
    expect(f).toMatch(/неправилни/);
  });
  it('крварење између менструација и јак бол', () => {
    let x = setDay(c, '2026-12-12', { flow: 'k' });
    x = setDay(x, '2026-12-14', { flow: 'l' });
    x = setDay(x, '2026-11-29', { pain: 3 });
    x = setDay(x, '2026-11-30', { pain: 3 });
    const f = flags(x, '2026-12-15').map((y) => y.t).join(' | ');
    expect(f).toMatch(/између менструација/);
    expect(f).toMatch(/Бол који те спречава/);
  });
});

describe('зашто касни', () => {
  it('налази стрес, сан, тежину, исхрану и забиљежене факторе', () => {
    let x = setDay(c, '2026-12-20', { fac: ['put'] });
    const ctx = {
      sessions: [{ date: '2026-12-05', status: 'done', stress: 5, sleep: 5 }, { date: '2026-12-12', status: 'done', stress: 4, sleep: 6 }],
      sets: [], weights: [{ date: '2026-11-20', kg: 62 }, { date: '2026-12-25', kg: 59.5 }],
      eaten: ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'].map((date) => ({ date, kcal: 1100 })), tdee: 2000,
    };
    const k = lateFactors(x, '2026-12-30', ctx).map((f) => f.k);
    expect(k).toEqual(expect.arrayContaining(['stres', 'san', 'tezina', 'energija', 'put']));
    expect(lateFactors(c, '2026-12-30', {})).toEqual([]);
  });
});

describe('обрасци и извјештај', () => {
  it('симптом који се понавља у истој фази', () => {
    let x = c;
    for (const d of ['2026-10-25', '2026-10-27', '2026-11-24', '2026-11-26']) x = setDay(x, d, { sym: ['nervoza'] });
    expect(patterns(x)[0].t).toMatch(/Нервоза.*ПМС/);
  });
  it('извјештај за гинеколога', () => {
    const r = report(c, '2026-12-13', 'Сања');
    expect(r).toMatch(/Сања/);
    expect(r).toMatch(/Просјечан циклус: 29 дана/);
    expect(cycles(c).length).toBe(2);
  });
});

describe('трудноћа и размјена', () => {
  it('трудноћа', () => {
    expect(pregInfo({ lmp: '2026-10-01' }, '2026-12-13')).toMatchObject({ week: 10, day: 3, tri: 1, due: '2027-07-08', size: 'јагода' });
    expect(pregInfo({ lmp: '2026-05-01' }, '2026-12-13')).toMatchObject({ tri: 3 });
    expect(pregInfo({ lmp: '2026-10-01', born: '2026-12-01' }, '2026-12-13')).toMatchObject({ tri: 0, weeksSince: 1 });
    expect(pregInfo(null, '2026-12-13')).toBe(null);
  });
  it('тренеру иду само дозвољене вриједности', () => {
    expect(validateClientCheckin({ clientEasy: 1, clientCycle: 'm' })).toBe('');
    expect(validateClientCheckin({ clientCycle: 'preg12' })).toBe('');
    expect(validateClientCheckin({ clientEasy: 3 })).not.toBe('');
    expect(validateClientCheckin({ clientCycle: '<b>x</b>' })).not.toBe('');
  });
});
