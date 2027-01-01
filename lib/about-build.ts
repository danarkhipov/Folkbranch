// What the About card shows, worked out when the app is built (next.config.ts) from package.json, so it needs no network and
// no files at run time, in Docker and self-hosted installs alike. The description of changes is not here: it lives on the website.
import { readFileSync } from 'node:fs'
import path from 'node:path'

export interface AboutInfo {
  version: string
  /** The project's website, where the changelog, the guides and the privacy page are. */
  homepage: string
  /** The repository this copy's code is in: the licence (AGPL, section 13) lets whoever uses it over a network have it. */
  source: string
}

export const aboutFrom = (pkg: { version: string; homepage?: string; repository?: { url?: string } }): AboutInfo =>
  ({ version: pkg.version, homepage: pkg.homepage ?? '', source: (pkg.repository?.url ?? '').replace(/^git\+/, '').replace(/\.git$/, '') })

/** Reads package.json in the app's folder. */
export const buildAbout = (root: string): AboutInfo => aboutFrom(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')))
