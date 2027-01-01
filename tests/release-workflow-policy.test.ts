import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'

const workflows = '.github/workflows'
const release = readFileSync(`${workflows}/release.yml`, 'utf8')

it.each(['Dockerfile', 'landing/Dockerfile', 'landing/Dockerfile.browser-preview', 'scripts/demo-static/Dockerfile'])(
  '%s pins every base image by digest',
  (file) => {
    const images = [...readFileSync(file, 'utf8').matchAll(/^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)/gim)]
    expect(images.length).toBeGreaterThan(0)
    for (const [, image] of images) expect(image).toMatch(/@sha256:[a-f0-9]{64}$/)
  },
)

it('keeps workflow defaults read-only and pins external actions', () => {
  for (const file of readdirSync(workflows).filter((name) => /\.ya?ml$/.test(name))) {
    const source = readFileSync(`${workflows}/${file}`, 'utf8')
    const defaults = source.match(/^permissions:.*(?:\n[ \t]+.*)*/m)?.[0]
    expect(defaults, file).toBeDefined()
    expect(defaults, file).not.toContain('write')
    for (const [, action] of source.matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)) {
      if (!action.startsWith('./')) expect(action, file).toMatch(/(?:@[a-f0-9]{40}|@sha256:[a-f0-9]{64})$/)
    }
  }
})

it('only publishes from a tag push and gives build runners no release write access', () => {
  const jobs = release.split(/^  (?=\S+:$)/m)
  const writers = jobs.filter((job) => job.includes('contents: write') || job.includes('packages: write'))
  expect(writers.map((job) => job.split(':')[0])).toEqual(['image', 'publish'])
  expect(writers[0]).not.toContain('contents: write')
  expect(writers[1]).not.toContain('packages: write')
  for (const job of writers) expect(job).toContain("if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')")
})

it('installs the Windows build tool from an integrity-checked lock', () => {
  expect(release).not.toMatch(/\bnpm (?:i|install)\b/)
  expect(release).toContain('npm ci --prefix .github/windows-build')
  const { packages } = JSON.parse(readFileSync('.github/windows-build/package-lock.json', 'utf8'))
  expect(packages['node_modules/node-gyp'].version).toBe(packages[''].dependencies['node-gyp'])
  for (const key of Object.keys(packages).filter(Boolean)) expect(packages[key].integrity).toMatch(/^sha512-/)
})
