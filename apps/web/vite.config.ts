import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { exclude: ['@jsquash/webp', '@jsquash/webp/encode.js'] }, // its .wasm is loaded relative to the module; prebundling breaks that path
  // absolute: /s/<token> share links are served by the same index.html (the app needs same-origin /api anyway)
  base: '/',
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:3000', '^/og/': 'http://127.0.0.1:3000' } }, // same origin: cookies + untainted canvas images
  preview: { port: 4173 },
  build: {
    target: ['es2020', 'chrome91', 'firefox90', 'safari15'], // the oldest browsers with WebGL2 worth serving (iOS 15)
    chunkSizeWarningLimit: 1200, // three.js alone is ~700 kB
    rollupOptions: { output: { manualChunks: (id: string) => (id.includes('node_modules/three/') ? 'three' : undefined) } },
  },
});
