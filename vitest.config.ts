import { defineConfig } from 'vitest/config';

// the balance bots play whole games: the time limit only has to catch a hang, on a slow build machine too
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
