import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
    // Keep Vitest focused on unit/integration suites.
    // Playwright specs and node:test .mjs adapters are executed by dedicated npm scripts.
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/e2e/**',
      '**/*.spec.js',
      '**/*.spec.ts',
      '**/*.test.mjs',
    ],
  },
});
