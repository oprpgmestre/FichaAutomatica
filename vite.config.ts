import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    // só o app em si fica em cache; respostas da API nunca são guardadas
    manifest: {
      name: 'Ficha & Mesa', short_name: 'Ficha&Mesa', display: 'standalone', lang: 'pt-BR',
      start_url: './', background_color: '#0f1115', theme_color: '#0f1115',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }]
    }
  })]
});
