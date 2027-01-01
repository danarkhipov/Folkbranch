#!/usr/bin/env node
// The tests of one area of the app, slow ones included: `pnpm test:area map`, `pnpm test:area access print`.
// Each word below is matched against test file names. tests/test-areas.test.ts keeps every test file in some area.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const AREAS = {
  access: ['access', 'share', 'dev-login', 'sign-', 'auth', 'privacy', 'token', 'owner', 'setup', 'same-origin', 'secret', 'hidden', 'sealed', 'public-url', 'csp', 'content-policy', 'limits', 'security', 'reader', 'guest', 'invite', 'account', 'keep-private', 'outbound'],
  agent: ['agent', 'parity', 'mcp', 'ai-', 'custom-provider', 'attachment', 'usage', 'assistant', 'proposal', 'suggest', 'provider', 'transcribe', 'faces', 'smart', 'speech', 'stt-', 'audio', 'chat'],
  chart: ['chart', 'layout', 'crossings', 'stress-family', 'corner', 'insert', 'compact', 'order', 'view', 'select', 'follow', 'undo', 'tracks', 'avatar', 'portrait', 'face', 'focus', 'panel', 'gaps', 'loader', 'progress', 'toast', 'dialog', 'hint', 'float', 'ui-', 'card', 'visual', 'vendor-css', 'structure', 'modularity', 'hooks', 'app-box', 'phone', 'touch', 'lazy', 'first-load', 'stale', 'warm', 'scroll', 'picker', 'switch', 'field', 'menu', 'button', 'window', 'open', 'fit', 'lineage', 'lines', 'spinner', 'visible', 'sort-once', 'no-answer', 'notice', 'large-tree'],
  data: ['import', 'gedcom', 'gramps', 'archive', 'backup', 'migrat', 'offsite', 'restore', 'upgrade', 'merge', 'moving', 'family-file', 'zip', 'table', 'export', 'data', 'db', 'disk', 'storage', 'history', 'duplicat', 'people', 'person', 'relat', 'fact', 'story', 'stories', 'tell', 'media', 'photo', 'picture', 'upload', 'health', 'contact', 'search', 'claims', 'family', 'pages-root', 'same-person', 'alive', 'life', 'living', 'ops', 'chaos', 'concurrent', 'repositor', 'coords', 'rules', 'bulk', 'question', 'api', 'fuzz', 'clean-body', 'set-parents', 'list-writes', 'stored', 'once'],
  demo: ['demo'],
  genogram: ['genogram', 'marker', 'tie', 'legend'],
  install: ['install', 'cli', 'launcher', 'self-update', 'stand-lib', 'build', 'release', 'brand', 'third-party', 'about', 'authorship', 'version', 'startup', 'stats', 'update', 'feature-matrix', 'offline', 'server', 'network', 'caddy', 'docker', 'proxy', 'volume', 'test-areas', 'e2e-listed'],
  map: ['map', 'chronicle', 'place', 'land', 'gazetteer', 'coords'],
  pages: ['page', 'save', 'autosave', 'markdown', 'linkify', 'textformat', 'icon', 'lucide', 'editor', 'mention', 'link', 'text'],
  print: ['print', 'chart-image', 'chart-svg', 'export-progress', 'paper'],
  site: ['landing', 'site-'],
  sync: ['sync', 'live', 'concurrent', 'doc', 'update-safety', 'outbox', 'save-queue', 'events', 'answer-stamp', 'retry', 'compat', 'hands-off'],
  text: ['i18n', 'language', 'english', 'kinship', 'name', 'date', 'locale', 'collat', 'plural', 'translat', 'russian', 'fold', 'brand', 'util-'],
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2).filter((a) => !a.startsWith('-'))
  const flags = process.argv.slice(2).filter((a) => a.startsWith('-'))
  const unknown = names.filter((n) => !AREAS[n])
  if (!names.length || unknown.length) {
    console.error(`Usage: pnpm test:area <area> [<area>…]   areas: ${Object.keys(AREAS).join(', ')}`)
    process.exit(2)
  }
  const words = [...new Set(names.flatMap((n) => AREAS[n]))]
  const r = spawnSync('pnpm', ['exec', 'vitest', 'run', ...words, ...flags], { stdio: 'inherit', cwd: fileURLToPath(new URL('..', import.meta.url)) })
  process.exit(r.status ?? 1)
}
