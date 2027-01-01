// What ships with the app carries its licence texts, and the image and the bundles carry the files.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error a build script, plain JavaScript
import { notices } from '../scripts/third-party-notices.mjs'

const text = (notices as (root: string) => string)(process.cwd())

describe('third-party notices', () => {
  it('name every dependency of the app, with the texts its licences ask to be passed on', () => {
    const { dependencies } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
    for (const name of Object.keys(dependencies)) expect(text, name).toMatch(new RegExp(`^${name} [0-9]`, 'm'))
    for (const phrase of ['SIL OPEN FONT LICENSE', 'Redistribution and use in source and binary forms', 'GNU LESSER GENERAL PUBLIC LICENSE', 'Apache License', 'GeoNames']) expect(text).toContain(phrase)
  })

  it('go into the Docker image and the bundles beside the LICENSE', () => {
    const image = fs.readFileSync('Dockerfile', 'utf8')
    expect(image).toMatch(/^COPY .*LICENSE \.\/LICENSE$/m)
    expect(image).toMatch(/^COPY .*third-party-notices\.txt \.\/THIRD_PARTY_NOTICES\.txt$/m)
    const bundle = fs.readFileSync('scripts/make-bundle.mjs', 'utf8')
    expect(bundle).toContain("'LICENSE']) copy(f, f)")
    expect(bundle).toContain("copy('public/third-party-notices.txt', 'THIRD_PARTY_NOTICES.txt')")
    expect(JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts.prebuild).toContain('third-party-notices.mjs')
  })
})
