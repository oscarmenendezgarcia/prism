/// <reference types="vitest" />
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [tailwindcss(), react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  server: {
    // The proxy reaches the backend as localhost, so it must not listen beyond this
    // machine or it would bypass the token. `npm run dev -- --host` opens it.
    host: 'localhost',
    port: 5173,
    proxy: {
      '/api/v1': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    pool: 'forks',
    teardownTimeout: 5000,
    // jsdom draws its frames from a `setInterval`. If only that one is fake, a frame still pending when the real
    // timers come back leaves the rest of the file with none. Vitest 3 fakes these two by default.
    fakeTimers: {
      toFake: [...configDefaults.fakeTimers.toFake!, 'requestAnimationFrame', 'cancelAnimationFrame'],
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      exclude: ['src/test-setup.ts', '**/*.d.ts'],
    },
  },
});
