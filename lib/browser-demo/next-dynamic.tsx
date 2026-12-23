import { createElement, lazy, Suspense, type ComponentType } from 'react'

/** Browser-only equivalent for the existing lazily loaded UI components. */
export default function dynamic(loader: () => Promise<ComponentType<Record<string, unknown>> | { default: ComponentType<Record<string, unknown>> }>) {
  const Component = lazy(async () => {
    const loaded = await loader()
    return typeof loaded === 'object' && 'default' in loaded ? loaded : { default: loaded }
  })
  return function Dynamic(props: Record<string, unknown>) {
    return createElement(Suspense, { fallback: null }, createElement(Component, props))
  }
}
