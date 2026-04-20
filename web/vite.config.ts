import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3030',
      '/assets': 'http://127.0.0.1:3030',
      '/docs': 'http://127.0.0.1:3030',
    },
  },
  build: {
    assetsDir: 'web-assets',
  },
})
