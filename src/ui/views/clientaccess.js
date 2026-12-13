// Профил клијента → „Приступ (телефон)“: тренер повезује налог клијента, даје му код за
// повезивање и упутство за iPhone/Android. Клијент тада на телефону види само своје тренинге.
import { repo, toast, confirmDlg, db } from '../core.js';
import { esc, fmtDateTime } from '../../lib/util.js';
import * as cloud from '../../sync/auto.js';
import { nutTotals, cleanNuts, nutPoints, squirrelLevel, goalProgress, BIG_NUT } from '../../domain/nuts.js';
import { MOOD_LABEL } from '../../domain/rules.js';

const appUrl = () => new URL('vjezbac.html', location.href.split('#')[0]).href;

export async function renderClientAccess(root, c) {
  const s = cloud.status();
  const last = (await db.meta.get('share.lastFromClient.' + c.id))?.value || null;
  const done = (await repo.listSessions({ clientId: c.id })).filter((x) => x.clientDoneAt).sort((a, b) => b.clientDoneAt.localeCompare(a.clientDoneAt));
  const msg = () => `Здраво ${c.firstName}! Твоји тренинзи су у апликацији:\n${appUrl()}\n\n1) Отвори везу у Safari-ју.\n2) Дугме Дијели (квадрат са стрелицом) → „Додај на почетни екран“ (Add to Home Screen).\n3) Отвори апликацију „Мој тренинг“ са почетног екрана.\n4) Пријави се е-поштом ${c.shareEmail} и лозинком коју сам ти дао.\n5) Унеси код за повезивање: ${c.shareCode}`;

  if (s.phase !== 'ready') {
    root.innerHTML = `<section class="card pad stack"><h3>Приступ за клијента (телефон)</h3>
      <p>Клијент може на свом телефону да види тренинге које му закажете, потврди урађено и упише стварне килаже и понављања. Све што уради стиже у његов профил код вас.</p>
      <div class="banner info small"><div>За ово је потребан <b>аутоматски пренос</b> (Supabase). Укључите га у <a href="#/podaci">Подаци и копије → Аутоматски пренос</a>, па се вратите овдје.</div></div></section>`;
    return;
  }
  if (!c.shareId) {
    root.innerHTML = `<section class="card pad stack"><h3>Приступ за клијента (телефон)</h3>
      <p>${esc(c.firstName)} ће на телефону видјети <b>само своје тренинге</b> (план, вјежбе, серије), моћи ће да потврди урађено и измијени понављања, килаже и трајање. Не види ваше напомене, мјерења, налазе, чланарину ни друге клијенте. Све што уради стиже овдје, у профил клијента.</p>
      <ol class="small stack" style="padding-left:18px;margin:0">
        <li><b>Налог за клијента</b> (једном): <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">Supabase</a> → ваш пројекат → <b>Authentication → Users → Add user → Create new user</b>: е-пошта клијента и привремена лозинка, укључите <b>Auto Confirm User</b>. Лозинку дајте клијенту лично.</li>
        <li>Ако то још нисте урадили: <b>SQL Editor</b> → налијепите датотеку <code>supabase/klijent-pristup.sql</code> → <b>Run</b> (једном за све клијенте).</li>
        <li>Унесите исту е-пошту овдје и додирните „Повежи“.</li>
      </ol>
      <div class="row" style="align-items:flex-end"><div class="field grow"><label for="ca-mail">Е-пошта налога клијента</label><input id="ca-mail" class="inp" type="email" autocomplete="off" value="${esc(c.email || '')}" placeholder="ime@primjer.com"></div>
        <button class="btn primary" id="ca-link">Повежи</button></div>
      <p class="err" id="ca-err"></p></section>`;
    root.querySelector('#ca-link').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Повезујем…';
      try { await cloud.createClientAccess(c.id, root.querySelector('#ca-mail').value); toast('Налог клијента је повезан.'); renderClientAccess(root, await repo.getClient(c.id)); }
      catch (err) { root.querySelector('#ca-err').textContent = err.message; b.disabled = false; b.textContent = 'Повежи'; }
    };
    return;
  }

  root.innerHTML = `<section class="card pad stack"><div class="row between"><h3>Приступ за клијента (телефон)</h3><span class="chip ok">повезано</span></div>
      <div class="cmp">
        <div class="c"><div class="lbl">Налог</div><div class="v small">${esc(c.shareEmail || '')}</div></div>
        <div class="c"><div class="lbl">Код за повезивање</div><div class="v sharecode">${esc(c.shareCode)}</div><div class="small muted">уноси се једном, при првој пријави</div></div>
        <div class="c"><div class="lbl">Посљедња потврда са телефона</div><div class="v small">${last ? fmtDateTime(last) : '—'}</div></div>
      </div>
      <div class="field"><label>Апликација за клијента</label><div class="row"><input class="inp grow" readonly value="${esc(appUrl())}" id="ca-url"><button class="btn" id="ca-copyurl">Копирај везу</button></div></div>
      <div class="row"><button class="btn primary" id="ca-msg">Копирај поруку за клијента</button><button class="btn" id="ca-new">Нови код</button><button class="btn danger" id="ca-off">Укини приступ</button></div>
      <p class="small muted">Порука садржи везу, е-пошту и код — <b>не и лозинку</b> (њу дајте лично). „Нови код“: стари код престаје да ради, клијент уноси нови. ${cloud.shareProblem() ? `<br><span class="err">${esc(cloud.shareProblem())}</span>` : ''}</p>
      <p class="err" id="ca-err"></p></section>
    ${funCard(c, done)}
    <section class="card pad stack"><div class="row between"><h3>🍽️ Рецепти и калкулатор калорија</h3>
      <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ca-food" ${c.vjFood ? 'checked' : ''}> <b>${c.vjFood ? 'укључено' : 'искључено'}</b></label></div>
      <p class="small muted">Клијент у апликацији добија картицу <b>Исхрана</b>: сви ваши рецепти (кувар „Посно &amp; Фит“ и ваши сопствени/измијењени из Лаба) и калкулатор калорија са дневним бројачем. За калкулатор се шаљу и пол, датум рођења, висина, активност и смјер циља из профила (тежина из мјерења).</p></section>
    <section class="card pad stack"><h3>Потврђено са телефона</h3>
      ${done.length ? `<div class="list">${done.slice(0, 20).map((x) => `<a class="litem" href="#/trening/${x.id}"><div class="grow"><b>${esc(x.programName || 'Тренинг')}</b><small>${esc(x.date)} · потврђено ${fmtDateTime(x.clientDoneAt)}${x.bodyWeightKg ? ' · ⚖️ ' + esc(String(x.bodyWeightKg).replace('.', ',')) + ' kg' : ''}${x.mood ? ' · ' + esc(MOOD_LABEL[x.mood] || '') : ''}${c.vjFun && cleanNuts(x.clientNuts) ? ' · 🌰 ' + x.clientNuts.s + (x.clientNuts.b ? ' + велики' : '') : ''}${x.clientNote ? ' · „' + esc(x.clientNote) + '“' : ''}</small></div><span class="chip ${x.status === 'done' ? 'ok' : 'muted'}">${x.status === 'done' ? 'урађено' : esc(x.status)}</span></a>`).join('')}</div>` : '<p class="muted small">Још ништа није потврђено.</p>'}
    </section>`;
  root.querySelector('#ca-food').onchange = async (e) => {
    try { await repo.saveClient({ id: c.id, vjFood: e.target.checked ? 1 : 0 }); toast(e.target.checked ? 'Укључено — рецепти стижу на телефон при сљедећем преносу.' : 'Искључено.'); renderClientAccess(root, await repo.getClient(c.id)); }
    catch (x) { err(x); }
  };
  root.querySelector('#ca-fun').onchange = async (e) => {
    try { await repo.saveClient({ id: c.id, vjFun: e.target.checked ? 1 : 0 }); toast(e.target.checked ? 'Укључено — на телефону стиже при сљедећем преносу.' : 'Искључено.'); renderClientAccess(root, await repo.getClient(c.id)); }
    catch (x) { err(x); }
  };
  const pts = nutPoints(nutTotals(done));
  const setFun = async (ch, msgOk) => { try { await repo.saveClient({ id: c.id, ...ch }); toast(msgOk); renderClientAccess(root, await repo.getClient(c.id)); } catch (x) { err(x); } };
  root.querySelector('#ca-gset')?.addEventListener('click', () => {
    const text = root.querySelector('#ca-gt').value.trim(), n = Number(root.querySelector('#ca-gn').value);
    if (!text) { err(new Error('Упишите награду.')); return; }
    if (!Number.isInteger(n) || n < 1 || n > 10000) { err(new Error('Бодови: цио број од 1 до 10000.')); return; }
    setFun({ vjGoal: { text, n, from: pts, setAt: new Date().toISOString() } }, 'Награда је постављена — клијент је види при сљедећем преносу.');
  });
  root.querySelector('#ca-gdone')?.addEventListener('click', async () => {
    const g = goalProgress(c.vjGoal, pts);
    if (!g) return;
    if (!g.won && !(await confirmDlg('Уклонити награду (још није освојена)?', { okText: 'Уклони' }))) return;
    const doneList = [...(Array.isArray(c.vjDone) ? c.vjDone : []), ...(g.won ? [{ text: g.text, n: g.n, at: new Date().toISOString().slice(0, 10) }] : [])].slice(-20);
    setFun({ vjGoal: null, vjDone: doneList }, g.won ? 'Уручено 🏆 — можете поставити нову награду.' : 'Награда је уклоњена.');
  });
  const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok); } catch { prompt('Копирајте:', t); } };
  root.querySelector('#ca-copyurl').onclick = () => copy(appUrl(), 'Веза је копирана.');
  root.querySelector('#ca-msg').onclick = () => copy(msg(), 'Порука је копирана — пошаљите је клијенту (Viber, WhatsApp, SMS).');
  const err = (e) => { root.querySelector('#ca-err').textContent = e.message; };
  root.querySelector('#ca-new').onclick = async () => {
    if (!(await confirmDlg('Направити нови код? Стари код престаје да ради и клијент на телефону мора унијети нови.', { okText: 'Нови код' }))) return;
    try { await cloud.createClientAccess(c.id, c.shareEmail); toast('Нови код је направљен.'); renderClientAccess(root, await repo.getClient(c.id)); } catch (e) { err(e); }
  };
  root.querySelector('#ca-off').onclick = async () => {
    if (!(await confirmDlg(`Укинути приступ за <b>${esc(c.firstName)}</b>? Телефон више неће добијати ни слати тренинге. Све што је већ урађено остаје у профилу.`, { okText: 'Укини', danger: true }))) return;
    try { await cloud.revokeClientAccess(c.id); toast('Приступ је укинут.'); renderClientAccess(root, await repo.getClient(c.id)); } catch (e) { err(e); }
  };
}

/** „Вјеверица“: роза тема и љешници у апликацији клијента — укључује се само за одређени профил */
export function funCard(c, done) {
  const t = nutTotals(done), pts = nutPoints(t), L = squirrelLevel(pts), g = goalProgress(c.vjGoal, pts);
  const won = Array.isArray(c.vjDone) ? c.vjDone.slice(-5).reverse() : [];
  return `<section class="card pad stack"><div class="row between"><h3>🐿️ Вјеверица</h3>
      <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="ca-fun" ${c.vjFun ? 'checked' : ''}> <b>${c.vjFun ? 'укључено' : 'искључено'}</b></label></div>
    <p class="small muted">Апликација клијента добија роза тему са вјеверицом и љешнике: свака урађена серија = мали љешник (1 бод), комплетно урађен тренинг = велики љешник (${BIG_NUT} бодова). Сваких 50 бодова вјеверица добија нешто ново (шал, капа, наочаре, кућица, круна).</p>
    ${c.vjFun ? `<div class="cmp"><div class="c"><div class="lbl">Мали љешници</div><div class="v">🌰 ${t.s}</div></div>
      <div class="c"><div class="lbl">Велики љешници</div><div class="v">🌰 ${t.b}</div></div>
      <div class="c"><div class="lbl">Бодови</div><div class="v">${pts}</div><div class="small muted">${L.names.length ? 'има: ' + L.names.join(', ') : 'још ништа'}${L.next ? ` · сљедеће: ${L.next.name} (${L.left})` : ''}</div></div></div>
    <div class="stack" style="gap:8px"><b>🎁 Награда</b>
      ${g ? `<div class="banner ${g.won ? 'ok' : 'info'}"><div style="flex:1"><b>${esc(g.text)}</b> — ${g.won ? 'освојила је! Уручите награду.' : `${g.got} / ${g.n} бодова (још ${g.left})`}</div>
          <button class="btn sm ${g.won ? 'primary' : ''}" id="ca-gdone">${g.won ? '✓ Уручено' : 'Уклони'}</button></div>`
        : `<div class="row" style="align-items:flex-end"><div class="field grow"><label for="ca-gt">Награда</label><input id="ca-gt" class="inp" maxlength="120" placeholder="нпр. масажа, вечера, нове патике"></div>
          <div class="field" style="width:130px"><label for="ca-gn">За бодова</label><input id="ca-gn" class="inp" inputmode="numeric" value="100"></div>
          <button class="btn primary" id="ca-gset">Постави</button></div>
        <p class="small muted">Бодови се броје од тренутка постављања. Клијент види награду и колико му фали.</p>`}
      ${won.length ? `<p class="small muted">Уручено: ${won.map((w) => '🏆 ' + esc(w.text)).join(' · ')}</p>` : ''}</div>` : ''}</section>`;
}
