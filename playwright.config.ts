import { defineConfig } from '@playwright/test';

export default defineConfig({
  // Unit tests under tests/ use node:test; keep them out of Playwright E2E runs.
  testIgnore: ['**/tests/*.test.ts'],
});
