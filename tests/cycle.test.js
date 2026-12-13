import { describe, it, expect } from 'vitest';
import { cycleStats, dayInfo, todayInfo, startPeriod, endPeriod, removePeriod, pregInfo } from '../src/client/cycle.js';
import { validateClientCheckin } from '../src/domain/nuts.js';

const c = { periods: [{ start: '2026-10-01', end: '2026-10-05' }, { start: '2026-10-30', end: '2026-11-03' }, { start: '2026-11-28', end: '2026-12-02' }] };

describe('циклус', () => {
  it('просјек из уноса', () => {
    expect(cycleStats(c)).toMatchObject({ len: 29, plen: 5, measured: 2 });
    expect(cycleStats({})).toMatchObject({ len: 28, plen: 5 });
    expect(cycleStats({ len: 31, plen: 4 })).toMatchObject({ len: 31, plen: 4 });
  });
  it('фазе по дану', () => {
    expect(dayInfo(c, '2026-11-29')).toMatchObject({ day: 2, phase: 'm', bleeding: true });
    expect(dayInfo(c, '2026-12-05').phase).toBe('f');
    expect(dayInfo(c, '2026-12-12')).toMatchObject({ day: 15, phase: 'o', ovulation: true });
    expect(dayInfo(c, '2026-12-24').phase).toBe('p');
    // прогноза послије посљедњег уноса
    expect(dayInfo(c, '2026-12-28')).toMatchObject({ day: 2, predicted: true });
    expect(dayInfo(c, '2026-09-01')).toBe(null);
  });
  it('данас, сљедећа и кашњење', () => {
    expect(todayInfo(c, '2026-12-13')).toMatchObject({ day: 16, next: '2026-12-27', inDays: 14, late: 0 });
    expect(todayInfo(c, '2026-12-30')).toMatchObject({ late: 4 });
  });
  it('унос, крај и брисање', () => {
    let x = startPeriod({}, '2026-12-01');
    x = startPeriod(x, '2026-12-03'); // у року 10 дана — помјера, не дуплира
    expect(x.periods).toEqual([{ start: '2026-12-03' }]);
    x = endPeriod(x, '2026-12-07');
    expect(x.periods[0].end).toBe('2026-12-07');
    expect(removePeriod(x, '2026-12-03').periods).toEqual([]);
  });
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
