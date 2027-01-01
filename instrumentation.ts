// Says on start how to claim an empty instance, since nobody can sign in to read it anywhere else.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  await (await import('./lib/startup')).startServer()
}
