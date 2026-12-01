export type DemoCommand =
  | { type: 'open'; seed?: 'en' | 'ru' }
  | { type: 'graph' }
  | { type: 'media.read'; filename: string }
  | { type: 'chronicle.list' }
  | { type: 'chronicle.put'; key: string; value: unknown; seen?: number | null }
  | { type: 'undo'; historyId: string }

export type DemoRequest = DemoCommand & { id: number }
export type DemoResponse = { id: number; result?: unknown; error?: string }
