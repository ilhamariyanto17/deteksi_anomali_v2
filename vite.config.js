import { defineConfig } from 'vite'
import laravel from 'laravel-vite-plugin'
import react from '@vitejs/plugin-react'

// Entry sama persis dengan yang dipakai app.blade.php (@vite([...])) dan
// dengan manifest build sebelumnya (public/build/manifest.json).
export default defineConfig({
  plugins: [
    laravel({
      input: ['resources/css/app.css', 'resources/js/main.jsx'],
      refresh: true,
    }),
    react(),
  ],
})
