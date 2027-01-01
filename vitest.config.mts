// The test sets (docs/TESTING.md). `fast` is for every change (`pnpm test`); `slow` holds the files that take seconds by
// themselves, run by `pnpm test:all`, CI and `pnpm verify`; `site` checks the public site, which is generated again at
// release time (`pnpm test:site`). A bare `vitest run` runs all three, so no file can drop out of sight.
import path from 'node:path'
import { defineConfig, configDefaults } from 'vitest/config'

/** Why each is not in the fast set: what takes the time. */
export const SLOW = [
  'tests/agent-fuzz.test.ts', // every tool against every hostile value, for three kinds of actor
  'tests/stress-family.test.ts', // fifty large generated pedigrees laid out
  'tests/layout-quality.test.ts', // layouts of up to 1500 people
  'tests/access-matrix.test.ts', // every route, handler and tool, asked by every kind of viewer
  'tests/agent-outputs.test.ts', // every tool once, with pictures and files
  'tests/demo-load.test.ts', // the demo family with its 82 portraits, several times
  'tests/demo-art.test.ts', // every demo picture drawn
  'tests/demo-map.test.ts', // the demo family in two languages
  'tests/language.test.ts', // the demo family in English
  'tests/i18n-locales.test.ts', // runs the translation check as a program
  'tests/backup-safety.test.ts', // password-sealed copies: the key derivation is slow on purpose
  'tests/backup-e2e.test.ts',
  'tests/offsite.test.ts',
  'tests/stand-lib.test.ts', // starts and stops real processes
  'tests/launcher.test.ts', // runs the shell launcher
  'tests/install-docker.test.ts',
  'tests/update-rollback.test.ts', // the real install.sh against a server on a port
]
export const SITE = ['tests/landing*.test.ts', 'tests/site-version.test.ts']

export default defineConfig({
  // The same "@/" as the app, so components can be rendered in a test.
  resolve: { alias: { '@': path.resolve(import.meta.dirname) } },
  test: {
    setupFiles: ['tests/setup.ts'],
    exclude: [...configDefaults.exclude, '.next/**'],
    // A guard against a hung test, not a speed check: on a busy machine a test of one second takes ten.
    testTimeout: 30_000,
    projects: [
      { extends: true, test: { name: 'fast', include: ['tests/**/*.test.{ts,tsx}'], exclude: [...configDefaults.exclude, ...SLOW, ...SITE] } },
      { extends: true, test: { name: 'slow', include: SLOW } },
      { extends: true, test: { name: 'site', include: SITE } },
    ],
  },
})
