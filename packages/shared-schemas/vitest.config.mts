import { defineConfig } from 'vitest/config';

/**
 * Specs for the package's own logic (audit ARCH-22): the money and date rules,
 * the settlement plan, the payout policy, the arrears refinements. Beside the
 * source as `src/**\/*.test.ts`, left out of the build by `tsconfig.json`.
 *
 * Before this runner existed a shared helper's spec lived in the backend; the
 * ones still there are listed as ARCH-29 in docs/code-quality.md.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
