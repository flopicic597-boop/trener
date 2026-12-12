// Картица напретка за Instagram story (1080 × 1920): највећи помаци клијента, у бојама
// апликације (црна и злато, лого ЛФ). Објављује се само уз пристанак клијента.
import { repo, fullName } from '../core.js';
import { esc, fmtNum, today, addDays, fmtDate } from '../../lib/util.js';
import { cardData, cardName } from '../../domain/card.js';
import { toLatin } from '../../domain/business.js';
const LOGO_SRC = 'ikona-lf-512.png'; // иста слика као икона апликације

const W = 1080, H = 1920, GOLD = '#f5c542', GOLD2 = '#d4a017';
const PERIODS = [[28, '4 седмице'], [56, '8 седмица'], [84, '12 седмица'], [0, 'од почетка']];
const st = { cid: null, days: 56, name: 'first', cta: 'Želiš ovakav napredak? Piši mi „PLAN“ 💬', show: { lifts: true, body: true, sessions: true }, ok: false };
const kg = (v) => fmtNum(v, 2) + ' kg';

export async function render(main, [id]) {
  const c = await repo.getClient(id);
  if (!c) { main.innerHTML = '<div class="wrap"><p class="empty card">Клијент није пронађен.</p></div>'; return; }
  if (st.cid !== id) { st.cid = id; st.ok = !!c.consentPhotos; }
  const [sets, sessions, exMap, findings] = await Promise.all([repo.listSets({ clientId: id }), repo.listSessions({ clientId: id }), repo.exerciseMap(), repo.listFindings({ clientId: id })]);
  const to = today();
  const first = sessions.length ? sessions[sessions.length - 1].date : c.startDate || to;
  const from = st.days ? addDays(to, -st.days + 1) : (c.startDate && c.startDate < first ? c.startDate : first);
  const D = cardData({ sets, sessions, exMap, findings, from, to });
  const nothing = !D.lifts.length && !D.body && !D.sessionsDone;

  main.innerHTML = `<div class="wrap">
    <a href="#/klijent/${id}" class="muted" style="text-decoration:none">← ${esc(fullName(c))}</a>
    <div class="phead"><div><div class="eyebrow">${esc(fullName(c))}</div><h1>Картица за Instagram</h1></div></div>
    <div class="grid2" style="align-items:start">
      <section class="card pad stack">
        <div class="field"><span class="lbl">Период</span><div class="chips">${PERIODS.map(([d, l]) => `<button class="qchip ${st.days === d ? 'on' : ''}" data-d="${d}">${l}</button>`).join('')}</div><p class="small muted">${fmtDate(from)} – ${fmtDate(to)}</p></div>
        <div class="field"><span class="lbl">Име на картици</span><div class="seg">${[['first', 'Име'], ['initials', 'Иницијали'], ['none', 'Без имена']].map(([k, v]) => `<button data-n="${k}" class="${st.name === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>
        <div class="field"><span class="lbl">Шта приказати</span><div class="chips">
          ${[['lifts', 'Килаже на вјежбама'], ['body', 'Тјелесна маса'], ['sessions', 'Број тренинга']].map(([k, v]) => `<label class="chip"><input type="checkbox" data-s="${k}" ${st.show[k] ? 'checked' : ''}> ${v}</label>`).join('')}</div></div>
        <div class="field"><label for="cta">Порука на дну</label><input id="cta" class="inp" value="${esc(st.cta)}" maxlength="70"></div>
        <label class="row" style="gap:10px;align-items:flex-start;cursor:pointer"><input type="checkbox" id="cok" ${st.ok ? 'checked' : ''} style="width:26px;height:26px;flex:none"><span><b>Клијент је дозволио објаву</b><br><span class="small muted">${c.consentPhotos ? 'У картону је уписан пристанак за фотографије.' : 'У картону НИЈЕ уписан пристанак — питајте клијента прије објаве.'}</span></span></label>
        <div class="row"><button class="btn primary big" id="cshare" ${st.ok && !nothing ? '' : 'disabled'}>Подијели / сачувај слику</button></div>
        ${nothing ? '<p class="small down">У овом периоду нема урађених тренинга ни мјерења — изаберите дужи период.</p>' : ''}
        <p class="small muted">Слика је 1080 × 1920 (Instagram story). Текст на слици је латиницом. Подаци се не шаљу никуда — слику дијелите Ви.</p>
      </section>
      <section class="card pad" style="display:flex;justify-content:center"><canvas id="cv" width="${W}" height="${H}" style="width:min(100%,360px);height:auto;border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.4)"></canvas></section>
    </div></div>`;

  const cv = main.querySelector('#cv');
  await draw(cv, c, D);
  const re = () => render(main, [id]);
  main.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { st.days = Number(b.dataset.d); re(); }));
  main.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => { st.name = b.dataset.n; re(); }));
  main.querySelectorAll('[data-s]').forEach((b) => (b.onchange = () => { st.show[b.dataset.s] = b.checked; draw(cv, c, D); }));
  main.querySelector('#cta').oninput = (e) => { st.cta = e.target.value; draw(cv, c, D); };
  main.querySelector('#cok').onchange = (e) => { st.ok = e.target.checked; main.querySelector('#cshare').disabled = !st.ok || nothing; };
  main.querySelector('#cshare').onclick = async () => {
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const name = `napredak-${toLatin(c.firstName).toLowerCase()}-${to}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* одустао */ return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
}

const img = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

async function draw(cv, c, D) {
  try { await Promise.all(['italic 800 80px "Exo 2"', 'italic 700 40px "Exo 2"', '600 40px "Exo 2"'].map((f) => document.fonts.load(f, 'AaČćŽž0'))); } catch { /* */ }
  const x = cv.getContext('2d');
  // позадина: тамна са златним сјајем
  x.fillStyle = '#060a13'; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W * 0.8, 260, 40, W * 0.8, 260, 900); g.addColorStop(0, 'rgba(212,160,23,.28)'); g.addColorStop(1, 'rgba(212,160,23,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const g2 = x.createRadialGradient(120, H - 300, 20, 120, H - 300, 800); g2.addColorStop(0, 'rgba(34,211,238,.10)'); g2.addColorStop(1, 'rgba(34,211,238,0)');
  x.fillStyle = g2; x.fillRect(0, 0, W, H);
  const F = (w, s, it = true) => `${it ? 'italic ' : ''}${w} ${s}px "Exo 2", system-ui, sans-serif`;
  const text = (t, px, py, font, color, align = 'left') => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(t, px, py); };
  const fit = (t, max, w, s) => { let size = s; x.font = F(w, size); while (x.measureText(t).width > max && size > 24) { size -= 2; x.font = F(w, size); } return size; };

  const logo = await img(LOGO_SRC);
  if (logo) x.drawImage(logo, 80, 250, 120, 120);
  text('NAPREDAK', 230, 315, F(800, 64), GOLD);
  text(`${D.weeks} ${D.weeks === 1 ? 'SEDMICA' : D.weeks < 5 ? 'SEDMICE' : 'SEDMICA'}`, 230, 368, F(700, 38), '#e8edf7');

  let y = 500;
  const nm = toLatin(cardName(c, st.name)).toUpperCase();
  if (nm) { const s = fit(nm, W - 160, 800, 110); text(nm, 80, y, F(800, s), '#ffffff'); y += 70; }
  x.fillStyle = GOLD2; x.fillRect(80, y, 160, 8); y += 90;

  if (st.show.lifts) for (const L of D.lifts) {
    const nmL = toLatin(L.name).toUpperCase();
    const s = fit(nmL, W - 160, 700, 42); text(nmL, 80, y, F(700, s), '#c9d2e3');
    y += 92;
    text(`${kg(L.from)} → ${kg(L.to)}`, 80, y, F(800, 76), '#ffffff');
    text(`+${kg(L.gain)}`, W - 80, y, F(800, 76), GOLD, 'right');
    y += 70;
    x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(80, y - 20, W - 160, 2);
    y += 60;
  }
  if (st.show.body && D.body) {
    text('TJELESNA MASA', 80, y, F(700, 42), '#c9d2e3'); y += 92;
    text(`${kg(D.body.from)} → ${kg(D.body.to)}`, 80, y, F(800, 76), '#ffffff');
    text(`${D.body.diff > 0 ? '+' : D.body.diff < 0 ? '−' : '±'}${kg(Math.abs(D.body.diff))}`, W - 80, y, F(800, 76), GOLD, 'right');
    y += 130;
  }
  if (st.show.sessions && D.sessionsDone) {
    text(`${D.sessionsDone}`, 80, y + 40, F(800, 150), GOLD);
    x.font = F(800, 150); const w = x.measureText(`${D.sessionsDone}`).width;
    text(D.sessionsDone === 1 ? 'TRENING' : D.sessionsDone < 5 ? 'TRENINGA' : 'TRENINGA', 100 + w, y + 8, F(700, 44), '#ffffff');
    text('ODRAĐENO', 100 + w, y + 58, F(700, 44), '#c9d2e3');
    y += 150;
  }
  // порука на дну (изнад доњег дијела story-ја који Instagram прекрива)
  const cta = st.cta.trim();
  if (cta) {
    const by = Math.max(y + 40, 1440);
    x.fillStyle = 'rgba(245,197,66,.12)'; roundRect(x, 70, by, W - 140, 150, 28); x.fill();
    x.strokeStyle = 'rgba(245,197,66,.55)'; x.lineWidth = 3; roundRect(x, 70, by, W - 140, 150, 28); x.stroke();
    const s = fit(cta, W - 220, 700, 48); text(cta, W / 2, by + 92, F(700, s), '#ffffff', 'center');
  }
}

function roundRect(x, l, t, w, h, r) {
  x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
}
