import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

// Module boundaries (docs/MODULES.md), as import patterns. `(@/|(../)+)` matches both the alias and a relative way up.
const BOUNDARY = '@typescript-eslint/no-restricted-imports'
const NO_UI_IN_LIB = { regex: '^(@/|(\\.\\./)+)(components|app)(/|$)', message: 'lib/ is below the UI: move what both need into lib/ (docs/MODULES.md).' }
const NO_APP = { regex: '^(@/|(\\.\\./)+)app(/|$)', message: 'Components do not import from app/: move the shared code into lib/ or components/ (docs/MODULES.md).' }
const NO_SERVER_IN_CLIENT = {
  regex: '^(@/lib/|(\\.\\./)+lib/|\\.\\.?/)(db|sync-server|ops|api)(/|$)|^(@/|(\\.\\./)+)lib/.*-server$|^(better-sqlite3|sharp|server-only|nodemailer|yauzl|yazl)$|^node:',
  allowTypeImports: true,
  message: 'Browser code does not load the database or server modules (lib/db, ops, api, sync-server; lib/agent has parts the browser may use); types are fine (import type). Ask the server through the API (docs/MODULES.md).',
}
// The action registry (components/ui/actions.ts, docs/UI-KIT.md "Actions and surfaces"): the icon of an action that is in the
// registry comes from it, so the same action draws the same icon everywhere. Feature code writes <IconButton action="undo" />,
// <ActionButton action="delete">, <ActionIcon action="add" />, <CloseButton />, <MenuItem action="print"> or ACTIONS.undo.icon.
// Today's imports are recorded in eslint-suppressions.json; only new ones fail.
const REGISTRY_ICONS = ['X', 'XIcon', 'Undo2', 'Undo', 'Redo2', 'Redo', 'Trash', 'Trash2', 'Pencil', 'Ellipsis', 'MoreHorizontal', 'MoreVertical', 'RotateCcw', 'History',
  'Printer', 'Copy', 'Download', 'Upload', 'Settings', 'Settings2', 'ListFilter', 'ArrowUpDown', 'Maximize2', 'Minimize2', 'Unlink', 'RefreshCw', 'ZoomIn', 'ZoomOut',
  'GripVertical', 'Share2', 'CircleX', 'XCircle']
const ACTION_ICONS = { name: 'lucide-react', importNames: REGISTRY_ICONS, message: 'This icon is an action of the registry: use <IconButton action>, <ActionButton action>, <ActionIcon action>, <CloseButton> or ACTIONS.<action>.icon from components/ui/actions (docs/UI-KIT.md, Actions and surfaces).' }
const NO_FEATURE_IN_KIT = { regex: '^(@/components/(?!ui/)|\\.\\./(?!\\.\\./|ui/))', message: 'The kit (components/ui) knows no feature components: pass what it needs as props or children (docs/UI-KIT.md, docs/MODULES.md).' }

// The Next.js rules for React, hooks, accessibility and TypeScript, as `create-next-app` sets them up.
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The UI kit (docs/UI-KIT.md): outside components/ui a button, a select or a checkbox/radio is the kit's, not a raw element.
  // Today's raw elements are recorded in eslint-suppressions.json (eslint --suppress-rule no-restricted-syntax), so only NEW ones fail;
  // `eslint --prune-suppressions` after a migration makes the record shrink.
  {
    files: ['components/**/*.tsx', 'app/**/*.tsx', 'lib/**/*.tsx'],
    ignores: ['components/ui/**', 'components/dev/**', 'app/dev/**'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: "JSXOpeningElement[name.name='button']", message: 'Use <Button> or <IconButton> from components/ui (docs/UI-KIT.md).' },
        { selector: "JSXOpeningElement[name.name='select']", message: 'Use <Select> from components/ui/select (docs/UI-KIT.md).' },
        { selector: "JSXOpeningElement[name.name='input']:has(JSXAttribute[name.name='type'][value.value=/^(checkbox|radio)$/])", message: 'Use the kit switch or checkbox from components/ui (docs/UI-KIT.md).' },
      ],
    },
  },
  // Module boundaries (docs/MODULES.md). Existing breaks are recorded in eslint-suppressions.json
  // (eslint --suppress-rule @typescript-eslint/no-restricted-imports), so only new ones fail.
  { files: ['lib/**/*.{ts,tsx}'], rules: { [BOUNDARY]: ['error', { patterns: [NO_UI_IN_LIB] }] } },
  { files: ['lib/client.tsx', 'lib/use-*.ts', 'lib/sync/**/*.ts'], rules: { [BOUNDARY]: ['error', { patterns: [NO_UI_IN_LIB, NO_SERVER_IN_CLIENT] }] } },
  { files: ['components/**/*.{ts,tsx}'], ignores: ['components/ui/**'], rules: { [BOUNDARY]: ['error', { patterns: [NO_APP, NO_SERVER_IN_CLIENT], paths: [ACTION_ICONS] }] } },
  // The kit gallery shows the icons themselves.
  { files: ['components/dev/**/*.{ts,tsx}'], rules: { [BOUNDARY]: ['error', { patterns: [NO_APP, NO_SERVER_IN_CLIENT] }] } },
  { files: ['app/**/*.{ts,tsx}'], ignores: ['app/dev/**'], rules: { [BOUNDARY]: ['error', { paths: [ACTION_ICONS] }] } },
  { files: ['components/ui/**/*.{ts,tsx}'], rules: { [BOUNDARY]: ['error', { patterns: [NO_APP, NO_SERVER_IN_CLIENT, NO_FEATURE_IN_KIT] }] } },
  globalIgnores(['.next/**', '.local/**', 'out/**', 'build/**', 'dist*/**', 'data/**', 'promo/**', 'public/**', 'landing/.generated-browser-preview*/**', 'landing/.browser-preview-build-*/**', 'next-env.d.ts', 'npm/**', 'plugins/**', 'skills/**']),
])
