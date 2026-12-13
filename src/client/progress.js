// „Мој тренинг“ — напредак: „прошли пут“ уз серије, лични рекорди, расположење вјеверице и
// сезонске одјеће. Само рачун (без приказа), да се може тестирати.
import { fmtNum, addDays } from '../lib/util.js';

const mmss = (sec) => { const s = Math.round(Number(sec) || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Стварно урађено (или план кад није уписано) */
export function setVals(x) {
  return {
    reps: num(x.reps ?? x.planReps),
    kg: num(x.weightKg ?? x.planWeightKg),
    sec: num(x.durationSec ?? x.planDurationSec),
    km: num(x.distanceKm ?? x.planDistanceKm),
  };
}
export const kindOf = (ex) => (ex?.category === 'Кардио' ? 'cardio' : ex?.type === 'time' ? 'time' : ex?.type === 'bw' ? 'bw' : 'load');

/** Кратак текст серије: „12 × 25 kg“, „0:45“, „15:00 · 2 km“ */
export function setText(ex, x) {
  const v = setVals(x), k = kindOf(ex);
  if (k === 'cardio') return [v.sec ? mmss(v.sec) : '', v.km ? fmtNum(v.km) + ' km' : ''].filter(Boolean).join(' · ');
  if (k === 'time') return [v.sec ? mmss(v.sec) : '', v.kg ? fmtNum(v.kg) + ' kg' : ''].filter(Boolean).join(' · ');
  if (k === 'bw') return v.reps ? `${v.reps} пон.${v.kg ? ' + ' + fmtNum(v.kg) + ' kg' : ''}` : '';
  return v.reps ? `${v.reps} × ${v.kg ? fmtNum(v.kg) + ' kg' : 'без тега'}` : '';
}

/** Урађене серије ове вјежбе са посљедњег ранијег тренинга (по датуму) */
export function prevSets(D, sid, exerciseId) {
  const cur = D.sessions.find((s) => s.id === sid);
  if (!cur || !exerciseId) return null;
  const before = D.sessions
    .filter((s) => s.id !== sid && (s.date < cur.date || (s.date === cur.date && (s.time || '') < (cur.time || ''))))
    .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  for (const s of before) {
    const seIds = new Set(D.ses.filter((e) => e.sessionId === s.id && e.exerciseId === exerciseId).map((e) => e.id));
    if (!seIds.size) continue;
    const sets = D.sets.filter((x) => seIds.has(x.sessionExerciseId) && x.done).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    if (sets.length) return { date: s.date, sets };
  }
  return null;
}

/** Мјера за рекорд: већа је боља. load/bw: kg (па понављања); time: трајање; cardio: km (па трајање) */
export function score(ex, x) {
  const v = setVals(x), k = kindOf(ex);
  if (k === 'load') return v.kg > 0 && v.reps > 0 ? v.kg * 1000 + v.reps : null;
  if (k === 'bw') return v.reps > 0 ? (v.kg || 0) * 1000 + v.reps : null;
  if (k === 'time') return v.sec > 0 ? (v.kg || 0) * 100000 + v.sec : null;
  return v.km > 0 ? v.km * 100000 + (v.sec || 0) : null;
}

/** Најбоља урађена серија по вјежби: Map(exerciseId → { x, score, date, sid }); skipSid = без тог тренинга */
export function bests(D, skipSid = null) {
  const seMap = new Map(D.ses.map((e) => [e.id, e])), sDate = new Map(D.sessions.map((s) => [s.id, s.date]));
  const out = new Map();
  for (const x of D.sets) {
    if (!x.done) continue;
    const se = seMap.get(x.sessionExerciseId); if (!se || !sDate.has(se.sessionId) || se.sessionId === skipSid) continue;
    const ex = D.ex.get(se.exerciseId); if (!ex) continue;
    const sc = score(ex, x); if (sc === null) continue;
    const cur = out.get(se.exerciseId), date = sDate.get(se.sessionId);
    if (!cur || sc > cur.score || (sc === cur.score && date < cur.date)) out.set(se.exerciseId, { x, score: sc, date, sid: se.sessionId, ex });
  }
  return out;
}

/** Да ли је ова серија нови лични рекорд — боља од свега са других тренинга (прва икад се не рачуна) */
export function isRecord(D, exerciseId, x, sid) {
  const ex = D.ex.get(exerciseId); if (!ex) return false;
  const sc = score(ex, x); if (sc === null) return false;
  const prev = bests(D, sid).get(exerciseId);
  return !!prev && sc > prev.score;
}

/** Листа рекорда за профил (најновији први); fresh = у посљедњих 7 дана */
export function recordList(D, t) {
  const list = [...bests(D).values()].map((b) => ({ name: b.ex.name, text: setText(b.ex, b.x), date: b.date, fresh: b.date >= addDays(t, -7), exId: b.ex.id }));
  return list.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'sr'));
}

/** Расположење вјеверице: happy (тренирала данас), sleepy (7+ дана ништа), иначе '' */
export function squirrelMood(sessions, t) {
  const done = sessions.filter((s) => s.status === 'done').map((s) => (s.clientDoneAt || '').slice(0, 10) || s.date).sort();
  if (!sessions.length) return '';
  const last = done[done.length - 1];
  if (last && last >= t) return 'happy';
  if (!last || last < addDays(t, -7)) return 'sleepy';
  return '';
}

/** Сезонске одјеће по датуму: santa (15.12–7.1), mart8 (8.3), love (14.2), sun (21.6–31.8), bday (рођендан) */
export function seasonOf(t, birthDate) {
  const md = t.slice(5), out = [];
  if (md >= '12-15' || md <= '01-07') out.push('santa');
  if (md === '03-08') out.push('mart8');
  if (md === '02-14') out.push('love');
  if (md >= '06-21' && md <= '08-31') out.push('sun');
  if (/^\d{4}-\d{2}-\d{2}$/.test(birthDate || '') && birthDate.slice(5) === md) out.push('bday');
  return out;
}
