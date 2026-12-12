// Библиотека вјежби по мишићним групама: претрага, филтер по групи (и врсти), додавање и измјена, архивирање.
// Вјежбе су распоређене по партијама (Груди, Леђа, Рамена, Руке, Кор, Ноге) и унутар њих по
// подгрупама (нпр. Рамена → предње, средње, задње раме), уз помоћне групе; кардио и мобилност засебно.
import { repo, save, toast } from '../core.js';
import { esc, normSearch } from '../../lib/util.js';
import { TYPE_LABEL } from '../../data/exercises-seed.js';
import { exerciseForm } from '../dialogs.js';
import { MUSCLE_FAMILIES, familyOf, subLabel, muscleOf, secondaryOf, needsMuscle, isCardio, isMobility } from '../../data/muscle-groups.js';
import { howTo } from '../../domain/howto.js';

// подгрупа вјежбе: главна мишићна група, Кардио, Мобилност или „без групе“; партија = наслов
const secOf = (e) => muscleOf(e) || (isCardio(e) ? 'Кардио' : isMobility(e) ? 'Мобилност' : '?');
const famOfEx = (e) => familyOf(secOf(e)) || secOf(e);
const FAMS = [...MUSCLE_FAMILIES.map(([f]) => f), 'Кардио', 'Мобилност', '?'];
const subsOf = (f) => (MUSCLE_FAMILIES.find(([x]) => x === f) || [f, [f]])[1];
const secName = (k) => (k === '?' ? '⚠ Без мишићне групе' : k);

const st = { q: '', type: '', fam: '', mg: '', archived: false };

export async function render(main, args) {
  if (args?.[0] === 'bez-grupe') { st.fam = '?'; st.mg = ''; st.archived = false; st.q = ''; }
  const all = await repo.listExercises({ includeArchived: true });
  const q = normSearch(st.q);
  const pool = all.filter((e) => !!e.archived === st.archived && (!st.type || e.type === st.type) && (!q || normSearch(e.name).includes(q)));
  const countFam = (f) => pool.filter((e) => famOfEx(e) === f).length;
  const countSub = (g) => pool.filter((e) => secOf(e) === g).length;
  // филтер: партија, па подгрупа (за подгрупу се приказују и вјежбе у којима је помоћна)
  const list = st.mg ? pool.filter((e) => secOf(e) === st.mg || secondaryOf(e).includes(st.mg)) : st.fam ? pool.filter((e) => famOfEx(e) === st.fam) : pool;
  const shownFams = st.fam ? [st.fam] : FAMS;
  const item = (e) => `<div class="litem" style="cursor:default">
      <div class="grow"><b>${esc(e.name)}</b><small>${needsMuscle(e) ? '<span class="chip bad">без мишићне групе</span>' : `<span class="chip mg">${esc(secOf(e))}</span>`}${secondaryOf(e).length ? ` <span class="muted">помоћне: ${esc(secondaryOf(e).join(', '))}</span>` : ''} · ${TYPE_LABEL[e.type]}${e.builtin ? '' : ' · <span class="chip accent">сопствена</span>'}${e.note ? ' · ' + esc(e.note) : ''}</small></div>
      <div class="row">${vidBtn(e)}<button class="btn sm" data-edit="${e.id}">Измијени</button><button class="btn sm ghost" data-arc="${e.id}">${e.archived ? 'Врати' : 'Архивирај'}</button></div></div>`;
  const vidBtn = (e) => { const h = howTo(e); return `<a class="btn sm ${h.own ? 'primary' : ''}" href="${esc(h.url)}" target="_blank" rel="noopener" title="${h.own ? 'Ваш видео' : 'YouTube претрага'}">▶ Како се изводи</a>`; };
  const nV = (n) => `${n} ${n === 1 ? 'вјежба' : 'вјежби'}`;
  const sections = shownFams.map((f) => {
    const subs = st.mg ? [st.mg] : subsOf(f);
    const inFam = list.filter((e) => subs.includes(secOf(e)));
    const sec = st.mg ? list.filter((e) => secOf(e) !== st.mg) : [];
    if (!inFam.length && !sec.length) return '';
    const body = subs.length > 1
      ? subs.map((g) => { const xs = inFam.filter((e) => secOf(e) === g); return xs.length ? `<div class="lhead sub mgsub"><b>${esc(subLabel(g))}</b><span class="muted small">${nV(xs.length)}</span></div>${xs.map(item).join('')}` : ''; }).join('')
      : inFam.map(item).join('');
    const head = `<h3>${esc(secName(f))}${st.mg ? ' · ' + esc(subLabel(st.mg)) : ''}</h3><span class="muted small">${nV(inFam.length)}</span>`;
    const rest = `${body}${sec.length ? `<div class="lhead sub"><span class="small muted">Вјежбе у којима је ${esc(subLabel(st.mg))} помоћна група (${sec.length})</span></div>${sec.map(item).join('')}` : ''}`;
    // без филтера и претраге: партије затворене (кратка страница на телефону), додир отвара
    if (!st.fam && !q) return `<details class="card list libfam"><summary class="lhead">${head}</summary>${rest}</details>`;
    return `<section class="card list"><div class="lhead">${head}</div>${rest}</section>`;
  }).join('');
  const famSubs = st.fam ? subsOf(st.fam) : [];
  const unk = all.filter((e) => !e.archived && needsMuscle(e));
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">${all.filter((e) => !e.archived).length} вјежби</div><h1>Библиотека вјежби</h1></div><button class="btn primary big" data-new>+ Нова вјежба</button></div>
    ${unk.length ? `<section class="card pad warnbox"><b>⚠ ${unk.length} ${unk.length === 1 ? 'вјежба нема' : 'вјежби нема'} мишићну групу</b><p class="small">Ове вјежбе се у мјесечном извјештају рачунају само по категорији (нпр. „Руке“, „Ноге“) и не виде се на слици тијела. Отворите „Измијени“ и изаберите мишићну групу.</p><div class="chips">${unk.slice(0, 12).map((e) => `<button class="qchip" data-edit="${e.id}">${esc(e.name)}</button>`).join('')}${unk.length > 12 ? `<button class="qchip" data-unk>… све (${unk.length})</button>` : ''}</div></section>` : ''}
    <section class="card pad stack">
      <div class="toolbar"><div class="grow field"><label for="lq">Претрага (ћирилица или латиница)</label><input id="lq" class="inp" type="search" value="${esc(st.q)}" placeholder="нпр. потисак / potisak" autocomplete="off"></div>
        <div class="field"><label for="lt">Врста</label><select id="lt" class="inp"><option value="">Све врсте</option>${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${k === st.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="seg"><button data-arch="0" class="${st.archived ? '' : 'on'}">Активне</button><button data-arch="1" class="${st.archived ? 'on' : ''}">Архива</button></div></div>
      <div class="field"><label>Партија</label><div class="chips"><button class="qchip ${!st.fam ? 'on' : ''}" data-f="">Све</button>${FAMS.filter((k) => k !== '?' || countFam('?')).map((k) => `<button class="qchip ${st.fam === k ? 'on' : ''}" data-f="${esc(k)}">${esc(secName(k))} <span class="muted">${countFam(k)}</span></button>`).join('')}</div></div>
      ${famSubs.length > 1 ? `<div class="field"><label>Подгрупа</label><div class="chips"><button class="qchip ${!st.mg ? 'on' : ''}" data-k="">Све</button>${famSubs.map((g) => `<button class="qchip ${st.mg === g ? 'on' : ''}" data-k="${esc(g)}">${esc(subLabel(g))} <span class="muted">${countSub(g)}</span></button>`).join('')}</div></div>` : ''}
    </section>
    ${sections || '<section class="card"><p class="empty">Нема вјежби за ову претрагу.</p></section>'}
    <p class="small muted">Архивирана вјежба се не нуди при избору, али остаје у свим сачуваним тренинзима и графиконима.</p></div>`;
  const re = () => render(main);
  const lq = main.querySelector('#lq');
  lq.oninput = () => { st.q = lq.value; const p = lq.selectionStart; re().then(() => { const n = main.querySelector('#lq'); n.focus(); n.setSelectionRange(p, p); }); };
  main.querySelector('#lt').onchange = (e) => { st.type = e.target.value; re(); };
  main.querySelector('[data-unk]')?.addEventListener('click', () => { st.fam = '?'; st.mg = ''; re(); });
  main.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { st.fam = b.dataset.f; st.mg = ''; re(); }));
  main.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { st.mg = b.dataset.k; re(); }));
  main.querySelectorAll('[data-arch]').forEach((b) => (b.onclick = () => { st.archived = b.dataset.arch === '1'; re(); }));
  main.querySelector('[data-new]').onclick = () => exerciseForm(null, re, st.q);
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => exerciseForm(all.find((e) => e.id === b.dataset.edit), re)));
  main.querySelectorAll('[data-arc]').forEach((b) => (b.onclick = async () => {
    const e = all.find((x) => x.id === b.dataset.arc);
    if (await save(() => repo.setExerciseArchived(e.id, !e.archived))) { toast(e.archived ? 'Вјежба је враћена.' : 'Вјежба је архивирана.'); re(); }
  }));
}
