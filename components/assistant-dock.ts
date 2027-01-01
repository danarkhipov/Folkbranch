import type { CSSProperties } from 'react'

/**
 * How the chat's `<aside>` stands. `dock` is its width as a docked column (0 where the window is too narrow for
 * one: the chat is then a sheet over the app, as on a phone). A docked chat is never `hidden`: it slides.
 */
export function assistantAside(open: boolean, width: number, dock: number): { id: string; className: string; style: CSSProperties; hidden?: boolean; 'data-open'?: boolean; inert?: boolean } {
  if (dock) return { id: 'assistant-panel', className: 'assistant assistant-docked text-sm', style: { width: dock }, 'data-open': open, inert: !open }
  return {
    id: 'assistant-panel',
    hidden: !open,
    style: { width: `min(${width}px, calc(100vw - 24px))` },
    className: 'assistant side-sheet float fixed left-3 top-[60px] bottom-[calc(var(--bottom-bar-top,56px)+8px)] z-10 flex flex-col !bg-background text-sm [&[hidden]]:hidden',
  }
}
