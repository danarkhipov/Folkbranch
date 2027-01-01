// Every tool an agent can use, described once. MCP and the built-in assistant are both built from
// this list, so what one can do and what the ops layer allows never drift apart.
//
// A new tool that only reads goes into the file of its area under agent-tools/ (what it takes, does and answers), with its
// name in a group (agent-tools/groups.ts) and its words for the chat (lib/agent/labels.ts). One that changes something is an
// operation (registry-*.ts), and its answer goes into outputs.ts.
import { z } from 'zod'
import { OUTPUTS } from './outputs'
import { APP_TOOLS, answers as appAnswers } from './agent-tools/app'
import { CATALOGUES, answers as catalogues } from './agent-tools/catalogues'
import { CONTENT, answers as content } from './agent-tools/content'
import { ATTACHMENT_TOOLS, VIEW_PHOTO, answers as fileAnswers } from './agent-tools/files'
import { OVERVIEW, answers as overview } from './agent-tools/overview'
import { PAGE_WORK, answers as pageWork } from './agent-tools/page-work'
import { RELATIVES, answers as relatives } from './agent-tools/relatives'
import { TRANSFER, answers as transfer } from './agent-tools/transfer'
import { offered, type ReadTool, type Surface, type ToolDef, type Untyped } from './agent-tools/types'
import { queryInput, queryPeople, searchArchive } from './search'
import { OPS } from './registry'
import { accessOfCall, describeOp, dispatch } from './proposals'
import { cleanText } from './clean-text'
import type { Actor } from './core'

export { CORE_TOOLS, TOOL_GROUPS } from './agent-tools/groups'
export { offered, type Surface, type ToolDef }

/** The tools that only read, in the order a program is told of them. */
const READS: Record<string, ReadTool> = { ...OVERVIEW, ...CATALOGUES, ...RELATIVES, ...CONTENT, ...TRANSFER }

/**
 * Every answer passes through its type, for MCP and the assistant alike. A surprise is logged and
 * the answer still goes out: a write has already happened, and an error would make a model repeat it.
 */
function typed(t: Untyped): ToolDef {
  const output = ANSWERS[t.name]
  if (!output) throw new Error(`tool ${t.name} has no output type`)
  return {
    ...t,
    output,
    run: async (actor, args) => {
      const raw = (await t.run(actor, cleanText(args))) ?? { ok: true }
      const answer = output.safeParse(raw)
      if (answer.success) return answer.data
      console.error(`tool ${t.name} answered outside its type`, answer.error.issues)
      return raw
    },
  }
}

const ANSWERS: Record<string, z.ZodType> = { ...OUTPUTS, ...overview, ...catalogues, ...relatives, ...content, ...transfer, ...appAnswers, ...pageWork, ...fileAnswers }
export const TOOLS: ToolDef[] = ([
  ...Object.entries(READS).map(([name, r]): Untyped => ({ name, ...r })),
  { name: 'query_people', access: 'tree.read', input: queryInput,
    description: 'People by exact conditions, with a total and optional counts: years, place, sex, group, sources, parents. For lists, counts and questions like "who was born in Tula before 1900".',
    run: (a, x) => queryPeople(a, x) },
  { name: 'search_archive', access: 'tree.read', input: z.object({ query: z.string().min(1), limit: z.number().int().min(1).max(50).default(20) }),
    description: 'Search everything written: people, facts, sources, page text and photo captions. Forgives typos and word endings. Use when you do not know where something is written.',
    run: (a, x) => searchArchive(a, x.query, x.limit) },
  ...Object.entries(OPS).filter(([, d]) => offered(d.access, 'assistant') || offered(d.access, 'mcp')).map(([name, d]): Untyped => ({ name, description: d.description, input: (d.agentInput ?? d.input) as z.ZodObject, access: d.access, run: (a, x) => dispatch(a, name, x), describe: (a, x) => describeOp(a, name, x), refuse: d.refuse, ...(d.takes ? { accessOf: (a: Actor, x: unknown) => accessOfCall(a, name, x) } : {}) })),
  ...APP_TOOLS,
  ...PAGE_WORK,
  VIEW_PHOTO,
  ...ATTACHMENT_TOOLS,
] as Untyped[]).map(typed)

export const toolsFor = (actor: Actor, surface: Surface) => TOOLS.filter((t) => offered(t.access, surface, actor.role))
