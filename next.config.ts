import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_SERVER } from 'next/constants'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { buildAbout } from './lib/about-build'
import { contentPolicy } from './lib/content-policy'
import { updateUrl } from './lib/site-version'

// The browser's rule for what may load and run (lib/content-policy.ts). Pages get it from proxy.ts, with a number of
// their own; this is the rule for everything else, the waiting page shown while the server is away among it.
const dev = process.env.NODE_ENV !== 'production'
// The About card's "Check for updates" fetches one small file from the project's website, and only when a person presses the button
// (lib/site-version.ts). The page may reach exactly that origin, and none at all where FOLKBRANCH_UPDATE_URL is set empty.
const updateOrigin = (() => { try { return updateUrl() ? new URL(updateUrl()).origin : '' } catch { return '' } })()
const scriptOfOfflinePage = () => {
  const parts = readFileSync('public/offline.html', 'utf8').split('<script>')
  const script = parts[1]?.split('</script>')
  if (parts.length !== 2 || script?.length !== 2 || !script[0]) throw new Error('Expected one offline script')
  return `sha256-${createHash('sha256').update(script[0]).digest('base64')}`
}
const CSP = contentPolicy({ dev, updateOrigin, hashes: [scriptOfOfflinePage()] })

// This build, for the handshake between an open page and the server (lib/sync/protocol.ts, docs/UPDATE-SAFETY.md): the version,
// and the moment it was built, or FOLKBRANCH_BUILD_ID when a deployment sets its own. Next marks its files with it (deploymentId),
// so a page of an older build that asks for a file of this one is sent to load the new page instead of breaking.
// Kept in the environment once made, so the build's worker processes (which read this file again) all bake the same one.
const BUILD = (process.env.FOLKBRANCH_BUILD_ID ||= `${buildAbout(process.cwd()).version}-${Date.now().toString(36)}`)

const config: NextConfig = {
  // The About card's version and website, read from package.json once, at build time.
  env: { NEXT_PUBLIC_FOLKBRANCH_ABOUT: JSON.stringify(buildAbout(process.cwd())), NEXT_PUBLIC_FOLKBRANCH_BUILD: BUILD },
  deploymentId: BUILD.replace(/[^a-zA-Z0-9_-]/g, '-'),
  // AGENTS.md is the project's own page: `next dev` adds no block of its own to it.
  agentRules: false,
  // Fewer round trips on high-latency connections (11 initial scripts instead of 31 on the chart).
  experimental: { turbopackChunking: { minChunkSize: 180000, maxMergeChunkSize: 400000, maxChunkSize: 600000 }, agentUpgrade: false },
  poweredByHeader: false,
  output: 'standalone',
  devIndicators: false,
  // The server reads a language's file the first time it writes in it (lib/i18n.ts); the files must travel with the build.
  outputFileTracingIncludes: { '/**': ['./locales/*.json', './scripts/demo-portraits/*.webp'] },
  serverExternalPackages: ['better-sqlite3', 'sharp'],
  transpilePackages: ['@blocknote/core', '@blocknote/react', '@blocknote/mantine'],
  async headers() {
    // The archive is private: search engines stay out of every route.
    return [{ source: '/:path*', headers: [
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
      // Lets a speech model use several cores. A browser without this simply runs it on one.
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
      { key: 'Content-Security-Policy', value: CSP },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
    ] }]
  },
}
// next start reloads this file. Using a fresh timestamp there gives the same chunk two
// different URLs in the server HTML and the client runtime. Standalone already embeds the config.
export default function nextConfig(phase: string): NextConfig {
  if (phase !== PHASE_PRODUCTION_SERVER) return config
  const built = JSON.parse(readFileSync('.next/required-server-files.json', 'utf8')).config
  return { ...config, deploymentId: built.deploymentId, env: built.env }
}
