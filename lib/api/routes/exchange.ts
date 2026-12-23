import { describeApp, GUIDE_TOPICS } from '@/lib/ops/guide'
import { gapsRoute } from './shared-discovery'
import * as gedcom from '@/lib/ops/gedcom'
import { caseFiles, previewCase } from '@/lib/ops/kinship-case'
import * as people from '@/lib/ops/people'
import { dispatch } from '@/lib/ops/proposals'
import { OPS } from '@/lib/ops/registry'
import * as settings from '@/lib/ops/settings'
import { parseFamilyText, planFamilyText, serializeFamilyText } from '@/lib/textformat'
import { get, human, op, type Route } from '../router'

export const exchangeRoutes: Route[] = [
  get('guide', 'How to use this app, one topic at a time (?topic=overview|people|sources|media|pages|genogram|map|charts|history|privacy|import|operations|limits): documentation only, no archive data', ({ query }) => describeApp(GUIDE_TOPICS.find((t) => t === query.get('topic')) ?? 'overview')),
  gapsRoute,
  get('history', 'Recent changes', ({ actor, query }) => settings.listHistory(actor, Math.min(Number(query.get('limit')) || 100, 500))),
  get('persons/:id/history', 'What was changed about one person, by whom and when', ({ actor, params }) => settings.listHistory(actor, 100, params.id)),
  op('POST', 'history/:id/undo', 'undo', ({ params }) => ({ historyId: params.id })),
  op('POST', 'history/:id/rollback', 'rollback_to', ({ params }) => ({ historyId: params.id })),
  op('POST', 'history/:id/undo-person', 'undo_person', ({ params }, body) => ({ historyId: params.id, personId: body?.personId })),

  get('text/export', 'The graph in the text format', ({ actor }) => new Response(serializeFamilyText(people.getGraph(actor), settings.getSetting('familyName') ?? ''), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })),
  { method: 'POST', path: 'text/preview', summary: 'What a text import would do, changing nothing', handler: async ({ actor, body }) => {
    const b = OPS.import_text.input.parse(await body()) as { text: string; resolutions?: Record<string, string> }
    const { ops, ...plan } = planFamilyText(parseFamilyText(b.text), people.getGraph(actor), b.resolutions)
    return { ...plan, operations: ops.length }
  } },
  op('POST', 'text/import', 'import_text'),

  human('POST', 'case/preview', 'Count what a kinship research case holds', async ({ actor, req }) => previewCase(actor, caseFiles.parse(await req.json()))),
  op('POST', 'case/import', 'import_kinship_case'),

  human('POST', 'gedcom/preview', 'Count what a GEDCOM file holds', async ({ actor, req }) => gedcom.previewGedcom(actor, await req.text())),
  { method: 'POST', path: 'gedcom/import', summary: OPS.import_gedcom.description, op: 'import_gedcom', handler: async ({ actor, req, query }) => dispatch(actor, 'import_gedcom', { text: await req.text(), mode: query.get('mode') ?? 'add' }) },
  get('gedcom/export', 'The graph as GEDCOM; living=hide hides the living; version=7.0 or 5.5.1 selects the format', ({ actor, query }) => {
    const version = query.get('version') === '7.0' ? '7.0' : '5.5.1'
    const body = gedcom.exportGedcom(actor, query.get('living') === 'hide', version)
    return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="family-${version}.ged"`, 'X-Export-Size': String(Buffer.byteLength(body)) } })
  }),
]
