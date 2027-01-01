// What a tool of an agent is, and who is offered it.
import type { z } from 'zod'
import { type Action, may } from '../../access/policy'
import type { Role } from '../../types'
import type { Actor } from '../core'

export type Surface = 'mcp' | 'assistant'
/** Whether a surface has a tool for this at all, or for someone of this role. */
export const offered = (access: Action, surface: Surface, role: Role = 'owner') => may(surface === 'mcp' ? { role, tokenId: 'any' } : { role, assistant: true }, access)
export interface ToolDef {
  name: string
  description: string
  input: z.ZodObject
  /** The line of lib/access/policy.ts this tool is: who is offered it, where, and whether a person is asked first. */
  access: Action
  /** The line one call is, when what it takes away makes it another. */
  accessOf?: (actor: Actor, args: unknown) => Action
  run: (actor: Actor, args: any) => unknown
  /** Why this call is not for whoever makes it: nobody is asked to allow it then. */
  refuse?: (actor: Actor, args: Record<string, unknown>) => string | undefined
  /** In words, for the person asked to allow it. */
  describe?: (actor: Actor, args: any) => string
  /** The type of the answer: run returns only these fields, or fails. */
  output: z.ZodType
  /** What the model gets instead of the output, when the output holds a secret only the person may see. */
  forModel?: (output: any) => unknown
  /** A picture or document the model looks at, fetched for it alone: the chat keeps only the answer. */
  /** A long list in `ids` is read this many at a time, reporting progress between the parts. */
  slices?: number
  shown?: (actor: Actor, output: any) => Promise<{ file: Buffer; mediaType: string; name: string }>
}

export type Untyped = Omit<ToolDef, 'output'>

/** A tool that only reads. What it returns is already limited by the caller's role in the ops layer. */
export type ReadTool = Pick<ToolDef, 'access' | 'description' | 'input' | 'slices'> & { run: (a: Actor, x: any) => unknown }
