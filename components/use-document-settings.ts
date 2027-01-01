'use client'
// What the page itself carries for code outside React: the date format and the languages. Split from family-app.tsx.
import { useEffect } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { DateFormat } from '@/lib/dates-format'
import { setPageLang } from '@/lib/languages'
import { qk } from '@/lib/query-keys'
import type { Lang } from '@/lib/types'
import { writeStored } from '@/lib/util/stored'

export function useDocumentSettings({ dateFormat, lang, archiveLang, queries }: { dateFormat: DateFormat; lang: Lang; archiveLang: Lang; queries: QueryClient }) {
  useEffect(() => {
    document.documentElement.dataset.dateFormat = dateFormat
    // What the server wrote for people (history) reads in the format it was asked in.
    void queries.invalidateQueries({ queryKey: qk.history })
  }, [dateFormat, queries])
  useEffect(() => {
    setPageLang(lang)
    document.documentElement.dataset.archiveLang = archiveLang
    // The offline page has no server to ask: it reads the archive's language from here when the browser names none.
    writeStored('folkbranch-archive-lang', archiveLang)
  }, [lang, archiveLang])
}
