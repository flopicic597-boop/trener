import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

export default defineConfig({
  // релативне путање: апликација ради и из подфасцикле (нпр. GitHub Pages /име-репозиторијума/)
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // двије странице: апликација тренера (index.html) и „Мој тренинг“ за клијента (vjezbac.html)
  build: { rollupOptions: { input: { main: 'index.html', vjezbac: 'vjezbac.html' } } },
  plugins: [
    // „Мој тренинг“ има свој manifest (почиње на vjezbac.html) — уклања се manifest апликације тренера
    {
      name: 'vjezbac-manifest', enforce: 'post',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          const a = bundle['vjezbac.html'];
          if (a && typeof a.source === 'string') a.source = a.source.replace(/<link rel="manifest" href="\.\/manifest\.webmanifest"[^>]*>/, '');
        },
      },
    },
    VitePWA({
      // 'prompt': нова верзија се НЕ активира сама — корисник потврђује када заврши унос
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['ikona-lf-192.png', 'ikona-lf-512.png', 'vjezbac.webmanifest', 'athos-180.png', 'athos-192.png', 'athos-512.png', 'athos-maska-512.png', 'athos-logo.png', 'ikona-bogorodica.jpg'],
      manifest: {
        id: './',
        name: 'Athos Athletics',
        short_name: 'Athos',
        description: 'Евиденција клијената, планирање тренинга и праћење напретка. Ради без интернета.',
        lang: 'sr-Cyrl',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#211c17',
        theme_color: '#211c17',
        icons: [
          { src: 'athos-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'athos-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'athos-maska-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,woff2,bcmap,pfb,ttf,glb,wasm}'],
        // 3Д модел тијела (~2,7 MB) и читач PDF налаза (~2,3 MB) се НЕ преузимају при инсталацији:
        // спремају се при првом отварању и од тада раде без интернета (runtimeCaching испод)
        globIgnores: ['body/**', 'pdfjs/**', '**/draco_*', '**/pdf-*.js', '**/pdf.worker*', '**/za-*.js', '**/viewer-*.js', '**/progressfig-*.js'],
        runtimeCaching: [{
          urlPattern: ({ url }) => /\/(body|pdfjs)\/|\/assets\/(draco_|pdf-|pdf\.worker|za-|viewer-|progressfig-)/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'trener-veliki-fajlovi', expiration: { maxEntries: 200 } },
        }],
        // pdf.js (читање PDF налаза без интернета) је већи од подразумијеваних 2 MB
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // при ПРВОЈ инсталацији SW одмах преузима страницу (рад без интернета без поновног учитавања);
        // касније верзије и даље чекају потврду корисника (registerType: 'prompt')
        clientsClaim: true,
        navigateFallback: 'index.html',
        // „Мој тренинг“ се никад не замјењује апликацијом тренера; параметри ?proba и ?v не мијењају страницу
        navigateFallbackDenylist: [/vjezbac/],
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^proba$/, /^v$/],
      },
    }),
  ],
});
