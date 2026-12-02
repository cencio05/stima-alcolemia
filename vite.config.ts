import { defineConfig } from 'vitest/config';

// Il sito viene servito da GitHub Pages sotto /stima-alcolemia/.
export default defineConfig({
  base: '/stima-alcolemia/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
