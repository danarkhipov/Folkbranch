import { describe, expect, it } from 'vitest'
import { undoTarget } from '@/components/undo-keys'
import type { HistoryEntry } from '@/lib/types'

const e = (id: string, extra: Partial<HistoryEntry> = {}) => ({ id, at: 0, actorName: '', userId: 'u', byAgent: false, summary: id, personIds: [], ...extra }) as HistoryEntry

describe('Ctrl+Z and Ctrl+Shift+Z', () => {
  it('undo takes back the newest change still in force, past earlier undos', () => {
    // Newest first: B was undone (U), A is still in force.
    const list = [e('U', { undoOf: 'B' }), e('B', { undoneAt: 1 }), e('A')]
    expect(undoTarget(list, false)?.id).toBe('A')
  })
  it('redo brings back the last undone change, and a redo is itself undone by the next Ctrl+Z', () => {
    const undone = [e('U', { undoOf: 'B' }), e('B', { undoneAt: 1 }), e('A')]
    expect(undoTarget(undone, true)?.id).toBe('U')
    // After the redo R (it undid U), Ctrl+Z takes R back, and there is nothing left to redo.
    const redone = [e('R', { undoOf: 'U' }), e('U', { undoOf: 'B', undoneAt: 2 }), e('B', { undoneAt: 1 }), e('A')]
    expect(undoTarget(redone, false)?.id).toBe('R')
    expect(undoTarget(redone, true)).toBeNull()
  })
  it('a new change after an undo leaves nothing to redo', () => {
    const list = [e('C'), e('U', { undoOf: 'B' }), e('B', { undoneAt: 1 })]
    expect(undoTarget(list, true)).toBeNull()
    expect(undoTarget(list, false)?.id).toBe('C')
  })
  it('three undos are three redos, one at a time, and a new change ends them', () => {
    // Newest first: C, B and A were each taken back (UC, UB, UA).
    const three = [e('UA', { undoOf: 'A' }), e('UB', { undoOf: 'B' }), e('UC', { undoOf: 'C' }), e('C', { undoneAt: 3 }), e('B', { undoneAt: 2 }), e('A', { undoneAt: 1 })]
    expect(undoTarget(three, true)?.id).toBe('UA')
    // UA was redone (R1): the next redo is UB, then UC.
    const one = [e('R1', { undoOf: 'UA' }), ...three.map((x) => (x.id === 'UA' ? { ...x, undoneAt: 4 } : x))]
    expect(undoTarget(one, true)?.id).toBe('UB')
    const two = [e('R2', { undoOf: 'UB' }), ...one.map((x) => (x.id === 'UB' ? { ...x, undoneAt: 5 } : x))]
    expect(undoTarget(two, true)?.id).toBe('UC')
    const all = [e('R3', { undoOf: 'UC' }), ...two.map((x) => (x.id === 'UC' ? { ...x, undoneAt: 6 } : x))]
    expect(undoTarget(all, true)).toBeNull()
    // A new change after the undos leaves nothing to redo.
    expect(undoTarget([e('N'), ...three], true)).toBeNull()
  })
  it('Ctrl+Z after a redo takes the redo back, and a second Ctrl+Z goes on backwards instead of going back and forth', () => {
    // A was done after O; then undo, redo, undo.
    const undone = [e('UA', { undoOf: 'A' }), e('A', { undoneAt: 1 }), e('O')]
    expect(undoTarget(undone, false)?.id).toBe('O')
    const redone = [e('R1', { undoOf: 'UA' }), e('UA', { undoOf: 'A', undoneAt: 2 }), e('A', { undoneAt: 1 }), e('O')]
    expect(undoTarget(redone, false)?.id).toBe('R1')
    const again = [e('UR', { undoOf: 'R1' }), e('R1', { undoOf: 'UA', undoneAt: 3 }), e('UA', { undoOf: 'A' }), e('A', { undoneAt: 1 }), e('O')]
    expect(undoTarget(again, false)?.id).toBe('O')
    expect(undoTarget(again, true)?.id).toBe('UR')
  })
})
