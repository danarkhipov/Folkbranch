import type { DemoLang } from './words'
export type DemoCommand =
  | { type: 'open'; seed?: DemoLang; temporary?: boolean }
  | { type: 'graph' }
  | { type: 'media.read'; filename: string }
  | { type: 'media.readMany'; filenames: string[] }
  | { type: 'media.upload'; file: File; personId: string }
  | { type: 'api'; method: string; path: string; json?: unknown }
  | { type: 'ai.proposal.propose'; proposalId: string; proposal: { type: 'create_person'; firstName: string; lastName: string } }
  | { type: 'ai.proposal.confirm'; proposalId: string; proposal: { type: 'create_person'; firstName: string; lastName: string } }
  | { type: 'ai.proposal.deny'; proposalId: string }
  | { type: 'chronicle.list' }
  | { type: 'chronicle.put'; key: string; value: unknown; seen?: number | null }
  | { type: 'undo'; historyId: string }

export type DemoRequest = DemoCommand & { id: number }
export type DemoResponse = { id: number; result?: unknown; error?: string; status?: number; words?: unknown }
