import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    exclude: [
      ...configDefaults.exclude,
      'worktrees/**',
      'doc/**',
      'scripts/agent-workflows/contract.test.mjs',
    ],
  },
});
