import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { FILE_CACHE, FILE_URL } from './src/view/fileUrl';

const VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const BASE = '/reforge/';
const NAME = "Re:Forge – Goddess's Blessing";

/** A content hash for every picture and sound: src/view/fileUrl.ts puts it in the address. */
function hashFiles(): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const dir of ['assets', 'audio']) {
    for (const name of readdirSync(new URL(`./public/${dir}/`, import.meta.url))) {
      const bytes = readFileSync(new URL(`./public/${dir}/${name}`, import.meta.url));
      hashes[`${dir}/${name}`] = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
    }
  }
  return hashes;
}

export default defineConfig(({ command }) => ({
  base: BASE,
  build: { chunkSizeWarningLimit: 2000 },
  define: {
    __VERSION__: JSON.stringify(VERSION),
    // the dev server has no service worker: plain addresses there
    __FILE_HASHES__: JSON.stringify(command === 'build' ? hashFiles() : {}),
  },
  plugins: [
    VitePWA({
      // A new version takes over in the background and is what the next start of the game shows.
      // Nothing here reloads an open page: the injected script only registers the service worker
      // (importing virtual:pwa-register would add a reload, so the game does not).
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: NAME,
        short_name: 'Re:Forge',
        description: 'ร้านตีเหล็กในต่างโลก',
        lang: 'th',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1a1210',
        theme_color: '#1a1210',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only code, fonts and icons must arrive before a new version takes over.
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/*.png'],
        // src/net/supabase.ts is only ever imported dynamically, so supabase-js builds into
        // assets/supabase-*.js. A guest must never download it.
        globIgnores: ['**/supabase-*.js'],
        // the game's code is one file; left out of here it would not open offline
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // pictures and sounds are kept as the game loads them
        runtimeCaching: [{
          urlPattern: FILE_URL,
          handler: 'CacheFirst',
          options: { cacheName: FILE_CACHE, cacheableResponse: { statuses: [200] } },
        }],
      },
    }),
  ],
}));
