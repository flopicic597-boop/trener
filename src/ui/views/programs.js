// Програми (шаблони): списак, уређивање, додјела, заказивање, копирање.
import { repo, save, queueSave, flushSaves, confirmDlg, toast, katStyle, fullName, openModal, closeModal } from '../core.js';
import { esc, fmtNum, parseNum, parseDuration, today } from '../../lib/util.js';
import { fmtTempo, normalizeTempo, validateSet, TEMPO_HELP } from '../../domain/rules.js';
import { TYPE_SHORT } from '../../data/exercises-seed.js';
import { pickExercise, scheduleDialog } from '../dialogs.js';
import { exerciseBests, suggestKg } from '../../domain/assessment.js';
import { bestText, zoneHelp, fmtMin } from './session.js';
import { isCardio, muscleOf, groupOf, secondaryOf, needsMuscle } from '../../data/muscle-groups.js';
import { ZONES } from '../../domain/cardio.js';
import { supersetGroups, groupLabel, deloadItems, DELOAD_NOTE } from '../../domain/superset.js';
import { PROGRAM_LIBRARY, LIB_CATEGORIES, dayToItems, planNote } from '../../data/program-library.js';

const st = { archived: false };

export async function render(main) {
  const [all, clients] = await Promise.all([repo.listPrograms({ includeArchived: true }), repo.listClients({ includeArchived: true })]);
  const list = all.filter((p) => !!p.archived === st.archived);
  const cname = (id) => fullName(clients.find((c) => c.id === id));
  main.innerHTML = `<div class="wrap">
    <div class="phead"><div><div class="eyebrow">Шаблони</div><h1>Програми</h1></div><div class="row"><a class="btn big" href="#/gotovi-programi">Готови програми</a><button class="btn primary big" data-new>+ Нови програм</button></div></div>
    <p class="small muted">Програм је шаблон. При заказивању се копира у тренинг, па измјена шаблона не мијења већ сачуване тренинге. „Додијели“ прави засебну копију за клијента.</p>
    <div class="seg"><button data-arch="0" class="${st.archived ? '' : 'on'}">Активни</button><button data-arch="1" class="${st.archived ? 'on' : ''}">Архива</button></div>
    <section class="card list">${list.map((p) => `<div class="litem" style="cursor:default"><div class="grow"><b>${esc(p.name)}</b>
      <small>${p.clientId ? 'Клијент: ' + esc(cname(p.clientId)) : 'Општи шаблон'} · ${p.items.length} вјежби · ${p.items.reduce((a, i) => a + i.sets.length, 0)} серија</small></div>
      <div class="row"><a class="btn sm" href="#/program/${p.id}">Уреди</a><button class="btn sm primary" data-sched="${p.id}">Закажи</button><button class="btn sm" data-copy="${p.id}">Копирај…</button>
      <button class="btn sm ghost" data-arch-p="${p.id}">${p.archived ? 'Врати' : 'Архивирај'}</button></div></div>`).join('') || '<p class="empty">Нема програма.</p>'}</section></div>`;
  main.querySelectorAll('[data-arch]').forEach((b) => (b.onclick = () => { st.archived = b.dataset.arch === '1'; render(main); }));
  main.querySelector('[data-new]').onclick = async () => { const p = await save(() => repo.saveProgram({ name: 'Нови програм', items: [] })); if (p) location.hash = `#/program/${p.id}`; };
  main.querySelectorAll('[data-sched]').forEach((b) => (b.onclick = () => { const p = all.find((x) => x.id === b.dataset.sched); scheduleDialog({ clientId: p.clientId, programId: p.id, title: 'Закажи тренинг' }, (s) => { location.hash = `#/trening/${s.id}`; }); }));
  main.querySelectorAll('[data-arch-p]').forEach((b) => (b.onclick = async () => { const p = all.find((x) => x.id === b.dataset.archP); if (await save(() => repo.setProgramArchived(p.id, !p.archived))) render(main); }));
  main.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copyDialog(all.find((x) => x.id === b.dataset.copy), clients.filter((c) => !c.archived), () => render(main))));
}

function copyDialog(p, clients, done) {
  const m = openModal({
    title: `Копирај „${p.name}“`,
    body: `<div class="field"><label for="cn">Назив копије</label><input id="cn" class="inp" value="${esc(p.name)}"></div>
      <div class="field"><label for="cc">Коме</label><select id="cc" class="inp"><option value="">Општи шаблон</option>${clients.map((c) => `<option value="${c.id}">${esc(fullName(c))}</option>`).join('')}</select></div>`,
    foot: '<button class="btn" data-close>Одустани</button><button class="btn primary" id="cok">Копирај</button>',
  });
  m.querySelector('#cok').onclick = async () => {
    const r = await save(() => repo.copyProgram(p.id, { clientId: m.querySelector('#cc').value || null, name: m.querySelector('#cn').value }));
    if (r) { closeModal(); toast('Копија је направљена.'); done(); }
  };
}

/* ---------------- уређивач програма ---------------- */
let P = null; // програм који се уређује

export async function renderEditor(main, [id]) {
  if (id === 'novi') { const p = await save(() => repo.saveProgram({ name: 'Нови програм', items: [] })); if (p) location.replace('#/program/' + p.id); return; }
  P = await repo.getProgram(id);
  if (!P) { main.innerHTML = '<div class="wrap"><p class="empty card">Програм није пронађен.</p></div>'; return; }
  const [exMap, clients, opts] = await Promise.all([repo.exerciseMap(), repo.listClients(), repo.getOptions()]);
  // максимуми клијента-власника: сиве вриједности у празним пољима и приједлог кг за унесена понављања
  let bests = new Map();
  const loadBests = async () => {
    if (!P.clientId) { bests = new Map(); return; }
    const [sets, sess] = await Promise.all([repo.listSets({ clientId: P.clientId }), repo.listSessions({ clientId: P.clientId })]);
    bests = exerciseBests(sets, new Map(sess.map((x) => [x.id, x])));
  };
  await loadBests();
  const ph = (ex, s, f) => {
    const b = bests.get(ex.id === undefined ? null : ex.id); if (!b) return '';
    if (f === 'durationSec') return b.dur ? fmtNum(b.dur.sec) : '';
    if (f === 'reps') return ex.type === 'bw' ? (b.reps ? String(b.reps.reps) : '') : b.top ? String(b.top.reps) : '';
    if (ex.type === 'load' && b.e1 && s.reps > 0) return fmtNum(suggestKg(b.e1.value, s.reps));
    return ex.type === 'load' && b.top ? fmtNum(b.top.kg) : '';
  };
  const persist = () => queueSave('program-' + P.id, async () => { const r = await repo.saveProgram(P); P.updatedAt = r.updatedAt; P.createdAt = r.createdAt; return r; });

  // преглед серија по мишићним групама и кардија у програму
  const groupSummary = () => {
    const g = new Map(), h = new Map(), unk = new Set(); let cardioMin = 0, cardioN = 0;
    for (const it of P.items) {
      const ex = exMap.get(it.exerciseId); if (!ex) continue;
      if (isCardio(ex)) { cardioN++; cardioMin += it.sets.reduce((a, s) => a + (s.durationSec > 0 ? s.durationSec : 0), 0) / 60; continue; }
      if (ex.category === 'Мобилност') continue;
      const k = groupOf(ex); g.set(k, (g.get(k) || 0) + it.sets.length);
      for (const s2 of secondaryOf(ex)) h.set(s2, (h.get(s2) || 0) + it.sets.length);
      if (needsMuscle(ex)) unk.add(ex.name);
    }
    if (!g.size && !cardioN) return '';
    const rows = [...g.entries()].sort((a, b) => b[1] - a[1]);
    const sec = [...h.entries()].sort((a, b) => b[1] - a[1]);
    return `<section class="card pad stack"><h3>Преглед програма по мишићним групама</h3>
      ${rows.length ? `<div class="chips">${rows.map(([k, n]) => `<span class="chip"><b>${esc(k)}</b>&nbsp;${n} ${n === 1 ? 'серија' : n < 5 ? 'серије' : 'серија'}</span>`).join('')}</div>` : ''}
      ${sec.length ? `<p class="small muted">Као помоћна група (рачуна се ½): ${sec.map(([k, n]) => `${esc(k)} ${n}`).join(' · ')}</p>` : ''}
      ${unk.size ? `<p class="small"><span class="chip bad">без мишићне групе</span> ${[...unk].map(esc).join(', ')} — <a href="#/biblioteka/bez-grupe">изаберите групу у библиотеци</a></p>` : ''}
      ${cardioN ? `<p class="small">Кардио: ${cardioN} ${cardioN === 1 ? 'вјежба' : 'вјежбе'}, укупно ${fmtNum(cardioMin, 0)} мин.</p>` : ''}</section>`;
  };

  const draw = () => {
    const groups = supersetGroups(P.items);
    main.innerHTML = `<div class="wrap">
      <a href="#/programi" class="muted" style="text-decoration:none">← Програми</a>
      <div class="phead"><div><div class="eyebrow">Шаблон програма</div><h1>${esc(P.name)}</h1></div>
        <div class="row"><button class="btn primary" data-sched>Закажи</button><button class="btn" data-deload title="Нови програм: око половине серија, килажа ~90 %">+ Седмица растерећења (deload)</button></div></div>
      <section class="card pad fgrid">
        <div class="field"><label for="pn">Назив</label><input id="pn" class="inp" value="${esc(P.name)}"></div>
        <div class="field"><label for="pc">Власник</label><select id="pc" class="inp"><option value="">Општи шаблон</option>${clients.map((c) => `<option value="${c.id}" ${c.id === P.clientId ? 'selected' : ''}>${esc(fullName(c))}</option>`).join('')}</select></div>
        <div class="field full"><label for="pno">Напомена</label><input id="pno" class="inp" value="${esc(P.note || '')}"></div>
      </section>
      <details class="card pad"><summary class="lbl" style="cursor:pointer">Темпо 3–1–1–0?</summary><p class="small">${esc(TEMPO_HELP)}</p></details>
      ${P.items.map((it, idx) => {
        const ex = exMap.get(it.exerciseId) || { name: '?', type: 'load', category: '' };
        const isTime = ex.type === 'time';
        const best = bests.get(it.exerciseId);
        const head = `<div class="exhead"><h3>${idx + 1}. ${esc(ex.name)}</h3>${groups[idx] ? `<span class="chip ss-chip">${groupLabel(groups[idx])}</span>` : ''}${muscleOf(ex) && muscleOf(ex) !== ex.category ? `<span class="chip">${esc(muscleOf(ex))}</span>` : ''}<span class="chip muted">${isCardio(ex) ? 'кардио' : TYPE_SHORT[ex.type]}</span>
            <div class="row" style="gap:4px">${idx < P.items.length - 1 ? `<button class="btn sm ${it.linkNext ? 'primary' : ''}" data-link aria-pressed="${!!it.linkNext}" title="Суперсерија / кружни: без паузе прелази се на сљедећу вјежбу">🔗 ${it.linkNext ? 'Спојено' : 'Споји'}</button>` : ''}<button class="btn icon sm" data-mv="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Горе">↑</button><button class="btn icon sm" data-mv="1" ${idx === P.items.length - 1 ? 'disabled' : ''} aria-label="Доле">↓</button><button class="btn icon sm danger" data-rmit aria-label="Уклони">✕</button></div></div>`;
        if (isCardio(ex)) return `<section class="card exc" style="${katStyle(ex.category)}" data-it="${idx}">${head}
          ${zoneHelp(clients.find((c) => c.id === P.clientId), today())}
          <div class="presets"><span class="lbl">Зона за све:</span>${ZONES.map((Z) => `<button class="qchip" data-allz="${Z.z}" title="${Z.name}">${Z.z}</button>`).join('')}</div>
          <div class="tscroll"><table class="tbl ptbl c3"><thead><tr><th>Сер.</th><th>Трајање (мин:сек)</th><th>Удаљеност (km)</th><th>Зона (1–5)</th><th></th></tr></thead><tbody>
          ${it.sets.map((s, si) => `<tr data-si="${si}"><td class="num">${si + 1}</td>
            <td><input class="inp num" style="min-width:90px" data-pf="durationSec" value="${fmtMin(s.durationSec)}" placeholder="20:00"></td>
            <td><input class="inp num" style="min-width:80px" data-pf="distanceKm" inputmode="decimal" value="${s.distanceKm === null || s.distanceKm === undefined ? '' : fmtNum(s.distanceKm)}" placeholder="по жељи"></td>
            <td><input class="inp num" style="min-width:70px" data-pf="zone" inputmode="numeric" value="${s.zone ?? ''}" placeholder="1–5"></td>
            <td><div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn sm" data-dups>Копија</button><button class="btn icon sm danger" data-rms aria-label="Уклони интервал">✕</button></div></td></tr>`).join('')}
          </tbody></table></div>
          <p class="small muted">Више редова = интервали (нпр. 5:00 у зони 2, 1:00 у зони 4…). Пулс и стварна удаљеност се уносе у тренингу.</p>
          <div class="exfoot"><button class="btn" data-adds>+ Интервал</button></div></section>`;
        return `<section class="card exc" style="${katStyle(ex.category)}" data-it="${idx}">
          <div class="exhead"><h3>${idx + 1}. ${esc(ex.name)}</h3>${groups[idx] ? `<span class="chip ss-chip">${groupLabel(groups[idx])}</span>` : ''}${muscleOf(ex) && muscleOf(ex) !== ex.category ? `<span class="chip">${esc(muscleOf(ex))}</span>` : ''}<span class="chip muted">${TYPE_SHORT[ex.type]}</span>
            <div class="row" style="gap:4px">${idx < P.items.length - 1 ? `<button class="btn sm ${it.linkNext ? 'primary' : ''}" data-link aria-pressed="${!!it.linkNext}" title="Суперсерија / кружни: без паузе прелази се на сљедећу вјежбу">🔗 ${it.linkNext ? 'Спојено' : 'Споји'}</button>` : ''}<button class="btn icon sm" data-mv="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Горе">↑</button><button class="btn icon sm" data-mv="1" ${idx === P.items.length - 1 ? 'disabled' : ''} aria-label="Доле">↓</button><button class="btn icon sm danger" data-rmit aria-label="Уклони">✕</button></div></div>
          ${best ? bestText(ex, best).replace('<div class="small">', '<div class="small" hidden>') + (ex.type === 'load' && best.e1 ? '<div class="prev small">Празно поље кг = приједлог за унесени број понављања (из процијењеног 1RM клијента).</div>' : '') : ''}
          <div class="presets"><span class="lbl">Темпо за све:</span>${opts.tempoPresets.map((t) => `<button class="qchip" data-allt="${esc(t)}">${esc(fmtTempo(t))}</button>`).join('')}</div>
          <div class="presets"><span class="lbl">Пауза за све:</span>${opts.restPresets.map((r) => `<button class="qchip" data-allr="${r}">${r} с</button>`).join('')}</div>
          <div class="tscroll"><table class="tbl ptbl c4"><thead><tr><th>Сер.</th><th>${isTime ? 'Трајање (с)' : 'Понављања'}</th><th>${ex.type === 'load' ? 'Кг' : 'Додатно кг'}</th><th>Темпо</th><th>Пауза (с)</th><th></th></tr></thead><tbody>
          ${it.sets.map((s, si) => `<tr data-si="${si}"><td class="num">${si + 1}</td>
            <td><input class="inp num" style="min-width:80px" data-pf="${isTime ? 'durationSec' : 'reps'}" inputmode="decimal" value="${isTime ? (s.durationSec ?? '') : (s.reps ?? '')}" placeholder="${ph({ ...ex, id: it.exerciseId }, s, isTime ? 'durationSec' : 'reps')}"></td>
            <td><input class="inp num" style="min-width:80px" data-pf="weightKg" inputmode="decimal" value="${s.weightKg === null || s.weightKg === undefined ? '' : fmtNum(s.weightKg)}" placeholder="${ph({ ...ex, id: it.exerciseId }, s, 'weightKg')}"></td>
            <td><input class="inp num" style="min-width:96px" data-pf="tempo" value="${esc(fmtTempo(s.tempo))}" placeholder="3–1–1–0"></td>
            <td><input class="inp num" style="min-width:70px" data-pf="restSec" inputmode="numeric" value="${s.restSec ?? ''}"></td>
            <td><div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn sm" data-dups>Копија</button><button class="btn icon sm danger" data-rms aria-label="Уклони серију">✕</button></div></td></tr>`).join('')}
          </tbody></table></div>
          <div class="exfoot"><button class="btn" data-adds>+ Серија</button></div></section>`;
      }).join('')}
      ${groupSummary()}
      <button class="btn primary big" data-addex>+ Додај вјежбу</button></div>`;
    bind();
  };

  const bind = () => {
    main.querySelector('#pn').oninput = (e) => { P.name = e.target.value; if (P.name.trim()) persist(); };
    main.querySelector('#pno').oninput = (e) => { P.note = e.target.value; persist(); };
    main.querySelector('#pc').onchange = async (e) => { P.clientId = e.target.value || null; persist(); await loadBests(); draw(); };
    main.querySelector('[data-sched]').onclick = async () => { await flushSaves(); scheduleDialog({ clientId: P.clientId, programId: P.id, title: 'Закажи тренинг' }, (s) => { location.hash = `#/trening/${s.id}`; }); };
    main.querySelector('[data-deload]').onclick = async () => {
      await flushSaves();
      const d = await save(() => repo.saveProgram({ name: `${P.name} — растерећење (deload)`, note: DELOAD_NOTE + (P.note ? ' ' + P.note : ''), clientId: P.clientId, items: deloadItems(P.items, (id) => isCardio(exMap.get(id))) }));
      if (d) { toast('Направљен је програм за седмицу растерећења.'); location.hash = `#/program/${d.id}`; }
    };
    main.querySelector('[data-addex]').onclick = () => pickExercise((ex) => {
      exMap.set(ex.id, ex);
      const isTime = ex.type === 'time';
      if (isCardio(ex)) { P.items.push({ exerciseId: ex.id, note: '', sets: [{ reps: null, weightKg: null, durationSec: 1200, distanceKm: null, zone: 2, tempo: null, restSec: null }] }); persist(); draw(); return; }
      P.items.push({ exerciseId: ex.id, note: '', sets: Array.from({ length: isTime ? 1 : 3 }, () => ({ reps: isTime ? null : 10, weightKg: null, durationSec: isTime ? 60 : null, tempo: isTime ? null : '3-1-1-0', restSec: 90 })) });
      persist(); draw();
    });
    main.querySelectorAll('[data-pf]').forEach((inp) => {
      const handler = (final) => {
        const it = P.items[Number(inp.closest('[data-it]').dataset.it)];
        const s = it.sets[Number(inp.closest('[data-si]').dataset.si)];
        const f = inp.dataset.pf;
        let v;
        if (f === 'tempo') { if (!final) return; v = normalizeTempo(inp.value); if (v === false) { inp.classList.add('bad'); return toast('Темпо: четири броја, нпр. 3-1-1-0', 'bad'); } inp.value = fmtTempo(v); }
        else { v = f === 'durationSec' ? parseDuration(inp.value) : parseNum(inp.value); if ((f === 'reps' || f === 'zone') && v !== null && !Number.isInteger(v)) v = NaN; if (f === 'zone' && v === 0) v = NaN; }
        const bad = Number.isNaN(v) || !!validateSet({ [f]: v })[f];
        inp.classList.toggle('bad', bad);
        if (bad) return;
        s[f] = v; persist();
      };
      inp.oninput = () => handler(false);
      inp.onchange = () => handler(true);
    });
    main.querySelectorAll('[data-it]').forEach((sec) => {
      const idx = Number(sec.dataset.it), it = P.items[idx];
      sec.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const si = b.closest('[data-si]') ? Number(b.closest('[data-si]').dataset.si) : null;
        if (b.dataset.mv) { const j = idx + Number(b.dataset.mv); [P.items[idx], P.items[j]] = [P.items[j], P.items[idx]]; }
        else if (b.hasAttribute('data-link')) it.linkNext = it.linkNext ? 0 : 1;
        else if (b.hasAttribute('data-rmit')) { if (!(await confirmDlg('Уклонити вјежбу из програма?', { okText: 'Уклони', danger: true }))) return; P.items.splice(idx, 1); }
        else if (b.hasAttribute('data-adds')) { const last = it.sets[it.sets.length - 1]; it.sets.push(last ? { ...last } : { reps: 10, weightKg: null, durationSec: null, tempo: null, restSec: 90 }); }
        else if (b.hasAttribute('data-dups')) it.sets.splice(si + 1, 0, { ...it.sets[si] });
        else if (b.hasAttribute('data-rms')) it.sets.splice(si, 1);
        else if (b.dataset.allt) it.sets.forEach((s) => (s.tempo = b.dataset.allt));
        else if (b.dataset.allr) it.sets.forEach((s) => (s.restSec = Number(b.dataset.allr)));
        else if (b.dataset.allz) it.sets.forEach((s) => (s.zone = Number(b.dataset.allz)));
        else return;
        persist(); draw();
      };
    });
  };
  draw();
}

/* ---------------- библиотека готових програма ---------------- */
const lib = { cat: 'loss' };

function itemLine(x, ex) {
  const reps = Array.isArray(x.reps) ? [...new Set(x.reps)].join('/') : x.reps === null ? 'отказ' : x.reps;
  const dose = x.sec != null ? `${x.sets} × ${x.sec >= 120 ? Math.round(x.sec / 60) + ' мин' : x.sec + ' с'}` : `${x.sets} × ${reps}`;
  const extra = [x.tempo ? 'темпо ' + fmtTempo(x.tempo) : '', x.rest ? 'пауза ' + x.rest + ' с' : ''].filter(Boolean).join(' · ');
  return `<div class="litem" style="cursor:default;min-height:0;padding:7px 0"><div class="grow"><b>${esc(ex?.name || x.id)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</div>
    <div style="text-align:right"><b class="num">${dose}</b>${extra ? `<small class="muted" style="display:block">${extra}</small>` : ''}</div></div>`;
}

export async function renderLibrary(main) {
  const [exMap, clients] = await Promise.all([repo.exerciseMap(), repo.listClients()]);
  const plans = PROGRAM_LIBRARY.filter((p) => p.cat === lib.cat);
  main.innerHTML = `<div class="wrap">
    <a href="#/programi" class="muted" style="text-decoration:none">← Програми</a>
    <div class="phead"><div><div class="eyebrow">Библиотека</div><h1>Готови програми</h1></div></div>
    <p class="small muted">Планови по општеприхваћеним смјерницама за тренинг. „Додај у моје програме“ прави по један шаблон за сваки дан плана (за клијента или као општи шаблон), а затим их мијењате и заказујете као и остале програме. Килаже су празне — уписујете их по клијенту.</p>
    <div class="chips">${LIB_CATEGORIES.map(([k, v]) => `<button class="qchip ${lib.cat === k ? 'on' : ''}" data-cat="${k}">${v} (${PROGRAM_LIBRARY.filter((p) => p.cat === k).length})</button>`).join('')}</div>
    ${lib.cat.startsWith('sl-') ? `<div class="banner info small"><div><b>Upper & Lower програм.</b> Циклус од 4 седмице (${lib.cat === 'sl-m' ? '5 тренинга седмично, хипертрофија' : lib.cat === 'sl-m3' ? '3 тренинга седмично = 12 мјесечно; свака мишићна група најмање 2× седмично' : '4 тренинга седмично, програм за жене'}). Сваки тренинг: мобилност → кор → главни дио → кардио 20 мин. Прије сваке вјежбе 2–3 загријавајуће серије; одмор између серија 1:30–3 мин. „Додај цијели циклус“ прави шаблоне за све 4 седмице одједном.</div></div>` : ''}
    ${lib.cat.startsWith('hashi') ? '<div class="banner warn small"><div><b>Хашимото:</b> програм је за особе са стабилном терапијом и сагласношћу љекара. Ово није медицински савјет — при погоршању симптома клијента упутити ендокринологу.</div></div>' : ''}
    ${plans.map((p) => `<details class="card pad">
      <summary style="cursor:pointer;list-style:none"><div class="row between" style="gap:8px;align-items:flex-start"><div class="grow"><h3 style="margin:0">${esc(p.name)}</h3>
        <div class="chips" style="margin-top:6px"><span class="chip accent">${esc(p.level)}</span><span class="chip muted">${esc(p.days)}</span><span class="chip muted">${esc(p.weeks)}</span><span class="chip muted">${p.dayList.length} ${p.dayList.length === 1 ? 'тренинг' : 'тренинга'}</span></div></div>
        <span class="small muted">детаљи ▾</span></div></summary>
      <div class="stack" style="margin-top:12px">
        <div><div class="lbl">Циљ</div><p>${esc(p.goal)}</p></div>
        <div><div class="lbl">Принципи</div><ul class="find">${p.principles.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
        <div><div class="lbl">Прогресија</div><p>${esc(p.progression)}</p></div>
        ${p.dayList.map((d) => `<div class="card pad" style="background:var(--surface-2)"><div class="lbl">${esc(d.name)}</div><div class="list">${d.items.map((x) => itemLine(x, exMap.get(x.id))).join('')}</div></div>`).join('')}
        <div class="row"><button class="btn primary" data-add="${p.id}">Додај ову седмицу у моје програме</button>${p.cycle ? `<button class="btn" data-cycle="${p.cycle}">Додај цијели циклус (${PROGRAM_LIBRARY.filter((x) => x.cycle === p.cycle).length} седмице)</button>` : ''}</div>
      </div></details>`).join('')}
  </div>`;
  main.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => { lib.cat = b.dataset.cat; renderLibrary(main); }));
  main.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => addPlanDialog([PROGRAM_LIBRARY.find((p) => p.id === b.dataset.add)], clients, exMap)));
  main.querySelectorAll('[data-cycle]').forEach((b) => (b.onclick = () => addPlanDialog(PROGRAM_LIBRARY.filter((p) => p.cycle === b.dataset.cycle), clients, exMap)));
}

function addPlanDialog(plans, clients, exMap) {
  const n = plans.reduce((a, p) => a + p.dayList.length, 0);
  const m = openModal({
    title: plans.length > 1 ? 'Додај цијели циклус у програме' : 'Додај план у програме',
    body: `${plans.map((plan) => `<p><b>${esc(plan.name)}</b><br><span class="small muted">${plan.dayList.map((d) => esc(d.name)).join(', ')}</span></p>`).join('')}<p class="small muted">Биће направљено ${n} ${n === 1 ? 'шаблон' : 'шаблона'} (по један за сваки тренинг).</p>
      <div class="field"><label for="lc">Коме</label><select id="lc" class="inp"><option value="">Општи шаблон</option>${clients.map((c) => `<option value="${c.id}">${esc(fullName(c))}</option>`).join('')}</select></div>
      <label class="row" style="gap:10px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="ldl" ${plans.length > 1 ? 'checked' : ''} style="width:26px;height:26px;flex:none"><span><b>Додај и седмицу растерећења (deload)</b><br><span class="small muted">Лакша верзија ${plans.length > 1 ? 'посљедње седмице, као сљедећа седмица послије циклуса' : 'ове седмице'}: око половине серија, без отказа (RPE 6–7). Препорука: послије сваких 4–6 седмица тешког тренинга.</span></span></label>`,
    foot: '<button class="btn" data-close>Одустани</button><button class="btn primary" id="lok">Додај</button>',
  });
  m.querySelector('#lok').onclick = async () => {
    const clientId = m.querySelector('#lc').value || null;
    const ok = await save(async () => {
      for (const plan of plans) for (const d of plan.dayList) await repo.saveProgram({ name: `${plan.name} — ${d.name}`, note: planNote(plan, d), clientId, items: dayToItems(d, exMap) });
      if (m.querySelector('#ldl').checked) {
        const last = plans[plans.length - 1];
        for (const d of last.dayList) await repo.saveProgram({ name: `${last.name} — растерећење (deload) — ${d.name}`, note: DELOAD_NOTE + ' ' + planNote(last, d), clientId, items: deloadItems(dayToItems(d, exMap), (id) => isCardio(exMap.get(id))) });
      }
      return true;
    });
    if (ok) { const dl = m.querySelector('#ldl').checked ? plans[plans.length - 1].dayList.length : 0; closeModal(); toast(`Додато у програме: ${n + dl}${dl ? ` (од тога растерећење: ${dl})` : ''}.`); location.hash = '#/programi'; }
  };
}
