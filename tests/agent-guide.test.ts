// The guide for agents (docs/AGENT_GUIDE.md) must not rot: every tool is in it, nothing in it is a tool that does not
// exist, every capability area has its section, what every MCP session is told first stays short, and describe_app
// hands out the guide and nothing else.
import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { exchangeRoutes } from '../lib/api/routes/exchange'
import { INSTRUCTIONS } from '../lib/mcp'
import { AGENT_GUIDE } from '../lib/ops/agent-guide-text'
import { describeApp, GUIDE_AREAS, GUIDE_INTERNAL, GUIDE_NOT_TOOLS, GUIDE_TOPICS, guideSections } from '../lib/ops/guide'
import { TOOLS } from '../lib/ops/tools'
import { getGraph } from '../lib/ops/people'
import { listPlaces } from '../lib/ops/places'
import { loadFamily, owner } from './fixture-family'

const guide = readFileSync('docs/AGENT_GUIDE.md', 'utf8')
const names = TOOLS.map((t) => t.name)
/** Backticked names with an underscore, and the first word of each line of a fenced recipe that is a call. */
const mentioned = () => {
  const inText = [...guide.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1])
  const calls = [...guide.matchAll(/^([a-z][a-z_]*)\(/gm)].map((m) => m[1])
  return new Set([...inText, ...calls])
}

describe('the guide and the tools', () => {
  it('names every tool, except the ones listed as internal', () => {
    const text = guide
    const missing = names.filter((n) => !GUIDE_INTERNAL.has(n) && !new RegExp(`\`${n}\`|^${n}\\(`, 'm').test(text))
    expect(missing, 'a tool the guide does not mention: add it to docs/AGENT_GUIDE.md (the capability map and its section), or to GUIDE_INTERNAL in lib/ops/guide.ts with a reason').toEqual([])
  })

  it('names no tool that does not exist', () => {
    const unknown = [...mentioned()].filter((n) => !names.includes(n) && !GUIDE_NOT_TOOLS.has(n))
    expect(unknown, 'the guide mentions a tool that is not in the registry: fix the guide, or list a non-tool word in GUIDE_NOT_TOOLS').toEqual([])
  })

  it('has a section for each capability area, each with something in it', () => {
    const sections = guideSections(guide)
    for (const [topic, title] of Object.entries(GUIDE_AREAS)) expect(sections[title]?.length ?? 0, `${topic}: no section "## ${title}" in docs/AGENT_GUIDE.md`).toBeGreaterThan(200)
    expect(Object.keys(sections).sort(), 'a section the areas list does not know: add it to GUIDE_AREAS').toEqual(Object.values(GUIDE_AREAS).sort())
  })

  it('has the recipes agents were promised', () => {
    const s = guideSections(guide)
    expect(s[GUIDE_AREAS.genogram]).toMatch(/add_marker/)
    expect(s[GUIDE_AREAS.genogram]).toMatch(/add_tie/)
    expect(s[GUIDE_AREAS.genogram]).toMatch(/visibility/i)
    expect(s[GUIDE_AREAS.map]).toMatch(/chronicle_put/)
    expect(s[GUIDE_AREAS.map]).toMatch(/Settings → Map/)
    expect(s[GUIDE_AREAS.map]).toMatch(/hidden from readers/)
    expect(s[GUIDE_AREAS.history]).toMatch(/pending_review/)
    expect(s[GUIDE_AREAS.limits]).toMatch(/Never do/)
  })

  it('travels inside the build: the generated module is the guide as it stands', () => {
    expect(AGENT_GUIDE, 'run `node scripts/gen-agent-guide.mjs` after editing docs/AGENT_GUIDE.md').toBe(guide)
  })
})

describe('what every session is told first', () => {
  it('stays under its size budget, points at the guide and names every topic', () => {
    expect(Buffer.byteLength(INSTRUCTIONS, 'utf8'), 'MCP instructions are sent to every session: keep them near 1.5 KB').toBeLessThan(1500)
    expect(INSTRUCTIONS).toContain('describe_app')
    expect(INSTRUCTIONS).toContain('docs/AGENT_GUIDE.md')
    for (const t of GUIDE_TOPICS) expect(INSTRUCTIONS, t).toContain(t)
    expect(INSTRUCTIONS).not.toMatch(/[Ѐ-ӿ]/)
  })

  it('the assistant’s prompt tells it to call describe_app', () => {
    const prompt = readFileSync('lib/agent/agent.ts', 'utf8')
    expect(prompt).toContain('describe_app')
    expect(prompt).toMatch(/genogram/)
  })
})

describe('describe_app', () => {
  beforeAll(async () => { await loadFamily() })

  it('answers every topic with its own section, and nothing the archive holds', () => {
    const graph = getGraph(owner)
    const secrets = [...graph.persons.flatMap((p) => [p.givenName, p.surname, p.patronymic, p.maidenName]), ...listPlaces(owner).map((p) => p.name)].filter((w): w is string => !!w && w.length >= 4)
    expect(secrets.length).toBeGreaterThan(5)
    for (const topic of GUIDE_TOPICS) {
      const a = describeApp(topic)
      expect(a.title).toBe(GUIDE_AREAS[topic])
      expect(a.text.length, topic).toBeGreaterThan(200)
      expect(a.text.length, `${topic} is long for one answer`).toBeLessThan(9000)
      expect(a.topics).toEqual([...GUIDE_TOPICS])
      for (const w of secrets) expect(a.text.toLowerCase(), `${topic} mentions "${w}", a word of the archive`).not.toContain(w.toLowerCase())
    }
    expect(describeApp().topic).toBe('overview')
    expect(describeApp('overview').text).toMatch(/get_overview/)
  })

  it('is read over REST at /api/v1/guide, one topic at a time', async () => {
    const route = exchangeRoutes.find((r) => r.method === 'GET' && r.path === 'guide')!
    const ask = (q: string) => route.handler({ query: new URLSearchParams(q), actor: owner } as never) as ReturnType<typeof describeApp>
    expect(ask('topic=map').title).toBe(GUIDE_AREAS.map)
    expect(ask('topic=unknown').topic).toBe('overview')
    expect(ask('').topic).toBe('overview')
  })

  it('is a plain read on both surfaces for every role', () => {
    const t = TOOLS.find((x) => x.name === 'describe_app')!
    expect(t).toMatchObject({ risk: 'read', minRole: 'reader', surfaces: ['mcp', 'assistant'] })
    expect(existsSync('docs/AGENT_GUIDE.md')).toBe(true)
  })
})

describe('where agents find the guide', () => {
  const has = (file: string, text: string) => expect(readFileSync(file, 'utf8'), file).toContain(text)
  it('is linked from the docs and the sites agents read', () => {
    has('landing/site/llms.txt', 'docs/AGENT_GUIDE.md')
    has('docs/AI_AND_FORMATS.md', 'AGENT_GUIDE.md')
    has('docs/AI_AND_FORMATS.md', 'describe_app')
    has('docs/AGENTS.md', 'AGENT_GUIDE.md')
    has('README.md', 'AGENT_GUIDE.md')
  })
  it('is part of the checklist for a feature, and of reviewing one', () => {
    has('docs/FOR_AGENTS.md', 'docs/AGENT_GUIDE.md')
    has('CONTRIBUTING.md', 'AGENT_GUIDE.md')
    has('docs/MAINTAINING.md', 'AGENT_GUIDE.md')
  })
  it('is carried by a skill for agents with no repository, and the plugin has the same copy', () => {
    const skill = readFileSync('skills/folkbranch-use/SKILL.md', 'utf8')
    expect(skill).toMatch(/^---\nname: folkbranch-use\ndescription: .+\n---/)
    expect(skill).toContain('describe_app')
    expect(skill).toContain('docs/AGENT_GUIDE.md')
    expect(readFileSync('plugins/folkbranch/skills/folkbranch-use/SKILL.md', 'utf8')).toBe(skill)
    expect(readFileSync('skills/folkbranch/SKILL.md', 'utf8')).toContain('folkbranch-use')
  })
})
