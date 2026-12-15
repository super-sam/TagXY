import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/TagXY/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'TagXY — Offline Trail, Parking & Exit Waypoints',
        short_name: 'TagXY',
        description:
          '100% offline, zero-knowledge PWA to mark multi-checkpoint trail paths, parked cars, nearest exits, and outdoor photos — navigate back or share routes & venues via encrypted QR.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/TagXY/',
        scope: '/TagXY/',
        categories: ['navigation', 'utilities', 'travel'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: '/TagXY/index.html',
        navigateFallbackDenylist: [/\/og-image\.jpg(?:\?|$)/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            // Passive viewing cache only for OSM tiles (no bulk pre-fetching; honors 7-day cache lifetime)
            urlPattern: /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tagxy-osm-tiles',
              expiration: {
                maxEntries: 600,
                maxAgeSeconds: 60 * 60 * 24 * 7,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Custom / self-hosted third-party XYZ tile providers (permits offline pre-caching)
            urlPattern: /^https?:\/\/(?!.*(?:openstreetmap|osm)\.org).+\/\d+\/\d+\/\d+(?:@2x)?\.(?:png|jpg|jpeg|webp)(?:\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tagxy-custom-tiles',
              expiration: {
                maxEntries: 3000,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
