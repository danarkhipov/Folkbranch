// Turns docs/AGENT_GUIDE.md into lib/ops/agent-guide-text.ts, so the guide travels inside the build (the installed bundle and
// the Docker image have no docs/ folder). Run by predev and prebuild; tests/agent-guide.test.ts fails when the two differ.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
// The Docker build context leaves docs/ out: the generated file is committed, and is what ships.
const source = path.join(root, 'docs/AGENT_GUIDE.md')
function read(file) {
  try { return fs.readFileSync(file, 'utf8') } catch (e) { if (e.code !== 'ENOENT') throw e }
}
const text = read(source)
if (text === undefined) process.exit(0)
const out = `// Generated from docs/AGENT_GUIDE.md by scripts/gen-agent-guide.mjs: edit the guide, not this file.\nexport const AGENT_GUIDE = ${JSON.stringify(text)}\n`
const file = path.join(root, 'lib/ops/agent-guide-text.ts')
if (read(file) !== out) {
  const dir = fs.mkdtempSync(path.join(path.dirname(file), '.guide-'))
  try {
    const next = path.join(dir, 'guide')
    fs.writeFileSync(next, out, { flag: 'wx' })
    fs.renameSync(next, file)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
