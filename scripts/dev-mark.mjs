#!/usr/bin/env node
// `pnpm dev:mark`: marks an existing archive as a test archive, so developer sign-in (/dev-login) works on it.
// For an archive you made yourself with an invented family, e.g. a review copy started before the mark existed.
//   DATA_DIR=<folder> BETTER_AUTH_SECRET=<the secret the copy runs with> BETTER_AUTH_URL=http://127.0.0.1:<port> pnpm dev:mark
// It refuses unless the address is plain http on a loopback host, the folder is inside this repository's .local or the system's
// temp folder (--i-understand-this-is-not-a-real-archive lifts that one check only), and the archive has one account and no invitations.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inThrowawayPlace, markDevSeed } from './dev-seed.mjs'

const { DATA_DIR, BETTER_AUTH_SECRET, BETTER_AUTH_URL, FOLKBRANCH_DEMO } = process.env
const fail = (m) => { console.error(`dev:mark: ${m}`); process.exit(1) }
if (!DATA_DIR || !BETTER_AUTH_SECRET || !BETTER_AUTH_URL) fail('set DATA_DIR, BETTER_AUTH_SECRET and BETTER_AUTH_URL (http://127.0.0.1:<port>)')
let url
try { url = new URL(BETTER_AUTH_URL) } catch { fail('BETTER_AUTH_URL is not a URL') }
if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) fail('BETTER_AUTH_URL must be plain http on a loopback host: this is for a copy on this computer only')
if (FOLKBRANCH_DEMO === '1') fail('not for the demo')
const root = fileURLToPath(new URL('..', import.meta.url))
if (!inThrowawayPlace(DATA_DIR, root) && !process.argv.includes('--i-understand-this-is-not-a-real-archive')) fail(`${path.resolve(DATA_DIR)} is not inside ${path.join(root, '.local')} or the system's temp folder. Only an archive you made for testing is marked; if this one is, add --i-understand-this-is-not-a-real-archive (the account and invitation checks still apply).`)
try { markDevSeed(path.resolve(DATA_DIR), BETTER_AUTH_SECRET) } catch (e) { fail(e.message) }
console.log(`Marked ${path.resolve(DATA_DIR)} as a test archive. Start the copy with FOLKBRANCH_DEV_LOGIN=1.`)
