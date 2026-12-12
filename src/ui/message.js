// Порука клијенту (или упиту) једним кликом: изабери шаблон, по потреби измијени текст,
// па пошаљи преко WhatsApp-а, Viber-а или SMS-а. Апликација ништа не шаље сама — отвара
// апликацију за поруке са већ уписаним текстом, а тренер притисне „Пошаљи“.
import { openModal, toast } from './core.js';
import { esc } from '../lib/util.js';
import { MSG, toLatin, phoneDigits, waLink, viberLink, smsLink } from '../domain/business.js';

const CC_KEY = 'trener-pozivni';
const CODES = [['387', 'БиХ +387'], ['382', 'Црна Гора +382'], ['381', 'Србија +381'], ['385', 'Хрватска +385'], ['386', 'Словенија +386'], ['43', 'Аустрија +43'], ['49', 'Њемачка +49']];
const getCC = () => { try { return localStorage.getItem(CC_KEY) || '387'; } catch { return '387'; } };

/**
 * name: име примаоца (ћирилица се претвара у латиницу), phone: телефон,
 * kinds: шаблони који се нуде (кључеви из MSG), data: подаци за шаблон (to, date, time, days…)
 */
export function messageDialog({ name = '', phone = '', kinds = ['free'], data = {}, title = 'Порука' }) {
  const ime = toLatin(String(name).split(' ')[0] || '');
  let kind = kinds[0];
  const m = openModal({
    title: `${title}${name ? ' · ' + name : ''}`,
    body: `<div class="stack">
      ${kinds.length > 1 ? `<div class="chips" id="mk">${kinds.map((k) => `<button type="button" class="qchip ${k === kind ? 'on' : ''}" data-k="${k}">${esc(MSG[k].label)}</button>`).join('')}</div>` : ''}
      <div class="field"><label for="mt">Текст поруке (можете измијенити)</label><textarea id="mt" class="inp" rows="5"></textarea></div>
      <div class="fgrid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
        <div class="field"><label for="mp">Телефон</label><input id="mp" class="inp" inputmode="tel" value="${esc(phone)}" placeholder="нпр. 065 123 456"></div>
        <div class="field"><label for="mc">Позивни број (за број који почиње са 0)</label><select id="mc" class="inp">${CODES.map(([k, v]) => `<option value="${k}" ${k === getCC() ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      </div>
      <p class="small muted" id="mhint"></p>
      <div class="msgbtns">
        <a class="btn big wa" id="mwa" target="_blank" rel="noopener">WhatsApp</a>
        <a class="btn big vb" id="mvb">Viber</a>
        <a class="btn big" id="msms">SMS</a>
        <button type="button" class="btn big" id="mcopy">Копирај текст</button>
      </div>
      <p class="small muted">Отвара се апликација за поруке са уписаним текстом — поруку шаљете Ви. За Viber се текст копира, па га у разговору само залијепите.</p>
    </div>`,
  });
  const $ = (s) => m.querySelector(s);
  const ta = $('#mt');
  const setText = () => { ta.value = MSG[kind].text({ ime, ...data }); refresh(); };
  const refresh = () => {
    const digits = phoneDigits($('#mp').value, $('#mc').value);
    const text = ta.value;
    for (const [id, href] of [['#mwa', digits && waLink(digits, text)], ['#mvb', digits && viberLink(digits)], ['#msms', digits && smsLink(digits, text)]]) {
      const a = $(id);
      if (href) { a.href = href; a.classList.remove('disabled'); a.removeAttribute('aria-disabled'); } else { a.removeAttribute('href'); a.classList.add('disabled'); a.setAttribute('aria-disabled', 'true'); }
    }
    $('#mhint').textContent = digits ? `Шаље се на +${digits}` : 'Унесите телефон да бисте отворили WhatsApp, Viber или SMS (текст можете и копирати).';
  };
  const copy = async () => { try { await navigator.clipboard.writeText(ta.value); return true; } catch { ta.select(); return document.execCommand?.('copy'); } };
  m.querySelectorAll('#mk [data-k]').forEach((b) => (b.onclick = () => { kind = b.dataset.k; m.querySelectorAll('#mk [data-k]').forEach((x) => x.classList.toggle('on', x === b)); setText(); }));
  ta.oninput = refresh;
  $('#mp').oninput = refresh;
  $('#mc').onchange = () => { try { localStorage.setItem(CC_KEY, $('#mc').value); } catch { /* */ } refresh(); };
  $('#mcopy').onclick = async () => { if (await copy()) toast('Текст је копиран.'); };
  $('#mvb').addEventListener('click', async () => { if ($('#mvb').href) { await copy(); toast('Текст је копиран — у Viber-у га залијепите.'); } });
  setText();
  return m;
}
