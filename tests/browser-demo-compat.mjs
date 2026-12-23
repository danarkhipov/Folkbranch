import { spawnSync } from 'node:child_process'

for (const engine of ['firefox', 'webkit']) {
  const result = spawnSync(process.execPath, ['tests/browser-demo-ui.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, BROWSER_DEMO_TEST_BROWSER: engine, BROWSER_DEMO_PERSISTENT: '1' },
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${engine} preview verification failed (${result.status})`)
}
