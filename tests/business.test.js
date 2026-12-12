import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { toLatin, phoneDigits, waLink, MSG, leadSummary, validateLead, monthIncome } from '../src/domain/business.js';
import { cardData, cardName } from '../src/domain/card.js';
import { validateBackup, FORMAT } from '../src/io/backup.js';

describe('посао', () => {
  it('ћирилица у латиницу и телефон у међународни облик', () => {
    expect(toLatin('Џон Љубић Њега Ђорђе')).toBe('Džon Ljubić Njega Đorđe');
    expect(phoneDigits('065/123-456')).toBe('38765123456');
    expect(phoneDigits('065 123 456', '381')).toBe('38165123456');
    expect(phoneDigits('+382 67 123 456')).toBe('38267123456');
    expect(phoneDigits('00387 65 123 456')).toBe('38765123456');
    expect(phoneDigits('abc')).toBe(null);
    expect(waLink('38765123456', 'Zdravo Ana')).toBe('https://wa.me/38765123456?text=Zdravo%20Ana');
    expect(MSG.expiring.text({ ime: 'Ana', to: '2026-12-15' })).toContain('15.12.');
    expect(MSG.session.text({ ime: 'Ana', date: '2026-12-14', time: '18:00' })).toContain('ponedjeljak 14.12. u 18:00');
  });
  it('упити: коме се јавити и проценат клијената', () => {
    const L = [
      { id: '1', name: 'А', status: 'new', createdAt: '2026-12-01' },
      { id: '2', name: 'Б', status: 'sent', nextDate: '2026-12-10' },
      { id: '3', name: 'В', status: 'consult', nextDate: '2026-12-20' },
      { id: '4', name: 'Г', status: 'client' },
      { id: '5', name: 'Д', status: 'lost' },
      { id: '6', name: 'Ђ', status: 'new', deleted: 1 },
    ];
    const S = leadSummary(L, '2026-12-12');
    expect(S.open).toBe(3);
    expect(S.due.map((l) => l.id).sort()).toEqual(['1', '2']);
    expect(S.conversion).toBe(50);
    expect(validateLead({ name: ' ', status: 'new' }).name).toBeTruthy();
    expect(validateLead({ name: 'X', status: 'xx' }).status).toBeTruthy();
  });
  it('приходи у мјесецу, поређење и ко касни', () => {
    const payments = [
      { clientId: 'a', paidDate: '2026-12-03', amount: 40, method: 'cash' },
      { clientId: 'b', paidDate: '2026-12-05', amount: 40, method: 'bank' },
      { clientId: 'a', paidDate: '2026-11-03', amount: 40, method: 'cash' },
      { clientId: 'c', paidDate: '2026-12-06', amount: 40, deleted: 1 },
    ];
    const packages = [{ clientId: 'c', paidDate: '2026-12-08', price: 100 }];
    const R = monthIncome({ payments, packages, month: '2026-12', membership: [{ c: { id: 'd' }, s: { state: 'expired', to: '2026-11-30' } }, { c: { id: 'e' }, s: { state: 'active' } }] });
    expect(R.total).toBe(180);
    expect(R.prev).toBe(40);
    expect(R.diff).toBe(140);
    expect(R.byMethod).toEqual({ cash: 40, bank: 40, other: 100 });
    expect(R.late.length).toBe(1);
    expect(R.payers).toBe(3);
  });
  it('картица напретка: помаци на вјежбама и маса', () => {
    const exMap = new Map([['e1', { name: 'Чучањ', type: 'load' }], ['e2', { name: 'Згиб', type: 'bw' }]]);
    const sessions = [{ id: 's1', date: '2026-11-01', status: 'done' }, { id: 's2', date: '2026-12-01', status: 'done' }];
    const sets = [
      { sessionId: 's1', exerciseId: 'e1', weightKg: 60, done: 1 }, { sessionId: 's2', exerciseId: 'e1', weightKg: 80, done: 1 },
      { sessionId: 's2', exerciseId: 'e1', weightKg: 100, done: 0 }, { sessionId: 's2', exerciseId: 'e2', weightKg: 10, done: 1 },
    ];
    const D = cardData({ sets, sessions, exMap, from: '2026-10-20', to: '2026-12-12' });
    expect(D.lifts).toEqual([expect.objectContaining({ name: 'Чучањ', from: 60, to: 80, gain: 20 })]);
    expect(D.sessionsDone).toBe(2);
    expect(cardName({ firstName: 'Ана', lastName: 'Петровић' }, 'initials')).toBe('А. П.');
    expect(cardName({ firstName: 'Ана' }, 'none')).toBe('');
  });
  it('стара копија (формат 4) добија празну табелу упита', () => {
    const v = validateBackup({ format: FORMAT, formatVersion: 4, data: {} });
    expect(v.ok).toBe(true);
    expect(v.backup.formatVersion).toBe(5);
    expect(v.backup.data.leads).toEqual([]);
  });
});

import { progression, stepKg, stepClass } from '../src/domain/progression.js';
import { howTo } from '../src/domain/howto.js';
import { validateExercise } from '../src/domain/rules.js';
describe('прогресија и видео', () => {
  const S = (n, o) => Array.from({ length: n }, () => ({ done: 1, ...o }));
  const bench = { type: 'load', muscle: 'Груди', muscles2: ['Трицепс', 'Предње раме'] };
  const squat = { type: 'load', muscle: 'Предња ложа', muscles2: ['Глутеус'] };
  const ext = { type: 'load', muscle: 'Предња ложа', muscles2: [] };
  const curl = { type: 'load', muscle: 'Бицепс', muscles2: [] };
  it('корак по мишићној групи (ACSM 2–10 %, NSCA)', () => {
    expect(stepClass(squat)).toBe('lowerBig');
    expect(stepClass(ext)).toBe('lowerSmall');
    expect(stepClass(bench)).toBe('upperBig');
    expect(stepClass(curl)).toBe('upperSmall');
    expect(stepClass({ type: 'load', muscle: 'Листови', muscles2: ['Глутеус'] })).toBe('lowerSmall');
    expect(stepKg(squat, 100)).toBe(5);
    expect(stepKg(squat, 40)).toBe(2.5);
    expect(stepKg(bench, 60)).toBe(2.5);
    expect(stepKg(bench, 30)).toBe(1.25);
    expect(stepKg(curl, 12)).toBe(1);
    expect(stepKg(curl, 40)).toBe(2);
    expect(stepKg(curl, 6)).toBe(1); // најмањи корак (тег/бучица), иако је то > 10 %
    expect(stepKg(squat, 30)).toBe(2.5);
    expect(stepKg({ ...curl, progStep: 2 }, 12)).toBe(2);
    const p = (ex, kg, o) => progression(ex, S(3, { reps: 8, planReps: 8, weightKg: kg }), o);
    expect(p(squat, 100)).toMatchObject({ dir: 'up', to: 105 });
    expect(p(bench, 60)).toMatchObject({ dir: 'up', to: 62.5 });
    expect(p(curl, 12)).toMatchObject({ dir: 'up', to: 13 });
  });
  it('RPE: претешко → исто, лако → двоструки корак', () => {
    const hit = S(3, { reps: 8, planReps: 8, weightKg: 60 });
    expect(progression(bench, hit, { rpe: 9 })).toMatchObject({ dir: 'hold', to: 60 });
    expect(progression(bench, hit, { rpe: 6 })).toMatchObject({ dir: 'up', to: 62.5 + 2.5 });
    expect(progression(bench, hit, { rpe: 7 })).toMatchObject({ dir: 'up', to: 62.5 });
  });
  it('двострука прогресија у опсегу 8–12', () => {
    const r = { ...bench, repMin: 8, repMax: 12 };
    expect(progression(r, S(3, { reps: 9, weightKg: 60 }))).toMatchObject({ dir: 'reps', to: 60, reps: 10 });
    expect(progression(r, [...S(2, { reps: 12, weightKg: 60 }), { done: 1, reps: 11, weightKg: 60 }])).toMatchObject({ dir: 'reps', reps: 12 });
    expect(progression(r, S(3, { reps: 12, weightKg: 60 }))).toMatchObject({ dir: 'up', to: 62.5, reps: 8 });
    expect(progression(r, S(3, { reps: 7, weightKg: 60 }))).toMatchObject({ dir: 'hold', to: 60, reps: 8 });
  });
  it('застој два пута заредом → −10 %; ост. врсте', () => {
    const miss = S(3, { reps: 6, planReps: 8, weightKg: 100 });
    expect(progression(squat, miss, { prev2Sets: miss })).toMatchObject({ dir: 'down', to: 90 });
    expect(progression(squat, miss)).toMatchObject({ dir: 'hold', to: 100 });
    expect(progression({ type: 'bw' }, S(2, { reps: 10 }))).toMatchObject({ dir: 'reps', to: 11 });
    expect(progression({ type: 'time' }, S(1, { durationSec: 45, planDurationSec: 45 }))).toMatchObject({ dir: 'up', to: 50 });
    expect(progression({ type: 'time' }, S(1, { durationSec: 120 }))).toMatchObject({ to: 130 });
    expect(progression(bench, [...S(2, { reps: 8, weightKg: 60 }), { done: 0 }]).reason).toBe('урађено 2 од 3 серије');
    expect(progression(bench, [])).toBe(null);
    expect(validateExercise({ name: 'X', type: 'load', repMin: 12, repMax: 8 }).repMin).toBeTruthy();
    expect(validateExercise({ name: 'X', type: 'load', repMin: 8, repMax: 12, progStep: 1.25 })).toEqual({});
  });
  it('линк „Како се изводи“', () => {
    expect(howTo({ name: 'Чучањ са шипком' }).url).toBe('https://www.youtube.com/results?search_query=' + encodeURIComponent('Čučanj sa šipkom tehnika izvođenja'));
    expect(howTo({ name: 'X', videoUrl: 'https://youtu.be/abc' })).toEqual({ url: 'https://youtu.be/abc', own: true });
    expect(howTo({ name: 'X', videoUrl: 'javascript:alert(1)' }).own).toBe(false);
    expect(validateExercise({ name: 'X', type: 'load', videoUrl: 'javascript:alert(1)' }).videoUrl).toBeTruthy();
    expect(validateExercise({ name: 'X', type: 'load', videoUrl: 'https://youtu.be/abc' }).videoUrl).toBeUndefined();
  });
});
