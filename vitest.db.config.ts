import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/** Tests that need a local Supabase. See tests/db/setup.ts. */
export default defineConfig({
  test: {
    include: ['tests/db/**/*.db.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
  resolve: {
    // APP_ROOT runs the same tests against another copy of the code.
    alias: { '@': process.env.APP_ROOT ?? fileURLToPath(new URL('.', import.meta.url)) },
  },
})
