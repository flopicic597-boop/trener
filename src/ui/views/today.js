// Почетни екран „Данас“: тренинзи данас и сутра, чланарине, клијенти који дуго нису
// тренирали, потврде клијената са телефона и подсјетник за резервну копију.
import { repo, fullName, initials } from '../core.js';
import { esc, today, addDays, fmtDate, fmtDateLong, fmtDateTime, weekStart } from '../../lib/util.js';
import { STATUS } from '../../domain/rules.js';
import { scheduleDialog } from '../dialogs.js';
import { allStatuses, statusChip } from './membership.js';
import { inactiveClients, clientConfirmed, backupState, INACTIVE_DAYS } from '../../domain/today.js';
import * as cloud from '../../sync/auto.js';

const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99');

export async function render(main) {
  const t = today();
  const [clients, sessions, ms, lastBk] = await Promise.all([repo.listClients({ includeArchived: true }), repo.listSessions(), allStatuses(), repo.getMeta('lastBackupAt')]);
  const cmap = new Map(clients.map((c) => [c.id, c]));
  const active = clients.filter((c) => !c.archived);
  const live = sessions.filter((s) => cmap.get(s.clientId) && !cmap.get(s.clientId).archived);
  const todayS = live.filter((s) => s.date === t).sort(byTime);
  const tomorrowS = live.filter((s) => s.date === addDays(t, 1)).sort(byTime);
  const sets = await repo.listSets({ sessionIds: todayS.map((s) => s.id) });
  const cnt = new Map();
  for (const x of sets) { const o = cnt.get(x.sessionId) || { d: 0, n: 0 }; o.n++; if (x.done) o.d++; cnt.set(x.sessionId, o); }
  const memb = ms.rows.filter((r) => r.s.state === 'expired' || r.s.state === 'expiring').sort((a, b) => a.s.to.localeCompare(b.s.to));
  const idle = inactiveClients(active, live, t);
  const conf = clientConfirmed(live, t);
  const wk = weekStart(t);
  const week = live.filter((s) => s.date >= wk && s.date <= addDays(wk, 6));
  const weekDone = week.filter((s) => s.status === 'done').length;
  const bk = backupState(lastBk, Date.now(), cloud.status());

  const sessRow = (s) => {
    const k = cnt.get(s.id);
    return `<a class="litem" href="#/trening/${s.id}">
      <div class="today-time">${esc(s.time || '—')}</div>
      <div class="grow"><b>${esc(fullName(cmap.get(s.clientId)))}</b><small>${esc(s.programName || 'Тренинг без програма')}${k ? ` · серије ${k.d}/${k.n}` : ''}</small></div>
      <span class="chip st-${s.status}">${STATUS[s.status]}</span></a>`;
  };
  const clientRow = (c, right, tab = '') => `<a class="litem" href="#/klijent/${c.id}${tab}"><div class="ava">${esc(initials(c))}</div><div class="grow"><b>${esc(fullName(c))}</b></div><div class="small muted" style="text-align:right">${right}</div></a>`;
  const box = (title, body, extra = '') => `<section class="card"><div class="pad row between" style="padding-bottom:6px"><h3>${title}</h3>${extra}</div><div class="list">${body}</div></section>`;

  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">${esc(fmtDateLong(t))}</div><h1>Данас</h1></div>
      <button class="btn primary big" data-new>+ Закажи тренинг</button></div>

    ${bk.due ? `<div class="banner ${bk.days === null || bk.days >= 14 ? 'bad' : 'warn'}" id="bk-banner"><div style="flex:1"><b>Резервна копија: ${bk.days === null ? 'још никад није направљена' : `прије ${bk.days} дана`}.</b><br><span class="small">Ако се телефон изгуби или поквари, подаци нестају. Сачувајте копију на Drive или у мејл.</span></div><a class="btn primary" href="#/podaci">Направи копију</a></div>` : ''}

    <div class="today-stats">
      <div class="card pad"><small>Данас</small><b>${todayS.length}</b><span>${todayS.length === 1 ? 'тренинг' : 'тренинга'}</span></div>
      <div class="card pad"><small>Ова седмица</small><b>${weekDone}/${week.length}</b><span>завршено</span></div>
      <div class="card pad"><small>Активни клијенти</small><b>${active.length}</b><span>${memb.length ? `чланарина: ${memb.length} ⚠` : 'чланарине у реду'}</span></div>
    </div>

    <div class="grid2" style="align-items:start">
      <div class="stack">
        ${box('Тренинзи данас', todayS.length ? todayS.map(sessRow).join('') : '<p class="empty">Данас нема заказаних тренинга.</p>', '<a class="btn sm" href="#/raspored">Распоред</a>')}
        ${box('Сутра', tomorrowS.length ? tomorrowS.map(sessRow).join('') : '<p class="small muted" style="padding:0 18px 14px">Нема заказаних тренинга.</p>')}
        ${conf.length ? box('Потврдили на телефону', conf.slice(0, 8).map((s) => `<a class="litem" href="#/trening/${s.id}"><div class="grow"><b>📱 ${esc(fullName(cmap.get(s.clientId)))}</b><small>${fmtDate(s.date)} · ${esc(s.programName || 'Тренинг')}${s.clientNote ? ` · „${esc(s.clientNote)}“` : ''}</small></div><span class="small muted">${fmtDateTime(s.clientDoneAt)}</span></a>`).join('')) : ''}
      </div>
      <div class="stack">
        ${box('Чланарине', memb.length ? memb.map((r) => clientRow(r.c, statusChip(r.s), '/clanarina')).join('') : '<p class="small muted" style="padding:0 18px 14px">Све чланарине су у реду.</p>', '<a class="btn sm" href="#/clanarine">Све</a>')}
        ${box(`Дуго нису тренирали (${INACTIVE_DAYS}+ дана)`, idle.length ? idle.slice(0, 10).map((x) => clientRow(x.c, `${x.lastDate ? 'посљедњи ' + fmtDate(x.lastDate) : 'још без тренинга'}<br><b>${x.days} дана</b>`)).join('') : '<p class="small muted" style="padding:0 18px 14px">Сви активни клијенти редовно тренирају или имају заказан тренинг.</p>')}
      </div>
    </div>
    ${!bk.due ? `<p class="small muted">${bk.syncOk ? '☁ Подаци се аутоматски преносе на сервер (шифровано).' : `Резервна копија: ${lastBk ? fmtDateTime(lastBk) : 'никад'}.`}</p>` : ''}
  </div>`;
  main.querySelector('[data-new]').onclick = () => scheduleDialog({ date: t }, (s) => { location.hash = `#/trening/${s.id}`; });
}
