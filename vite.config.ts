import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: { main: 'index.html', film: 'film.html', quick: 'quick.html' },
      output: { manualChunks: { three: ['three'] } },
    },
  },
});
