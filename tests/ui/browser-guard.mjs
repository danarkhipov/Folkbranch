// Loaded before each browser check (NODE_OPTIONS, set by tests/ui/checks.mjs). With FG_CHANNEL=bundled (what `pnpm verify` sets),
// every chromium.launch() in the check gets Playwright's own Chromium, whatever channel the check's file asks for: a run on a
// developer's Mac never opens Google Chrome, its keychain or its profile. Without FG_CHANNEL nothing changes (CI's Chrome).
import { chromium } from 'playwright-core'

if (process.env.FG_CHANNEL === 'bundled') {
  const bundled = (options = {}) => {
    const own = { ...options }
    delete own.channel
    delete own.executablePath
    return { ...own, headless: true, args: [...(own.args ?? []), '--use-mock-keychain', '--password-store=basic'] }
  }
  const launch = chromium.launch.bind(chromium)
  chromium.launch = (options) => launch(bundled(options))
  const persistent = chromium.launchPersistentContext.bind(chromium)
  chromium.launchPersistentContext = (dir, options) => persistent(dir, bundled(options))
}
