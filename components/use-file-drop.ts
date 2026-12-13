// A file dropped on the chart opens the import; inside the editor it stays a picture in the text. Split from family-app.tsx.
import { useEffect } from 'react'

/** `onFiles` hears the dropped files; nothing is taken when `enabled` is false (a reader cannot import). */
export function useFileDrop(enabled: boolean, onFiles: (files: File[]) => void) {
  useEffect(() => {
    const isFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files') && !(e.target as HTMLElement).closest?.('.panel, .assistant, [role=dialog]')
    const over = (e: DragEvent) => { if (isFile(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!isFile(e) || !enabled) return
      e.preventDefault()
      onFiles([...e.dataTransfer!.files])
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])
}
