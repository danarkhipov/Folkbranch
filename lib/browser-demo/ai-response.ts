import { z } from 'zod'

export const createPersonProposalSchema = z.object({
  type: z.literal('create_person'),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
}).strict()

/** JSON response contract shared by the unmounted server gateway and browser preview transport. */
export const demoAiResponseSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1).max(2_400) }).strict(),
  createPersonProposalSchema,
])

export type DemoAiResponse = z.infer<typeof demoAiResponseSchema>
export type CreatePersonProposal = z.infer<typeof createPersonProposalSchema>
