/**
 * One value for the whole server process, made when first asked for. Next.js builds what starts the server
 * (instrumentation.ts) apart from the routes, so a variable of a module is one per copy of it: what one registers or notes,
 * the other never sees. `globalThis` belongs to the process. For registries and notes that must be heard across the server;
 * a cache may stay with its module.
 */
export function perProcess<T>(name: string, make: () => T): T {
  const shared = ((globalThis as unknown as { __folkbranchShared?: Map<string, unknown> }).__folkbranchShared ??= new Map())
  if (!shared.has(name)) shared.set(name, make())
  return shared.get(name) as T
}
