import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // GitHub Pages sirve la app en /BigBangDelivery/; Vercel (que define VERCEL=1
  // al compilar) y otros hosts la sirven en la raíz. BASE_PATH lo fuerza.
  base: process.env.BASE_PATH ?? (process.env.VERCEL ? '/' : '/BigBangDelivery/'),
  plugins: [react()
    , tailwindcss()
  ],
});
