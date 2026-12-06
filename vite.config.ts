import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset URLs: the same build works at the domain root (local
  // preview) and under a sub-path (GitHub Pages: /tower-defense-browser-game/).
  base: './',
})
