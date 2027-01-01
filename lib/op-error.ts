// Kept apart from ops/core so the demo's limits, which core itself calls, can throw it without a cycle.
export class OpError extends Error {
  status: number
  /** The English sentence with {placeholders} and what fills them, so a person can read the sentence in their own language. */
  words?: { key: string; params: Record<string, string | number> }
  constructor(status: number, message: string, params?: Record<string, string | number>) {
    super(params ? message.replace(/\{(\w+)\}/g, (all, name) => (name in params ? String(params[name]) : all)) : message)
    this.status = status
    if (params) this.words = { key: message, params }
  }
}
