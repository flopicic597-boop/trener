// „Вјеверица“ (укључује тренер у профилу клијента → Приступ): у апликацији „Мој тренинг“
// сваки урађена серија = мали љешник, а комплетно урађен тренинг (све серије) = велики љешник.
// Клијент их на крају тренинга сакупи и пошаље тренеру (поље clientNuts у тренингу).
// Ту су и биљешке клијента по вјежби (clientExNotes: { idВјежбеУТренингу: текст }).

export const NUT_MAX = 500;
export const EXNOTE_MAX = 500;
export const EXNOTES_MAX = 60;

/** Сакупљено за тренинг: { s: урађених серија, b: 1 ако је урађена свака серија } */
export function countNuts(sets) {
  const live = (sets || []).filter((x) => !x.deleted);
  const s = live.filter((x) => x.done).length;
  return { s, b: live.length > 0 && s === live.length ? 1 : 0 };
}

/** Провјера/чишћење онога што стиже са телефона; null = неисправно или празно */
export function cleanNuts(v) {
  if (!v || typeof v !== 'object') return null;
  const s = Number(v.s), b = Number(v.b);
  if (!Number.isInteger(s) || s < 0 || s > NUT_MAX || !(b === 0 || b === 1)) return null;
  return { s, b };
}

export function cleanExNotes(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [k, t] of Object.entries(v).slice(0, EXNOTES_MAX)) {
    if (typeof k !== 'string' || k.length > 80 || typeof t !== 'string') continue;
    const s = t.trim().slice(0, EXNOTE_MAX);
    if (s) out[k] = s;
  }
  return Object.keys(out).length ? out : null;
}

/** Укупно сакупљено (само потврђени тренинзи) */
export function nutTotals(sessions) {
  let s = 0, b = 0, n = 0;
  for (const x of sessions || []) {
    if (x.deleted || x.status !== 'done') continue;
    const v = cleanNuts(x.clientNuts);
    if (!v) continue;
    s += v.s; b += v.b; n++;
  }
  return { s, b, sessions: n };
}

/** Мали/велики љешник — правилна множина за српски/црногорски */
export function nutWord(n, big = false) {
  const m10 = n % 10, m100 = n % 100;
  const one = m10 === 1 && m100 !== 11, few = m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14);
  if (big) return one ? 'велики љешник' : few ? 'велика љешника' : 'великих љешника';
  return one ? 'љешник' : few ? 'љешника' : 'љешника';
}

/** Упитник са телефона (расположење 1–5, сан 0–24 h, тјелесна маса 20–400 kg); '' = исправно */
export function validateClientCheckin(s) {
  const has = (v) => v !== null && v !== undefined;
  if (has(s.mood) && !(Number.isInteger(s.mood) && s.mood >= 1 && s.mood <= 5)) return 'Расположење: 1 до 5.';
  if (has(s.sleep) && !(typeof s.sleep === 'number' && s.sleep >= 0 && s.sleep <= 24)) return 'Сан: 0 до 24 сата.';
  if (has(s.bodyWeightKg) && !(typeof s.bodyWeightKg === 'number' && s.bodyWeightKg >= 20 && s.bodyWeightKg <= 400)) return 'Тјелесна маса: 20 до 400 kg.';
  if (has(s.clientEasy) && s.clientEasy !== 0 && s.clientEasy !== 1) return 'Лакши дан: 0 или 1.';
  if (has(s.clientCycle) && !(typeof s.clientCycle === 'string' && /^([mfolp]|preg([0-9]|[1-3][0-9]|4[0-4]))$/.test(s.clientCycle))) return 'Фаза циклуса није исправна.';
  return '';
}

/* ---------------- вјеверица расте и награда од тренера ---------------- */
/** Бодови: мали љешник = 1, велики = 5 */
export const BIG_NUT = 5;
export const nutPoints = (t) => (t ? t.s + BIG_NUT * t.b : 0);

/** Ствари које вјеверица добија (сваких 50 бодова) */
export const SQ_ITEMS = [
  { at: 50, key: 'scarf', name: 'шал' },
  { at: 100, key: 'hat', name: 'капа' },
  { at: 150, key: 'glasses', name: 'наочаре' },
  { at: 200, key: 'house', name: 'кућица на дрвету' },
  { at: 300, key: 'crown', name: 'круна' },
];
export function squirrelLevel(points) {
  const have = SQ_ITEMS.filter((x) => points >= x.at);
  const next = SQ_ITEMS.find((x) => points < x.at) || null;
  return { have: have.map((x) => x.key), names: have.map((x) => x.name), next, left: next ? next.at - points : 0 };
}

/** Награда: { text, n (колико бодова), from (бодови кад је постављена), setAt } */
export function cleanGoal(g) {
  if (!g || typeof g !== 'object') return null;
  const text = String(g.text || '').trim().slice(0, 120), n = Number(g.n), from = Number(g.from) || 0;
  if (!text || !Number.isInteger(n) || n < 1 || n > 10000) return null;
  return { text, n, from: Math.max(0, Math.round(from)), setAt: g.setAt || null };
}
export function goalProgress(goal, points) {
  const g = cleanGoal(goal);
  if (!g) return null;
  const got = Math.max(0, points - g.from);
  return { ...g, got: Math.min(got, g.n), left: Math.max(0, g.n - got), pct: Math.min(100, Math.round((got / g.n) * 100)), won: got >= g.n };
}
