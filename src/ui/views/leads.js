// Упити: будући клијенти (нпр. порука „ПЛАН“ на Instagram-у) — ко се јавио, шта је сљедећи
// корак и кад се треба поново јавити, па претварање у клијента једним кликом.
import { repo, save, toast, openModal, closeModal, confirmDlg } from '../core.js';
import { esc, fmtDate, today, addDays } from '../../lib/util.js';
import { LEAD_STATUS, LEAD_ORDER, LEAD_OPEN, LEAD_SOURCES, leadSummary } from '../../domain/business.js';
import { messageDialog } from '../message.js';
import { clientForm } from './clients.js';

const st = { f: 'open' };
const chip = (s) => `<span class="chip ${LEAD_STATUS[s]?.[1] || ''}">${esc(LEAD_STATUS[s]?.[0] || s)}</span>`;
const NEXT = { new: 'contacted', contacted: 'sent', sent: 'consult' };

export async function render(main) {
  const leads = await repo.listLeads();
  const t = today();
  const S = leadSummary(leads, t);
  const F = [['open', `Отворени (${S.open})`], ['client', `Клијенти (${S.by.client})`], ['lost', `Одустали (${S.by.lost})`], ['all', `Сви (${leads.length})`]];
  const list = leads.filter((l) => st.f === 'all' || (st.f === 'open' ? LEAD_OPEN.includes(l.status) : l.status === st.f))
    .sort((a, b) => LEAD_ORDER.indexOf(a.status) - LEAD_ORDER.indexOf(b.status) || (a.nextDate || '9').localeCompare(b.nextDate || '9'));
  const item = (l) => `<div class="litem" style="cursor:default">
    <div class="grow"><b>${esc(l.name)}</b>
      <small>${chip(l.status)} <span class="chip muted">${esc(LEAD_SOURCES[l.source] || l.source || '')}</span>${l.goal ? ' · ' + esc(l.goal) : ''}</small>
      <small>${l.phone ? '📞 ' + esc(l.phone) : ''}${l.instagram ? ' · IG ' + esc(l.instagram) : ''} · упит ${fmtDate((l.createdAt || '').slice(0, 10))}${l.nextDate && LEAD_OPEN.includes(l.status) ? ` · <b class="${l.nextDate <= t ? 'down' : ''}">јави се ${l.nextDate === t ? 'данас' : fmtDate(l.nextDate)}</b>` : ''}</small>
      ${l.note ? `<small class="muted">${esc(l.note)}</small>` : ''}</div>
    <div class="row lab-acts">
      <button class="btn sm" data-msg="${l.id}">💬 Порука</button>
      ${NEXT[l.status] ? `<button class="btn sm" data-next="${l.id}" title="Сљедећи корак">→ ${esc(LEAD_STATUS[NEXT[l.status]][0])}</button>` : ''}
      ${LEAD_OPEN.includes(l.status) ? `<button class="btn sm primary" data-conv="${l.id}">✓ Постао клијент</button>` : ''}
      ${l.clientId ? `<a class="btn sm" href="#/klijent/${l.clientId}">Отвори клијента</a>` : ''}
      <button class="btn sm ghost" data-edit="${l.id}">Измијени</button></div></div>`;
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Будући клијенти</div><h1>Упити</h1></div><button class="btn primary big" data-new>+ Нови упит</button></div>
    <div class="today-stats">
      <div class="card pad"><small>Отворени</small><b>${S.open}</b><span>у току</span></div>
      <div class="card pad"><small>Јави се данас</small><b>${S.due.length}</b><span>${S.due.length ? 'чекају одговор' : 'све је одговорено'}</span></div>
      <div class="card pad"><small>Постали клијенти</small><b>${S.conversion === null ? '—' : S.conversion + ' %'}</b><span>${S.by.client} од ${S.by.client + S.by.lost} завршених</span></div>
    </div>
    ${S.due.length ? `<section class="card"><div class="pad" style="padding-bottom:6px"><h3>Јави се данас</h3><p class="small muted">Нови упити и они којима је дошао дан за поновно јављање. Брз одговор = више клијената.</p></div><div class="list">${S.due.map(item).join('')}</div></section>` : ''}
    <section class="card"><div class="pad"><div class="seg" style="flex-wrap:wrap">${F.map(([k, v]) => `<button data-f="${k}" class="${st.f === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <div class="list">${list.length ? list.map(item).join('') : `<p class="empty">${leads.length ? 'Нема упита у овој групи.' : 'Још нема упита. Кад вам неко пише (нпр. „ПЛАН“ на Instagram-у), упишите га овдје — да нико не остане без одговора.'}</p>`}</div></section>
    <p class="small muted">Ток: Нови упит → Јавио сам се → Послао детаље → Консултација → Постао клијент. Подаци о упитима остају само код Вас (и у резервној копији).</p>
  </div>`;
  const re = () => render(main);
  const byId = (id) => leads.find((l) => l.id === id);
  main.querySelector('[data-new]').onclick = () => leadForm(null, re);
  main.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { st.f = b.dataset.f; re(); }));
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => leadForm(byId(b.dataset.edit), re)));
  main.querySelectorAll('[data-msg]').forEach((b) => (b.onclick = () => { const l = byId(b.dataset.msg); messageDialog({ name: l.name, phone: l.phone, kinds: ['lead', 'free'], title: 'Одговор на упит' }); }));
  main.querySelectorAll('[data-next]').forEach((b) => (b.onclick = async () => {
    const l = byId(b.dataset.next), ns = NEXT[l.status];
    if (await save(() => repo.saveLead({ id: l.id, status: ns, nextDate: ns === 'consult' ? l.nextDate : addDays(t, 2) }))) { toast(`${l.name}: ${LEAD_STATUS[ns][0]}${ns === 'consult' ? '' : ' · подсјетник за 2 дана'}`); re(); }
  }));
  main.querySelectorAll('[data-conv]').forEach((b) => (b.onclick = () => {
    const l = byId(b.dataset.conv);
    const [firstName, ...rest] = l.name.replace(/^@/, '').split(/\s+/);
    clientForm(null, async (c) => {
      await save(() => repo.saveLead({ id: l.id, status: 'client', clientId: c.id, nextDate: '' }));
      toast(`${l.name} је сада клијент. 🎉`);
      location.hash = `#/klijent/${c.id}`;
    }, { firstName, lastName: rest.join(' '), phone: l.phone || '', goal: l.goal || '', note: [l.note, l.instagram ? 'Instagram: ' + l.instagram : ''].filter(Boolean).join(' · ') });
  }));
}

export function leadForm(lead, onSaved) {
  const l = lead || { name: '', phone: '', instagram: '', source: 'instagram', goal: '', note: '', status: 'new', nextDate: '' };
  let source = l.source || 'instagram', status = l.status || 'new';
  const m = openModal({
    title: lead ? 'Измјена упита' : 'Нови упит',
    body: `<form class="fgrid" id="lf" novalidate>
      <div class="field full"><label for="ln">Име (или Instagram профил) *</label><input id="ln" class="inp" value="${esc(l.name)}" autofocus autocomplete="off"></div>
      <div class="field"><label for="lp">Телефон</label><input id="lp" class="inp" inputmode="tel" value="${esc(l.phone || '')}" placeholder="нпр. 065 123 456"></div>
      <div class="field"><label for="li">Instagram</label><input id="li" class="inp" value="${esc(l.instagram || '')}" placeholder="@profil" autocomplete="off"></div>
      <div class="field full"><span class="lbl">Одакле је дошао</span><div class="chips" id="lsrc">${Object.entries(LEAD_SOURCES).map(([k, v]) => `<button type="button" class="qchip ${k === source ? 'on' : ''}" data-s="${k}">${esc(v)}</button>`).join('')}</div></div>
      <div class="field full"><label for="lg">Циљ</label><input id="lg" class="inp" value="${esc(l.goal || '')}" placeholder="нпр. скинути 8 кг, снага, послије порођаја" autocomplete="off"></div>
      <div class="field full"><span class="lbl">Статус</span><div class="chips" id="lst">${LEAD_ORDER.map((k) => `<button type="button" class="qchip ${k === status ? 'on' : ''}" data-st="${k}">${esc(LEAD_STATUS[k][0])}</button>`).join('')}</div></div>
      <div class="field"><label for="ld">Јави се поново</label><input id="ld" class="inp" type="date" value="${esc(l.nextDate || '')}"></div>
      <div class="field"><span class="lbl">Брзо</span><div class="chips">${[[1, 'сутра'], [3, 'за 3 дана'], [7, 'за 7 дана']].map(([n, v]) => `<button type="button" class="qchip" data-in="${n}">${v}</button>`).join('')}<button type="button" class="qchip" data-in="">✕</button></div></div>
      <div class="field full"><label for="lno">Напомена</label><textarea id="lno" class="inp" rows="2">${esc(l.note || '')}</textarea></div>
      <p class="err full" id="lerr"></p></form>`,
    foot: `${lead ? '<button class="btn danger" id="ldel" style="margin-right:auto">Обриши</button>' : ''}<button class="btn" data-close>Одустани</button><button class="btn primary" id="lsave">Сачувај</button>`,
  });
  const $ = (s) => m.querySelector(s);
  m.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { source = b.dataset.s; m.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b)); }));
  m.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => { status = b.dataset.st; m.querySelectorAll('[data-st]').forEach((x) => x.classList.toggle('on', x === b)); }));
  m.querySelectorAll('[data-in]').forEach((b) => (b.onclick = () => { const i = $('#ld'); i.value = b.dataset.in ? addDays(today(), Number(b.dataset.in)) : ''; i.dispatchEvent(new Event('change', { bubbles: true })); }));
  $('#lsave').onclick = async () => {
    const data = { ...(lead ? { id: lead.id } : {}), name: $('#ln').value, phone: $('#lp').value.trim(), instagram: $('#li').value.trim(), source, goal: $('#lg').value.trim(), status, nextDate: $('#ld').value || '', note: $('#lno').value.trim() };
    if (!data.name.trim()) { $('#lerr').textContent = 'Унесите име (или Instagram профил).'; return; }
    const r = await save(() => repo.saveLead(data));
    if (r) { closeModal(); toast(lead ? 'Упит је сачуван.' : 'Упит је додат.'); onSaved?.(r); }
  };
  $('#ldel')?.addEventListener('click', async () => {
    if (!(await confirmDlg(`Обрисати упит <b>${esc(lead.name)}</b>?`, { okText: 'Обриши', danger: true }))) return;
    if ((await save(() => repo.deleteLead(lead.id))) !== null) { closeModal(); toast('Упит је обрисан.'); onSaved?.(); }
  });
}
