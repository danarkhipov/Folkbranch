import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_SERVER } from 'next/constants'
import { readFileSync } from 'node:fs'
import { buildAbout } from './lib/about-build'
import { updateUrl } from './lib/site-version'

// Nothing on a page may load from or send to another site: not a picture written into a page, not a script.
// The exceptions: the map's pictures from OpenStreetMap, fetched only after a device allowed them,
// and Telegram's sign-in button, which Telegram draws itself in a frame of its own.
const dev = process.env.NODE_ENV !== 'production'
// The About card's "Check for updates" fetches one small file from the project's website, and only when a person presses the button
// (lib/site-version.ts). The page may reach exactly that origin, and none at all where FOLKBRANCH_UPDATE_URL is set empty.
const updateOrigin = (() => { try { return updateUrl() ? ` ${new URL(updateUrl()).origin}` : '' } catch { return '' } })()
const CSP = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://telegram.org${dev ? " 'unsafe-eval'" : ''}`, "frame-src https://oauth.telegram.org", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.basemaps.cartocdn.com", "font-src 'self' data:",
  // Model files, fetched only when someone asks for them: these addresses can send data in, and no code from them runs as a script.
  `connect-src 'self' https://unpkg.com https://cdn.jsdelivr.net https://huggingface.co https://*.hf.co https://hf-mirror.com${updateOrigin}${dev ? ' ws:' : ''}`, "media-src 'self' blob:", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "form-action 'self'",
].join('; ')

// This build, for the handshake between an open page and the server (lib/sync/protocol.ts, docs/UPDATE-SAFETY.md): the version,
// and the moment it was built, or FOLKBRANCH_BUILD_ID when a deployment sets its own. Next marks its files with it (deploymentId),
// so a page of an older build that asks for a file of this one is sent to load the new page instead of breaking.
// Kept in the environment once made, so the build's worker processes (which read this file again) all bake the same one.
const BUILD = (process.env.FOLKBRANCH_BUILD_ID ||= `${buildAbout(process.cwd()).version}-${Date.now().toString(36)}`)

const config: NextConfig = {
  // The About card's version and website, read from package.json once, at build time.
  env: { NEXT_PUBLIC_FOLKBRANCH_ABOUT: JSON.stringify(buildAbout(process.cwd())), NEXT_PUBLIC_FOLKBRANCH_BUILD: BUILD },
  deploymentId: BUILD.replace(/[^a-zA-Z0-9_-]/g, '-'),
  // Fewer round trips on high-latency connections (11 initial scripts instead of 31 on the chart).
  experimental: { turbopackChunking: { minChunkSize: 180000, maxMergeChunkSize: 400000, maxChunkSize: 600000 } },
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
