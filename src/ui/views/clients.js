// Списак клијената, претрага, додавање/измјена, архива.
import { repo, openModal, closeModal, toast, initials, fullName } from '../core.js';
import { esc, fmtDate, normSearch, today, isValidDate, fmtNum, parseNum, daysBetween, DAYS_SHORT } from '../../lib/util.js';
import { INACTIVE_DAYS } from '../../domain/today.js';
import { ACTIVITY } from '../../domain/assessment.js';
import { allStatuses } from './membership.js';

const st = { q: '', archived: false, f: 'all', sort: 'name' };
const SORTS = [['name', 'Име'], ['last', 'Посљедњи'], ['memb', 'Чланарина']];
const MTONE = { expired: 'bad', expiring: 'warn', none: 'muted', future: 'ok', active: 'ok' };

/** Кратко: „прије 3 дана“, „данас“, „јуче“ */
const ago = (d) => (d === 0 ? 'данас' : d === 1 ? 'јуче' : `прије ${d} ${d % 10 === 1 && d % 100 !== 11 ? 'дан' : 'дана'}`);
const dayShort = (iso) => { const [y, m, d] = iso.split('-').map(Number); return DAYS_SHORT[(new Date(y, m - 1, d).getDay() + 6) % 7]; };
const dShort = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

function membShort(s) {
  if (!s || s.state === 'none') return 'нема уплата';
  if (s.state === 'expired') return `истекла ${dShort(s.to)}`;
  if (s.state === 'future') return `од ${dShort(s.from)}`;
  if (s.state === 'expiring') return s.daysLeft === 0 ? 'истиче данас' : `још ${s.daysLeft} ${s.daysLeft % 10 === 1 && s.daysLeft % 100 !== 11 ? 'дан' : 'дана'}`;
  return `до ${dShort(s.to)}`;
}

export async function render(main) {
  const [clients, sessions, ms] = await Promise.all([repo.listClients({ includeArchived: true }), repo.listSessions(), allStatuses()]);
  const mstat = new Map(ms.rows.map((r) => [r.c.id, r.s]));
  const t = today(), m0 = t.slice(0, 7);
  const last = new Map(), next = new Map(), month = new Map();
  for (const s of sessions) { // листа је сортирана опадајуће
    if (s.status === 'done' && s.date <= t && !last.has(s.clientId)) last.set(s.clientId, s);
    if (s.date >= t && s.status === 'planned') next.set(s.clientId, s); // посљедњи уписан = најближи
    if (s.status === 'done' && s.date.slice(0, 7) === m0) month.set(s.clientId, (month.get(s.clientId) || 0) + 1);
  }
  const info = (c) => {
    const l = last.get(c.id), s = mstat.get(c.id);
    const idle = l ? daysBetween(l.date, t) : null;
    return { c, l, n: next.get(c.id), s, idle, month: month.get(c.id) || 0, memWarn: s && (s.state === 'expired' || s.state === 'expiring'), sleepy: !next.get(c.id) && (idle === null || idle >= INACTIVE_DAYS) };
  };
  const pool = clients.filter((c) => !!c.archived === st.archived).map(info);
  const F = [
    ['all', 'Сви', pool.length],
    ['memb', '⚠ Чланарина', pool.filter((x) => x.memWarn).length],
    ['nonext', 'Без термина', pool.filter((x) => !x.n).length],
    ['idle', `${INACTIVE_DAYS}+ дана без тренинга`, pool.filter((x) => x.sleepy).length],
  ];
  const ORD = { expired: 0, expiring: 1, none: 2, future: 3, active: 4 };
  const list = pool
    .filter((x) => st.f === 'all' || (st.f === 'memb' && x.memWarn) || (st.f === 'nonext' && !x.n) || (st.f === 'idle' && x.sleepy))
    .filter((x) => !st.q || normSearch(`${x.c.firstName} ${x.c.lastName} ${x.c.goal} ${x.c.note}`).includes(normSearch(st.q)))
    .sort((a, b) => st.sort === 'last' ? (a.idle ?? 9999) - (b.idle ?? 9999)
      : st.sort === 'memb' ? (ORD[a.s?.state || 'none'] - ORD[b.s?.state || 'none']) || (a.s?.to || '').localeCompare(b.s?.to || '')
        : fullName(a.c).localeCompare(fullName(b.c), 'sr'));
  const nArch = clients.filter((c) => c.archived).length;

  const card = (x) => {
    const tone = x.s ? MTONE[x.s.state] : 'muted';
    return `<div class="ccard m-${tone}" data-open="${x.c.id}" tabindex="0" role="link" aria-label="${esc(fullName(x.c))}">
      <div class="cc-top"><div class="ava">${esc(initials(x.c))}</div>
        <div class="grow"><b>${esc(fullName(x.c))}</b><small>${esc(x.c.goal || 'Без циља')}</small></div>
        <button class="btn icon sm" data-msg="${x.c.id}" aria-label="Порука" title="Порука (WhatsApp, Viber, SMS)">💬</button></div>
      <div class="cc-stats">
        <div class="${x.idle !== null && x.idle >= INACTIVE_DAYS ? 'warn' : ''}"><small>Посљедњи</small><b>${x.l ? ago(x.idle) : '—'}</b></div>
        <div class="${x.n ? '' : 'muted'}"><small>Сљедећи</small><b>${x.n ? (x.n.date === t ? 'данас' : `${dayShort(x.n.date)} ${dShort(x.n.date)}`) + (x.n.time ? ' ' + esc(x.n.time) : '') : 'није заказан'}</b></div>
        <div class="${tone}"><small>Чланарина</small><b>${membShort(x.s)}</b></div>
      </div>
      <div class="cc-foot"><span>Овај мјесец: <b>${x.month}</b> ${x.month % 10 >= 2 && x.month % 10 <= 4 && (x.month % 100 < 12 || x.month % 100 > 14) ? 'тренинга' : x.month % 10 === 1 && x.month % 100 !== 11 ? 'тренинг' : 'тренинга'}</span><span>од ${fmtDate(x.c.startDate)}</span></div>
    </div>`;
  };

  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Евиденција</div><h1>Клијенти</h1></div>
      <button class="btn primary big" data-act="new">+ Нови клијент</button></div>
    <div class="card pad stack" style="gap:10px">
      <input id="q" class="inp" type="search" placeholder="🔎 Претрага: име, циљ…" value="${esc(st.q)}" autocomplete="off" aria-label="Претрага клијената">
      <div class="chips cfilters">${F.map(([k, v, n]) => `<button class="qchip ${st.f === k ? 'on' : ''} ${k === 'memb' && n ? 'hot' : ''}" data-f="${k}">${v} <span class="cnt">${n}</span></button>`).join('')}</div>
      <div class="row small muted csort"><span>Поређај: ${SORTS.map(([k, v]) => `<button class="sortbtn ${st.sort === k ? 'on' : ''}" data-sort="${k}">${v}</button>`).join(' · ')}</span>
        <button class="sortbtn ${st.archived ? 'on' : ''}" data-arch="${st.archived ? 0 : 1}">${st.archived ? '← Активни' : `Архива${nArch ? ` (${nArch})` : ''}`}</button></div>
    </div>
    ${list.length ? `<div class="cgrid">${list.map(card).join('')}</div>` : `<p class="empty card">${st.q || st.f !== 'all' ? 'Нема клијената за ову претрагу или филтер.' : st.archived ? 'Архива је празна.' : 'Још нема клијената. Додајте првог дугметом „Нови клијент“ или учитајте пробне податке у одјељку „Подаци“.'}</p>`}
  </div>`;

  const q = main.querySelector('#q');
  q.oninput = () => { st.q = q.value; const pos = q.selectionStart; render(main).then(() => { const n = main.querySelector('#q'); n.focus(); n.setSelectionRange(pos, pos); }); };
  main.querySelectorAll('[data-arch]').forEach((b) => (b.onclick = () => { st.archived = b.dataset.arch === '1'; render(main); }));
  main.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { st.f = b.dataset.f; render(main); }));
  main.querySelectorAll('[data-sort]').forEach((b) => (b.onclick = () => { st.sort = b.dataset.sort; render(main); }));
  main.querySelectorAll('[data-open]').forEach((el) => {
    const go = () => { location.hash = `#/klijent/${el.dataset.open}`; };
    el.onclick = (e) => { if (!e.target.closest('button')) go(); };
    el.onkeydown = (e) => { if (e.key === 'Enter' && e.target === el) go(); };
  });
  main.querySelectorAll('[data-msg]').forEach((b) => (b.onclick = async () => {
    const x = pool.find((y) => y.c.id === b.dataset.msg);
    const { messageDialog } = await import('../message.js');
    const kinds = x.s?.state === 'expired' ? ['expired', 'checkin', 'session', 'free'] : x.s?.state === 'expiring' ? ['expiring', 'checkin', 'session', 'free'] : x.sleepy ? ['inactive', 'checkin', 'free'] : ['checkin', 'session', 'free'];
    messageDialog({ name: x.c.firstName, phone: x.c.phone, kinds, data: { to: x.s?.to, date: x.n?.date, time: x.n?.time, days: x.idle ?? 0 } });
  }));
  main.querySelector('[data-act="new"]').onclick = () => clientForm(null, (c) => { location.hash = `#/klijent/${c.id}`; });
}

/** Образац клијента (нови или измјена) */
export async function clientForm(client, onSaved, preset = {}) {
  const opts = await repo.getOptions();
  const c = client || { firstName: '', lastName: '', startDate: today(), goal: '', note: '', phone: '', email: '', sex: '', birthDate: '', heightCm: null, activity: null, consentDate: '', consentPhotos: 0, ...preset };
  const m = openModal({
    title: client ? 'Измјена клијента' : 'Нови клијент',
    body: `<form class="fgrid" id="cf" novalidate>
      <div class="field"><label for="fn">Име *</label><input id="fn" class="inp" name="firstName" value="${esc(c.firstName)}" autofocus autocomplete="off"></div>
      <div class="field"><label for="ln">Презиме *</label><input id="ln" class="inp" name="lastName" value="${esc(c.lastName)}" autocomplete="off"></div>
      <div class="field"><label for="sd">Датум почетка</label><input id="sd" class="inp" type="date" name="startDate" value="${esc(c.startDate || '')}"></div>
      <div class="field"><label for="gl">Циљ</label><input id="gl" class="inp" name="goal" list="goals" value="${esc(c.goal)}" autocomplete="off">
        <datalist id="goals">${opts.goalPresets.map((g) => `<option value="${esc(g)}">`).join('')}</datalist></div>
      <div class="field full"><label for="nt">Напомена (необавезно)</label><textarea id="nt" class="inp" name="note">${esc(c.note)}</textarea></div>
      <details class="full" ${client ? '' : 'open'}><summary class="lbl" style="cursor:pointer;min-height:40px;display:flex;align-items:center">Подаци за прорачуне (калипер, BMI, исхрана, пулсне зоне)</summary>
        <div class="fgrid" style="margin-top:8px">
          <div class="field"><span class="lbl">Пол</span><div class="seg" id="sexseg">${[['m', 'Мушки'], ['f', 'Женски']].map(([k, v]) => `<button type="button" data-sex="${k}" class="${c.sex === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
          <div class="field"><label for="bd">Датум рођења</label><input id="bd" class="inp" type="date" name="birthDate" value="${esc(c.birthDate || '')}"></div>
          <div class="field"><label for="hc">Висина (cm)</label><input id="hc" class="inp" name="heightCm" inputmode="decimal" value="${c.heightCm ? fmtNum(c.heightCm) : ''}" autocomplete="off"></div>
          <div class="field"><label for="ac">Ниво активности</label><select id="ac" class="inp" name="activity"><option value="">—</option>${Object.entries(ACTIVITY).map(([k, v]) => `<option value="${k}" ${Number(k) === c.activity ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        </div></details>
      <details class="full"><summary class="lbl" style="cursor:pointer;min-height:40px;display:flex;align-items:center">Сагласност клијента (обрада података, фотографије)</summary>
        <div class="fgrid" style="margin-top:8px">
          <div class="field"><label for="cd">Датум потписане сагласности</label><input id="cd" class="inp" type="date" name="consentDate" value="${esc(c.consentDate || '')}"></div>
          <label class="row field" style="align-items:center"><input type="checkbox" name="consentPhotos" value="1" ${c.consentPhotos ? 'checked' : ''} style="width:24px;height:24px"> Дозвољено фотографисање напретка</label>
        </div></details>
      <details class="full"><summary class="lbl" style="cursor:pointer;min-height:40px;display:flex;align-items:center">Контакт (необавезно)</summary>
        <div class="fgrid" style="margin-top:8px">
          <div class="field"><label for="ph">Телефон</label><input id="ph" class="inp" name="phone" type="tel" value="${esc(c.phone || '')}"></div>
          <div class="field"><label for="em">Е-пошта</label><input id="em" class="inp" name="email" type="email" value="${esc(c.email || '')}"></div>
        </div></details>
      <p class="err full" id="cerr"></p>
    </form>`,
    foot: `<button class="btn" data-close>Одустани</button><button class="btn primary" id="csave">Сачувај</button>`,
  });
  let sex = c.sex || '';
  m.querySelectorAll('[data-sex]').forEach((b) => (b.onclick = () => { sex = sex === b.dataset.sex ? '' : b.dataset.sex; m.querySelectorAll('[data-sex]').forEach((x) => x.classList.toggle('on', x.dataset.sex === sex)); }));
  const submit = async () => {
    const fd = Object.fromEntries(new FormData(m.querySelector('#cf')));
    if (fd.startDate && !isValidDate(fd.startDate)) { m.querySelector('#cerr').textContent = 'Неисправан датум.'; return; }
    const h = parseNum(fd.heightCm);
    if (Number.isNaN(h)) { m.querySelector('#cerr').textContent = 'Висина мора бити број (нпр. 178).'; return; }
    Object.assign(fd, { sex, heightCm: h, activity: fd.activity ? Number(fd.activity) : null, consentPhotos: fd.consentPhotos ? 1 : 0 });
    const data = client ? { ...fd, id: client.id } : fd;
    let saved;
    try { saved = await repo.saveClient(data); } catch (e) { m.querySelector('#cerr').textContent = 'Није сачувано: ' + (e?.message || e); return; }
    closeModal(); toast('Клијент је сачуван.'); onSaved?.(saved);
  };
  m.querySelector('#csave').onclick = submit;
  m.querySelector('#cf').onsubmit = (e) => { e.preventDefault(); submit(); };
}
