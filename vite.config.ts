import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    // só o app em si fica em cache; respostas da API nunca são guardadas
    manifest: {
      id: './', name: 'Ficha & Mesa', short_name: 'Ficha&Mesa', description: 'Ficha de personagem e Mesa do Mestre sobre o Google Sheets', display: 'standalone', lang: 'pt-BR',
      start_url: './', scope: './', background_color: '#0f1115', theme_color: '#0f1115',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
    }
  })]
});
