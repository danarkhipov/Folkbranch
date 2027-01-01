// Whoever acts, and the few words every operation needs about them.
import { OpError } from '../op-error'
import { isAgent, may, requireAccess, type Viewer } from '../access/policy'

/** Whoever acts. What decides what they may do is a `Viewer`, in the table of permissions. */
export interface Actor extends Viewer {
  userId: string
  name: string
  personId: string | null
  /** Came through a link and has no account. `only`: the people of the view that link shows, or null for everyone. */
  guest?: { viewId: string | null; only: Set<string> | null }
  /** When the assistant last read the archive: anything newer from someone else makes it look again. */
  since?: number
}

/** Sees only people who have died: a reader, and whoever acts as one (a link for viewing, a reader's key or assistant). */
export const seesOnlyPublic = (a: Actor) => a.role === 'reader'

export { isAgent, may, OpError, requireAccess }
