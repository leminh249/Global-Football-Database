import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The cloud API is same-origin on the client; proxy it to the Express server
  // so the normal `npm run dev` workflow can exercise cloud sync on port 5173.
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    // One worker per file (128 here) starves this 12-core host and times out the heavy world-building tests.
    maxWorkers: 4,
    // Several simulation tests build a 27k-player world; the 5 s default is
    // too tight when the full suite runs in parallel.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
