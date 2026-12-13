// Унос тренинга: расположење, сан, статус и табела серија. Све се чува аутоматски.
import { repo, save, queueSave, flushSaves, confirmDlg, toast, katStyle, fullName, openModal, closeModal } from '../core.js';
import { esc, fmtDate, fmtDateLong, fmtDateTime, fmtNum, parseNum, parseDuration, isValidDate, isValidTime } from '../../lib/util.js';
import { STATUS, STATUS_ORDER, MOOD_LABEL, TEMPO_HELP, fmtTempo, normalizeTempo, validateSet } from '../../domain/rules.js';
import { TYPE_SHORT } from '../../data/exercises-seed.js';
import { pickExercise, scheduleDialog } from '../dialogs.js';
import { activeInjuries, injuryWarnings } from './health.js';
import { e1rm, sessionLoad, exerciseBests, suggestKg, ageAt } from '../../domain/assessment.js';
import { isCardio, muscleOf } from '../../data/muscle-groups.js';
import { ZONES, hrMax, zoneRange } from '../../domain/cardio.js';
import { startRest, startExercise, stopTimer } from '../timer.js';
import { previousFrom } from '../../data/repo.js';
import { supersetGroups, groupLabel } from '../../domain/superset.js';
import { progression } from '../../domain/progression.js';
import { howTo } from '../../domain/howto.js';
import { cleanNuts } from '../../domain/nuts.js';

const UNIT = { kg: (v) => fmtNum(v) + ' кг', reps: (v) => v + ' пон.', sec: (v) => fmtNum(v) + ' с' };
const PICO = { up: '📈', reps: '➕', hold: '↔', down: '📉' };
/** Ред „Данас“: приједлог аутоматске прогресије (са дугметом да се упише у неурађене серије) */
function progText(p, se) {
  if (!p) return '';
  const open = se.sets.some((x) => !x.done);
  const main = p.kind === 'kg' ? UNIT.kg(p.to) + (p.reps ? ' × ' + p.reps : '') : UNIT[p.kind](p.to);
  const delta = p.to !== p.from && p.kind !== 'reps' ? ` (${p.to > p.from ? '+' : '−'}${UNIT[p.kind](Math.abs(p.to - p.from))})` : '';
  return `<div class="prev prog ${p.dir}"><span>${PICO[p.dir]} Данас: <b>${main}</b>${delta}</span>
    <span class="small muted">Прошли пут: ${esc(p.reason)} → ${esc(p.rule)}.</span>
    ${open ? `<button class="btn sm" data-prog="${p.kind}:${p.to}:${p.reps || ''}" title="Упиши приједлог у неурађене серије">Примијени</button>` : ''}</div>`;
}

/** 1200 → „20:00“ (минуте:секунде) */
export const fmtMin = (sec) => (sec === null || sec === undefined ? '' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);
/** Зоне пулса са опсезима за клијента (ако су познате године) */
export function zoneHelp(client, day) {
  const max = hrMax(ageAt(client?.birthDate, day));
  return `<div class="prev small">Зоне пулса${max ? ` (процијењени макс. пулс ≈ ${max})` : ' (% макс. пулса; унесите датум рођења клијента за откуцаје)'}: ${ZONES.map((Z) => { const r = zoneRange(Z.z, max); return `<b>${Z.z}</b> ${Z.name.toLowerCase()} ${r ? r.lo + '–' + r.hi : Z.lo + '–' + Z.hi + ' %'}`; }).join(' · ')}</div>`;
}

let ctx = null; // {session, client, exMap, opts, full}

/** Сажетак картице „Датум, програм, самочувство и напор“ док је затворена */
export function sumText(s) {
  const p = [s.time, s.programName,
    s.mood ? 'располож. ' + s.mood : null, s.sleep !== null && s.sleep !== undefined ? 'сан ' + fmtNum(s.sleep) + ' h' : null,
    s.rpe ? 'RPE ' + s.rpe : null, s.durationMin ? s.durationMin + ' мин' : null].filter(Boolean);
  return p.length ? p.join(' · ') : 'ништа није унесено — додирните да отворите';
}
const MORE_KEY = 'trener-trening-detalji';
const moreOpen = () => { try { return localStorage.getItem(MORE_KEY) === '1'; } catch { return false; } };

export async function render(main, [id]) {
  const full = await repo.getSessionFull(id);
  if (!full) { main.innerHTML = '<div class="wrap"><p class="empty card">Тренинг није пронађен (можда је обрисан).</p></div>'; return; }
  const [client, exMap, opts, programs] = await Promise.all([repo.getClient(full.session.clientId), repo.exerciseMap(), repo.getOptions(), repo.listPrograms()]);
  // историја клијента се учитава ЈЕДНОМ по отварању тренинга (не при свакој означеној серији)
  const [hSets, hSess] = await Promise.all([repo.listSets({ clientId: full.session.clientId }), repo.listSessions({ clientId: full.session.clientId })]);
  const hist = { sets: hSets.filter((x) => x.sessionId !== id), sessMap: new Map(hSess.map((x) => [x.id, x])) };
  ctx = { session: full.session, client, exMap, opts, full, main, hist };
  const s = full.session;
  const progNames = [...new Set(programs.map((p) => p.name))];

  main.innerHTML = `<div class="wrap">
    <a href="#/klijent/${s.clientId}" class="muted" style="text-decoration:none">← ${esc(fullName(client))}</a>
    <div class="phead"><div><div class="eyebrow">${esc(fullName(client))}</div><h1>Тренинг</h1><div class="muted">${fmtDateLong(s.date)}</div>${s.clientDoneAt ? `<div class="chip ok" title="Клијент је потврдио тренинг на свом телефону">📱 клијент потврдио ${fmtDateTime(s.clientDoneAt)}</div>` : ''}${s.clientNote ? `<p class="small">Порука клијента: „${esc(s.clientNote)}“</p>` : ''}${s.bodyWeightKg || cleanNuts(s.clientNuts) || s.clientEasy || s.clientCycle ? `<div class="row" style="gap:6px;margin-top:4px">${s.clientEasy ? '<span class="chip warn" title="Клијент је означио да је данас лакши дан">🪶 лакши дан</span>' : ''}${cycleChip(s.clientCycle)}${s.bodyWeightKg ? `<span class="chip" title="Унијела/унио клијент у упитнику">⚖️ ${fmtNum(s.bodyWeightKg)} kg</span>` : ''}${cleanNuts(s.clientNuts) ? `<span class="chip" title="Мали = урађена серија, велики = комплетан тренинг">🌰 ${s.clientNuts.s}${s.clientNuts.b ? ' + велики' : ''}</span>` : ''}</div>` : ''}</div>
      <div class="row"><button class="btn" data-act="copy">Копирај…</button><button class="btn" data-act="tpl">Сачувај као програм</button><button class="btn danger" data-act="del">Обриши</button></div></div>

    ${activeInjuries(client).length ? `<div class="banner bad"><div><b>Активне повреде/ограничења:</b> ${activeInjuries(client).map((i) => esc(i.area) + (i.note ? ' — ' + esc(i.note) : '')).join('; ')}</div></div>` : ''}
    <section class="card pad stack">
      <div class="field"><label>Статус</label><div class="statusbar" id="s-status">${STATUS_ORDER.map((k) => `<button data-st="${k}" class="st-${k} ${s.status === k ? 'on' : ''}" aria-pressed="${s.status === k}">${STATUS[k]}</button>`).join('')}</div></div>
    </section>

    <details class="card s-more" id="s-more"${moreOpen() ? ' open' : ''}>
      <summary><span class="lbl">Датум, програм, самочувство и напор</span><span class="small muted" id="s-sum">${esc(sumText(s))}</span></summary>
      <div class="pad stack">
      <div class="fgrid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
        <div class="field"><label for="s-date">Датум</label><input id="s-date" class="inp" type="date" value="${s.date}"></div>
        <div class="field"><label for="s-time">Вријеме (необавезно)</label><input id="s-time" class="inp" type="time" value="${esc(s.time || '')}"></div>
        <div class="field" style="grid-column:span 2"><label for="s-prog">Назив програма</label><input id="s-prog" class="inp" list="prognames" value="${esc(s.programName || '')}" autocomplete="off">
          <datalist id="prognames">${progNames.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
      </div>
      <div class="row between"><div class="lbl">Расположење (1–5)</div><button class="btn ghost sm" data-act="mood-clear">Без уноса</button></div>
      <div class="moods" id="s-mood">${[1, 2, 3, 4, 5].map((v) => `<button class="mood ${s.mood === v ? 'on' : ''}" data-mood="${v}" aria-pressed="${s.mood === v}"><b>${v}</b><small>${MOOD_LABEL[v]}</small></button>`).join('')}</div>
      <p class="small muted" id="mood-txt">${s.mood ? `Изабрано: ${s.mood} – ${MOOD_LABEL[s.mood]}` : 'Није унесено (не рачуна се као нула).'}</p>
      <div class="row" style="align-items:flex-end">
        <div class="field" style="width:150px"><label for="s-sleep">Сан (сати)</label><input id="s-sleep" class="inp" inputmode="decimal" placeholder="нпр. 7,5" value="${s.sleep === null || s.sleep === undefined ? '' : fmtNum(s.sleep)}"></div>
        <div class="chips" id="s-sleepq">${opts.sleepPresets.map((v) => `<button class="qchip ${s.sleep === v ? 'on' : ''}" data-sleep="${v}">${fmtNum(v)}</button>`).join('')}<button class="qchip" data-sleep="">✕</button></div>
      </div>
      <p class="err" id="sleep-err"></p>
      <div class="field"><label for="s-note">Напомена (необавезно)</label><textarea id="s-note" class="inp" rows="2">${esc(s.note || '')}</textarea></div>

      <div class="stack" id="effort">
      <div class="lbl">Опоравак прије тренинга (1 = лоше, 5 = одлично)</div>
      <div class="fgrid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
        ${[['soreness', 'Бол у мишићима (1 = слаб, 5 = јак)'], ['energy', 'Енергија (1 = слаба, 5 = јака)'], ['stress', 'Стрес (1 = слаб, 5 = јак)']].map(([k, l]) => `<div class="field"><span class="small muted">${l}</span><div class="seg">${[1, 2, 3, 4, 5].map((v) => `<button data-rec="${k}" data-v="${v}" class="${s[k] === v ? 'on' : ''}">${v}</button>`).join('')}</div></div>`).join('')}
      </div>
      <div class="lbl">Напор и трајање (послије тренинга)</div>
      <div class="field"><span class="small muted">Колико је тренинг био тежак (RPE): 1 = веома лако, 10 = максимално</span>
        <div class="chips">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => `<button class="qchip ${s.rpe === v ? 'on' : ''}" data-rpe="${v}">${v}</button>`).join('')}<button class="qchip" data-rpe="">✕</button></div></div>
      <div class="row" style="align-items:flex-end"><div class="field" style="width:150px"><label for="s-dur">Трајање (мин.)</label><input id="s-dur" class="inp" inputmode="numeric" value="${s.durationMin ?? ''}"></div>
        <div class="chips">${[30, 45, 60, 75, 90].map((v) => `<button class="qchip" data-dur="${v}">${v}</button>`).join('')}</div>
        <span class="small muted" id="s-load">${sessionLoad({ ...s, status: 'done' }) ? 'Оптерећење тренинга: <b>' + sessionLoad({ ...s, status: 'done' }) + '</b> (RPE × мин.)' : ''}</span></div>
      </div>
      </div>
    </details>

    <div id="exlist" class="stack"></div>
    <button class="btn primary big" data-act="addex">+ Додај вјежбу из библиотеке</button>
    <details class="card pad"><summary class="lbl" style="cursor:pointer;min-height:36px;display:flex;align-items:center">Шта значи темпо (нпр. 3–1–1–0)?</summary><p class="small" style="margin-top:6px">${esc(TEMPO_HELP)}</p></details>
  </div>`;

  bindHeader(main);
  await drawExercises();
}

/* ---------------- заглавље тренинга ---------------- */
function bindHeader(main) {
  const s = ctx.session;
  const sumEl = main.querySelector('#s-sum');
  const resum = () => { if (sumEl) sumEl.textContent = sumText(ctx.session); };
  const upd = async (changes) => { const r = await save(async () => { ctx.session = await repo.updateSession(s.id, changes); return ctx.session; }); resum(); return r; };
  const det = main.querySelector('#s-more');
  det.ontoggle = () => { try { localStorage.setItem(MORE_KEY, det.open ? '1' : '0'); } catch { /* */ } };
  // поља која се чувају са закашњењем (док се куца) освјежавају ctx при чувању
  const qs = (key, ch) => queueSave(key, async () => { ctx.session = await repo.updateSession(s.id, ch()); resum(); return ctx.session; });
  main.querySelector('#s-date').onchange = async (e) => { if (!isValidDate(e.target.value)) return toast('Неисправан датум.', 'bad'); if (await upd({ date: e.target.value })) main.querySelector('.phead .muted').textContent = fmtDateLong(e.target.value); };
  main.querySelector('#s-time').onchange = (e) => { const v = e.target.value || null; if (v && !isValidTime(v)) return toast('Неисправно вријеме.', 'bad'); upd({ time: v }); };
  main.querySelector('#s-prog').oninput = (e) => qs('s-prog', () => ({ programName: e.target.value.trim() }));
  main.querySelector('#s-note').oninput = (e) => qs('s-note', () => ({ note: e.target.value }));
  main.querySelectorAll('[data-st]').forEach((b) => (b.onclick = async () => {
    if (await upd({ status: b.dataset.st })) main.querySelectorAll('[data-st]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  }));
  const setMood = async (v) => {
    if (!(await upd({ mood: v }))) return;
    main.querySelectorAll('[data-mood]').forEach((x) => { const on = Number(x.dataset.mood) === v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    main.querySelector('#mood-txt').textContent = v ? `Изабрано: ${v} – ${MOOD_LABEL[v]}` : 'Није унесено (не рачуна се као нула).';
  };
  main.querySelectorAll('[data-mood]').forEach((b) => (b.onclick = () => setMood(Number(b.dataset.mood))));
  main.querySelector('[data-act="mood-clear"]').onclick = () => setMood(null);
  const loadTxt = () => { const l = sessionLoad({ ...ctx.session, status: 'done' }); main.querySelector('#s-load').innerHTML = l ? 'Оптерећење тренинга: <b>' + l + '</b> (RPE × мин.)' : ''; };
  main.querySelectorAll('[data-rec]').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.rec, v = Number(b.dataset.v), nv = ctx.session[k] === v ? null : v;
    if (await upd({ [k]: nv })) main.querySelectorAll(`[data-rec="${k}"]`).forEach((x) => x.classList.toggle('on', Number(x.dataset.v) === nv));
  }));
  main.querySelectorAll('[data-rpe]').forEach((b) => (b.onclick = async () => {
    const v = b.dataset.rpe ? Number(b.dataset.rpe) : null;
    if (await upd({ rpe: v })) { main.querySelectorAll('[data-rpe]').forEach((x) => x.classList.toggle('on', x.dataset.rpe !== '' && Number(x.dataset.rpe) === v)); loadTxt(); }
  }));
  const durInp = main.querySelector('#s-dur');
  const setDur = async (raw) => {
    const v = parseNum(raw);
    if (Number.isNaN(v) || (v !== null && (v <= 0 || v > 600))) { durInp.classList.add('bad'); return toast('Трајање: број минута од 1 до 600.', 'bad'); }
    durInp.classList.remove('bad');
    if (await upd({ durationMin: v })) loadTxt();
  };
  durInp.onchange = () => setDur(durInp.value);
  main.querySelectorAll('[data-dur]').forEach((b) => (b.onclick = () => { durInp.value = b.dataset.dur; setDur(b.dataset.dur); }));
  const sleepInp = main.querySelector('#s-sleep'), sleepErr = main.querySelector('#sleep-err');
  const setSleep = (raw, immediate) => {
    const v = parseNum(raw);
    const bad = Number.isNaN(v) || (v !== null && (v < 0 || v > 24));
    sleepInp.classList.toggle('bad', bad);
    sleepErr.textContent = bad ? 'Сан мора бити број између 0 и 24 (нпр. 7,5). Није сачувано.' : '';
    main.querySelectorAll('[data-sleep]').forEach((x) => x.classList.toggle('on', x.dataset.sleep !== '' && Number(x.dataset.sleep) === v));
    if (bad) return;
    immediate ? upd({ sleep: v }) : qs('s-sleep', () => ({ sleep: v }));
  };
  sleepInp.oninput = () => setSleep(sleepInp.value, false);
  main.querySelectorAll('[data-sleep]').forEach((b) => (b.onclick = () => { sleepInp.value = b.dataset.sleep === '' ? '' : fmtNum(Number(b.dataset.sleep)); setSleep(sleepInp.value, true); }));

  main.querySelector('[data-act="addex"]').onclick = () => pickExercise(async (ex) => {
    const se = await save(() => repo.addExerciseToSession(s.id, ex.id, 1));
    if (se) { ctx.exMap.set(ex.id, ex); await drawExercises(); document.getElementById('se-' + se.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    const w = injuryWarnings(ctx.client, ex);
    if (w.length) toast('⚠ Пажња, повреда клијента: ' + w.join('; '), 'bad');
  });
  main.querySelector('[data-act="del"]').onclick = async () => {
    if (!(await confirmDlg(`Трајно уклонити овај тренинг (${fmtDate(s.date)}) са свим серијама? Ако тренинг није одржан, боље је поставити статус „Прескочен“.`, { okText: 'Обриши тренинг', danger: true }))) return;
    if ((await save(() => repo.deleteSession(s.id))) !== null) { toast('Тренинг је обрисан.'); location.hash = `#/klijent/${s.clientId}`; }
  };
  main.querySelector('[data-act="copy"]').onclick = () => scheduleDialog({ clientId: s.clientId, date: s.date, title: 'Копирај тренинг на други датум / клијенту', copySessionId: s.id }, (n) => { location.hash = `#/trening/${n.id}`; });
  main.querySelector('[data-act="tpl"]').onclick = () => {
    const m = openModal({
      title: 'Сачувај као програм',
      body: `<div class="field"><label for="tn">Назив програма</label><input id="tn" class="inp" value="${esc(s.programName || 'Нови програм')}" autofocus></div>
        <label class="row"><input type="checkbox" id="tc" style="width:24px;height:24px"> Само за овог клијента (${esc(fullName(ctx.client))})</label>
        <p class="small muted">Одрађене вриједности (или план, гдје нема уноса) постају планиране вриједности шаблона.</p>`,
      foot: '<button class="btn" data-close>Одустани</button><button class="btn primary" id="tok">Сачувај</button>',
    });
    m.querySelector('#tok').onclick = async () => {
      const p = await save(() => repo.sessionToProgram(s.id, { name: m.querySelector('#tn').value, clientId: m.querySelector('#tc').checked ? s.clientId : null }));
      if (p) { closeModal(); toast('Програм је сачуван.'); }
    };
  };
}

/* ---------------- вјежбе и серије ---------------- */
function prevText(ex, prev) {
  if (!prev) return 'Претходно: нема ранијег резултата за ову вјежбу.';
  const parts = prev.sets.map((x) => {
    if (isCardio(ex)) return [x.durationSec ? fmtMin(x.durationSec) + ' мин' : null, x.distanceKm ? fmtNum(x.distanceKm) + ' km' : null, x.avgHr ? 'пулс ' + x.avgHr : null, x.zone ? 'зона ' + x.zone : null].filter(Boolean).join(', ') || '—';
    if (ex.type === 'time') return x.durationSec !== null ? `${fmtNum(x.durationSec)} с${x.weightKg ? ' @' + fmtNum(x.weightKg) + ' кг' : ''}` : '—';
    if (ex.type === 'bw') return `${x.reps ?? '—'}${x.weightKg ? ' (+' + fmtNum(x.weightKg) + ' кг)' : ''}`;
    return `${x.weightKg !== null ? fmtNum(x.weightKg) : '—'} кг × ${x.reps ?? '—'}`;
  });
  return `Претходно (<b>${fmtDate(prev.session.date)}</b>${prev.session.programName ? ', ' + esc(prev.session.programName) : ''}): <b>${parts.join(' · ')}</b>`;
}

const val = (v, f = fmtNum) => (v === null || v === undefined ? '' : f(v));
const has = (v) => v !== null && v !== undefined;

/** Максимуми клијента за вјежбу (из ранијих завршених тренинга) — ред испод назива вјежбе */
export function bestText(ex, b) {
  if (!b) return '';
  const parts = [];
  if (ex.type === 'time') { if (b.dur) parts.push(`најдуже <b>${fmtNum(b.dur.sec)} с</b> (${fmtDate(b.dur.date)})`); }
  else {
    if (b.top) parts.push(`највише <b>${fmtNum(b.top.kg)} кг × ${b.top.reps}</b> (${fmtDate(b.top.date)})`);
    if (b.e1 && ex.type === 'load') parts.push(`процијењени 1RM <b>${fmtNum(b.e1.value, 1)} кг</b>`);
    if (b.reps && (ex.type === 'bw' || !b.top)) parts.push(`највише понављања <b>${b.reps.reps}${b.reps.kg ? ' (+' + fmtNum(b.reps.kg) + ' кг)' : ''}</b> (${fmtDate(b.reps.date)})`);
  }
  return parts.length ? `<div class="prev best">🏆 Максимум: ${parts.join(' · ')}<div class="small">Сиве вриједности у празним пољима = максимум клијента${ex.type === 'load' && b.e1 ? '; испод поља кг је приједлог за планирана понављања' : ''}.</div></div>` : '';
}

/** Позадинске (сиве) вриједности празних поља: максимум клијента, а без историје — план */
function ghost(ex, st, b) {
  const g = { a: null, kg: null, sug: null };
  if (ex.type === 'time') g.a = b?.dur ? b.dur.sec : st.planDurationSec;
  else if (ex.type === 'bw') { g.a = b?.reps ? b.reps.reps : st.planReps; g.kg = b?.reps?.kg ? b.reps.kg : st.planWeightKg; }
  else {
    g.a = b?.top ? b.top.reps : st.planReps;
    g.kg = b?.top ? b.top.kg : st.planWeightKg;
    const r = has(st.reps) ? st.reps : st.planReps;
    if (b?.e1 && r > 0) g.sug = { reps: r, kg: suggestKg(b.e1.value, r) };
  }
  return g;
}

/** Ред серије за кардио: трајање, удаљеност, просјечни пулс, зона */
function cardioRow(ex, se, st, i) {
  const planLine = (v, f = fmtNum) => (has(v) ? `<div class="plan">план ${f(v)}</div>` : '');
  const cell = (cls, f, lbl, v, ph, mode, plan = '') => `<div class="${cls}"><span class="mlbl">${lbl}</span><input class="inp num" data-f="${f}" inputmode="${mode}" value="${esc(v)}" placeholder="${ph}" aria-label="${lbl}, серија ${i + 1}">${plan}</div>`;
  return `<div class="setgrid ${st.done ? 'done' : ''}" data-set="${st.id}">
    <div class="no" aria-label="Серија ${i + 1}">${i + 1}</div>
    ${cell('c-a', 'durationSec', 'Трајање (мин:сек)', fmtMin(st.durationSec), has(st.planDurationSec) ? fmtMin(st.planDurationSec) : 'нпр. 20:00', 'text', planLine(st.planDurationSec, fmtMin) + tmrBtn(st))}
    ${cell('c-b', 'distanceKm', 'Удаљеност (km)', val(st.distanceKm), has(st.planDistanceKm) ? fmtNum(st.planDistanceKm) : 'km', 'decimal', planLine(st.planDistanceKm))}
    ${cell('c-c', 'avgHr', 'Просјечни пулс', val(st.avgHr, String), 'отк/мин', 'numeric')}
    ${cell('c-d', 'zone', 'Зона (1–5)', val(st.zone, String), has(st.planZone) ? String(st.planZone) : '1–5', 'numeric', planLine(st.planZone, String))}
    <div class="c-ok"><span class="mlbl">Готово</span><button class="chk ${st.done ? 'on' : ''}" data-done aria-pressed="${!!st.done}" aria-label="Завршено, серија ${i + 1}">✓</button></div>
    <div class="c-note"><span class="mlbl">Напомена</span><input class="inp note" data-f="note" value="${esc(st.note || '')}" placeholder="нпр. нагиб 5 %, ниво 8" aria-label="Напомена, серија ${i + 1}"></div>
    <div class="setacts">
      ${i > 0 ? `<button class="btn sm" data-prevcopy title="Копирај вриједности претходне серије">= прет.</button>` : ''}
      <button class="btn sm" data-dup title="Направи копију ове серије">Копија</button>
      <button class="btn icon sm danger" data-rm title="Уклони серију" aria-label="Уклони серију">✕</button></div>
  </div>`;
}

/** Дугме штоперице за серију на вријеме: са планом одбројава, без плана броји навише */
const tmrBtn = (st) => `<button class="btn sm tmr" data-tmr title="Штоперица: ${has(st.planDurationSec) ? 'одбројава од плана' : 'броји навише'}; при заустављању уписује вријеме">⏱ ${has(st.planDurationSec) ? fmtMin(st.planDurationSec) : 'Старт'}</button>`;

function setRow(ex, se, st, i, b = null) {
  if (isCardio(ex)) return cardioRow(ex, se, st, i);
  const g = ghost(ex, st, b);
  const isTime = ex.type === 'time';
  const a = isTime
    ? { f: 'durationSec', v: val(st.durationSec), plan: st.planDurationSec, ph: 'с', lbl: 'Трајање (с)', mode: 'decimal' }
    : { f: 'reps', v: val(st.reps, String), plan: st.planReps, ph: 'пон.', lbl: 'Понављања', mode: 'numeric' };
  const kgLbl = ex.type === 'load' ? 'Оптерећење (кг)' : 'Додатно кг';
  return `<div class="setgrid ${st.done ? 'done' : ''}" data-set="${st.id}">
    <div class="no" aria-label="Серија ${i + 1}">${i + 1}</div>
    <div class="c-a"><span class="mlbl">${a.lbl}</span><input class="inp num" data-f="${a.f}" inputmode="${a.mode}" value="${esc(a.v)}" placeholder="${has(g.a) ? fmtNum(g.a) : a.ph}" aria-label="${a.lbl}, серија ${i + 1}">
      ${a.plan !== null && a.plan !== undefined ? `<div class="plan">план ${fmtNum(a.plan)}</div>` : ''}${isTime ? tmrBtn(st) : ''}</div>
    <div class="c-b"><span class="mlbl">${kgLbl}</span><input class="inp num" data-f="weightKg" inputmode="decimal" value="${esc(val(st.weightKg))}" placeholder="${has(g.kg) ? fmtNum(g.kg) : ex.type === 'load' ? 'кг' : '—'}" aria-label="${kgLbl}, серија ${i + 1}">
      ${st.planWeightKg !== null && st.planWeightKg !== undefined ? `<div class="plan">план ${fmtNum(st.planWeightKg)}</div>` : ''}${g.sug && g.sug.kg ? `<div class="plan sug" title="Из процијењеног 1RM клијента">за ${g.sug.reps} пон. ≈ ${fmtNum(g.sug.kg)}</div>` : ''}</div>
    <div class="c-c"><span class="mlbl">Темпо</span><input class="inp num" data-f="tempo" value="${esc(fmtTempo(st.tempo))}" placeholder="3–1–1–0" aria-label="Темпо, серија ${i + 1}"></div>
    <div class="c-d"><span class="mlbl">Пауза (с)</span><input class="inp num" data-f="restSec" inputmode="numeric" value="${esc(val(st.restSec))}" placeholder="сек." aria-label="Пауза, серија ${i + 1}"></div>
    <div class="c-ok"><span class="mlbl">Готово</span><button class="chk ${st.done ? 'on' : ''}" data-done aria-pressed="${!!st.done}" aria-label="Завршено, серија ${i + 1}">✓</button></div>
    <div class="c-note"><span class="mlbl">Напомена</span><input class="inp note" data-f="note" value="${esc(st.note || '')}" placeholder="…" aria-label="Напомена, серија ${i + 1}"></div>
    <div class="setacts">
      ${i > 0 ? `<button class="btn sm" data-prevcopy title="Копирај вриједности претходне серије">= прет.</button>` : ''}
      <button class="btn sm" data-dup title="Направи копију ове серије">Копија</button>
      <button class="btn icon sm danger" data-rm title="Уклони серију" aria-label="Уклони серију">✕</button></div>
  </div>`;
}

async function drawExercises() {
  const full = await repo.getSessionFull(ctx.session.id);
  ctx.full = full;
  const root = ctx.main.querySelector('#exlist');
  if (!full.exercises.length) { root.innerHTML = '<p class="empty card">Тренинг још нема вјежби. Додајте вјежбу дугметом испод.</p>'; return; }
  const { hist } = ctx;
  const prevs = full.exercises.map((e) => previousFrom(hist.sets, hist.sessMap, e.exerciseId, ctx.session));
  const progs = full.exercises.map((e, i) => {
    const ex = ctx.exMap.get(e.exerciseId);
    if (!prevs[i] || !ex || isCardio(ex)) return null;
    const p2 = previousFrom(hist.sets, hist.sessMap, e.exerciseId, prevs[i].session);
    const setsOf = (s) => hist.sets.filter((x) => x.sessionId === s.id && x.exerciseId === e.exerciseId);
    return progression(ex, setsOf(prevs[i].session), { rpe: prevs[i].session.rpe, prev2Sets: p2 ? setsOf(p2.session) : null });
  });
  const bests = exerciseBests(hist.sets, hist.sessMap, { excludeSessionId: ctx.session.id });
  const { opts } = ctx;
  const groups = supersetGroups(full.exercises);
  root.innerHTML = full.exercises.map((se, idx) => {
    const g = groups[idx];
    const ex = ctx.exMap.get(se.exerciseId) || { name: 'Непозната вјежба', type: 'load', category: '' };
    const doneN = se.sets.filter((x) => x.done).length;
    return `<section class="card exc${g ? ' ss' + (g.pos === 1 ? ' ss-first' : '') + (g.last ? ' ss-last' : '') : ''}" style="${katStyle(ex.category)}" id="se-${se.id}" data-se="${se.id}">
      <div class="exhead"><h3>${idx + 1}. ${esc(ex.name)}</h3>${g ? `<span class="chip ss-chip" title="${g.last ? 'Послије ове вјежбе пауза' : 'Без паузе — одмах сљедећа вјежба'}">${groupLabel(g)}</span>` : ''}<span class="kat" style="${katStyle(ex.category)}">${esc(ex.category)}</span>${muscleOf(ex) && muscleOf(ex) !== ex.category ? `<span class="chip">${esc(muscleOf(ex))}</span>` : ''}<span class="chip muted">${isCardio(ex) ? 'кардио' : TYPE_SHORT[ex.type]}</span><span class="chip ${doneN === se.sets.length && doneN ? 'ok' : 'muted'}">${doneN}/${se.sets.length}</span>${injuryWarnings(ctx.client, ex).length ? `<span class="chip bad" title="${esc(injuryWarnings(ctx.client, ex).join('; '))}">⚠ повреда: ${esc(injuryWarnings(ctx.client, ex)[0])}</span>` : ''}
        <div class="row" style="gap:4px"><a class="btn sm" href="${esc(howTo(ex).url)}" target="_blank" rel="noopener" title="Како се изводи (видео)" aria-label="Како се изводи">▶</a>${idx < full.exercises.length - 1 ? `<button class="btn sm ${se.linkNext ? 'primary' : ''}" data-link aria-pressed="${!!se.linkNext}" title="${se.linkNext ? 'Раздвоји од сљедеће вјежбе' : 'Споји са сљедећом вјежбом (суперсерија / кружни)'}">🔗 ${se.linkNext ? 'Спојено' : 'Споји'}</button>` : ''}<button class="btn icon sm" data-mv="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Помјери горе">↑</button><button class="btn icon sm" data-mv="1" ${idx === full.exercises.length - 1 ? 'disabled' : ''} aria-label="Помјери доле">↓</button><button class="btn icon sm danger" data-rmex aria-label="Уклони вјежбу">✕</button></div></div>
      ${ctx.session.clientExNotes?.[se.id] ? `<div class="banner info small"><div>📱 Биљешка клијента: „${esc(ctx.session.clientExNotes[se.id])}“</div></div>` : ''}
      <div class="prev">${prevText(ex, prevs[idx])}</div>${progText(progs[idx], se)}${isCardio(ex) ? zoneHelp(ctx.client, ctx.session.date) : bestText(ex, bests.get(se.exerciseId))}
      ${isCardio(ex) ? `<div class="presets"><span class="lbl">Трајање за све:</span>${[600, 900, 1200, 1800, 2700].map((d) => `<button class="qchip" data-alldur="${d}">${d / 60} мин</button>`).join('')}<span class="lbl" style="margin-left:10px">Зона за све:</span>${ZONES.map((Z) => `<button class="qchip" data-allzone="${Z.z}" title="${Z.name}">${Z.z}</button>`).join('')}</div>
      <div class="setgrid head"><div>Сер.</div><div>Трајање (мин:сек)</div><div>Удаљеност (km)</div><div>Пулс (просјек)</div><div>Зона</div><div>Готово</div><div>Напомена</div><div></div></div>` : `
      <div class="presets"><span class="lbl">Темпо за све:</span>${opts.tempoPresets.map((t) => `<button class="qchip" data-alltempo="${esc(t)}">${esc(fmtTempo(t))}</button>`).join('')}</div>
      <div class="presets"><span class="lbl">Пауза за све:</span>${opts.restPresets.map((r) => `<button class="qchip" data-allrest="${r}">${r} с</button>`).join('')}
        ${ex.type === 'time' ? `<span class="lbl" style="margin-left:10px">Трајање за све:</span>${opts.durationPresets.map((d) => `<button class="qchip" data-alldur="${d}">${d >= 60 ? fmtNum(d / 60) + ' мин' : d + ' с'}</button>`).join('')}` : ''}</div>
      <div class="setgrid head"><div>Сер.</div><div>${ex.type === 'time' ? 'Трајање (с)' : 'Понављања'}</div><div>${ex.type === 'load' ? 'Оптерећење (кг)' : 'Додатно кг'}</div><div>Темпо</div><div>Пауза (с)</div><div>Готово</div><div>Напомена</div><div></div></div>`}
      ${se.sets.map((st, i) => setRow(ex, se, st, i, bests.get(se.exerciseId))).join('')}
      <div class="exfoot"><button class="btn" data-addset>+ Серија</button>${se.sets.length ? '<button class="btn" data-copylast>+ Копија посљедње</button>' : ''}
        <input class="inp" data-senote style="flex:1 1 200px;width:auto" placeholder="Напомена уз вјежбу" value="${esc(se.note || '')}"></div>
    </section>`;
  }).join('');
  bindExercises(root);
}

function parseField(f, raw) {
  if (f === 'note') return { v: raw };
  if (f === 'tempo') { const t = normalizeTempo(raw); return t === false ? { err: 'Темпо: четири броја, нпр. 3-1-1-0' } : { v: t }; }
  const v = f === 'durationSec' ? parseDuration(raw) : parseNum(raw);
  if (Number.isNaN(v)) return { err: 'Унесите број (зарез или тачка за децимале).' };
  const e = validateSet({ [f]: v });
  return e[f] ? { err: e[f] } : { v };
}

function bindExercises(root) {
  root.oninput = (e) => {
    const inp = e.target;
    if (inp.dataset.senote !== undefined) {
      const seId = inp.closest('[data-se]').dataset.se;
      return queueSave('sen-' + seId, () => repo.updateSessionExercise(seId, { note: inp.value }));
    }
    const row = inp.closest('[data-set]'); if (!row || !inp.dataset.f) return;
    const f = inp.dataset.f;
    if (f === 'tempo') return; // темпо се чува при изласку из поља (change)
    const r = parseField(f, inp.value);
    inp.classList.toggle('bad', !!r.err); inp.title = r.err || '';
    if (r.err) return;
    queueSave(`set-${row.dataset.set}-${f}`, () => repo.updateSet(row.dataset.set, { [f]: r.v }));
  };
  root.onchange = (e) => {
    const inp = e.target; const row = inp.closest('[data-set]');
    if (!row || inp.dataset.f !== 'tempo') return;
    const r = parseField('tempo', inp.value);
    inp.classList.toggle('bad', !!r.err); inp.title = r.err || '';
    if (r.err) return toast(r.err, 'bad');
    inp.value = fmtTempo(r.v);
    save(() => repo.updateSet(row.dataset.set, { tempo: r.v }));
  };
  root.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const seEl = b.closest('[data-se]'); const seId = seEl?.dataset.se;
    const row = b.closest('[data-set]'); const setId = row?.dataset.set;
    const se = ctx.full.exercises.find((x) => x.id === seId);
    const redraw = async (p) => { if ((await save(() => p)) !== null) await drawExercises(); };

    if (b.hasAttribute('data-done')) {
      // прво сачувај текући унос, па читај серију из базе (не из старог приказа)
      await flushSaves();
      const st = await repo.getSet(setId);
      const on = !st.done;
      const ch = { done: on ? 1 : 0 };
      // брзи унос: ако нема стварног уноса, при означавању се преузима план
      if (on) {
        if (st.reps === null && st.planReps !== null) ch.reps = st.planReps;
        if (st.weightKg === null && st.planWeightKg !== null) ch.weightKg = st.planWeightKg;
        if (st.durationSec === null && st.planDurationSec !== null) ch.durationSec = st.planDurationSec;
        if ((st.distanceKm ?? null) === null && (st.planDistanceKm ?? null) !== null) ch.distanceKm = st.planDistanceKm;
        if ((st.zone ?? null) === null && (st.planZone ?? null) !== null) ch.zone = st.planZone;
      }
      const ok = await save(() => repo.updateSet(setId, ch));
      if (ok && on) checkRecord(ok);
      if (ok && on) return afterDone(ok);
      if (ok) stopTimer();
      return ok && drawExercises();
    }
    if (b.hasAttribute('data-tmr')) {
      await flushSaves();
      const st = await repo.getSet(setId);
      const ex = ctx.exMap.get(se.exerciseId);
      const n = se.sets.findIndex((x) => x.id === setId) + 1;
      startExercise({
        planSec: st.planDurationSec, label: `${ex?.name || 'Вјежба'} · серија ${n}`,
        onStop: async (sec) => {
          const ok = await save(() => repo.updateSet(setId, { durationSec: sec, done: 1 }));
          if (ok) { toast(`Уписано: ${fmtMin(sec)} (серија ${n})`); await afterDone(ok); }
        },
      });
      return;
    }
    if (b.hasAttribute('data-prevcopy')) return redraw(flushThen(() => repo.copyPreviousSet(setId)));
    if (b.hasAttribute('data-dup')) return redraw(flushThen(() => repo.addSet(seId, setId)));
    if (b.hasAttribute('data-rm')) {
      if (!(await confirmDlg('Уклонити ову серију?', { okText: 'Уклони', danger: true }))) return;
      return redraw(repo.removeSet(setId));
    }
    if (b.hasAttribute('data-addset')) return redraw(flushThen(() => repo.addSet(seId)));
    if (b.hasAttribute('data-copylast')) return redraw(flushThen(() => repo.addSet(seId, se.sets[se.sets.length - 1].id)));
    if (b.dataset.mv) return redraw(repo.moveSessionExercise(seId, Number(b.dataset.mv)));
    if (b.hasAttribute('data-link')) return redraw(repo.updateSessionExercise(seId, { linkNext: se.linkNext ? 0 : 1 }));
    if (b.hasAttribute('data-rmex')) {
      const ex = ctx.exMap.get(se.exerciseId);
      if (!(await confirmDlg(`Уклонити вјежбу „${esc(ex?.name || '')}“ и све њене серије из овог тренинга?`, { okText: 'Уклони', danger: true }))) return;
      return redraw(repo.removeSessionExercise(seId));
    }
    if (b.dataset.prog) {
      const [kind, v, r] = b.dataset.prog.split(':');
      const ch = kind === 'kg' ? { weightKg: Number(v), ...(r ? { planReps: Number(r) } : {}) } : kind === 'reps' ? { planReps: Number(v) } : { planDurationSec: Number(v) };
      const se = ctx.full.exercises.find((x) => x.id === seId);
      return redraw(flushThen(async () => { for (const x of se.sets) if (!x.done) await repo.updateSet(x.id, ch); }));
    }
    if (b.dataset.alltempo) return redraw(flushThen(() => repo.applyToAllSets(seId, { tempo: b.dataset.alltempo })));
    if (b.dataset.allrest) return redraw(flushThen(() => repo.applyToAllSets(seId, { restSec: Number(b.dataset.allrest) })));
    if (b.dataset.allzone) return redraw(flushThen(() => repo.applyToAllSets(seId, { zone: Number(b.dataset.allzone) })));
    if (b.dataset.alldur) return redraw(flushThen(() => repo.applyToAllSets(seId, { durationSec: Number(b.dataset.alldur) })));
  };
}

/** Послије урађене серије: тренинг прелази у „У току“, приказ се освјежава и креће пауза */
async function afterDone(set) {
  if (ctx.session.status === 'planned') {
    ctx.session = await repo.updateSession(ctx.session.id, { status: 'active' });
    ctx.main.querySelectorAll('[data-st]').forEach((x) => x.classList.toggle('on', x.dataset.st === 'active'));
  }
  await drawExercises();
  const left = ctx.full.exercises.reduce((a, e) => a + e.sets.filter((x) => !x.done).length, 0);
  if (!left) { stopTimer(); return toast('Све серије су урађене. 💪 Поставите статус „Завршен“.'); }
  const ex = ctx.exMap.get(set.exerciseId);
  // суперсерија / кружни: без паузе до посљедње вјежбе у групи
  const i = ctx.full.exercises.findIndex((e) => e.id === set.sessionExerciseId);
  const g = supersetGroups(ctx.full.exercises)[i];
  if (g && !g.last) {
    stopTimer();
    const next = ctx.exMap.get(ctx.full.exercises[i + 1]?.exerciseId);
    return toast(`→ Без паузе: ${next?.name || 'сљедећа вјежба'} (${groupLabel({ ...g, pos: g.pos + 1 })})`);
  }
  if (!isCardio(ex || {})) startRest(set.restSec, (g ? 'Пауза послије круга ' + g.letter : 'Пауза') + ' · ' + (ex?.name || ''));
}

/** Прво сачувај све што се још куца, па онда изврши структурну измјену */
async function flushThen(fn) {

  await flushSaves();
  return fn();
}

/** Обавјештење „нови рекорд“: процијењени 1RM серије већи од свих ранијих завршених серија те вјежбе */
async function checkRecord(set) {
  const now = e1rm(set.weightKg, set.reps);
  if (!now) return;
  const here = ctx.full.exercises.flatMap((e) => e.sets);
  const sets = [...ctx.hist.sets, ...here].filter((x) => x.exerciseId === set.exerciseId && x.id !== set.id && x.done === 1);
  if (!sets.length) return; // први пут — нема са чиме поредити
  const best = Math.max(0, ...sets.map((x) => e1rm(x.weightKg, x.reps) || 0));
  if (best > 0 && now > best + 0.01) toast(`🏆 Нови рекорд: ${ctx.exMap.get(set.exerciseId)?.name || ''} — процијењени 1RM ${fmtNum(now, 1)} kg (прије ${fmtNum(best, 1)} kg)`);
}

/** Фаза циклуса / седмица трудноће — само ако је клијент сам укључио дијељење */
function cycleChip(v) {
  if (typeof v !== 'string') return '';
  const m = v.match(/^preg(\d+)$/);
  if (m) return `<span class="chip acc" title="Клијент дијели податак о трудноћи">🤰 ${Number(m[1])}. седмица трудноће</span>`;
  const P = { m: '🩸 менструација', f: '🌱 фоликуларна фаза', o: '🌸 овулација', l: '🌙 лутеална фаза', p: '☁️ ПМС дани' };
  return P[v] ? `<span class="chip" title="Фаза циклуса (клијент дијели)">${P[v]}</span>` : '';
}
