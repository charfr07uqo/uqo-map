/**
 * Configuration de Vite : application React, avec un relais vers le serveur
 * Node local pour l'API pendant le développement.
 */
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // sous-dossier où le site est servi, par exemple « /uqo-map/ » sur GitHub Pages
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': `http://localhost:${process.env.PORT ?? 3000}` } },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
})
