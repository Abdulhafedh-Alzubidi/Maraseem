import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        clientsClaim: true,
        skipWaiting: true
      },
      includeAssets: ['favicon.svg', 'icon.svg'],
      manifest: {
        name: 'تطبيق مراسيم - لتخطيط الزفاف والمناسبات',
        short_name: 'مراسيم',
        description: 'مساعدك الشخصي لتخطيط زفافك ومراسيمه بكل تفاصيله',
        theme_color: '#4A1226',
        background_color: '#FAF6EB',
        display: 'standalone',
        // Temporary burgundy/gold placeholder icon; the final logo is not
        // chosen yet. The old zawwijoona PNG icons are no longer referenced
        // and can be deleted with the final logo.
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.js'],
    globals: true
  }
})
