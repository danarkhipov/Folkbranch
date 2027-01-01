// Renders nothing: says so when a page that was closed with unsaved text cannot be saved without the person (the editor is gone, so it cannot say it).
import { useEffect } from 'react'
import { useWords } from '@/lib/client'
import { onDetachedTrouble } from '@/lib/save-queue'

export function SaveTrouble() {
  const { notify, t } = useWords()
  useEffect(() => onDetachedTrouble((_id, state) => {
    notify(state.kind === 'conflict' ? t('A page was changed elsewhere while its text was not saved. Open the page to choose.') : t('A page you closed could not be saved. Its text is kept on this device: open the page to copy it.'), [], true)
  }), [notify, t])
  return null
}
