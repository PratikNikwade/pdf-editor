import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: {
    include: ['pdfjs-dist', 'fabric', 'pdf-lib'],
  },
  build: {
    target: 'es2020',
  },
  server: {
    port: 3000,
    open: true,
  },
});
