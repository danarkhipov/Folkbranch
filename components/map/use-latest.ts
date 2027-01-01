// The newest value of something React draws with, for code outside React (the map, its timers) to read.
import { useLayoutEffect, useRef } from 'react'

export function useLatest<T>(value: T) {
  const ref = useRef(value)
  useLayoutEffect(() => { ref.current = value })
  return ref
}
