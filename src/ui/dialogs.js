// Дијалози који се користе на више мјеста: избор вјежбе, нова вјежба, заказивање тренинга.
import { repo, openModal, closeModal, toast, katStyle, fullName } from './core.js';
import { esc, normSearch, today, isValidDate, isValidTime } from '../lib/util.js';
import { TYPE_LABEL, TYPE_SHORT } from '../data/exercises-seed.js';
import { MUSCLE_FAMILIES, familyOf, subLabel, muscleOf, guessMuscle, BUILTIN_MUSCLE, secondaryOf } from '../data/muscle-groups.js';
import { STEP_CLASS, stepClass } from '../domain/progression.js';
const stepHint = (e) => { if (!e.name) return 'аутоматски'; const c = STEP_CLASS[stepClass(e)]; return `аутоматски ${String(c.min).replace('.', ',')}–${String(c.max).replace('.', ',')}`; };

/** Избор вјежбе додиром. onPick(exercise) */
export async function pickExercise(onPick, { title = 'Изабери вјежбу' } = {}) {
  const [all, opts] = await Promise.all([repo.listExercises(), repo.getOptions()]);
  const st = { q: '', kat: '', fam: '', mg: '' };
  // на телефону тастатура се не отвара сама: прво се види листа, претрага на додир
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  const m = openModal({
    title, wide: true,
    body: `<div class="toolbar"><div class="grow field"><label for="exq">Претрага</label><input id="exq" class="inp" type="search" placeholder="нпр. чучањ, cucanj, потисак" ${touch ? '' : 'autofocus'} autocomplete="off" enterkeyhint="search"></div>
      <button class="btn" id="exnew">+ Нова вјежба</button></div>
      <div class="chips" id="exf"><span class="lbl">Партија:</span><button class="qchip on" data-f="">Све</button>${[...MUSCLE_FAMILIES.map(([x]) => x), 'Кардио', 'Мобилност'].map((k) => `<button class="qchip" data-f="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <div class="chips" id="exm" hidden></div>
      <div class="list card pick-list" id="exl"></div>`,
  });
  m.querySelector('.modal').classList.add('pick-modal');
  const draw = () => {
    const q = normSearch(st.q);
    const grp = (e) => muscleOf(e) || (e.category === 'Кардио' || e.category === 'Мобилност' ? e.category : null);
    const fam = (e) => familyOf(grp(e)) || grp(e);
    const list = all.filter((e) => (!st.fam || fam(e) === st.fam) && (!st.mg || grp(e) === st.mg) && (!q || normSearch(e.name).includes(q)));
    m.querySelector('#exl').innerHTML = list.length
      ? list.map((e) => `<button type="button" class="pick-it" data-id="${e.id}">
          <span class="grow"><b>${esc(e.name)}</b> ${grp(e) ? `<span class="chip mg">${esc(grp(e))}</span>` : `<span class="chip bad">без мишићне групе</span>`}</span>
          <span class="chip muted">${TYPE_SHORT[e.type]}</span></button>`).join('')
      : '<p class="empty">Нема вјежби за ову претрагу. Додајте нову дугметом „+ Нова вјежба“.</p>';
  };
  draw();
  let qT; // претрага се црта кад куцање застане, не на сваки знак
  m.querySelector('#exq').oninput = (e) => { st.q = e.target.value; clearTimeout(qT); qT = setTimeout(draw, 140); };
  const subs = m.querySelector('#exm');
  m.querySelectorAll('#exf .qchip').forEach((b) => (b.onclick = () => {
    st.fam = b.dataset.f; st.mg = '';
    m.querySelectorAll('#exf .qchip').forEach((x) => x.classList.toggle('on', x === b));
    const gs = (MUSCLE_FAMILIES.find(([x]) => x === st.fam) || [null, []])[1];
    subs.hidden = gs.length < 2;
    subs.innerHTML = gs.length < 2 ? '' : `<span class="lbl">Подгрупа:</span><button class="qchip on" data-m="">Све</button>${gs.map((g) => `<button class="qchip" data-m="${esc(g)}">${esc(subLabel(g))}</button>`).join('')}`;
    draw();
  }));
  subs.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; st.mg = b.dataset.m; subs.querySelectorAll('.qchip').forEach((x) => x.classList.toggle('on', x === b)); draw(); };
  m.querySelector('#exl').onclick = (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const ex = all.find((x) => x.id === b.dataset.id);
    closeModal(); onPick(ex);
  };
  m.querySelector('#exnew').onclick = () => exerciseForm(null, (ex) => onPick(ex), st.q);
}

/** Образац вјежбе (нова или измјена) */
export async function exerciseForm(ex, onSaved, presetName = '') {
  const opts = await repo.getOptions();
  const e = ex || { name: presetName, category: opts.categories[0], type: 'load', note: '' };
  const autoMg = ex ? (BUILTIN_MUSCLE[ex.id] || guessMuscle(ex.name, ex.category)) : null;
  const sec = ex ? secondaryOf(ex) : [];
  const m = openModal({
    title: ex ? 'Измјена вјежбе' : 'Нова вјежба',
    body: `<form class="fgrid" id="ef">
      <div class="field full"><label for="en">Назив *</label><input id="en" class="inp" name="name" value="${esc(e.name)}" autofocus autocomplete="off"></div>
      <div class="field"><label for="ek">Категорија</label><select id="ek" class="inp" name="category">${opts.categories.map((k) => `<option ${k === e.category ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
      <div class="field"><label for="em">Мишићна група</label><select id="em" class="inp" name="muscle"><option value="">Аутоматски${autoMg ? ' (' + esc(autoMg) + ')' : ''}</option>${MUSCLE_FAMILIES.map(([fm, gs]) => `<optgroup label="${esc(fm)}">${gs.map((k) => `<option value="${esc(k)}" ${k === e.muscle ? 'selected' : ''}>${esc(subLabel(k))}</option>`).join('')}</optgroup>`).join('')}<option value="-" ${e.muscle === '-' ? 'selected' : ''}>Без групе (кардио, мобилност)</option></select></div>
      <div class="field full"><label>Помоћне мишићне групе <span class="muted small">(серија се рачуна и њима, као пола серије)</span></label><div id="em2" class="stack" style="gap:6px">${MUSCLE_FAMILIES.map(([fm, gs]) => `<div class="chips"><span class="lbl" style="min-width:64px">${esc(fm)}:</span>${gs.map((k) => `<label class="chip"><input type="checkbox" value="${esc(k)}" ${sec.includes(k) ? 'checked' : ''}> ${esc(subLabel(k))}</label>`).join('')}</div>`).join('')}</div></div>
      <div class="field"><label>Како се мјери</label><div class="seg" id="et">${Object.entries(TYPE_LABEL).map(([k, v]) => `<button type="button" data-t="${k}" class="${k === e.type ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <p class="small muted full">„Спољно оптерећење“: уносе се понављања и килограми, рачуна се обим. „Сопствена тежина“: понављања (килограми само као додатак, не рачуна се обим). „Трајање“: уноси се вријеме умјесто понављања.</p>
      <div class="field full"><label for="eno">Напомена</label><input id="eno" class="inp" name="note" value="${esc(e.note || '')}"></div>
      <div class="field"><label for="erm">Опсег понављања (необавезно)</label><div class="row" style="flex-wrap:nowrap;gap:6px"><input id="erm" class="inp num" name="repMin" inputmode="numeric" placeholder="од, нпр. 8" value="${e.repMin || ''}"><span>–</span><input id="erx" class="inp num" name="repMax" inputmode="numeric" placeholder="до, нпр. 12" value="${e.repMax || ''}"></div><small class="muted">Прво се додају понављања до горње границе, па тек онда килажа (двострука прогресија).</small></div>
      <div class="field"><label for="eps">Корак килаже (кг, необавезно)</label><input id="eps" class="inp num" name="progStep" inputmode="decimal" placeholder="${esc(stepHint(e))}" value="${e.progStep ? String(e.progStep).replace('.', ',') : ''}"><small class="muted">Празно = аутоматски по мишићној групи.</small></div>
      <div class="field full"><label for="evu">Видео „Како се изводи“ (необавезно)</label><input id="evu" class="inp" name="videoUrl" inputmode="url" autocomplete="off" placeholder="https://youtu.be/… или Ваш Instagram reel" value="${esc(e.videoUrl || '')}"><small class="muted">Без линка апликација отвара YouTube претрагу за ову вјежбу.</small></div>
      <p class="err full" id="eerr"></p></form>`,
    foot: `<button class="btn" data-close>Одустани</button><button class="btn primary" id="esave">Сачувај</button>`,
  });
  let type = e.type, secTouched = false;
  m.querySelectorAll('#em2 input').forEach((c) => (c.onchange = () => { secTouched = true; }));
  m.querySelectorAll('#et button').forEach((b) => (b.onclick = () => { type = b.dataset.t; m.querySelectorAll('#et button').forEach((x) => x.classList.toggle('on', x === b)); }));
  const submit = async () => {
    const fd = Object.fromEntries(new FormData(m.querySelector('#ef')));
    // помоћне групе се памте само кад их тренер мијења (иначе остају аутоматске)
    if (secTouched) fd.muscles2 = [...m.querySelectorAll('#em2 input:checked')].map((c) => c.value).filter((g) => g !== fd.muscle);
    try {
      fd.videoUrl = (fd.videoUrl || '').trim();
      const num = (v) => { const n = Number(String(v || '').replace(',', '.')); return String(v || '').trim() && Number.isFinite(n) ? n : null; };
      fd.repMin = num(fd.repMin); fd.repMax = num(fd.repMax); fd.progStep = num(fd.progStep);
      const saved = await repo.saveExercise({ ...(ex ? { id: ex.id } : {}), ...fd, type });
      closeModal(); toast('Вјежба је сачувана.'); onSaved?.(saved);
    } catch (err) { m.querySelector('#eerr').textContent = err.message; }
  };
  m.querySelector('#esave').onclick = submit;
  m.querySelector('#ef').onsubmit = (ev) => { ev.preventDefault(); submit(); };
}

/**
 * Заказивање / нови тренинг. Ако clientId или programId нису дати, бирају се у дијалогу.
 * onDone(session)
 */
export async function scheduleDialog({ clientId = null, programId = null, date = today(), title = 'Нови тренинг', copySessionId = null } = {}, onDone) {
  const [clients, programs] = await Promise.all([repo.listClients(), repo.listPrograms()]);
  const progs = programs.filter((p) => !clientId || !p.clientId || p.clientId === clientId);
  const cname = (id) => fullName(clients.find((c) => c.id === id));
  const m = openModal({
    title,
    body: `<form class="fgrid" id="sf">
      <div class="field full"><label for="sc">Клијент</label><select id="sc" class="inp" name="clientId">${clients.map((c) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${esc(fullName(c))}</option>`).join('')}</select></div>
      ${copySessionId ? '' : `<div class="field full"><label for="sp">Програм (полазна основа)</label><select id="sp" class="inp" name="programId">
        <option value="">— празан тренинг —</option>
        ${progs.map((p) => `<option value="${p.id}" ${p.id === programId ? 'selected' : ''}>${esc(p.name)}${p.clientId ? ' · ' + esc(cname(p.clientId)) : ''}</option>`).join('')}</select></div>`}
      <div class="field"><label for="sd">Датум</label><input id="sd" class="inp" type="date" name="date" value="${date}"></div>
      <div class="field"><label for="stm">Вријеме (необавезно)</label><input id="stm" class="inp" type="time" name="time"></div>
      <p class="small muted full">${copySessionId ? 'Копира вјежбе и серије; одрађене вриједности постају нови план.' : 'Вјежбе и серије програма се копирају у тренинг. Каснија измјена програма не мијења овај тренинг.'}</p>
      <p class="err full" id="serr"></p></form>`,
    foot: `<button class="btn" data-close>Одустани</button><button class="btn primary" id="ssave">Направи</button>`,
  });
  if (!clients.length) m.querySelector('#serr').textContent = 'Прво додајте клијента.';
  m.querySelector('#ssave').onclick = async () => {
    const fd = Object.fromEntries(new FormData(m.querySelector('#sf')));
    if (!fd.clientId) return (m.querySelector('#serr').textContent = 'Изаберите клијента.');
    if (!isValidDate(fd.date)) return (m.querySelector('#serr').textContent = 'Неисправан датум.');
    if (fd.time && !isValidTime(fd.time)) return (m.querySelector('#serr').textContent = 'Неисправно вријеме.');
    try {
      const s = copySessionId
        ? await repo.copySession(copySessionId, { clientId: fd.clientId, date: fd.date, time: fd.time || null })
        : await repo.createSession({ clientId: fd.clientId, date: fd.date, time: fd.time || null, programId: fd.programId || null });
      closeModal(); toast('Тренинг је направљен.'); onDone?.(s);
    } catch (e) { m.querySelector('#serr').textContent = e.message; }
  };
}
