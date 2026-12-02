import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'
import { assertOwnedPreviewOutput } from '../scripts/landing-preview-output.mjs'

const repository = process.cwd()
const landing = path.join(repository, 'landing')
const output = path.join(landing, '.generated-browser-preview')
const manifest = '.browser-preview-manifest.json'
const manifestKind = 'folkbranch-local-browser-preview-v1'
const baseImage = 'nginx:1.27-alpine'
const runId = randomUUID().replaceAll('-', '').slice(0, 12)
const imageTag = `folkbranch-landing-browser-preview:local-${runId}`
const containerName = `fb-landing-browser-preview-${runId}`
let builtImage = false
let containerId

function docker(args, { stdio = 'inherit', cwd = repository } = {}) {
  const result = spawnSync('docker', args, { cwd, stdio, encoding: 'utf8' })
  if (result.error) throw result.error
  return result
}

function checkedDocker(args, options) {
  const result = docker(args, options)
  if (result.status !== 0) throw new Error(`docker ${args.join(' ')} failed with status ${result.status}`)
  return result
}

async function waitForNginx(origin) {
  let lastError
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(1000) })
      if (response.ok && (await response.text()).trim() === 'ok') return
      lastError = new Error(`/health returned ${response.status}`)
    } catch (error) { lastError = error }
    await delay(250)
  }
  throw new Error(`Local nginx did not become ready: ${lastError}`)
}

try {
  assert.equal(await assertOwnedPreviewOutput(output, manifest, manifestKind), true, 'build the manifest-verified landing preview first')
  const base = docker(['image', 'inspect', baseImage], { stdio: 'ignore' })
  assert.equal(base.status, 0, `${baseImage} must already be present locally; this test never pulls images`)
  const named = docker(['container', 'inspect', containerName], { stdio: 'ignore' })
  assert.notEqual(named.status, 0, 'random test container name must not already exist')

  checkedDocker(['build', '--pull=false', '--file', 'Dockerfile.browser-preview', '--tag', imageTag, '.'], { cwd: landing })
  builtImage = true

  const started = checkedDocker([
    'run', '--detach', '--name', containerName,
    '--publish', '127.0.0.1::8080',
    imageTag,
  ], { stdio: ['ignore', 'pipe', 'inherit'] })
  containerId = started.stdout.trim()
  assert.match(containerId, /^[a-f0-9]{12,}$/i, 'docker must return the ID of the newly created test container')

  const mapped = checkedDocker(['port', containerId, '8080/tcp'], { stdio: ['ignore', 'pipe', 'inherit'] }).stdout.trim()
  const port = mapped.match(/127\.0\.0\.1:(\d+)$/)?.[1]
  assert.ok(port, `nginx must bind only to a random localhost port, got: ${mapped}`)
  const origin = `http://127.0.0.1:${port}`
  await waitForNginx(origin)

  const redirect = await new Promise((resolve, reject) => {
    const request = httpRequest(`${origin}/ru/?check=local`, { headers: { Host: 'www.folkbranch.com' } }, (response) => {
      response.resume()
      response.on('end', () => resolve({ status: response.statusCode, location: response.headers.location }))
    })
    request.on('error', reject)
    request.end()
  })
  assert.equal(redirect.status, 301, 'the local Nginx variant preserves the landing www redirect')
  assert.equal(redirect.location, 'https://folkbranch.com/ru/?check=local')

  const smoke = spawnSync(process.execPath, ['tests/landing-browser-preview.mjs'], {
    cwd: repository,
    env: { ...process.env, LANDING_PREVIEW_ORIGIN: origin },
    stdio: 'inherit',
  })
  if (smoke.error) throw smoke.error
  assert.equal(smoke.status, 0, `real-nginx Playwright smoke failed with status ${smoke.status}`)
  console.log(`PASS: local nginx served manifest-verified preview at ${origin}`)
} finally {
  if (containerId) {
    const removed = docker(['rm', '--force', containerId], { stdio: 'ignore' })
    if (removed.status !== 0) console.error(`Could not remove only test container ${containerId}; run docker rm --force ${containerId}`)
  }
  if (builtImage) {
    const removed = docker(['image', 'rm', imageTag], { stdio: 'ignore' })
    if (removed.status !== 0) console.error(`Could not remove only test image ${imageTag}; run docker image rm ${imageTag}`)
  }
}
