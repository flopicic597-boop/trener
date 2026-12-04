// Прави PNG иконе апликације из scripts/ikona.svg: npm run icons
// Црта их Microsoft Edge без прозора (headless), јер икона користи системски фонт Segoe Script
// (писана слова ЛФ). Ради на Windows-у.
// Кад се икона промијени, промијенити и назив фајлова (овдје, у index.html и vite.config.js):
// Edge и Android памте икону инсталиране апликације по адреси фајла.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
if (!edge) throw new Error('Није пронађен Microsoft Edge ни Google Chrome.');
const svgUrl = pathToFileURL(join(root, 'scripts', 'ikona.svg')).href;
const tmp = mkdtempSync(join(tmpdir(), 'trener-ikona-'));
try {
  for (const size of [512, 192]) {
    const html = join(tmp, `i${size}.html`), out = join(tmp, `i${size}.png`);
    writeFileSync(html, `<html><body style="margin:0;background:#050505"><img src="${svgUrl}" width="${size}" height="${size}" style="display:block"></body></html>`);
    execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', `--window-size=${size},${size}`, '--virtual-time-budget=2000', `--screenshot=${out}`, pathToFileURL(html).href], { stdio: 'ignore' });
    copyFileSync(out, join(root, 'public', `ikona-lf-${size}.png`));
    console.log(`public/ikona-lf-${size}.png`);
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }
