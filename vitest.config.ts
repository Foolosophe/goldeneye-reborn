import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      thresholds: {
        branches: 80,
        functions: 80,
        lines: 80,
        statements: 80,
      },
      include: ['shared/**/*.ts', 'server/**/*.ts', 'client/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.bench.ts'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit-server',
          include: ['tests/unit/server/**/*.test.ts', 'tests/unit/shared/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'unit-client',
          include: ['tests/unit/client/**/*.test.ts'],
          environment: 'jsdom',
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
