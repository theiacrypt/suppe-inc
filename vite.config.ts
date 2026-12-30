import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'cloudflare-disable-rocket-loader',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          return html.replace(
            /<script type="module" crossorigin src="(\/assets\/[^"]+)"><\/script>/g,
            '<script data-cfasync="false" type="module" crossorigin src="$1"></script>'
          );
        },
      },
    },
  ],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
