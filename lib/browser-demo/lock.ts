/** One tab owns the archive; a second must not race its OPFS migration or writes. */
export async function acquireDemoLock(locks: LockManager | undefined = navigator.locks): Promise<() => void> {
  if (!locks) return () => {} // The SQLite VFS still enforces its own exclusive lock.
  let unlock: (() => void) | undefined
  const held = new Promise<void>((resolve) => { unlock = resolve })
  return new Promise((resolve, reject) => {
    void locks.request('folkbranch-browser-demo', { mode: 'exclusive', ifAvailable: true }, async (lock) => {
      if (!lock) {
        reject(new Error('This demo is open in another tab. Close that tab and try again.'))
        return
      }
      resolve(() => unlock?.())
      await held
    }).catch(reject)
  })
}
