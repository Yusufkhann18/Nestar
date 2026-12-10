import { defineConfig } from 'vitest/config';
import unitConfig from './vitest.config.mjs';

export default defineConfig({
  ...unitConfig,
  test: {
    ...unitConfig.test,
    include: ['apps/**/*.e2e-spec.ts'],
  },
});
