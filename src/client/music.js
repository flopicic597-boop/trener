// „Мој тренинг“ → картица Музика:
//  1) моје плејлисте (линкови на Spotify / YouTube Music / Apple Music) — свирају у тој апликацији,
//     па раде и на закључаном екрану;
//  2) плејер за пјесме са телефона (MP3/M4A из Files) — чувају се само на телефону, контроле на
//     закључаном екрану преко Media Session.
import Dexie from 'dexie';
import { esc } from '../lib/util.js';

const mdb = new Dexie('trener-muzika');
mdb.version(1).stores({ songs: 'id, pos', links: 'id, pos' });

export const PRESETS = [
  { title: 'Spotify — тренинг', url: 'https://open.spotify.com/search/workout', ico: '🟢' },
  { title: 'YouTube — музика за тренинг', url: 'https://www.youtube.com/results?search_query=workout%20music%20mix', ico: '🔴' },
  { title: 'Apple Music — тренинг', url: 'https://music.apple.com/search?term=workout', ico: '🍎' },
];
export const isHttps = (u) => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(String(u || '').trim());
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const icoFor = (u) => (/spotify/i.test(u) ? '🟢' : /youtu/i.test(u) ? '🔴' : /apple/i.test(u) ? '🍎' : /deezer/i.test(u) ? '🟣' : '🎧');
/** YouTube линкови се отварају у Brave прегледачу (без реклама, свира и на закључаном екрану) */
export const isYouTube = (u) => /(^|\.)(youtube\.com|youtu\.be)$/i.test(host(u));
export const openHref = (u) => (isYouTube(u) ? 'brave://open-url?url=' + encodeURIComponent(u) : u);
const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',');

/* ---------------- плејер ---------------- */
const P = { list: [], idx: -1, url: null, shuffle: false };
const audio = new Audio();
audio.preload = 'auto';
const emit = () => document.dispatchEvent(new CustomEvent('vj-music'));
audio.addEventListener('play', () => { setState(); emit(); });
audio.addEventListener('pause', () => { setState(); emit(); });
audio.addEventListener('ended', () => next());

function setState() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  ms.playbackState = audio.paused ? 'paused' : 'playing';
}
function meta(song) {
  const ms = navigator.mediaSession;
  if (!ms || typeof MediaMetadata === 'undefined') return;
  ms.metadata = new MediaMetadata({ title: song.name, artist: 'Мој тренинг', album: 'Моја музика', artwork: [{ src: 'ikona-lf-512.png', sizes: '512x512', type: 'image/png' }, { src: 'ikona-lf-192.png', sizes: '192x192', type: 'image/png' }] });
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch { /* није подржано */ } };
  set('play', () => audio.play());
  set('pause', () => audio.pause());
  set('previoustrack', () => prev());
  set('nexttrack', () => next());
  set('seekto', (d) => { if (d.seekTime != null) audio.currentTime = d.seekTime; });
}

async function loadList() { P.list = (await mdb.songs.orderBy('pos').toArray()).map(({ id, name, size }) => ({ id, name, size })); return P.list; }
export async function playAt(i) {
  if (!P.list.length) await loadList();
  if (!P.list.length) return;
  P.idx = (i + P.list.length) % P.list.length;
  const s = await mdb.songs.get(P.list[P.idx].id);
  if (!s) return;
  if (P.url) URL.revokeObjectURL(P.url);
  P.url = URL.createObjectURL(s.blob);
  audio.src = P.url;
  meta(s);
  try { await audio.play(); } catch { /* iOS: треба додир */ }
  emit();
}
export function toggle() { if (P.idx < 0) return playAt(0); if (audio.paused) audio.play().catch(() => {}); else audio.pause(); }
export function next() { if (!P.list.length) return; playAt(P.shuffle && P.list.length > 1 ? (P.idx + 1 + Math.floor(Math.random() * (P.list.length - 1))) % P.list.length : P.idx + 1); }
export function prev() { if (audio.currentTime > 4) { audio.currentTime = 0; return; } playAt(P.idx - 1); }
export const now = () => (P.idx >= 0 && P.list[P.idx] ? { name: P.list[P.idx].name, playing: !audio.paused } : null);

/* ---------------- мини плејер (на тренингу) ---------------- */
export function miniHtml() {
  const n = now();
  if (!n) return '';
  return `<div class="vj-mini" id="vj-mini"><span class="vj-mini-n">🎵 ${esc(n.name)}</span>
    <button type="button" data-mu="prev" aria-label="Претходна">⏮</button><button type="button" data-mu="toggle" aria-label="${n.playing ? 'Пауза' : 'Пусти'}">${n.playing ? '⏸' : '▶'}</button><button type="button" data-mu="next" aria-label="Сљедећа">⏭</button></div>`;
}
export function bindMini(root) {
  root.querySelectorAll('[data-mu]').forEach((b) => (b.onclick = () => ({ prev, toggle, next })[b.dataset.mu]()));
}
document.addEventListener('vj-music', () => {
  const m = document.getElementById('vj-mini');
  if (!m) return;
  const t = document.createElement('div'); t.innerHTML = miniHtml();
  if (t.firstElementChild) { m.replaceWith(t.firstElementChild); bindMini(document.getElementById('vj-mini').parentElement); }
});

/* ---------------- картица Музика ---------------- */
export async function musicView() {
  const [songs, links] = await Promise.all([loadList(), mdb.links.orderBy('pos').toArray()]);
  const total = songs.reduce((a, s) => a + (s.size || 0), 0), n = now();
  return `<div class="vj-wrap vj-music"><header class="vj-head"><div><div class="vj-kicker">Мој тренинг</div><h1>Музика</h1></div></header>
    <section class="vj-card"><h2>🎧 Моје плејлисте</h2>
      <p class="vj-muted vj-small">Додир отвара Spotify, YouTube или Apple Music. YouTube се отвара у Brave прегледачу — без реклама и свира и кад је екран закључан (у Brave-у једном укључи: Подешавања → Медији → Позадинска репродукција). Онда се врати овдје и настави тренинг.</p>
      <div class="vj-links">${links.map((l) => `<div class="vj-link"><a href="${esc(openHref(l.url))}" target="_blank" rel="noopener"><span class="vj-lico">${icoFor(l.url)}</span><span><b>${esc(l.title)}</b><small>${isYouTube(l.url) ? 'YouTube · отвара се у Brave-у' : esc(host(l.url))}</small></span></a><button type="button" class="vj-x" data-dlink="${esc(l.id)}" aria-label="Обриши">✕</button></div>`).join('')
        || '<p class="vj-muted vj-small">Још нема сачуваних плејлиста. Додај своју испод (у Spotify-ју: ⋯ → Подијели → Копирај линк).</p>'}</div>
      <details class="vj-other" ${links.length ? '' : 'open'}><summary>＋ Додај плејлисту</summary>
        <div class="vj-cgrid"><label class="vj-f wide"><span>Назив</span><input id="l-t" placeholder="нпр. Мој тренинг микс"></label>
          <label class="vj-f wide"><span>Линк (https://…)</span><input id="l-u" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://open.spotify.com/playlist/…"></label></div>
        <button type="button" class="vj-btn primary" id="l-add">Сачувај плејлисту</button></details>
      <div class="vj-presets">${PRESETS.map((p) => `<a href="${esc(openHref(p.url))}" target="_blank" rel="noopener" class="vj-chipbtn">${p.ico} ${esc(p.title)}</a>`).join('')}</div>
    </section>
    <section class="vj-card"><h2>📱 Пјесме са телефона</h2>
      <p class="vj-muted vj-small">Изабери MP3/M4A датотеке (апликација Files). Чувају се само на овом телефону. Контроле су и на закључаном екрану; ако iPhone паузира музику кад закључаш екран, користи плејлисте изнад.</p>
      ${songs.length ? `<div class="vj-player"><div class="vj-np">${n ? `<b>${esc(n.name)}</b><small>${n.playing ? 'свира' : 'пауза'}</small>` : '<b>Ништа не свира</b><small>изабери пјесму или пусти све</small>'}</div>
        <div class="vj-pbtns"><button type="button" data-mu="prev" aria-label="Претходна">⏮</button><button type="button" class="big" data-mu="toggle" aria-label="Пусти/пауза">${n?.playing ? '⏸' : '▶'}</button><button type="button" data-mu="next" aria-label="Сљедећа">⏭</button>
        <button type="button" id="mu-sh" class="${P.shuffle ? 'on' : ''}" aria-pressed="${P.shuffle}" aria-label="Насумично">🔀</button></div></div>
      <ol class="vj-songs">${songs.map((s, i) => `<li class="${P.idx === i ? 'on' : ''}"><button type="button" class="vj-song" data-play="${i}"><span>${P.idx === i && n?.playing ? '🔊' : i + 1}</span>${esc(s.name)}</button><button type="button" class="vj-x" data-dsong="${esc(s.id)}" aria-label="Обриши">✕</button></li>`).join('')}</ol>
      <p class="vj-muted vj-small">${songs.length} ${songs.length === 1 ? 'пјесма' : 'пјесама'} · ${mb(total)} MB</p>` : ''}
      <label class="vj-btn primary vj-file">＋ Додај пјесме<input type="file" id="mu-f" accept="audio/*,.mp3,.m4a,.aac,.wav" multiple hidden></label>
    </section></div>`;
}

export function bindMusic(root, { rerender, toast }) {
  bindMini(root);
  document.removeEventListener('vj-music', st.onMusic);
  st.onMusic = () => { if (document.querySelector('.vj-music')) rerender(); };
  document.addEventListener('vj-music', st.onMusic);
  root.querySelector('#mu-sh')?.addEventListener('click', () => { P.shuffle = !P.shuffle; rerender(); });
  root.querySelectorAll('[data-play]').forEach((b) => (b.onclick = () => playAt(Number(b.dataset.play))));
  root.querySelectorAll('[data-dsong]').forEach((b) => (b.onclick = async () => {
    if (!confirm('Обрисати пјесму са телефона?')) return;
    const cur = now() && P.list[P.idx]?.id === b.dataset.dsong;
    if (cur) { audio.pause(); audio.removeAttribute('src'); P.idx = -1; }
    await mdb.songs.delete(b.dataset.dsong); await loadList(); rerender();
  }));
  root.querySelectorAll('[data-dlink]').forEach((b) => (b.onclick = async () => { await mdb.links.delete(b.dataset.dlink); rerender(); }));
  root.querySelector('#l-add').onclick = async () => {
    const title = root.querySelector('#l-t').value.trim(), url = root.querySelector('#l-u').value.trim();
    if (!isHttps(url)) { toast('Линк мора почињати са https://', true); return; }
    const pos = ((await mdb.links.orderBy('pos').last())?.pos ?? 0) + 1;
    await mdb.links.put({ id: uid(), title: (title || host(url)).slice(0, 80), url, pos });
    toast('Плејлиста је сачувана.'); rerender();
  };
  root.querySelector('#mu-f').onchange = async (e) => {
    const files = [...e.target.files].filter((f) => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav)$/i.test(f.name));
    if (!files.length) return;
    try { await navigator.storage?.persist?.(); } catch { /* */ }
    let pos = ((await mdb.songs.orderBy('pos').last())?.pos ?? 0);
    try {
      for (const f of files) await mdb.songs.put({ id: uid(), name: f.name.replace(/\.[^.]+$/, '').slice(0, 120), size: f.size, type: f.type, blob: f, pos: ++pos });
      toast(`Додато: ${files.length} ${files.length === 1 ? 'пјесма' : 'пјесама'}.`);
    } catch { toast('Нема довољно мјеста на телефону за ове пјесме.', true); }
    await loadList(); rerender();
  };
}
const st = { onMusic: null };
