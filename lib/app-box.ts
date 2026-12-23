import { useEffect, useState } from 'react'
/**
 * The part of the window the app lives in. With the assistant docked, the chat takes the left of the window and the
 * whole app (bars, chart, cards) is laid out in the rest, inside #app-shell. Anything the app places by the window's
 * measures (a width, a pointer's x) reads them here, not from `innerWidth`.
 */
export const SHELL_ID = 'app-shell'
const shell = () => (typeof document === 'undefined' ? null : document.getElementById(SHELL_ID))

/** The window's x of the app's left edge: the chat's width while it is docked, otherwise 0. */
export const appLeft = () => shell()?.getBoundingClientRect().left ?? 0
/** The app's width. */
export const appWidth = () => shell()?.clientWidth ?? (typeof innerWidth === 'number' ? innerWidth : 0)
/** The app's height: what is seen of the window (--app-h). A place counted from the foot of the screen uses it, not `innerHeight`. */
export const appHeight = () => shell()?.clientHeight || (typeof innerHeight === 'number' ? innerHeight : 0)
let whole = 0
/** Told by the one who measures the window (components/use-app-viewport.ts). */
export const setWholeHeight = (px: number) => { whole = px }
/** The app's height with the on-screen keyboard down, also while the app stands above the keyboard. */
export const wholeHeight = () => whole || appHeight()
/** The app's right edge, as a window x. */
export const appRight = () => appLeft() + appWidth()
/** A window x as the app's own, for a `position: fixed` thing inside the shell (the shell is its containing block). */
export const inApp = (x: number) => x - appLeft()
/** The app is at least this wide (the replacement for a `min-width` media query that asks about the window). */
export const appAtLeast = (px: number) => appWidth() >= px

/** The window must leave the app at least this wide; the chat docks only where it can. */
export const APP_MIN = 640
/** The window narrower than this gets the chat as a sheet over the app, as before. */
export const DOCK_MIN = 1000
/** The floating chat's margins together: 12 px from the window's edge and 12 px to the app. */
export const DOCK_GAP = 24

/** `appAtLeast`, kept up to date as the window or the docked chat changes the app's width. */
export function useAppAtLeast(px: number) {
  const [on, setOn] = useState(() => appAtLeast(px))
  useEffect(() => {
    const el = shell()
    const check = () => setOn(appAtLeast(px))
    check()
    const seen = el ? new ResizeObserver(check) : null
    if (el) seen?.observe(el)
    addEventListener('resize', check)
    return () => { seen?.disconnect(); removeEventListener('resize', check) }
  }, [px])
  return on
}
