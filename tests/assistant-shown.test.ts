// Whether a person's screen has the AI assistant is their own preference, on by default for everyone: no stored value
// means shown, only an explicit "off" hides it, and it never touches what agents, MCP or the REST API can do.
import { describe, expect, it } from 'vitest'
import { assistantShown } from '../lib/assistant-pref'
import { familyRoutes } from '../lib/api/routes/family'
import { getSetting, setSetting } from '../lib/ops/app-config'
import { assistantShownFor, setAssistantShownFor } from '../lib/ops/settings'

describe('reading the preference', () => {
  it('a missing value is on', () => {
    expect(assistantShown(undefined)).toBe(true)
    expect(assistantShown(null)).toBe(true)
  })
  it('an explicit off is off', () => {
    expect(assistantShown(false)).toBe(false)
    expect(assistantShown('0')).toBe(false)
    expect(assistantShown('false')).toBe(false)
  })
  it('garbage is on, so a broken value never hides the assistant', () => {
    for (const v of ['', ' ', 'yes', '1', 'banana', '{"a":1}', 42, {}, [], NaN, true]) expect(assistantShown(v)).toBe(true)
  })
})

describe('the stored preference, per person', () => {
  it('every person starts with the assistant, including one with no id', () => {
    expect(assistantShownFor('fresh-user')).toBe(true)
    expect(assistantShownFor(null)).toBe(true)
    expect(assistantShownFor(undefined)).toBe(true)
  })
  it('one person turning it off does not change anyone else, and turning it on forgets the choice', () => {
    setAssistantShownFor('ann', false)
    expect(assistantShownFor('ann')).toBe(false)
    expect(assistantShownFor('bob')).toBe(true)
    expect(getSetting('assistantUi:ann')).toBe('0')
    setAssistantShownFor('ann', true)
    expect(assistantShownFor('ann')).toBe(true)
    expect(getSetting('assistantUi:ann')).toBeNull()
  })
  it('a damaged stored value reads as on', () => {
    setSetting('assistantUi:cy', 'garbage')
    expect(assistantShownFor('cy')).toBe(true)
  })
  it('is not the archive\'s own assistant switch, which stays as it was', () => {
    setSetting('assistantEnabled', '1')
    setAssistantShownFor('dee', false)
    expect(getSetting('assistantEnabled')).toBe('1')
    expect(getSetting('assistantUi:dee')).toBe('0')
  })
  it('has a route to save it', () => {
    const route = familyRoutes.find((r) => r.method === 'PUT' && r.path === 'me/assistant-shown')
    expect(route).toBeTruthy()
  })
})
