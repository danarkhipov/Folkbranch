import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'

const types = {
  css: 'text/css', html: 'text/html', ico: 'image/x-icon', jpeg: 'image/jpeg', jpg: 'image/jpeg',
  js: 'text/javascript', json: 'application/json', mjs: 'text/javascript', png: 'image/png',
  svg: 'image/svg+xml', txt: 'text/plain', wasm: 'application/wasm', webp: 'image/webp',
  woff: 'font/woff', woff2: 'font/woff2', xml: 'application/xml',
}

/** Serve one generated static root with the isolation and MIME headers the preview requires. */
export function createStaticPreviewServer(rootDirectory, { allowPath = () => true } = {}) {
  const root = path.resolve(rootDirectory)
  const unexpected = []
  const server = createServer(async (req, res) => {
    let pathname
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname) }
    catch { unexpected.push(`invalid URL: ${req.url}`); res.writeHead(400); return res.end() }
    if (pathname === '/favicon.ico') { res.writeHead(204); return res.end() }
    if (!allowPath(pathname)) {
      unexpected.push(pathname)
      res.writeHead(404)
      return res.end()
    }
    try {
      let file = path.resolve(root, `.${pathname}`)
      if (file !== root && !file.startsWith(`${root}${path.sep}`)) throw new Error('path escapes static root')
      if (pathname.endsWith('/')) file = path.join(file, 'index.html')
      else if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html')
      const bytes = await readFile(file)
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
      res.setHeader('X-Frame-Options', 'SAMEORIGIN')
      res.setHeader('Strict-Transport-Security', 'max-age=31536000')
      res.setHeader('Cache-Control', pathname.startsWith('/browser-demo/') || pathname.startsWith('/atlas/') ? 'no-cache' : 'public, max-age=300')
      res.setHeader('Content-Type', types[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream')
      res.end(bytes)
    } catch {
      unexpected.push(`missing ${pathname}`)
      res.writeHead(404)
      res.end()
    }
  })
  return {
    server,
    unexpected,
    async listen() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      return `http://127.0.0.1:${server.address().port}`
    },
    close() { return new Promise((resolve) => server.close(resolve)) },
  }
}
