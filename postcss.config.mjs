import path from 'node:path'

// By its full path: Next takes plugins by name only, and looks for a relative one beside its own files.
export default { plugins: { '@tailwindcss/postcss': {}, [path.join(process.cwd(), 'scripts/postcss-no-blanket-has.cjs')]: {} } }
