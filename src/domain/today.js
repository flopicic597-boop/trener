// Почетни екран „Данас“: шта тренер треба да види чим отвори апликацију.
import { addDays, daysBetween } from '../lib/util.js';

export const INACTIVE_DAYS = 10; // „дуго није тренирао“ послије толико дана
export const BACKUP_DAYS = 7;    // подсјетник за резервну копију послије толико дана

/**
 * Клијенти који дуго нису тренирали и немају заказан сљедећи тренинг.
 * Рачуна се посљедњи ЗАВРШЕН тренинг; клијент без тренинга се рачуна од датума почетка.
 * @returns [{ c, lastDate, days }] сортирано од најдужег
 */
export function inactiveClients(clients, sessions, today, days = INACTIVE_DAYS) {
  const lastDone = new Map(), hasNext = new Set();
  for (const s of sessions) {
    if (s.status === 'done' && s.date <= today && (!lastDone.has(s.clientId) || s.date > lastDone.get(s.clientId))) lastDone.set(s.clientId, s.date);
    if (s.date >= today && (s.status === 'planned' || s.status === 'active')) hasNext.add(s.clientId);
  }
  const out = [];
  for (const c of clients) {
    if (c.archived || hasNext.has(c.id)) continue;
    const lastDate = lastDone.get(c.id) || null;
    const from = lastDate || c.startDate;
    if (!from || from > today) continue;
    const d = daysBetween(from, today);
    if (d >= days) out.push({ c, lastDate, days: d });
  }
  return out.sort((a, b) => b.days - a.days);
}

/** Тренинзи које је клијент потврдио на телефону у посљедњих `days` дана (најновији први) */
export function clientConfirmed(sessions, today, days = 7) {
  const from = addDays(today, -days);
  return sessions.filter((s) => s.clientDoneAt && s.clientDoneAt.slice(0, 10) >= from).sort((a, b) => b.clientDoneAt.localeCompare(a.clientDoneAt));
}

/**
 * Да ли треба подсјетити на резервну копију.
 * Не треба ако аутоматски пренос (шифровано на сервер) ради и јавио се у посљедња 2 дана.
 * @returns { due, days } — days = null ако копије никад није било
 */
export function backupState(lastBackupIso, nowMs, sync = null, limit = BACKUP_DAYS) {
  const syncOk = !!(sync && sync.configured && !sync.error && sync.last && nowMs - Date.parse(sync.last) < 2 * 864e5);
  const days = lastBackupIso ? Math.floor((nowMs - Date.parse(lastBackupIso)) / 864e5) : null;
  return { due: !syncOk && (days === null || days >= limit), days, syncOk };
}
