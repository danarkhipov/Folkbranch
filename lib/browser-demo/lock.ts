/** One tab owns the archive; a second must not race its OPFS migration or writes. */
const WAIT_FOR_CLOSING_TAB_MS = 500
const OTHER_TAB = 'This demo is open in another tab. Close that tab and try again.'

export async function acquireDemoLock(locks: LockManager | undefined = navigator.locks): Promise<() => void> {
  if (!locks) return () => {} // The SQLite VFS still enforces its own exclusive lock.
  const controller = new AbortController()
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => controller.abort(), WAIT_FOR_CLOSING_TAB_MS)
    let unlock: (() => void) | undefined
    const held = new Promise<void>((finish) => { unlock = finish })
    void locks.request('folkbranch-browser-demo', { mode: 'exclusive', signal: controller.signal }, async () => {
      clearTimeout(timeout)
      resolve(() => unlock?.())
      await held
    }).catch((error: unknown) => {
      clearTimeout(timeout)
      reject((error as { name?: string } | null)?.name === 'AbortError' ? new Error(OTHER_TAB) : error)
    })
  })
}
