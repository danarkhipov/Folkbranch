// app/globals.css as the browser gets the app's own part of it: with each area file (app/styles) put where it is imported.
// Whatever checks or counts "the stylesheet" reads it through this.
import { readFileSync } from 'node:fs'
import path from 'node:path'

/** @param {string} [root] the repository */
export function globalCss(root = '.') {
  return readFileSync(path.join(root, 'app/globals.css'), 'utf8')
    .replace(/@import "\.\/(styles\/[^"]+)";\n/g, (_, file) => readFileSync(path.join(root, 'app', file), 'utf8'))
}
