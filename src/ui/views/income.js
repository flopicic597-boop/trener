// Приходи по мјесецима: колико је уплаћено, ко је платио и како, поређење са претходним
// мјесецом, ко касни са чланарином (једним кликом порука) и графикон за 12 мјесеци.
import { repo, fullName, initials } from '../core.js';
import { esc, fmtDate, fmtNum, today, addMonths, MONTHS_CAP } from '../../lib/util.js';
import { PAY_METHODS, monthlyIncome } from '../../domain/membership.js';
import { monthIncome } from '../../domain/business.js';
import { allStatuses, statusChip, paymentForm } from './membership.js';
import { barChart, dataTable, chartCard, bindChartToggles } from '../../charts/charts.js';
import { messageDialog } from '../message.js';

const st = { month: null };
const eur = (v) => fmtNum(Math.round(v * 100) / 100) + ' €';
const mLabel = (k) => `${MONTHS_CAP[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}.`;

export async function render(main) {
  const t = today();
  if (!st.month) st.month = t.slice(0, 7);
  const [ms, packages, clients] = await Promise.all([allStatuses(), repo.listPackages(), repo.listClients({ includeArchived: true })]);
  const cmap = new Map(clients.map((c) => [c.id, c]));
  const R = monthIncome({ payments: ms.payments, packages, month: st.month, membership: ms.rows });
  const isNow = st.month === t.slice(0, 7);
  const inc = monthlyIncome(ms.payments, packages, 12, t);
  const MS = ['јан', 'феб', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'нов', 'дец'];
  const incLabel = (k) => MS[Number(k.slice(5)) - 1] + ' ' + k.slice(2, 4);
  const price = ms.opts.membershipPrice;
  const diffPct = R.prev ? Math.round((R.diff / R.prev) * 100) : null;

  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Посао</div><h1>Приходи</h1></div>
      <div class="row"><button class="btn icon" data-m="-1" aria-label="Претходни мјесец">‹</button><button class="btn" data-m="0">${esc(mLabel(st.month))}</button><button class="btn icon" data-m="1" aria-label="Сљедећи мјесец" ${isNow ? 'disabled' : ''}>›</button></div></div>
    <div class="today-stats">
      <div class="card pad"><small>Уплаћено</small><b>${eur(R.total)}</b><span>уплата: ${R.items.length} · клијената: ${R.payers}</span></div>
      <div class="card pad"><small>Претходни мјесец</small><b>${eur(R.prev)}</b><span class="${R.diff > 0 ? 'up' : R.diff < 0 ? 'down' : ''}">${R.diff === 0 ? 'исто' : (R.diff > 0 ? '+' : '−') + eur(Math.abs(R.diff))}${diffPct !== null && R.diff !== 0 ? ` (${diffPct > 0 ? '+' : ''}${diffPct} %)` : ''}</span></div>
      <div class="card pad"><small>Касне са чланарином</small><b>${R.late.length}</b><span>${R.late.length && price ? 'око ' + eur(R.late.length * price) + ' ненаплаћено' : R.late.length ? 'истекла чланарина' : 'нико не касни'}</span></div>
    </div>
    <div class="grid2" style="align-items:start">
      <section class="card"><div class="pad" style="padding-bottom:6px"><h3>Уплате у мјесецу</h3>
        ${Object.keys(R.byMethod).length ? `<div class="chips">${Object.entries(R.byMethod).map(([k, v]) => `<span class="chip">${esc(PAY_METHODS[k] || k)}: <b>&nbsp;${eur(v)}</b></span>`).join('')}</div>` : ''}</div>
        <div class="list">${R.items.length ? R.items.map((x) => { const c = cmap.get(x.clientId); return `<a class="litem" href="#/klijent/${x.clientId}/clanarina"><div class="ava">${esc(c ? initials(c) : '?')}</div><div class="grow"><b>${esc(fullName(c))}</b><small>${fmtDate(x.date)} · ${x.kind === 'paket' ? 'пакет тренинга' : 'чланарина'} · ${esc(PAY_METHODS[x.method] || '')}</small></div><b class="num">${eur(x.amount)}</b></a>`; }).join('') : '<p class="empty">Нема уплата у овом мјесецу.</p>'}</div></section>
      <section class="card"><div class="pad" style="padding-bottom:6px"><h3>Касне (истекла чланарина)</h3><p class="small muted">Једним кликом подсјетник на WhatsApp/Viber, или упишите уплату.</p></div>
        <div class="list">${R.late.length ? R.late.map(({ c, s }) => `<div class="litem" style="cursor:default"><a class="ava" href="#/klijent/${c.id}/clanarina" style="text-decoration:none">${esc(initials(c))}</a><div class="grow"><b>${esc(fullName(c))}</b><small>${statusChip(s)}</small></div>
          <div class="row"><button class="btn sm" data-msg="${c.id}">💬</button><button class="btn sm primary" data-pay="${c.id}">+ Уплата</button></div></div>`).join('') : '<p class="small muted" style="padding:0 18px 14px">Нико не касни. 👍</p>'}</div></section>
    </div>
    ${chartCard('inc12', 'Приход по мјесецима (12 мјесеци, €)', barChart(inc.map((p) => ({ label: incLabel(p.x), value: Math.round(p.y) }))), dataTable(['Мјесец', 'Приход (€)'], inc.map((p) => [incLabel(p.x), fmtNum(p.y)])), `<p class="small muted">Укупно за 12 мјесеци: <b>${eur(inc.reduce((a, p) => a + p.y, 0))}</b> · просјечно мјесечно ${eur(inc.reduce((a, p) => a + p.y, 0) / 12)}.</p>`)}
    <p class="small muted">Уплате се рачунају по датуму уплате (чланарине и пакети тренинга). Уплату уписујете код клијента („Чланарина и пакети“) или дугметом „+ Уплата“.</p>
  </div>`;
  bindChartToggles(main);
  main.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { const n = Number(b.dataset.m); st.month = n === 0 ? t.slice(0, 7) : addMonths(st.month + '-01', n).slice(0, 7); render(main); }));
  const rowOf = (id) => ms.rows.find((r) => r.c.id === id);
  main.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => paymentForm(rowOf(b.dataset.pay).c, null, () => render(main))));
  main.querySelectorAll('[data-msg]').forEach((b) => (b.onclick = () => { const { c, s } = rowOf(b.dataset.msg); messageDialog({ name: c.firstName, phone: c.phone, kinds: ['expired', 'free'], data: { to: s.to }, title: 'Подсјетник за чланарину' }); }));
}
