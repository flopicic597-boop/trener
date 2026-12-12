import { describe, it, expect } from 'vitest';
import { inactiveClients, clientConfirmed, backupState } from '../src/domain/today.js';
import { timerView, LEAD_IN } from '../src/ui/timer.js';
import { TAB_GROUPS } from '../src/ui/views/client.js';

const T = '2026-12-12';
const c = (id, startDate = '2026-10-01', extra = {}) => ({ id, firstName: id, lastName: '', startDate, ...extra });
const s = (clientId, date, status, extra = {}) => ({ id: clientId + date + status, clientId, date, status, ...extra });

describe('Данас: клијенти који дуго нису тренирали', () => {
  it('рачуна од посљедњег ЗАВРШЕНОГ тренинга, а прескаче оне са заказаним', () => {
    const clients = [c('a'), c('b'), c('n', '2026-12-08'), c('x', '2026-10-01', { archived: 1 }), c('z')];
    const sessions = [
      s('a', '2026-11-20', 'done'), s('a', '2026-12-05', 'skipped'), // прескочен се не рачуна
      s('b', '2026-11-01', 'done'), s('b', '2026-12-14', 'planned'), // има заказан → не приказује се
      s('z', '2026-12-10', 'done'),
    ];
    const r = inactiveClients(clients, sessions, T);
    expect(r.map((x) => x.c.id)).toEqual(['a']);
    expect(r[0]).toMatchObject({ lastDate: '2026-11-20', days: 22 });
  });
  it('клијент без тренинга се рачуна од почетка, сортирано од најдужег', () => {
    const r = inactiveClients([c('nov', '2026-12-01'), c('star', '2026-09-01')], [], T);
    expect(r.map((x) => [x.c.id, x.lastDate, x.days])).toEqual([['star', null, 102], ['nov', null, 11]]);
  });
});

describe('Данас: потврде клијената', () => {
  it('само посљедњих 7 дана, најновије прво', () => {
    const r = clientConfirmed([s('a', '2026-12-01', 'done', { clientDoneAt: '2026-12-01T10:00:00Z' }), s('b', '2026-12-10', 'done', { clientDoneAt: '2026-12-10T10:00:00Z' }), s('c', '2026-12-11', 'done', { clientDoneAt: '2026-12-11T09:00:00Z' }), s('d', '2026-12-11', 'done')], T);
    expect(r.map((x) => x.clientId)).toEqual(['c', 'b']);
  });
});

describe('Подсјетник за резервну копију', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  it('никад или 7+ дана → подсјети', () => {
    expect(backupState(null, now)).toEqual({ due: true, days: null, syncOk: false });
    expect(backupState('2026-12-04T12:00:00Z', now)).toMatchObject({ due: true, days: 8 });
    expect(backupState('2026-12-09T12:00:00Z', now)).toMatchObject({ due: false, days: 3 });
  });
  it('аутоматски пренос који ради замјењује подсјетник; пренос са грешком или стар — не', () => {
    expect(backupState(null, now, { configured: true, last: '2026-12-12T08:00:00Z' })).toMatchObject({ due: false, syncOk: true });
    expect(backupState(null, now, { configured: true, last: '2026-12-12T08:00:00Z', error: 'x' }).due).toBe(true);
    expect(backupState(null, now, { configured: true, last: '2026-12-05T08:00:00Z' }).due).toBe(true);
  });
});

describe('Штоперица', () => {
  const t0 = 1_000_000;
  it('пауза одбројава и прелази у „готово“', () => {
    const t = { mode: 'rest', end: t0 + 90_000 };
    expect(timerView(t, t0)).toMatchObject({ phase: 'run', shown: 90 });
    expect(timerView(t, t0 + 89_500)).toMatchObject({ phase: 'run', shown: 1 });
    expect(timerView(t, t0 + 91_000)).toMatchObject({ phase: 'over', shown: 0 });
  });
  it('планк са планом: креће одмах (без припреме), одбројава; урађено не прелази план', () => {
    const t = { mode: 'down', t0, total: 45 };
    expect(LEAD_IN).toBe(0);
    expect(timerView(t, t0)).toMatchObject({ phase: 'run', shown: 45, elapsed: 0 });
    expect(timerView(t, t0 + (LEAD_IN + 10) * 1000)).toMatchObject({ phase: 'run', shown: 35, elapsed: 10 });
    expect(timerView(t, t0 + (LEAD_IN + 50) * 1000)).toMatchObject({ phase: 'over', shown: 0, elapsed: 45 });
  });
  it('без плана броји навише', () => {
    expect(timerView({ mode: 'up', t0 }, t0 + (LEAD_IN + 72.6) * 1000)).toMatchObject({ phase: 'run', shown: 72, elapsed: 72 });
  });
});

describe('Профил клијента: цјелине картица', () => {
  it('свих 12 картица је тачно у једној цјелини', () => {
    const all = TAB_GROUPS.flatMap(([, t]) => t);
    expect(all.sort()).toEqual(['clanarina', 'istorija', 'karton', 'nalazi', 'napredak', 'plan', 'pristup', 'programi', 'sastav', 'tijelo', 'trening', 'zdravlje'].sort());
  });
});
