import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    // Several simulation tests build a 27k-player world; the 5 s default is
    // too tight when the full suite runs in parallel.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
