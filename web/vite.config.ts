import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:42713',
      '/assets': 'http://127.0.0.1:42713',
      '/docs': 'http://127.0.0.1:42713',
    },
  },
  build: {
    assetsDir: 'web-assets',
  },
})
