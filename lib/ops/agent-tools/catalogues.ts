// The archive's own lists: kinds of marker and of relationship line, the chronicle, saved views and the archives sources are kept in.
import { z } from 'zod'
import { OpError, seesOnlyPublic } from '../core'
import { identityMarkersOn, listMarkerKinds } from '../genogram'
import { markerKinds } from '../../genogram'
import { listTieKinds } from '../ties'
import { isImageIcon } from '../../marker-image'
import { getSwitches, listChronicle, shapeFor } from '../chronicle'
import { listRepositories } from '../places'
import { describeViews } from '../views'
import { tell } from '../settings'
import { type ReadTool } from './types'
import { id, text } from './shapes'

export const CATALOGUES: Record<string, ReadTool> = {
  list_markers: {
    access: 'tree.read', description: 'Genogram marker kinds (catalogue and the archive\'s own) with ids for add_marker and update_marker_kind. Sensitive ones are hidden from readers; markers of sexuality and gender identity appear only when the owner has turned them on. hasImage: the kind has an uploaded icon (not sent).',
    input: z.object({}),
    // An own kind also says its icon and colour, for update_marker_kind; an uploaded picture is only named, never sent.
    run: (a) => markerKinds(listMarkerKinds(a)).filter((k) => (!seesOnlyPublic(a) || !k.sensitive) && (!k.optIn || identityMarkersOn())).map((k) => ({ id: k.id, category: k.builtin ? k.category : k.category || 'own', label: k.builtin ? tell(k.label) : k.label, description: k.builtin ? tell(k.description) : k.description, sensitive: k.sensitive, ...(k.hidden ? { hidden: true } : {}), ...(k.builtin ? {} : { own: true as const, icon: k.iconName, color: k.color }), ...(isImageIcon(k.icon) ? { hasImage: true } : {}) })),
  },
  list_chronicle: {
    access: 'tree.read', description: 'Chronicle entries as you may see them, with updatedAt to pass as seen, and whether the map shows them. With key: that entry and its shape; chronicle_put replaces a whole entry, so send back what stays.',
    input: z.object({ key: z.string().max(80).optional() }),
    run: (a, x) => {
      const { history, chronicle } = getSwitches(a)
      const entries = listChronicle(a).entries.filter((e) => !x.key || e.key === x.key)
      if (x.key && !entries.length) throw new OpError(404, `chronicle entry ${x.key} not found`)
      const shape = (key: string) => { try { return shapeFor(a, key).shape } catch { return null } }
      return {
        shownOnMap: { history, chronicle },
        entries: entries.map((e) => ({
          key: e.key, from: e.from, ...(e.to ? { to: e.to } : {}), title: e.title, body: e.body, link: e.link, lead: e.lead, namesPeople: e.namesPeople,
          people: e.people.map((l) => ({ personId: l.personId, ...(l.at ? { at: l.at } : {}), text: l.text })), hasShape: e.hasShape, updatedAt: e.updatedAt,
          ...(x.key && e.hasShape ? { shape: shape(e.key) } : {}),
        })),
      }
    },
  },
  list_views: {
    access: 'tree.read', description: 'The chart as the archive keeps it: the main chart and each saved view (id, name, scope all/ancestors/descendants/near/hourglass, focusId, collapsed branches) and cards placed by hand (pins: person id to x). Change them with create_view, update_view, delete_view, set_card_position, reset_card_positions.',
    input: z.object({}),
    run: (a) => describeViews(a),
  },
  list_archives: {
    access: 'tree.read', description: 'Archives and other places where sources are kept, with ids for update_archive, delete_archive and the repositoryId of add_source.',
    input: z.object({}),
    run: (a) => listRepositories(a),
  },
  list_tie_kinds: {
    access: 'tree.read', description: 'Relationship line kinds with ids for add_tie. direction: none (both ways), optional, or required (one way). Sensitive ones are hidden from readers.',
    input: z.object({}),
    run: (a) => listTieKinds(a).map((k) => ({ id: k.id, category: k.category, label: k.builtin ? tell(k.label) : k.label, description: k.builtin ? tell(k.description) : k.description, direction: k.direction, sensitive: k.sensitive, ...(k.hidden ? { hidden: true } : {}) })),
  },
}

export const answers: Record<string, z.ZodType> = {
  list_markers: z.array(z.object({ id, category: text, label: text, description: text, sensitive: z.boolean(), hidden: z.literal(true).optional(), own: z.literal(true).optional(), icon: text.optional(), color: text.optional(), hasImage: z.literal(true).optional() })),
  list_chronicle: z.object({
    shownOnMap: z.object({ history: z.boolean(), chronicle: z.boolean() }),
    entries: z.array(z.object({
      key: text, from: text, to: text.optional(), title: z.record(z.string(), text), body: z.record(z.string(), text), link: z.record(z.string(), text), lead: z.boolean(), namesPeople: z.boolean(),
      people: z.array(z.object({ personId: id, at: text.optional(), text: z.record(z.string(), text) })), hasShape: z.boolean(), updatedAt: z.number(), shape: z.unknown().optional(),
    })),
  }),
  list_views: z.array(z.object({ id, name: text, scope: text, focusId: id.nullable(), collapsed: z.array(id), pins: z.record(z.string(), z.number()) })),
  list_archives: z.array(z.object({ id, name: text, address: text, url: text, note: text })),
  list_tie_kinds: z.array(z.object({ id, category: text, label: text, description: text, direction: text, sensitive: z.boolean(), hidden: z.literal(true).optional() })),
}
