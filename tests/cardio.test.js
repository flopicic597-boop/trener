import { describe, it, expect } from 'vitest';
import { muscleOf, guessMuscle, groupOf, BUILTIN_MUSCLE, MUSCLE_GROUPS } from '../src/data/muscle-groups.js';
import { BUILTIN_EXERCISES } from '../src/data/exercises-seed.js';
import { cardioSummary, hrMax, zoneRange, zoneOfHr } from '../src/domain/cardio.js';
import { setsByMuscle } from '../src/domain/assessment.js';
import { validateSet } from '../src/domain/rules.js';

describe('мишићне групе', () => {
  it('свака уграђена вјежба снаге има групу, кардио и мобилност немају', () => {
    for (const e of BUILTIN_EXERCISES) {
      if (e.category === 'Кардио' || e.category === 'Мобилност') expect(muscleOf(e)).toBe(null);
      else expect(MUSCLE_GROUPS).toContain(muscleOf(e));
    }
    expect(Object.values(BUILTIN_MUSCLE).every((g) => MUSCLE_GROUPS.includes(g))).toBe(true);
  });
  it('уграђене: рамена и руке по дијеловима', () => {
    const by = (id) => muscleOf(BUILTIN_EXERCISES.find((e) => e.id === id));
    expect(by('ex-e4')).toBe('Предње раме');
    expect(by('ex-e15')).toBe('Средње раме');
    expect(by('ex-s25')).toBe('Задње раме');
    expect(by('ex-x27')).toBe('Трапез');
    expect(by('ex-e10')).toBe('Бицепс');
    expect(by('ex-e11')).toBe('Трицепс');
    expect(by('ex-e13')).toBe('Глутеус');
    expect(by('ex-e1')).toBe('Предња ложа');
    expect(by('ex-e8')).toBe('Задња ложа');
    expect(by('ex-x11')).toBe('Листови');
  });
  it('сопствене вјежбе: изабрана група, погађање по називу (и латиница), па категорија', () => {
    expect(muscleOf({ id: 'a', name: 'Biceps pregib na klupi', category: 'Руке' })).toBe('Бицепс');
    expect(muscleOf({ id: 'b', name: 'Одручење у претклону', category: 'Рамена', muscle: 'Задње раме' })).toBe('Задње раме');
    expect(guessMuscle('Bugarski čučanj', 'Ноге')).toBe('Предња ложа');
    expect(guessMuscle('Нешто непознато', 'Руке')).toBe(null);
    expect(groupOf({ id: 'c', name: 'Нешто непознато', category: 'Руке' })).toBe('Руке');
    expect(muscleOf({ id: 'd', name: 'Чучањ', category: 'Ноге', muscle: '-' })).toBe(null);
  });
  it('серије по мишићној групи без кардија', () => {
    const exMap = new Map([['ex-e10', { id: 'ex-e10', name: 'Бицепс прегиб', category: 'Руке' }], ['ex-e16', { id: 'ex-e16', name: 'Трака', category: 'Кардио' }]]);
    const ses = new Map([['s', { id: 's', date: '2026-11-03', status: 'done' }]]);
    const sets = [{ sessionId: 's', exerciseId: 'ex-e10', done: 1 }, { sessionId: 's', exerciseId: 'ex-e10', done: 1 }, { sessionId: 's', exerciseId: 'ex-e16', done: 1 }];
    expect(setsByMuscle(sets, exMap, ses, '2026-11-01', '2026-11-30')).toEqual({ 'Бицепс': 2 });
  });
});

describe('кардио', () => {
  it('зоне пулса', () => {
    expect(hrMax(40)).toBe(180);
    expect(zoneRange(2, 180)).toEqual({ lo: 108, hi: 126 });
    expect(zoneOfHr(140, 180)).toBe(3); // 78 %
    expect(zoneOfHr(80, 180)).toBe(null);
    expect(hrMax(null)).toBe(null);
  });
  it('поља серије се провјеравају', () => {
    expect(validateSet({ zone: 6 }).zone).toBeTruthy();
    expect(validateSet({ zone: 2.5 }).zone).toBeTruthy();
    expect(validateSet({ avgHr: 300 }).avgHr).toBeTruthy();
    expect(validateSet({ distanceKm: 5.2, zone: 3, avgHr: 142 })).toEqual({});
  });
  it('преглед: минуте, km, пондерисани пулс, зоне', () => {
    const exMap = new Map([['t', { id: 't', category: 'Кардио' }], ['b', { id: 'b', category: 'Груди' }]]);
    const sessions = [{ id: 'a', date: '2026-11-03', status: 'done' }, { id: 'c', date: '2026-11-10', status: 'done' }, { id: 'x', date: '2026-11-12', status: 'skipped' }];
    const S = (sessionId, exerciseId, durationSec, distanceKm, avgHr, zone, done = 1) => ({ sessionId, exerciseId, durationSec, distanceKm, avgHr, zone, done });
    const sets = [S('a', 't', 1200, 3, 130, 2), S('c', 't', 600, 1.5, 160, null), S('c', 'b', null, null, null, null), S('x', 't', 1800, 5, 140, 2), S('a', 't', 600, 1, 120, 1, 0)];
    const C = cardioSummary({ sets, sessions, exMap, from: '2026-11-01', to: '2026-11-30', hrmax: 180 });
    expect(C.sessions).toBe(2);
    expect(C.minutes).toBe(30);
    expect(C.km).toBe(4.5);
    expect(C.avgHr).toBe(Math.round((130 * 20 + 160 * 10) / 30));
    expect(C.zones).toEqual([0, 20, 0, 10, 0]); // 160/180 = 89 % → зона 4
    expect(C.byEx[0]).toMatchObject({ exerciseId: 't', sets: 2, minutes: 30 });
  });
});
