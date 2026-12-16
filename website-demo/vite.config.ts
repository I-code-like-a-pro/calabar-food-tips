// Builds Cort's "Book a demo" page into ../website as three flat files
// (demo.html, demo.js, demo.css), because the server only serves simple file names there.
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: {
    outDir: '../website',
    emptyOutDir: false, // the website folder also holds the home page: never wipe it
    assetsDir: '',
    modulePreload: false,
    rollupOptions: {
      input: path.resolve(import.meta.dirname, 'demo.html'),
      output: {
        entryFileNames: 'demo.js',
        chunkFileNames: 'demo-[name].js',
        // The page's CSS becomes demo.css; the font keeps its name (geist.woff2), so both pages share one copy.
        assetFileNames: ({ names }) => (names[0]?.endsWith('.css') ? 'demo[extname]' : '[name][extname]'),
      },
    },
  },
});
