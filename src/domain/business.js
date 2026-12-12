// Пословни дио: упити (будући клијенти), поруке клијентима и мјесечни приходи.
// Без базе и интерфејса — лако се тестира.
import { addMonths, addDays, isValidDate } from '../lib/util.js';

/* ---------------- упити ---------------- */
export const LEAD_STATUS = {
  new: ['Нови упит', 'accent'],
  contacted: ['Јавио сам се', 'warn'],
  sent: ['Послао детаље', 'warn'],
  consult: ['Консултација', 'warn'],
  client: ['Постао клијент ✓', 'ok'],
  lost: ['Одустао', 'muted'],
};
export const LEAD_ORDER = ['new', 'contacted', 'sent', 'consult', 'client', 'lost'];
export const LEAD_OPEN = ['new', 'contacted', 'sent', 'consult'];
export const LEAD_SOURCES = { instagram: 'Instagram', preporuka: 'Препорука', teretana: 'У теретани', tiktok: 'TikTok', drugo: 'Друго' };

export function validateLead(l) {
  const e = {};
  if (!l.name || !String(l.name).trim()) e.name = 'Унесите име (или Instagram профил).';
  if (!LEAD_STATUS[l.status]) e.status = 'Непознат статус.';
  if (l.nextDate && !isValidDate(l.nextDate)) e.nextDate = 'Неисправан датум.';
  return e;
}

/** Преглед упита: по статусу, коме се треба јавити (данас или раније) и колико их постаје клијент */
export function leadSummary(leads, today) {
  const live = leads.filter((l) => !l.deleted);
  const by = Object.fromEntries(LEAD_ORDER.map((k) => [k, 0]));
  for (const l of live) by[l.status] = (by[l.status] || 0) + 1;
  const due = live.filter((l) => LEAD_OPEN.includes(l.status) && (l.status === 'new' || (l.nextDate && l.nextDate <= today)))
    .sort((a, b) => (a.nextDate || a.createdAt || '').localeCompare(b.nextDate || b.createdAt || ''));
  const closed = by.client + by.lost;
  return { by, open: LEAD_OPEN.reduce((a, k) => a + by[k], 0), due, conversion: closed ? Math.round((by.client / closed) * 100) : null };
}

/* ---------------- поруке ---------------- */
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
/** Ћирилица → латиница (поруке се шаљу латиницом) */
export function toLatin(s) {
  return String(s || '').replace(/[Ѐ-ӿ]/g, (ch) => {
    const lo = ch.toLowerCase(), t = CYR[lo];
    if (t === undefined) return ch;
    return ch === lo ? t : t[0].toUpperCase() + t.slice(1);
  });
}

/** Телефон у међународном облику само са цифрама (нпр. „065/123-456“ + 387 → „38765123456“); null ако није број */
export function phoneDigits(phone, countryCode = '387') {
  let d = String(phone || '').trim();
  if (!d) return null;
  const plus = d.startsWith('+');
  d = d.replace(/\D/g, '');
  if (!d) return null;
  if (plus) return d.length >= 8 ? d : null;
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = String(countryCode).replace(/\D/g, '') + d.slice(1);
  else if (d.length <= 9) d = String(countryCode).replace(/\D/g, '') + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
}

export const waLink = (digits, text) => `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
export const viberLink = (digits) => `viber://chat?number=%2B${digits}`;
export const smsLink = (digits, text) => `sms:+${digits}?&body=${encodeURIComponent(text)}`;

const d2 = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.` : '');
const DAY = ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'];
const dayName = (iso) => { const [y, m, d] = iso.split('-').map(Number); return DAY[new Date(y, m - 1, d).getDay()]; };

/** Шаблони порука (латиница, тренер их може измијенити прије слања) */
export const MSG = {
  expiring: { label: 'Чланарина истиче', text: (x) => `Zdravo ${x.ime}, članarina ti ističe ${d2(x.to)} Javi mi kad ti odgovara da produžimo. 💪` },
  expired: { label: 'Чланарина истекла', text: (x) => `Zdravo ${x.ime}, članarina ti je istekla ${d2(x.to)} Ako nastavljamo, javi mi da produžimo i dogovorimo termine. 💪` },
  session: { label: 'Подсјетник за термин', text: (x) => `Zdravo ${x.ime}, podsjetnik: trening ${x.date ? dayName(x.date) + ' ' + d2(x.date) : ''}${x.time ? ' u ' + x.time : ''}. Vidimo se! 💪` },
  inactive: { label: 'Дуго није тренирао', text: (x) => `Zdravo ${x.ime}, nismo se vidjeli ${x.days} dana. Kako si? Kad ti odgovara sljedeći trening? 💪` },
  checkin: { label: 'Провјера (check-in)', text: (x) => `Zdravo ${x.ime}, kako ide ova sedmica? Javi mi kilažu, san i kako se osjećaš, da prilagodimo plan. 💪` },
  lead: { label: 'Одговор на упит', text: (x) => `Zdravo ${x.ime}, hvala na poruci! Radim individualne treninge uz praćenje svake serije i napretka u aplikaciji, plan ishrane (i posni) i mjesečni izvještaj. Kad ti odgovara da se čujemo 5 minuta da vidimo tvoj cilj?` },
  free: { label: 'Слободна порука', text: (x) => `Zdravo ${x.ime}, ` },
};

/* ---------------- приходи ---------------- */
/**
 * Приходи за мјесец `month` (yyyy-mm): уплате чланарина и пакета по датуму уплате, по начину
 * плаћања, поређење са претходним мјесецом и ко касни (истекла чланарина).
 */
export function monthIncome({ payments, packages, month, membership = [] }) {
  const inMonth = (d) => d && d.slice(0, 7) === month;
  const prevM = addMonths(month + '-01', -1).slice(0, 7);
  const items = [
    ...payments.filter((p) => !p.deleted && p.amount > 0 && inMonth(p.paidDate)).map((p) => ({ kind: 'clanarina', date: p.paidDate, clientId: p.clientId, amount: p.amount, method: p.method || 'other', ref: p })),
    ...packages.filter((p) => !p.deleted && p.price > 0 && inMonth(p.paidDate || p.startDate)).map((p) => ({ kind: 'paket', date: p.paidDate || p.startDate, clientId: p.clientId, amount: p.price, method: p.method || 'other', ref: p })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const total = items.reduce((a, x) => a + x.amount, 0);
  const prev = payments.filter((p) => !p.deleted && p.amount > 0 && p.paidDate?.slice(0, 7) === prevM).reduce((a, p) => a + p.amount, 0)
    + packages.filter((p) => !p.deleted && p.price > 0 && (p.paidDate || p.startDate)?.slice(0, 7) === prevM).reduce((a, p) => a + p.price, 0);
  const byMethod = {};
  for (const x of items) byMethod[x.method] = (byMethod[x.method] || 0) + x.amount;
  const late = membership.filter((r) => r.s.state === 'expired').sort((a, b) => a.s.to.localeCompare(b.s.to));
  const paidIds = new Set(items.map((x) => x.clientId));
  return { month, items, total, prev, diff: total - prev, byMethod, late, payers: paidIds.size, lastDay: addDays(addMonths(month + '-01', 1), -1) };
}
