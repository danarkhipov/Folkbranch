// A walk told step by step (sim-walk.ts is the random one): one browser, the server, and where a word is now.
import { expect } from 'vitest'
import { Device, seeded, Tab, World } from './sim-browser'
import { Server } from './sim-server'

/** One browser and the server, and the steps told one by one. `ready`: what the browser held before. `locks`: https; without them a plain address on the home network. */
export async function scene(code: string, locks: boolean, play: (s: { world: World; server: Server; desk: Device; tab: (page?: string, of?: string) => Promise<Tab>; found: (word: string) => string[] }) => Promise<void>, seed = 7, ready: (s: { server: Server; desk: Device }) => Promise<void> = async () => {}) {
  const world = new World(seeded(seed)), server = new Server(world), desk = new Device(world, 'desk', locks)
  desk.session = 'anna'
  server.page('p1', 'start')
  await ready({ server, desk })
  world.start()
  try {
    await play({
      world, server, desk,
      /** A tab with the page open; `of`: the code of another version. */
      async tab(page = 'p1', of = code) { const t = new Tab(desk, 'anna', of, server); t.app.index.startSync('anna'); t.open(page); await world.pass(3000); expect(t.shown()).toContain('start'); return t },
      found: (word) => [server.everything().includes(word) && 'server', desk.pageCopies('anna').some((c) => c.text.includes(word)) && 'device', desk.recovery('anna').includes(word) && 'recovery'].filter((x): x is string => !!x),
    })
  } finally {
    for (const t of [...desk.tabs]) t.kill()
    await world.stop()
  }
}
