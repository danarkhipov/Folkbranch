// A story's title sits in the line of its history entry, written when the change was made. Whether it is told is decided
// when the line is read, so the entries an archive already holds are covered too. `story.read` in the table of permissions
// decides who is told titles; which stories someone may know of at all is the reader's view of them (seesStory).
interface Change { table: string; id: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }

/** What an operation on one story writes: the story, who it is about and who told it, and its recording. */
const STORY_TABLES = new Set(['stories', 'storyPeople', 'media'])

export const storiesIn = (changes: Change[]) => [...new Set(changes.flatMap((c) =>
  c.table === 'stories' ? [c.id] : c.table === 'storyPeople' ? [String((c.after ?? c.before)!.storyId)] : []))]

/** An entry that is about stories and nothing else. A larger one (an import, a removed card) has a line of its own. */
export const onlyStories = (changes: Change[]) => storiesIn(changes).length > 0 && changes.every((c) => STORY_TABLES.has(c.table))

/** Whether the stored line may hold a title: a story's own entry quotes it. */
export const namesAStory = (summary: string, changes: Change[]) => summary.includes('«') && onlyStories(changes)

/** The line written anew from what the entry changed, with the title only when one is given. */
export function storyLine(changes: Change[], nameOf: (id: string) => string, words: { story: string; deleted: string }, title?: string) {
  const named = title ? ` «${title}»` : ''
  if (changes.some((c) => c.table === 'stories' && !c.after)) return `${words.deleted}: ${words.story}${named}`
  const about = changes.flatMap((c) => (c.table === 'storyPeople' && c.after?.role === 'about' ? [String(c.after.personId)] : []))[0]
  return `${about ? `${nameOf(about)}: ` : ''}${words.story}${named}`
}

/** A stored line repeated outside the history list (an answer to an undo, a refusal): for who reads no stories, the word
 *  for a story, in their language, stands in place of a line that holds a title. */
export const repeatedLine = (readsStories: boolean, summary: string, changes: string, story: string) =>
  (!readsStories && summary.includes('«') && onlyStories(JSON.parse(changes) as Change[]) ? story : summary)
