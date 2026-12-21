import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
export default defineConfig({
  root: __dirname,
  plugins: [react(), { name: 'stub-app', enforce: 'pre', resolveId(src, imp) { if (src === '../lib/app' && imp && imp.includes('/components/')) return path.resolve(__dirname, 'appStub.ts'); return null; } }],
  server: { port: 5199, fs: { allow: ['..'] } }
});
