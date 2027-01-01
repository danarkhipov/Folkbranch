// How two written words are compared: the one base for names, places, titles and search. Pure.

/** Lower case, "ё" as "е", and Latin accents dropped (José as jose); Cyrillic "й" stays. One letter for one, so a match is marked where it stands. */
export const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[À-ɏḀ-ỿ]/g, (c) => { const b = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); return b.length === 1 ? b : c })

/** A whole name or title for comparing: letters typed as two marks joined first, spaces closed up. Not for marking: its length may differ. */
export const foldText = (s: string | null | undefined) => fold((s ?? '').normalize('NFC')).replace(/\s+/g, ' ').trim()
