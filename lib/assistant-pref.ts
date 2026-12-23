/**
 * Whether a person wants the AI assistant on their screen. A preference of the interface, kept per person on the
 * server (settings key `assistantUi:<user id>`): the absence of a value means shown, so every existing archive and
 * every person keeps the assistant until they switch it off. Only an explicit "off" hides it; anything else
 * (missing, empty, garbage) is shown. Agents, MCP and the REST API are not affected.
 */
export const assistantShown = (stored: unknown): boolean => !(stored === false || stored === '0' || stored === 'off' || stored === 'false')
