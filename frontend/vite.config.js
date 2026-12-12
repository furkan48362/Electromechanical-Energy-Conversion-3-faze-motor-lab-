import { defineConfig } from 'vite';

// Development: npm run dev  -> http://localhost:5173  (/api requests proxied to Flask)
// Production:  npm run build -> dist/ directory automatically served by Flask
export default defineConfig({
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5000' },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
