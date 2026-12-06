// Библиотека вјежби: претрага, филтер, додавање и измјена сопствених вјежби, архивирање.
import { repo, save, toast, katStyle } from '../core.js';
import { esc, normSearch } from '../../lib/util.js';
import { TYPE_LABEL } from '../../data/exercises-seed.js';
import { exerciseForm } from '../dialogs.js';
import { MUSCLE_GROUPS, muscleOf, secondaryOf, needsMuscle } from '../../data/muscle-groups.js';

const st = { q: '', kat: '', type: '', mg: '', archived: false };

export async function render(main, args) {
  if (args?.[0] === 'bez-grupe') { st.mg = '?'; st.kat = ''; st.archived = false; st.q = ''; }
  const [all, opts] = await Promise.all([repo.listExercises({ includeArchived: true }), repo.getOptions()]);
  const q = normSearch(st.q);
  const list = all.filter((e) => !!e.archived === st.archived && (!st.kat || e.category === st.kat) && (!st.type || e.type === st.type) && (!st.mg || (st.mg === '?' ? needsMuscle(e) : muscleOf(e) === st.mg)) && (!q || normSearch(e.name).includes(q)));
  const unk = all.filter((e) => !e.archived && needsMuscle(e));
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">${all.filter((e) => !e.archived).length} вјежби</div><h1>Библиотека вјежби</h1></div><button class="btn primary big" data-new>+ Нова вјежба</button></div>
    ${unk.length ? `<section class="card pad warnbox"><b>⚠ ${unk.length} ${unk.length === 1 ? 'вјежба нема' : 'вјежби нема'} мишићну групу</b><p class="small">Ове вјежбе се у мјесечном извјештају рачунају само по категорији (нпр. „Руке“, „Ноге“) и не виде се на слици тијела. Отворите „Измијени“ и изаберите мишићну групу.</p><div class="chips">${unk.slice(0, 12).map((e) => `<button class="qchip" data-edit="${e.id}">${esc(e.name)}</button>`).join('')}${unk.length > 12 ? `<button class="qchip" data-unk>… све (${unk.length})</button>` : ''}</div></section>` : ''}
    <section class="card pad stack">
      <div class="toolbar"><div class="grow field"><label for="lq">Претрага (ћирилица или латиница)</label><input id="lq" class="inp" type="search" value="${esc(st.q)}" placeholder="нпр. потисак / potisak" autocomplete="off"></div>
        <div class="field"><label for="lt">Врста</label><select id="lt" class="inp"><option value="">Све врсте</option>${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${k === st.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label for="lm">Мишићна група</label><select id="lm" class="inp"><option value="">Све групе</option>${MUSCLE_GROUPS.map((k) => `<option ${k === st.mg ? 'selected' : ''}>${esc(k)}</option>`).join('')}<option value="?" ${st.mg === '?' ? 'selected' : ''}>⚠ Без мишићне групе</option></select></div>
        <div class="seg"><button data-arch="0" class="${st.archived ? '' : 'on'}">Активне</button><button data-arch="1" class="${st.archived ? 'on' : ''}">Архива</button></div></div>
      <div class="chips"><button class="qchip ${!st.kat ? 'on' : ''}" data-k="">Све</button>${opts.categories.map((k) => `<button class="qchip ${st.kat === k ? 'on' : ''}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    </section>
    <section class="card list">${list.map((e) => `<div class="litem" style="cursor:default">
      <div class="grow"><b>${esc(e.name)}</b><small><span class="kat" style="${katStyle(e.category)}">${esc(e.category)}</span>${muscleOf(e) && muscleOf(e) !== e.category ? ` · <b>${esc(muscleOf(e))}</b>` : ''}${secondaryOf(e).length ? ` <span class="muted">(+ ${esc(secondaryOf(e).join(', '))})</span>` : ''}${needsMuscle(e) ? ' · <span class="chip bad">без мишићне групе</span>' : ''} · ${TYPE_LABEL[e.type]}${e.builtin ? '' : ' · <span class="chip accent">сопствена</span>'}${e.note ? ' · ' + esc(e.note) : ''}</small></div>
      <div class="row"><button class="btn sm" data-edit="${e.id}">Измијени</button><button class="btn sm ghost" data-arc="${e.id}">${e.archived ? 'Врати' : 'Архивирај'}</button></div></div>`).join('') || '<p class="empty">Нема вјежби за ову претрагу.</p>'}</section>
    <p class="small muted">Архивирана вјежба се не нуди при избору, али остаје у свим сачуваним тренинзима и графиконима.</p></div>`;
  const re = () => render(main);
  const lq = main.querySelector('#lq');
  lq.oninput = () => { st.q = lq.value; const p = lq.selectionStart; re().then(() => { const n = main.querySelector('#lq'); n.focus(); n.setSelectionRange(p, p); }); };
  main.querySelector('#lt').onchange = (e) => { st.type = e.target.value; re(); };
  main.querySelector('#lm').onchange = (e) => { st.mg = e.target.value; re(); };
  main.querySelector('[data-unk]')?.addEventListener('click', () => { st.mg = '?'; st.kat = ''; re(); });
  main.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { st.kat = b.dataset.k; re(); }));
  main.querySelectorAll('[data-arch]').forEach((b) => (b.onclick = () => { st.archived = b.dataset.arch === '1'; re(); }));
  main.querySelector('[data-new]').onclick = () => exerciseForm(null, re, st.q);
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => exerciseForm(all.find((e) => e.id === b.dataset.edit), re)));
  main.querySelectorAll('[data-arc]').forEach((b) => (b.onclick = async () => {
    const e = all.find((x) => x.id === b.dataset.arc);
    if (await save(() => repo.setExerciseArchived(e.id, !e.archived))) { toast(e.archived ? 'Вјежба је враћена.' : 'Вјежба је архивирана.'); re(); }
  }));
}
