// The words of the demo family: biographies, stories and notes, written by hand in both languages.
// Types only: lib/demo-text.ts merges the four files that export a Texts, and lib/demo.ts turns them into pages.
// Keys are the person keys of lib/demo-family.ts; photo ids are the ids of its photos.

/** The two languages the demo is written in. */
export type Lang2 = 'en' | 'ru'

/** A text in both languages. */
export type Bi<T> = { en: T; ru: T }

/**
 * A piece of running text: a plain string, or `{ m: key }` for a mention of a person. A mention becomes a link to that
 * person's card, labelled with their full name in the page's language. `as` is the full name in the grammatical case
 * the sentence needs ("женился на Евгении Павловне Лебедевой"), written by hand; without it the label is the nominative.
 */
export type Inline = string | { m: string; as?: string }

/**
 * One block of a page, in the order it is read:
 * - `{ h }` a heading (a section inside the page);
 * - `{ p }` a paragraph, made of plain strings and mentions;
 * - `{ q }` a quotation, set apart;
 * - `{ img, caption? }` a photo of the family, by its id in DEMO_FAMILY.photos, with an optional caption.
 */
export type Block = { h: string } | { p: Inline[] } | { q: string } | { img: string; caption?: string }

/**
 * One page of a person's archive. `id` is local to the person (any short word, unique among that person's pages).
 * `parent` is the `id` of another page of the same person, which must come earlier in `pages`.
 * The FIRST page of a person is its biography. `icon` is a Lucide icon in the stored form, `lucide:name` (lib/icons.ts).
 */
export type PageText = {
  id: string
  parent?: string
  icon: string
  title: Bi<string>
  blocks: Bi<Block[]>
}

/**
 * What one person has written: an optional note, and the pages (biography first). A person with no pages gets no page.
 * `note` is kept in the text for the people who write it; the app has no person-note field yet, so the loader does not store it.
 */
export type PersonText = {
  note?: Bi<string>
  pages: PageText[]
}

/** All the texts of the demo, keyed by person key. */
export type Texts = Record<string, PersonText>
