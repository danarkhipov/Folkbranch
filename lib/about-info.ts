// The About card's facts, put in by next.config.ts at build time (lib/about-build.ts). Where the build did not (a unit test), they are empty.
import type { AboutInfo } from './about-build'

const EMPTY: AboutInfo = { version: '', homepage: '', source: '' }

function read(): AboutInfo {
  try { return { ...EMPTY, ...JSON.parse(process.env.NEXT_PUBLIC_FOLKBRANCH_ABOUT ?? '{}') } } catch { return EMPTY }
}

export const ABOUT: AboutInfo = read()
