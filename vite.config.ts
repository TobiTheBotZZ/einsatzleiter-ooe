import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './' → läuft unter beliebigem Unterpfad (z. B. GitHub Pages /<repo>/)
export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg', 'fonts/**/*.pbf'],
      manifest: {
        name: 'Einsatzleiter OÖ – Feuerwehr-Einsatzsimulation',
        short_name: 'Einsatzleiter OÖ',
        description: 'Feuerwehr-Einsatzsimulation für Oberösterreich',
        lang: 'de-AT',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#14161a',
        theme_color: '#b71c1c',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App-Shell + statische Daten offline verfügbar
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,pbf,json,geojson,webmanifest,bin}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // basemap.at: nur angesehene Kacheln cachen (Vorab-Download ist laut Dienst nicht erlaubt)
            urlPattern: /^https:\/\/mapsneu\.wien\.gv\.at\/basemapv\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'basemap-at',
              expiration: { maxEntries: 4000, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/tile\.openstreetmap\.org\/.*/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'osm-tiles',
              expiration: { maxEntries: 1000, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
