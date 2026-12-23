// How the family's chart looks (lib/chart-look.ts): one choice for the whole archive. Only the owner changes it, as with the
// archive's name and date format: it is at once everyone's, and there is no undo for it in History. Everyone reads it, a
// viewer by link too.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { DEFAULT_LOOK, LOOK_RANGE, LOOK_VALUES, readLook, sameLook, type ChartLook } from '../chart-look'
import { getDb, schema } from '../db'
import { announceChange } from '../live'
import { getSetting, setSetting } from './app-config'
import { requireRole, type Actor } from './core'

const KEY = 'chartLook'
export const chartLookInput = z.object({
  ...(Object.fromEntries(Object.entries(LOOK_VALUES).map(([k, v]) => [k, z.enum(v as unknown as [string, ...string[]])])) as unknown as { [K in keyof typeof LOOK_VALUES]: z.ZodType<ChartLook[K]> }),
  round: z.number().min(LOOK_RANGE.round.min).max(LOOK_RANGE.round.max),
  mat: z.boolean(),
}).strict()

export const getChartLook = (): ChartLook => readLook(getSetting(KEY))

/** Saves a whole look; the app's own look is no setting at all, so a later change of the default reaches that archive. */
export function setChartLook(actor: Actor, body: unknown): ChartLook {
  requireRole(actor, 'owner')
  const look = readLook(chartLookInput.parse(body))
  if (sameLook(look, DEFAULT_LOOK)) getDb().delete(schema.settings).where(eq(schema.settings.key, KEY)).run()
  else setSetting(KEY, JSON.stringify(look))
  announceChange()
  return look
}
