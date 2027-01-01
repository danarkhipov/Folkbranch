// Where to start: the overview of the archive, the guide, what is unfinished, a table to read and search by name.
import { z } from 'zod'
import { summary } from '../../claims'
import { guessMapping, parseCsv, rowsToText, type Mapping } from '../../import-formats'
import { may, decide, ruleOf } from '../../access/policy'
import { OpError } from '../core'
import { findGaps, GAP_FIELDS } from '../gaps'
import { getGraph } from '../people'
import { describeApp, GUIDE_TOPICS } from '../guide'
import { findPeople } from '../search'
import { datesInfo } from '../../dates-format'
import { dateStyleNow, getSetting } from '../settings'
import { OPS } from '../registry'
import { myProposals } from '../proposals'
import { brief } from './people-shown'
import { type ReadTool } from './types'
import { briefShape, text } from './shapes'

export const OVERVIEW: Record<string, ReadTool> = {
  get_overview: {
    access: 'archive.survey', description: 'Start here. Who you are in this archive, whether your writes go to review, how many people there are, how much is unsourced or in conflict, and how many of your drafts wait.',
    input: z.object({}),
    run: (a) => {
      const g = getGraph(a)
      const visible = g.persons.filter((p) => !p.hidden)
      const seen = new Set(visible.map((p) => p.id))
      const cards = visible.map(summary)
      const count = (key: keyof ReturnType<typeof summary>) => cards.reduce((n, c) => n + c[key], 0)
      return {
        family: getSetting('familyName') ?? '',
        you: { role: a.role, writes: !may(a, 'person.edit') ? 'not allowed' : a.assistant ? 'call the tool: the app asks the person when needed' : a.review ? 'go to review: a person who edits the archive accepts the draft first, except an ordinary undo of your own change, which applies immediately' : `apply at once, except ${a.trustBulk ? 'imports' : 'deleting, bulk tools and imports'} (${Object.entries(OPS).filter(([, d]) => decide(a, d.access) === 'review').map(([n]) => n).join(', ')})${a.trustBulk ? '' : `, and an edit that leaves out something that was there (${Object.entries(OPS).filter(([, d]) => d.takes && ruleOf(d.access).risk === 'write').map(([n]) => n).join(', ')}) or an undo that deletes again`}, which go to review: a person who edits the archive accepts that draft; the answer gives the draft id and my_proposals lists what is in it` },
        // What is hidden from you is not counted either: a number that drops by one would tell you someone is there.
        people: { total: visible.length, links: g.parentChild.filter((l) => seen.has(l.parentId) && seen.has(l.childId)).length, unions: g.unions.filter((u) => seen.has(u.aId) && seen.has(u.bId)).length },
        values: { documented: count('documented'), told: count('told'), unsourced: count('unsourced'), conflicts: count('conflict') },
        // How this person reads and writes dates, and the one form the tools take: convert what they type before calling a tool.
        dates: datesInfo(dateStyleNow()),
        yourDrafts: a.tokenId ? myProposals(a).filter((d) => d.status === 'pending').length : 0,
        next: may(a, 'person.edit') ? 'Call find_gaps, research one person, record results with add_version.' : 'Read with search_people, get_person, how_related.',
      }
    },
  },
  describe_app: {
    access: 'archive.survey', description: 'The guide to this app: what it can do and the exact steps for each part, by topic. Call it before the genogram, the map and chronicle, review or privacy work. Documentation only.',
    input: z.object({ topic: z.enum(GUIDE_TOPICS).default('overview') }),
    run: (_a, x) => describeApp(x.topic),
  },
  find_gaps: {
    access: 'archive.survey', description: 'What is unfinished, person by person: missing dates and places, no parents, values without a source, conflicting versions. People with conflicts come first. Good as a work queue.',
    input: z.strictObject({ limit: z.number().int().min(1).max(500).default(30), onlyConflicts: z.boolean().default(false), field: z.enum(GAP_FIELDS).optional().describe('Only people who lack this'), sort: z.enum(['gaps', 'birth', 'name']).default('gaps') }),
    run: (a, x) => findGaps(a, x).map(({ person, ...r }) => ({ ...brief(person), ...r })),
  },
  parse_table: {
    access: 'archive.survey', description: 'Turn a CSV table into the text format, ready for preview_text and import_text. Columns are guessed from the headers (Russian or English: name, surname, born, died, father, mother, spouse...). Pass `columns` to override, one field per column: id, name, given, patronymic, surname, maiden, sex, birthDate, birthPlace, deathDate, deathPlace, residencePlace, residenceDate, residencePlace2, residenceDate2, residencePlace3, residenceDate3, father, mother, spouse, or empty to skip.',
    input: z.object({ csv: z.string().min(1), columns: z.array(z.string()).optional() }),
    run: (_a, x) => {
      const rows = parseCsv(x.csv)
      if (rows.length < 2) throw new OpError(400, 'the table has no rows with people')
      const mapping = (x.columns ?? guessMapping(rows[0])) as Mapping
      if (!mapping.some((m) => m === 'name' || m === 'given' || m === 'surname')) throw new OpError(400, `no name column among: ${rows[0].join(', ')}. Pass columns.`)
      return { columns: Object.fromEntries(rows[0].map((h, i) => [h, mapping[i] ?? ''])), ...rowsToText(rows.slice(1), mapping, getSetting('familyName') ?? '', rows[0]) }
    },
  },
  search_people: {
    access: 'tree.read', description: 'Find people by parts of a name in any order, patronymic, maiden name, place, group or fact. Forgives typos. An empty query lists people; get_overview has the total. Use before creating anyone.',
    input: z.object({ query: z.string().default(''), limit: z.number().int().min(1).max(500).default(20) }),
    run: (a, x) => findPeople(a, x.query, x.limit).map(brief),
  },
}

export const answers: Record<string, z.ZodType> = {
  get_overview: z.object({
    family: text, you: z.object({ role: text, writes: text }),
    people: z.object({ total: z.number(), links: z.number(), unions: z.number() }),
    values: z.object({ documented: z.number(), told: z.number(), unsourced: z.number(), conflicts: z.number() }),
    dates: z.object({ format: text, order: text, language: text, tools: text }),
    yourDrafts: z.number(), next: text,
  }),
  describe_app: z.object({ topic: text, title: text, text, topics: z.array(text) }),
  find_gaps: z.array(briefShape.extend({ missing: z.array(text), unsourced: z.number(), conflicts: z.array(text) })),
  parse_table: z.object({ columns: z.record(z.string(), z.string()), text, people: z.number(), warnings: z.array(z.object({ key: text, detail: text.optional() })) }),
  search_people: z.array(briefShape),
}
