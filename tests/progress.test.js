import { describe, it, expect } from 'vitest';
import { setText, prevSets, isRecord, recordList, squirrelMood, seasonOf } from '../src/client/progress.js';

const ex = new Map([['e1', { id: 'e1', name: 'Чучањ', type: 'load' }], ['e2', { id: 'e2', name: 'Планк', type: 'time' }]]);
const D = {
  ex,
  sessions: [
    { id: 'a', date: '2026-12-01', status: 'done' },
    { id: 'b', date: '2026-12-05', status: 'done' },
    { id: 'c', date: '2026-12-10', status: 'planned' },
  ],
  ses: [
    { id: 'ae', sessionId: 'a', exerciseId: 'e1' }, { id: 'be', sessionId: 'b', exerciseId: 'e1' },
    { id: 'ce', sessionId: 'c', exerciseId: 'e1' }, { id: 'bp', sessionId: 'b', exerciseId: 'e2' },
  ],
  sets: [
    { id: 'a1', sessionExerciseId: 'ae', position: 0, done: 1, reps: 10, weightKg: 20 },
    { id: 'b1', sessionExerciseId: 'be', position: 0, done: 1, reps: 10, weightKg: 22.5 },
    { id: 'b2', sessionExerciseId: 'be', position: 1, done: 1, reps: 8, weightKg: 22.5 },
    { id: 'c1', sessionExerciseId: 'ce', position: 0, done: 0, planReps: 10, planWeightKg: 25 },
    { id: 'p1', sessionExerciseId: 'bp', position: 0, done: 1, durationSec: 45 },
  ],
};

describe('прошли пут и рекорди', () => {
  it('текст серије', () => {
    expect(setText(ex.get('e1'), { reps: 10, weightKg: 22.5 })).toBe('10 × 22,5 kg');
    expect(setText(ex.get('e2'), { durationSec: 45 })).toBe('0:45');
  });
  it('прошли пут = посљедњи ранији тренинг са том вјежбом', () => {
    const p = prevSets(D, 'c', 'e1');
    expect(p.date).toBe('2026-12-05');
    expect(p.sets.map((x) => x.id)).toEqual(['b1', 'b2']);
    expect(prevSets(D, 'a', 'e1')).toBe(null);
  });
  it('рекорд само кад је боље од свих ранијих тренинга', () => {
    const c1 = { ...D.sets[3], done: 1, reps: 10, weightKg: 25 };
    const D2 = { ...D, sets: D.sets.map((x) => (x.id === 'c1' ? c1 : x)) };
    expect(isRecord(D2, 'e1', c1, 'c')).toBe(true);
    expect(isRecord(D2, 'e1', { ...c1, weightKg: 22.5, reps: 10 }, 'c')).toBe(false);
    // прва икад није рекорд
    expect(isRecord(D2, 'e2', { id: 'z', done: 1, durationSec: 90 }, 'c')).toBe(true);
    expect(isRecord({ ...D2, sets: [] }, 'e1', c1, 'c')).toBe(false);
  });
  it('листа рекорда', () => {
    const l = recordList(D, '2026-12-10');
    expect(l.find((r) => r.name === 'Чучањ')).toMatchObject({ text: '10 × 22,5 kg', date: '2026-12-05', fresh: true });
  });
});

describe('вјеверица', () => {
  it('расположење', () => {
    expect(squirrelMood([{ status: 'done', date: '2026-12-13' }], '2026-12-13')).toBe('happy');
    expect(squirrelMood([{ status: 'done', date: '2026-12-01' }], '2026-12-13')).toBe('sleepy');
    expect(squirrelMood([{ status: 'done', date: '2026-12-10' }], '2026-12-13')).toBe('');
    expect(squirrelMood([], '2026-12-13')).toBe('');
  });
  it('сезоне', () => {
    expect(seasonOf('2026-12-13', null)).toEqual([]);
    expect(seasonOf('2026-12-24', null)).toEqual(['santa']);
    expect(seasonOf('2027-01-03', null)).toEqual(['santa']);
    expect(seasonOf('2027-03-08', '1994-03-08')).toEqual(['mart8', 'bday']);
    expect(seasonOf('2027-07-15', null)).toEqual(['sun']);
  });
});
